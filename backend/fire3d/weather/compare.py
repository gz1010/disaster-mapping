"""Weather models at the fire: one fetch for "Do the weather models agree?" and the 10-day model outlook (brief 7,
PLAN-7 3.4, CONTRACT 18.2).

**What is fetched.** At the fire point (the centre of the bundle's analysis area), one request per model through
:func:`fire3d.sources.weather.om_request` (block-aware, counted against ``OPEN_METEO_DAILY_SOFT_CAP`` with
``request_cost``, cached on disk for ``MODEL_COMPARE_TTL_S``):

- the 3 km anchor (HRRR) for 5 days from the forecast host;
- each registry ensemble (GFS 31, ECMWF IFS 51, ECMWF AIFS 51) for 12 days from the ensemble host.

Open-Meteo counts ``forecast_days`` from 00 UTC of the day it is asked, so these windows reach at least 96 h (5 days)
and 264 h (12 days) past the fetch's hour, and still cover RRFS's 84 h and the 240 h comparison when the fetch is
served 12 hours later (6 h in the disk cache, then 6 h in memory; review R2). Each costs one weighted call (fewer than
14 days, 4 variables).

That is **4 requests per live fire per 6 hours**, plus a fifth (RRFS) **only** when HRRR has no forecast hours (an
empty answer, or an HTTP 400 error answer; never after a 5xx, a network error or a quota refusal). Every model id comes
from :mod:`fire3d.weather.registry` (allowed rows only). The fetch is kept in memory per incident until
``expires_ms`` (6 hours; 30 minutes when a model failed; 10 minutes when all did), so the comparison and the outlook,
which the web asks for together, share one fetch (a per-incident lock stops a double fetch). Nothing fetches in the
background: the routes run it when someone opens the Analysis view of a live fire (PLAN-7 D4, F20).

**Values are raw model output** (no anchoring): per model and hour the 10th / 50th / 90th percentile across its runs
(order statistics, as the fire forecast's), wind in m/s, humidity in %, temperature in °C, rain in mm per hour.

**Days** are local days in the fire's time zone (DST-aware). A day's family values are taken **only at 00, 06, 12
and 18 UTC** (PLAN-7 D5, critique F7): the hours every ensemble computes (GFS and ECMWF IFS every 3 hours, AIFS every 6;
Open-Meteo fills the hours between). Families: physics-based = the physics ensembles pooled (GFS 31 + ECMWF 51); AI =
the AI ensembles (AIFS 51). The anchors are drawn as lines for their reach and are not in the day comparison. Each
family's day value uses the sample hours where *both* families have values; a variable "disagrees" when the two
middles, as served (rounded: wind and temperature to 2 decimals, humidity to 1), differ by more than its threshold
(wind 3 m/s, humidity 10 points, temperature 3 °C).

Historical bundles answer ``state "live_only"`` (no request). The synthetic fixture bundles answer from
:mod:`fire3d.weather.synthetic` (``source "fixture:synthetic"``, no request).

Model output is experimental and never an official product; the official NWS fire-weather block is a separate
answer (``/api/official/fire-weather``) and is never merged with this one.
"""

from __future__ import annotations

import logging
import threading
import warnings as pywarnings
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

from .. import config, http
from ..sources import weather as W
from ..timeutil import HOUR_MS, floor_hour_ms, local_dt, ms_to_iso, now_ms, zone, zone_of
from . import copy as wcopy
from . import registry

log = logging.getLogger(__name__)

HOURS = 240                                  # the comparison's reach: t_ms from the current whole hour to +240 h
SAMPLE_HOURS_UTC: tuple[int, ...] = (0, 6, 12, 18)
WIND_MS = 3.0                                # disagreement thresholds (D5), echoed in every answer
RH_PCT = 10.0
TEMP_C = 3.0
DAYS = 10                                    # local days in the comparison and the outlook
ANCHOR_FORECAST_DAYS = 5                     # HRRR reaches about 48 h, RRFS about 84 h; counted from 00 UTC (R2)
ENSEMBLE_FORECAST_DAYS = 12                  # 240 h + up to 24 h since 00 UTC + up to 12 h served late (R2)
PARTIAL_TTL_S = 1800.0                       # a fetch with a failed model is asked again after 30 min
FAILED_TTL_S = 600.0                         # a fetch where every model failed: after 10 min
REQUEST_TIMEOUT_S = 60.0
SOURCE = registry.OPEN_METEO

