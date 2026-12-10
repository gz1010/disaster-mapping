"""The 10-day model fire-weather outlook at the fire (brief 7, PLAN-7 3.4 and D6, CONTRACT 18.2).

Built from the same fetch as the model comparison (:func:`fire3d.weather.compare.get_fetch`; no extra request). Per
local day (ten days from today, in the fire's time zone, DST-aware) and per ensemble model, each model counted on its
own hourly values (models are not compared here):

- ``members``: the runs with a value that day;
- ``members_dry_windy``: the runs with at least one **dry and windy hour** that day: humidity at or below 15 % and
  wind at or above 15 mph (``15 × 0.44704 = 6.7056`` m/s exactly, N6) in the same hour; ``None`` when the model has
  no value that day;
- ``ffwi_p50_max``: the day's highest middle-run Fosberg Fire Weather Index (``spread.moisture.ffwi`` per run and
  hour, then the hourly median across runs);
- ``wind_p90_max_ms`` and ``rh_p10_min_pct``: the day's highest 90th-percentile wind and lowest 10th-percentile
  humidity across runs.

Today counts from the current whole hour. The thresholds are echoed in the answer and printed under the web's strip.
This is model output, experimental: it is never called a Red Flag anything, never merged with the official NWS
fire-weather block, and a day below the thresholds is never labelled free of danger. AIFS computes every 6 hours, so
it can miss a short dry and windy spell between its steps (the web's legend says so).
"""

from __future__ import annotations

import numpy as np

from ..spread.moisture import ffwi
from ..timeutil import HOUR_MS, zone_of
from . import compare as C
from . import copy as wcopy
from . import registry

RH_MAX_PCT = 15.0
MPH_TO_MS = 0.44704
WIND_MIN_MS = 15.0 * MPH_TO_MS                # 6.7056 m/s: 15 mph exactly (N6)
EPS = 1e-9                                    # float noise only: a value at a boundary counts


def thresholds() -> dict:
    return {"rh_max_pct": RH_MAX_PCT, "wind_min_ms": WIND_MIN_MS}


def dry_windy(rh_pct: np.ndarray, wind_ms: np.ndarray) -> np.ndarray:
    """True for an hour with humidity at or below 15 % and wind at or above 6.7056 m/s (both boundaries count);
    False where either value is missing."""
    rh = np.asarray(rh_pct, dtype=np.float64)
    w = np.asarray(wind_ms, dtype=np.float64)
    with np.errstate(invalid="ignore"):
        return np.isfinite(rh) & np.isfinite(w) & (rh <= RH_MAX_PCT + EPS) & (w >= WIND_MIN_MS - EPS)


def _ensembles(fetch: C.Fetch) -> list[C.ModelSeries]:
    out = []
    for m in fetch.models:
        row = registry.find(m.id)
        if row is not None and row.role == "ensemble":
            out.append(m)
    return out


def model_day(fetch: C.Fetch, m: C.ModelSeries, hours: np.ndarray) -> dict:
    """One ``OutlookModelDay`` over ``hours`` (the day's hours from the current whole hour on)."""
    empty = {"model_id": m.id, "members": 0, "members_dry_windy": None, "ffwi_p50_max": None, "wind_p90_max_ms": None,
             "rh_p10_min_pct": None}
    if m.state != "ok" or len(hours) == 0:
        return empty
    temp = C.series_on(fetch, m, "temp_c", hours)
    rh = C.series_on(fetch, m, "rh_pct", hours)
    wind = C.series_on(fetch, m, "wind_ms", hours)
    have = np.isfinite(temp) & np.isfinite(rh) & np.isfinite(wind)
    runs = have.any(axis=1)
    if not runs.any():
        return empty
    dw = dry_windy(rh, wind) & have
    with np.errstate(invalid="ignore"):
        fw = np.where(have, ffwi(np.where(have, temp, 0.0), np.where(have, rh, 50.0), np.where(have, wind, 0.0)), np.nan)
    mid = C.percentile_rows(fw[runs], 50)
    w90 = C.percentile_rows(np.where(have, wind, np.nan)[runs], 90)
    rh10 = C.percentile_rows(np.where(have, rh, np.nan)[runs], 10)

    def best(a: np.ndarray, fn) -> float | None:
        a = a[np.isfinite(a)]
        return float(fn(a)) if a.size else None

    return {"model_id": m.id, "members": int(runs.sum()), "members_dry_windy": int(dw[runs].any(axis=1).sum()),
            "ffwi_p50_max": C._r(best(mid, np.max), 1), "wind_p90_max_ms": C._r(best(w90, np.max), 2),
            "rh_p10_min_pct": C._r(best(rh10, np.min), 1)}


def _models() -> list[dict]:
    """``OutlookModel`` rows: every allowed ensemble row in registry order (a model the fetch lacks still has a row,
    so the web's rows are stable)."""
    out = []
    for row in registry.models():
        if row.role != "ensemble":
            continue
        out.append({"id": row.id, "label": row.label, "family": row.family, "status": row.status,
                    "members": row.members})
    return out


def outlook_response(fetch: C.Fetch, now: int | None = None) -> dict:
    """The ``FireWeatherOutlookResponse`` of a fetch: ten local days from the current whole hour (fixtures: the
    bundle's own "now")."""
    at = C.serve_now(fetch, now)
    start = int(C.axis_from(at, 0)[0])
    ens = _ensembles(fetch)
    by_id = {m.id: m for m in ens}
    rows = _models()
    days = []
    if fetch.state == "ok":
        for date, a, b in C.local_days(start, fetch.time_zone, C.DAYS):
            lo = max(a, start)
            first = lo + (-lo % HOUR_MS)
            hours = np.arange(first, b, HOUR_MS, dtype=np.int64)
            models = []
            for r in rows:
                m = by_id.get(r["id"])
                if m is None:
                    models.append({"model_id": r["id"], "members": 0, "members_dry_windy": None, "ffwi_p50_max": None,
                                   "wind_p90_max_ms": None, "rh_p10_min_pct": None})
                else:
                    models.append(model_day(fetch, m, hours))
            days.append({"date": date, "start_ms": int(a), "end_ms": int(b), "models": models})
    return {"incident_id": fetch.incident_id, "state": fetch.state, "reason": fetch.reason,
            "time_zone": fetch.time_zone, "thresholds": thresholds(), "models": rows, "days": days,
            "source": fetch.source, "fetched_ms": int(fetch.fetched_ms)}


def live_only_outlook(incident_id: str, manifest: dict) -> dict:
    """A historical bundle: 200 ``state "live_only"``, no request."""
    return {"incident_id": incident_id, "state": "live_only", "reason": wcopy.OUTLOOK_LIVE_ONLY,
            "time_zone": zone_of(manifest), "thresholds": thresholds(), "models": _models(), "days": [],
            "source": C.SOURCE, "fetched_ms": None}
