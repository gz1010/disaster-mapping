"""Synthetic model weather for the procedural fixture bundles (brief 7, PLAN-7 3.4): no request, ``source
"fixture:synthetic"``.

The fixture's own ``weather.json`` series at the fire (temperature, humidity, wind speed, rain) is the base; past its
end it repeats its last 24 hours. Each registry model gets deterministic runs around it (trigonometric, so the answer
is the same on every machine and numpy version):

- the 3 km anchor (HRRR) is the base itself for 48 hours;
- each physics ensemble is the base plus a small model offset and a spread that grows with lead time, every hour;
- each AI ensemble is computed every 6 hours (00, 06, 12, 18 UTC) and filled in to hourly by straight lines, as
  Open-Meteo fills AIFS. On the second local day its humidity runs 12 points higher, and on the third its wind 3.5 m/s
  higher, so the fixture shows the panel's "disagree" state for humidity and wind. These are made-up test values,
  not a property of any model.

Each model ends at its registry reach. The bundle's ``time_range.now_ms`` is the fetch time, so the answer does not
depend on the wall clock (the example answers in ``web/src/api/__fixtures__/models/`` are made from it).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from .. import bundle, config
from ..timeutil import HOUR_MS, floor_hour_ms
from . import compare as C
from . import registry

SOURCE = "fixture:synthetic"
AI_RH_DAY, AI_RH_SHIFT = 1, 12.0           # local day index (0 = the fixture's "today") and shift, made up
AI_WIND_DAY, AI_WIND_SHIFT = 2, 3.5
_OFFSETS = {                               # per model family / order: (wind m/s, humidity points, temperature °C)
    0: (0.3, -2.0, 0.4),
    1: (0.0, 0.0, 0.0),
    2: (-0.2, 1.0, 0.3),
}


def _base(bdir: Path, t: np.ndarray) -> dict[str, np.ndarray]:
    """The fixture's at-fire series on ``t`` (beyond its end: its last 24 hours repeated)."""
    wj = bundle.read_json(Path(bdir) / "weather.json")
    tt = np.asarray(wj["t_ms"], dtype=np.int64)
    af = wj["at_fire"]
    src = {"temp_c": af["temp_c"], "rh_pct": af["rh_pct"], "wind_ms": af["wind_speed_ms"],
           "precip_mm": af.get("precip_mm") or [0.0] * len(tt)}
    last = int(tt[-1])
    q = np.asarray(t, dtype=np.int64).copy()
    late = q > last
    q[late] = last - 23 * HOUR_MS + ((q[late] - (last - 23 * HOUR_MS)) % (24 * HOUR_MS))
    q = np.clip(q, int(tt[0]), last)
    out = {}
    for f, vals in src.items():
        out[f] = np.interp(q.astype(np.float64), tt.astype(np.float64), np.asarray(vals, dtype=np.float64))
    return out


def _runs(base: dict[str, np.ndarray], t: np.ndarray, n: int, k_model: int, t0: int) -> dict[str, np.ndarray]:
    """``n`` deterministic runs around ``base`` (member 0 = the base plus the model offset)."""
    lead = (np.asarray(t, dtype=np.float64) - t0) / HOUR_MS
    grow = 0.3 + lead / 120.0
    dw, drh, dt = _OFFSETS.get(k_model % 3, (0.0, 0.0, 0.0))
    out = {f: np.empty((n, len(t))) for f in C.FIELDS}
    for k in range(n):
        if k == 0:
            z1 = z2 = z3 = np.zeros(len(t))
        else:
            ph = 2.0 * np.pi * k / n
            z1 = np.sin(ph + lead / (19.0 + k % 7))
            z2 = np.cos(ph * 1.3 + lead / (23.0 + k % 5))
            z3 = np.sin(ph * 0.7 + lead / (29.0 + k % 3))
        out["wind_ms"][k] = np.maximum(base["wind_ms"] * (1.0 + 0.18 * z1 * grow) + dw, 0.0)
        out["rh_pct"][k] = np.clip(base["rh_pct"] + 6.0 * z2 * grow + drh, 1.0, 100.0)
        out["temp_c"][k] = base["temp_c"] + 1.5 * z3 * grow + dt
        out["precip_mm"][k] = np.maximum(base["precip_mm"] * (1.0 + 0.5 * z1), 0.0)
    return out


def _six_hourly(runs: dict[str, np.ndarray], t: np.ndarray) -> dict[str, np.ndarray]:
    """Keep the values at 00, 06, 12, 18 UTC and fill the hours between with straight lines (as Open-Meteo fills a
    6-hourly model)."""
    hours = (np.asarray(t, dtype=np.int64) // HOUR_MS) % 24
    keep = np.isin(hours, C.SAMPLE_HOURS_UTC)
    x = np.arange(len(t), dtype=np.float64)
    out = {}
    for f, a in runs.items():
        b = np.empty_like(a)
        for k in range(a.shape[0]):
            b[k] = np.interp(x, x[keep], a[k, keep])
        out[f] = b
    return out


def fixture_fetch(incident_id: str, bdir: Path, manifest: dict, lat: float, lon: float, tz: str, *,
                  unavailable: tuple[str, ...] = ()) -> C.Fetch:
    """The synthetic :class:`~fire3d.weather.compare.Fetch` of a fixture bundle (``unavailable``: registry ids shown
    as failed, for the example answers)."""
    now = int((manifest.get("time_range") or {}).get("now_ms") or 0) or floor_hour_ms(0)
    t = C.axis_from(now, C.ENSEMBLE_FORECAST_DAYS * 24)
    t0 = int(t[0])
    base = _base(bdir, t)
    days = C.local_days(t0, tz, C.DAYS + 1)
    models: list[C.ModelSeries] = []
    k_model = 0
    for row in registry.models():
        if row.role == "fill" or (row.role == "anchor" and row.id != registry.anchor_ids()[0]):
            continue                       # the comparison shows the first anchor and the ensembles
        if row.id in unavailable:
            from . import copy as wcopy

            models.append(C.ModelSeries(row.id, "unavailable", wcopy.compare_model_unavailable(row.label)))
            continue
        if row.role == "anchor":
            vals = {f: base[f][None, :].copy() for f in C.FIELDS}
        else:
            vals = _runs(base, t, row.members, k_model, t0)
            k_model += 1
            if row.family == "ai":
                for d, f, shift in ((AI_RH_DAY, "rh_pct", AI_RH_SHIFT), (AI_WIND_DAY, "wind_ms", AI_WIND_SHIFT)):
                    _, a, b = days[d]
                    sel = (t >= a) & (t < b)
                    vals[f][:, sel] = vals[f][:, sel] + shift
                vals["rh_pct"] = np.clip(vals["rh_pct"], 1.0, 100.0)
                vals = _six_hourly(vals, t)
        beyond = t > t0 + row.reach_h * HOUR_MS
        for f in C.FIELDS:
            vals[f] = np.round(vals[f], 2)
            vals[f][:, beyond] = np.nan
        models.append(C.ModelSeries(row.id, "ok", None, t0, vals))
    return C.Fetch(incident_id=incident_id, lat=lat, lon=lon, time_zone=tz, t_ms=t, models=models, source=SOURCE,
                   fetched_ms=t0, expires_ms=int(t0 + float(config.MODEL_COMPARE_TTL_S) * 1000), state="ok",
                   reason=None, requests=[])