# Open-Meteo hourly variable -> the answer's field (wind speed only: the comparison has no direction)
VARS: dict[str, str] = {"wind_speed_10m": "wind_ms", "relative_humidity_2m": "rh_pct", "temperature_2m": "temp_c",
                        "precipitation": "precip_mm"}
FIELDS: tuple[str, ...] = tuple(VARS.values())
DECIMALS: dict[str, int] = {"wind_ms": 2, "rh_pct": 1, "temp_c": 2, "precip_mm": 2}
QUANTS = (10, 50, 90)


# ---------------------------------------------------------------------------------------------------------------
# One fetch
# ---------------------------------------------------------------------------------------------------------------
@dataclass
class ModelSeries:
    """One model's runs at the fire point on :attr:`Fetch.t_ms` (NaN = no value)."""

    id: str
    state: str                               # "ok" | "unavailable"
    reason: str | None = None
    fetched_ms: int | None = None
    values: dict[str, np.ndarray] = field(default_factory=dict)   # field -> (members, T) float64
    quota: bool = False                      # refused by a request limit (Open-Meteo's or the app's own budget)
    answer_end_ms: int | None = None         # the last hour the answer covered, with or without values (review R2);
                                             # None (fixtures): the fetch's last hour

    @property
    def members(self) -> int:
        a = self.values.get("temp_c")
        return int(a.shape[0]) if a is not None else 0


@dataclass
class Fetch:
    """Every model's runs at one fire point, as fetched (or synthesised for a fixture)."""

    incident_id: str
    lat: float
    lon: float
    time_zone: str
    t_ms: np.ndarray                         # hourly from the fetch's whole hour, (T,) int64
    models: list[ModelSeries]
    source: str
    fetched_ms: int
    expires_ms: int
    state: str                               # "ok" | "unavailable"
    reason: str | None = None
    requests: list[str] = field(default_factory=list)   # the registry ids asked, in order (tests, logs)
    made_ms: int | None = None               # the clock time the fetch was made (the memory cache's start)
    cache_until_ms: int | None = None        # the memory cache's end on the clock; None: ``expires_ms``. Fixtures
                                             # keep ``expires_ms`` on their own fixed time (review R7)

    def model(self, model_id: str) -> ModelSeries | None:
        for m in self.models:
            if m.id == model_id:
                return m
        return None


def fire_point(manifest: dict) -> tuple[float, float]:
    """``(lat, lon)`` of the centre of the bundle's analysis area (the fire grid's origin), rounded to 4 decimals;
    else the centre of ``grid.bbox_lonlat``, else the summary's location."""
    try:
        from ..grid import grids_from_manifest

        _, fire = grids_from_manifest(manifest)
        lon, lat = fire.local_to_lonlat(0.0, 0.0)
        return round(float(lat), 4), round(float(lon), 4)
    except Exception:  # noqa: BLE001 - an older or partial manifest: fall back below
        pass
    bb = (manifest.get("grid") or {}).get("bbox_lonlat")
    if bb and len(bb) == 4:
        return round((float(bb[1]) + float(bb[3])) / 2.0, 4), round((float(bb[0]) + float(bb[2])) / 2.0, 4)
    s = manifest.get("summary") or {}
    return round(float(s.get("lat") or 0.0), 4), round(float(s.get("lon") or 0.0), 4)


def axis_from(start_ms: int, hours: int) -> np.ndarray:
    a = floor_hour_ms(start_ms)
    return np.arange(a, a + (int(hours) + 1) * HOUR_MS, HOUR_MS, dtype=np.int64)


def _params(lat: float, lon: float, token: str, days: int) -> dict[str, str]:
    return {"latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}", "hourly": ",".join(VARS), "models": token,
            "wind_speed_unit": "ms", "timeformat": "unixtime", "forecast_days": str(int(days))}


def _hourly_of(payload: Any) -> dict:
    item = payload[0] if isinstance(payload, list) and payload else payload
    if not isinstance(item, dict) or not isinstance(item.get("hourly"), dict):
        raise W.WeatherError(f"unexpected Open-Meteo response: {str(item)[:160]}")
    return item["hourly"]


