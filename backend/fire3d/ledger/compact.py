"""Compact payload codecs of the forecast ledger (PLAN-7 4.6).

A fire run's float32 rasters (about 1 MB each on a 512 x 512 grid) are stored small and exactly enough to score:

* ``burn_count.u8.npz``: ``round(burn_probability x members)``, the number of member runs that burned each cell;
* ``arrival_p10/p50/p90.u16.npz``: tenths of an hour after the run's start, rounded **up** (so "burned by t" holds at
  every tenth-hour step exactly as in the float file); 0 = at or before the start; 65535 = never;
* ``flame_length_p50.f16.npz``: float16;
* ``burned_count_24h/48h.u8.npz``: the run's own uint8 count layers, when it has them;
* ``members.f16.npz``: per member, start to end, wind (m/s), the direction the wind comes from (degrees), temperature
  (deg C) and humidity (%) on the 4 x 4 weather grid, shape ``(members, hours, 16)``, plus ``t_ms``, ``labels`` and
  ``drivers``.

``.npz`` bytes are made deterministically (:func:`npz_bytes`: sorted names, a fixed zip date), so the same arrays give
the same bytes and the same sha256 every time; ``numpy.load`` reads them as usual.
"""

from __future__ import annotations

import hashlib
import io
import zipfile
from pathlib import Path
from typing import Sequence

import numpy as np
import orjson

from .. import bundle, config
from ..types import MemberWeather

NPZ_DATE = (1980, 1, 1, 0, 0, 0)          # the zip entries' fixed date: same arrays, same bytes
ARRIVAL_NEVER_U16 = 65535
ARRIVAL_MAX_U16 = 65534                   # 6553.4 h after the start
KMH_TO_MS = 1.0 / 3.6
LAYER_FILES = {                          # forecast layer -> payload file
    "burn_probability": "burn_count.u8.npz",
    "arrival_p10": "arrival_p10.u16.npz",
    "arrival_p50": "arrival_p50.u16.npz",
    "arrival_p90": "arrival_p90.u16.npz",
    "flame_length_p50": "flame_length_p50.f16.npz",
    "burned_count_24h": "burned_count_24h.u8.npz",
    "burned_count_48h": "burned_count_48h.u8.npz",
}
MEMBERS_FILE = "members.f16.npz"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def json_bytes(obj: object) -> bytes:
    """Stable JSON (sorted keys, indented) for ledger files."""
    return orjson.dumps(obj, option=orjson.OPT_SORT_KEYS | orjson.OPT_INDENT_2 | orjson.OPT_SERIALIZE_NUMPY) + b"\n"