def members_from_hourly(hourly: dict, t: np.ndarray) -> dict[str, np.ndarray]:
    """``field -> (members, T)`` from one location's ``hourly`` dict (bare keys: a single model; ``_memberNN``: the
    ensemble's other runs, the control first). Values are placed on ``t`` by their own times."""
    times = hourly.get("time")
    if times is None:
        raise W.WeatherError("Open-Meteo answer without times")
    tt = np.asarray(times, dtype=np.int64) * 1000
    rel = tt - int(t[0])
    idx = rel // HOUR_MS
    ok = (rel % HOUR_MS == 0) & (idx >= 0) & (idx < len(t))
    runs: dict[str, dict[str, np.ndarray]] = {}
    for key, vals in hourly.items():
        m = W._MEMBER_KEY.match(key)
        if m is None or m.group("base") not in VARS:
            continue
        label = "control" if m.group("num") is None else f"member{int(m.group('num')):02d}"
        arr = np.full(len(t), np.nan)
        vv = np.array([np.nan if v is None else v for v in vals], dtype=np.float64)
        if vv.shape[0] != tt.shape[0]:
            continue
        arr[idx[ok]] = vv[ok]
        runs.setdefault(label, {})[VARS[m.group("base")]] = arr
    labels = sorted(runs, key=lambda s: -1 if s == "control" else int(s[6:]))
    labels = [lab for lab in labels if np.isfinite(runs[lab].get("temp_c", np.full(1, np.nan))).any()]
    out: dict[str, np.ndarray] = {}
    for f in FIELDS:
        rows = [runs[lab].get(f, np.full(len(t), np.nan)) for lab in labels]
        out[f] = np.stack(rows) if rows else np.full((0, len(t)), np.nan)
    if "precip_mm" in out:
        out["precip_mm"] = np.where(np.isfinite(out["temp_c"]) & ~np.isfinite(out["precip_mm"]), 0.0, out["precip_mm"])
    return out


def answer_end_ms(hourly: dict) -> int | None:
    """The last hour an Open-Meteo ``hourly`` answer covers (its own time axis, values or not)."""
    times = hourly.get("time")
    if not times:
        return None
    try:
        return int(max(int(x) for x in times)) * 1000
    except (TypeError, ValueError):
        return None


class _Asker:
    """Asks Open-Meteo for one model at a time and turns failures into a model's state (never raises)."""

    def __init__(self, lat: float, lon: float, t: np.ndarray, budget_ok: bool):
        self.lat, self.lon, self.t = lat, lon, t
        self.budget_ok = budget_ok           # False: the app's daily budget is used up; cached answers only
        self.asked: list[str] = []

    def ask(self, model_id: str, url: str, days: int) -> tuple[ModelSeries, int | None]:
        """``(series, HTTP status of a failed request or None)``."""
        row = registry.get(model_id)
        params = _params(self.lat, self.lon, row.provider_model, days)
        label = row.label
        self.asked.append(model_id)
        try:
            if self.budget_ok:
                resp = W.om_request(url, params, config.MODEL_COMPARE_TTL_S, REQUEST_TIMEOUT_S)
            else:
                resp = http.peek_cache("GET", url, params, config.MODEL_COMPARE_TTL_S)
                if resp is None:
                    return ModelSeries(model_id, "unavailable", wcopy.COMPARE_BUDGET, quota=True), None
            hourly = _hourly_of(resp.json())
            vals = members_from_hourly(hourly, self.t)
            end = answer_end_ms(hourly)
        except W.WeatherQuotaExceeded as e:
            return ModelSeries(model_id, "unavailable", str(e), quota=True), 429
        except http.HttpError as e:
            log.warning("model compare: %s refused (%s)", model_id, config.mask_secrets(getattr(e, "message", str(e)))[:160])
            return ModelSeries(model_id, "unavailable", wcopy.compare_model_unavailable(label)), e.status
        except (W.WeatherError, ValueError) as e:
            log.warning("model compare: %s unreadable (%s)", model_id, config.mask_secrets(str(e))[:160])
            return ModelSeries(model_id, "unavailable", wcopy.compare_model_unavailable(label)), None
        if vals["temp_c"].shape[0] == 0 or not np.isfinite(vals["temp_c"]).any():
            return ModelSeries(model_id, "unavailable", wcopy.compare_model_unavailable(label),
                               fetched_ms=int(resp.fetched_ms)), None
        return ModelSeries(model_id, "ok", None, int(resp.fetched_ms), vals, answer_end_ms=end), None


def fetch_live(incident_id: str, lat: float, lon: float, time_zone: str, now: int | None = None) -> Fetch:
    """The live fetch (4 requests, plus RRFS only when HRRR has no forecast hours). Never raises for a provider
    failure: failed models are ``unavailable`` with a reason, and the fetch is ``unavailable`` when none answered."""
    now = now_ms() if now is None else int(now)
    t = axis_from(now, ENSEMBLE_FORECAST_DAYS * 24)
    asker = _Asker(lat, lon, t, budget_ok=not W.over_soft_cap(now))
    out: list[ModelSeries] = []
    anchors = registry.anchor_ids()
    first_forecast = floor_hour_ms(now) + HOUR_MS
    if anchors:
        hrrr, status = asker.ask(anchors[0], W.FORECAST_URL, ANCHOR_FORECAST_DAYS)
        out.append(hrrr)
        future = t >= first_forecast
        empty = hrrr.state == "ok" and not np.isfinite(hrrr.values["temp_c"][:, future]).any()
        if empty:   # it answered, without forecast hours (not a passing failure; review R5)
            hrrr.state, hrrr.reason = "unavailable", wcopy.compare_anchor_empty(registry.label(anchors[0]))
        error_answer = hrrr.state == "unavailable" and status == 400
        if len(anchors) > 1 and (empty or error_answer):
            rrfs, _ = asker.ask(anchors[1], W.FORECAST_URL, ANCHOR_FORECAST_DAYS)
            out.append(rrfs)
            if empty and rrfs.state == "ok":
                hrrr.reason = wcopy.compare_anchor_empty(registry.label(anchors[0]), registry.label(anchors[1]))
    for model_id in registry.ensemble_ids():
        series, _ = asker.ask(model_id, W.ENSEMBLE_URL, ENSEMBLE_FORECAST_DAYS)
        out.append(series)
    ok = [m for m in out if m.state == "ok"]
    fetched = max([m.fetched_ms for m in ok if m.fetched_ms is not None], default=now)
    if not ok:
        quota = [m for m in out if m.quota]
        reason = quota[0].reason if quota else wcopy.COMPARE_ALL_UNAVAILABLE
        ttl = FAILED_TTL_S
        state = "unavailable"
    else:
        reason, state = None, "ok"
        ttl = PARTIAL_TTL_S if len(ok) < len(out) else float(config.MODEL_COMPARE_TTL_S)
    return Fetch(incident_id=incident_id, lat=lat, lon=lon, time_zone=time_zone, t_ms=t, models=out, source=SOURCE,
                 fetched_ms=int(fetched), expires_ms=int(now + ttl * 1000), state=state, reason=reason,
                 requests=list(asker.asked), made_ms=int(now))


# ---------------------------------------------------------------------------------------------------------------
# The per-incident cache (memory) and the entry point the routes use
# ---------------------------------------------------------------------------------------------------------------
_cache: dict[str, Fetch] = {}
_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def clear_cache() -> None:
    """Forget every fetch (tests)."""
    with _locks_guard:
        _cache.clear()
        _locks.clear()