def npz_bytes(**arrays: np.ndarray) -> bytes:
    """A compressed ``.npz`` as bytes, identical for identical arrays (no time stamp inside)."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name in sorted(arrays):
            arr = io.BytesIO()
            a = np.asarray(arrays[name])
            a = a if a.flags.c_contiguous else np.ascontiguousarray(a)      # keeps 0-d scalars 0-d
            np.lib.format.write_array(arr, a, allow_pickle=False)
            info = zipfile.ZipInfo(f"{name}.npy", date_time=NPZ_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o644 << 16
            zf.writestr(info, arr.getvalue(), compresslevel=6)
    return buf.getvalue()


def load_npz(data: bytes) -> dict[str, np.ndarray]:
    with np.load(io.BytesIO(data), allow_pickle=False) as z:
        return {k: z[k] for k in z.files}


# ---------------------------------------------------------------------------------------------------------------
# Fire-run layers
# ---------------------------------------------------------------------------------------------------------------
def arrival_to_u16(arrival_h: np.ndarray, start_h: float) -> np.ndarray:
    """Arrival hours since ``time_origin_ms`` -> uint16 tenths of an hour after ``start_h`` (rounded up; 0 at or before
    the start; 65535 never: NaN, inf or the NEVER sentinel)."""
    a = np.asarray(arrival_h, dtype=np.float64)
    never = ~np.isfinite(a) | (a >= 0.5 * config.NEVER)
    tenths = np.ceil((np.where(never, 0.0, a) - float(start_h)) * 10.0 - 1e-3)
    out = np.clip(tenths, 0, ARRIVAL_MAX_U16).astype(np.uint16)
    out[never] = ARRIVAL_NEVER_U16
    return out


def u16_to_arrival(tenths: np.ndarray, start_h: float) -> np.ndarray:
    """The inverse of :func:`arrival_to_u16`: float32 hours since ``time_origin_ms``, ``config.NEVER`` for never."""
    t = np.asarray(tenths)
    out = (float(start_h) + t.astype(np.float64) / 10.0).astype(np.float32)
    out[t == ARRIVAL_NEVER_U16] = np.float32(config.NEVER)
    return out


def burn_count_u8(prob: np.ndarray, members: int) -> np.ndarray:
    """Burn probability (0-1) -> how many of ``members`` runs burned each cell (uint8)."""
    return np.clip(np.rint(np.nan_to_num(np.asarray(prob, dtype=np.float64)) * int(members)), 0, 255).astype(np.uint8)


def fire_layer_payloads(bdir: Path, fdoc: dict) -> dict[str, bytes]:
    """The compact layer files of a ready run whose ``forecast.json`` is ``fdoc`` (layers read from ``bdir``)."""
    layers = fdoc.get("layers") or {}
    members = int((fdoc.get("weather") or {}).get("members") or 0)
    origin = int(fdoc["time_origin_ms"])
    start = int(fdoc["start_ms"])
    start_h = (start - origin) / config.MS_PER_H
    times = {"start_ms": np.int64(start), "time_origin_ms": np.int64(origin)}
    out: dict[str, bytes] = {}
    for layer, fname in LAYER_FILES.items():
        info = layers.get(layer)
        if not isinstance(info, dict):
            continue
        a = bundle.read_array(bdir, info)
        if layer == "burn_probability":
            out[fname] = npz_bytes(count=burn_count_u8(a, members), members=np.int32(members))
        elif layer.startswith("arrival_"):
            out[fname] = npz_bytes(tenths_h=arrival_to_u16(a, start_h), **times)
        elif layer == "flame_length_p50":
            out[fname] = npz_bytes(m=np.nan_to_num(np.asarray(a, dtype=np.float32)).astype(np.float16))
        else:                                   # burned_count_24h / 48h: already uint8 member counts
            out[fname] = npz_bytes(count=np.asarray(a).astype(np.uint8), members=np.int32(members))
    return out


def members_payload(members: Sequence[MemberWeather], start_ms: int, end_ms: int) -> bytes | None:
    """The weather every member saw from ``start_ms`` to ``end_ms`` (hourly, on the 4 x 4 grid), float16."""
    if not members:
        return None
    t0 = np.asarray(members[0].t_ms, dtype=np.int64)
    t = t0[(t0 >= int(start_ms)) & (t0 <= int(end_ms))]
    if t.size == 0:
        return None
    n = len(members)
    fields = {"wind_ms": np.full((n, t.size, 16), np.nan, np.float32),
              "wind_from_deg": np.full((n, t.size, 16), np.nan, np.float32),
              "temp_c": np.full((n, t.size, 16), np.nan, np.float32),
              "rh_pct": np.full((n, t.size, 16), np.nan, np.float32)}
    for i, mw in enumerate(members):
        tm = np.asarray(mw.t_ms, dtype=np.int64)
        idx = np.searchsorted(tm, t)
        ok = (idx < tm.size) & (tm[np.minimum(idx, tm.size - 1)] == t)
        if not ok.any():
            continue
        src = idx[ok]
        for key, arr, scale in (("wind_ms", mw.wind_speed_10m_kmh, KMH_TO_MS), ("wind_from_deg", mw.upwind_dir_deg, 1.0),
                                ("temp_c", mw.temp_c, 1.0), ("rh_pct", mw.rh_pct, 1.0)):
            a = np.asarray(arr, dtype=np.float32).reshape(tm.size, -1)[src] * np.float32(scale)
            fields[key][i, ok, :a.shape[1]] = a
    return npz_bytes(t_ms=t, labels=np.array([str(m.label) for m in members]),
                     drivers=np.array([str(getattr(m, "driver", "") or "") for m in members]),
                     **{k: v.astype(np.float16) for k, v in fields.items()})