def _lock(incident_id: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(incident_id, threading.Lock())


def is_live(manifest: dict) -> bool:
    return str(manifest.get("mode") or (manifest.get("summary") or {}).get("mode") or "historical") == "live"


def is_fixture(incident_id: str, bdir: Path | None) -> bool:
    """The procedural fixture bundles (``fixture-*``, or a bundle whose weather.json is synthetic)."""
    if incident_id.startswith("fixture-"):
        return True
    try:
        from .. import bundle

        wj = bundle.read_json(Path(bdir) / "weather.json") if bdir is not None else {}
        return str((wj or {}).get("source", "")).startswith("fixture")
    except (OSError, ValueError, TypeError):
        return False


def get_fetch(incident_id: str, bdir: Path, manifest: dict, now: int | None = None) -> Fetch:
    """The fetch for a live bundle: the cached one while it has not expired, else a new one (live: Open-Meteo;
    fixture: synthetic). Callers check :func:`is_live` first."""
    now = now_ms() if now is None else int(now)
    with _lock(incident_id):
        hit = _cache.get(incident_id)
        made = hit.made_ms if hit is not None and hit.made_ms is not None else None
        until = (hit.cache_until_ms if hit.cache_until_ms is not None else hit.expires_ms) if hit is not None else 0
        if hit is not None and made is not None and made <= now < until:
            return hit
        lat, lon = fire_point(manifest)
        tz = zone_of(manifest)
        if is_fixture(incident_id, bdir):
            from . import synthetic

            f = synthetic.fixture_fetch(incident_id, bdir, manifest, lat, lon, tz)
            # its times are fixed: the answer keeps fetched_ms + 6 h (as the committed example), the memory cache runs
            # on the clock (review R7)
            f.made_ms, f.cache_until_ms = now, int(now + float(config.MODEL_COMPARE_TTL_S) * 1000)
        else:
            f = fetch_live(incident_id, lat, lon, tz, now)
            log.info("model compare %s: asked %s; %s", incident_id, ",".join(f.requests), f.state)
            try:
                after_fetch(f)
            except Exception as e:  # noqa: BLE001 - the hook must never break the routes or the cache (review R6)
                log.warning("model compare %s: after_fetch failed (%s)", incident_id,
                            config.mask_secrets(f"{type(e).__name__}: {e}")[:160])
        _cache[incident_id] = f
        return f


def after_fetch(fetch: Fetch) -> None:
    """Called once after every live fetch (not for fixtures): the forecast ledger records the weather at the fire here
    (PLAN-7 3.5: one record per model per model run; the hook is guarded and never raises)."""
    from ..ledger import hooks

    hooks.record_weather_at_fire(fetch.incident_id, fetch)


def serve_now(fetch: Fetch, now: int | None) -> int:
    """The time an answer is built for: the wall clock for live fetches, the bundle's "now" for fixtures (their
    weather is fixed in time), never before the fetch's first hour."""
    if fetch.source.startswith("fixture"):
        return int(fetch.t_ms[0])
    return max(int(now_ms() if now is None else now), int(fetch.t_ms[0]))


# ---------------------------------------------------------------------------------------------------------------
# Statistics
# ---------------------------------------------------------------------------------------------------------------
def percentile_rows(a: np.ndarray, q: float) -> np.ndarray:
    """Per-hour order-statistic percentile across runs (axis 0) of an (N, T) array, ignoring NaN; NaN where no run
    has a value (rank ``ceil(q/100 * n)``, as the fire forecast's quantiles)."""
    a = np.asarray(a, dtype=np.float64)
    if a.ndim != 2 or a.shape[0] == 0:
        return np.full(a.shape[-1] if a.ndim else 0, np.nan)
    with pywarnings.catch_warnings():
        pywarnings.simplefilter("ignore", RuntimeWarning)
        return np.nanpercentile(a, q, axis=0, method="inverted_cdf")


def _slice(fetch: Fetch, t: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """``(index into fetch.t_ms, present)`` for each hour of ``t``."""
    rel = (np.asarray(t, dtype=np.int64) - int(fetch.t_ms[0])) // HOUR_MS
    present = (rel >= 0) & (rel < len(fetch.t_ms))
    return np.where(present, rel, 0), present


def series_on(fetch: Fetch, m: ModelSeries, f: str, t: np.ndarray) -> np.ndarray:
    """``(members, len(t))`` values of one model on ``t`` (NaN outside the fetch)."""
    idx, present = _slice(fetch, t)
    a = m.values[f][:, idx]
    a[:, ~present] = np.nan
    return a


def _round_list(a: np.ndarray, nd: int) -> list[float | None]:
    return [None if not np.isfinite(v) else round(float(v), nd) for v in np.asarray(a, dtype=np.float64)]


def _r(v: float | None, nd: int) -> float | None:
    return None if v is None or not np.isfinite(v) else round(float(v), nd)


def local_days(start_ms: int, tz: str, n: int = DAYS) -> list[tuple[str, int, int]]:
    """``n`` local days of ``tz`` from the one holding ``start_ms``: ``(date, start_ms, end_ms)`` with ``end_ms`` the
    next local midnight (exclusive). DST days are 23 or 25 hours long."""
    zi = zone(tz)
    d0 = local_dt(start_ms, tz).date()
    out = []
    for k in range(n):
        d = d0 + timedelta(days=k)
        a = datetime(d.year, d.month, d.day, tzinfo=zi)
        b = datetime((d + timedelta(days=1)).year, (d + timedelta(days=1)).month, (d + timedelta(days=1)).day, tzinfo=zi)
        out.append((d.isoformat(), int(a.timestamp() * 1000), int(b.timestamp() * 1000)))
    return out


def thresholds() -> dict:
    return {"wind_ms": WIND_MS, "rh_pct": RH_PCT, "temp_c": TEMP_C, "sample_hours_utc": list(SAMPLE_HOURS_UTC)}


# ---------------------------------------------------------------------------------------------------------------
# GET /api/incidents/{id}/model-compare
# ---------------------------------------------------------------------------------------------------------------
def _model_meta(model_id: str) -> dict:
    row = registry.get(model_id)
    return {"id": row.id, "label": row.label, "family": row.family, "role": row.role, "status": row.status,
            "members": row.members, "grid_km": float(row.grid_km), "step_h": row.step_h}


def _compare_model(fetch: Fetch, m: ModelSeries, t: np.ndarray) -> dict:
    out = _model_meta(m.id)
    out.update({"state": m.state, "reason": m.reason, "fetched_ms": m.fetched_ms,
                "wind_ms": None, "rh_pct": None, "temp_c": None, "precip_mm": None})
    if m.state != "ok":
        return out
    for f in FIELDS:
        a = series_on(fetch, m, f, t)
        if not np.isfinite(a).any():
            continue
        nd = DECIMALS[f]
        out[f] = {f"p{q}": _round_list(percentile_rows(a, q), nd) for q in QUANTS}
    last = series_on(fetch, m, "temp_c", t[-1:])
    if not np.isfinite(last).any() and reach_ended(fetch, m):
        out["reason"] = wcopy.compare_out_of_reach(registry.label(m.id), registry.get(m.id).reach_h)
    return out


def reach_ended(fetch: Fetch, m: ModelSeries) -> bool:
    """True when the model's own reach ended its values: its last value lies before the last hour its answer covered
    (review R2). False when the values run to the end of the answer, so only the request window ended them: then
    the out-of-reach sentence would not be true."""
    a = m.values.get("temp_c")
    if a is None or a.ndim != 2:
        return False
    have = np.flatnonzero(np.isfinite(a).any(axis=0))
    if not have.size:
        return False
    end = int(fetch.t_ms[-1]) if m.answer_end_ms is None else min(int(m.answer_end_ms), int(fetch.t_ms[-1]))
    return int(fetch.t_ms[have[-1]]) < end


def family_middles(fetch: Fetch, family: str, hours: np.ndarray) -> tuple[list[str], dict[str, np.ndarray]]:
    """``(models pooled, field -> hourly middle (p50) of the family's pooled runs at ``hours``)``: every ok ensemble
    of the family with a value at one of those hours."""
    pooled: dict[str, list[np.ndarray]] = {f: [] for f in ("wind_ms", "rh_pct", "temp_c")}
    used: list[str] = []
    for m in fetch.models:
        row = registry.find(m.id)
        if m.state != "ok" or row is None or row.role != "ensemble" or row.family != family:
            continue
        vals = {f: series_on(fetch, m, f, hours) for f in pooled}
        if not np.isfinite(vals["temp_c"]).any():
            continue
        used.append(m.id)
        for f in pooled:
            pooled[f].append(vals[f])
    mids = {f: percentile_rows(np.concatenate(v, axis=0), 50) if v else np.full(len(hours), np.nan)
            for f, v in pooled.items()}
    return used, mids


def compare_day(fetch: Fetch, date: str, a: int, b: int, axis: np.ndarray) -> dict:
    """One ``CompareDay``: the sample hours of the local day ``[a, b)`` within ``axis``; family values over the sample
    hours where both families have values (each family's own hours when they share none)."""
    samples = np.array([h for h in range(a - a % HOUR_MS, b, HOUR_MS) if h >= a and (h // HOUR_MS) % 24 in SAMPLE_HOURS_UTC],
                       dtype=np.int64)
    inside = samples[(samples >= int(axis[0])) & (samples <= int(axis[-1]))] if len(axis) else samples[:0]
    fams = [("physics",), ("ai",)]
    got: dict[str, tuple[list[str], dict[str, np.ndarray]]] = {}
    for (fam,) in fams:
        got[fam] = family_middles(fetch, fam, inside)
    have = {fam: np.isfinite(got[fam][1]["temp_c"]) for fam in got}
    both = have["physics"] & have["ai"]
    families = []
    values: dict[str, dict[str, float | None]] = {}
    for (fam,) in fams:
        used, mids = got[fam]
        sel = both if both.any() else have[fam]
        def pick(f: str, fn) -> float | None:
            v = mids[f][sel]
            v = v[np.isfinite(v)]
            return float(fn(v)) if v.size else None
        vals = {"wind_p50_max_ms": pick("wind_ms", np.max), "rh_p50_min_pct": pick("rh_pct", np.min),
                "temp_p50_max_c": pick("temp_c", np.max)}
        values[fam] = vals
        if used:
            families.append({"family": fam, "models": used, "wind_p50_max_ms": _r(vals["wind_p50_max_ms"], 2),
                             "rh_p50_min_pct": _r(vals["rh_p50_min_pct"], 1), "temp_p50_max_c": _r(vals["temp_p50_max_c"], 2)})
    disagree: list[str] = []
    if both.any():
        # decided on the values as served (rounded), so two values shown exactly a threshold apart never disagree
        # (review R4)
        p, q = values["physics"], values["ai"]
        for var, key, thr, nd in (("wind", "wind_p50_max_ms", WIND_MS, DECIMALS["wind_ms"]),
                                  ("rh", "rh_p50_min_pct", RH_PCT, DECIMALS["rh_pct"]),
                                  ("temp", "temp_p50_max_c", TEMP_C, DECIMALS["temp_c"])):
            pv, qv = _r(p[key], nd), _r(q[key], nd)
            if pv is not None and qv is not None and abs(round(pv - qv, 6)) > thr:
                disagree.append(var)
    complete = bool(len(inside) == len(samples) and len(samples) > 0 and both.all())
    return {"date": date, "start_ms": int(a), "end_ms": int(b), "families": families, "disagree": disagree,
            "complete": complete}


def compare_response(fetch: Fetch, now: int | None = None) -> dict:
    """The ``ModelCompareResponse`` of a fetch, for the current whole hour (fixtures: the bundle's own "now")."""
    at = serve_now(fetch, now)
    t = axis_from(at, HOURS)
    out = {"incident_id": fetch.incident_id, "state": fetch.state, "reason": fetch.reason, "lat": fetch.lat,
           "lon": fetch.lon, "time_zone": fetch.time_zone, "t_ms": [int(x) for x in t], "models": [], "days": [],
           "thresholds": thresholds(), "source": fetch.source, "fetched_ms": int(fetch.fetched_ms),
           "expires_ms": int(fetch.expires_ms)}
    out["models"] = [_compare_model(fetch, m, t) for m in fetch.models]
    if fetch.state == "ok":
        out["days"] = [compare_day(fetch, d, a, b, t) for d, a, b in local_days(int(t[0]), fetch.time_zone, DAYS)]
    return out


def live_only_compare(incident_id: str, manifest: dict) -> dict:
    """A historical bundle: 200 ``state "live_only"``, no request."""
    lat, lon = fire_point(manifest)
    return {"incident_id": incident_id, "state": "live_only", "reason": wcopy.COMPARE_LIVE_ONLY, "lat": lat, "lon": lon,
            "time_zone": zone_of(manifest), "t_ms": [], "models": [], "days": [], "thresholds": thresholds(),
            "source": SOURCE, "fetched_ms": None, "expires_ms": None}


def describe(fetch: Fetch) -> str:
    """A one-line log summary (no values)."""
    return (f"{fetch.incident_id} {fetch.state} at {ms_to_iso(fetch.fetched_ms)} until {ms_to_iso(fetch.expires_ms)}: "
            + ", ".join(f"{m.id} {m.state}" for m in fetch.models))

