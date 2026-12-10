"""sources/weather.py: helpers (u/v, blending, gap filling) and OpenMeteoSource against a mock Open-Meteo server."""

from __future__ import annotations

import json
import shutil
from datetime import date, datetime, timezone
from pathlib import Path

import httpx
import numpy as np
import pytest

import fire3d.http as fhttp
from fire3d import config as f3config
from fire3d.sources import weather as W
from fire3d.timeutil import DAY_MS, HOUR_MS, floor_hour_ms, iso_to_ms

NOW = iso_to_ms("2026-10-16T12:30:00Z")
HRRR_FORECAST_H = 44                       # the mock's HRRR stops 44 h after the current hour
RRFS_FORECAST_H = 84                       # the mock's RRFS stops 84 h after the current hour
RRFS_TEMP_OFFSET = 0.5                     # the mock's RRFS temperature is truth + 0.5 °C (to tell it apart)
QUOTA_BODY = {"error": True, "reason": "Daily API request limit exceeded. Please try again tomorrow."}


# ----------------------------------------------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------------------------------------------
def test_wind_uv_conventions() -> None:
    u, v = W.wind_to_uv(10.0, 270.0)        # wind FROM the west blows toward the east
    assert u == pytest.approx(10.0) and abs(v) < 1e-9
    u, v = W.wind_to_uv(10.0, 0.0)          # from the north -> toward the south
    assert abs(u) < 1e-9 and v == pytest.approx(-10.0)
    u, v = W.wind_to_uv(10.0, 90.0)
    assert u == pytest.approx(-10.0)
    u, v = W.wind_to_uv(10.0, 45.0)         # NE (Santa Ana) wind blows toward the SW
    assert u < 0 and v < 0
    dirs = np.arange(0.0, 360.0, 7.5)
    s, d = W.uv_to_wind(*W.wind_to_uv(np.full_like(dirs, 6.0), dirs))
    assert np.allclose(s, 6.0) and np.allclose(d, dirs)
    s0, d0 = W.uv_to_wind(np.array([0.0, np.nan]), np.array([0.0, 1.0]))
    assert s0[0] == 0.0 and d0[0] == 0.0 and np.isnan(d0[1])


def test_dewpoint_rh_roundtrip() -> None:
    t = np.array([-5.0, 10.0, 25.0, 38.0])
    rh = np.array([90.0, 55.0, 20.0, 6.0])
    assert np.allclose(W.rh_from_dewpoint(t, W.dewpoint_from_rh(t, rh)), rh, atol=1e-6)
    assert W.rh_from_dewpoint(20.0, 20.0) == pytest.approx(100.0)


def test_hourly_axis_and_date_chunks() -> None:
    t = W.hourly_axis(iso_to_ms("2025-01-07T03:20:00Z"), iso_to_ms("2025-01-07T06:01:00Z"))
    assert t[0] == iso_to_ms("2025-01-07T03:00:00Z") and t[-1] == iso_to_ms("2025-01-07T07:00:00Z") and len(t) == 5
    with pytest.raises(ValueError):
        W.hourly_axis(10 * HOUR_MS, 5 * HOUR_MS)
    ch = W.date_chunks(iso_to_ms("2025-01-01T05:00:00Z"), iso_to_ms("2025-02-15T00:00:00Z"))
    assert ch == [("2025-01-01", "2025-01-31"), ("2025-02-01", "2025-02-15")]
    assert W.date_chunks(iso_to_ms("2025-01-01"), iso_to_ms("2025-01-01T23:00:00Z")) == [("2025-01-01", "2025-01-01")]


def test_blend_offsets_interpolates_and_decays() -> None:
    T = 30
    diff = np.full(T, 4.0)
    have = np.zeros(T, dtype=bool)
    have[5:10] = True
    have[14:16] = True
    diff[14:16] = 2.0
    off = W.blend_offsets(diff, have, blend_h=6.0)
    assert np.allclose(off[5:10], 4.0) and np.allclose(off[14:16], 2.0)
    assert np.allclose(off[10:14], [3.6, 3.2, 2.8, 2.4])            # linear across the interior gap
    assert np.allclose(off[16:23], [2.0 * (1 - k / 6) for k in range(1, 7)] + [0.0])
    assert np.allclose(off[22:], 0.0)
    assert np.allclose(off[:5], [4.0 * (1 - k / 6) for k in (5, 4, 3, 2, 1)])
    assert np.max(np.abs(np.diff(off))) <= 4.0 / 6 + 1e-12            # never a step
    grid = W.blend_offsets(np.ones((T, 4, 4)), have, 6.0)
    assert grid.shape == (T, 4, 4) and np.allclose(grid[7], 1.0)
    assert np.all(W.blend_offsets(diff, np.zeros(T, dtype=bool)) == 0.0)


def test_merge_fields_blends_fill_without_steps() -> None:
    T, P = 24, 2
    t = np.arange(T, dtype=float)
    primary = {k: np.full((T, P), np.nan) for k in W.FIELDS}
    fill = {
        "temp_c": np.tile(20 + 0.1 * t[:, None], (1, P)), "rh_pct": np.full((T, P), 30.0), "dewpoint_c": np.full((T, P), 2.0),
        "wind_speed_ms": np.full((T, P), 5.0), "wind_dir_deg": np.full((T, P), 90.0), "wind_gust_ms": np.full((T, P), 8.0),
        "precip_mm": np.zeros((T, P)),
    }
    for k in W.FIELDS:
        primary[k][:10] = fill[k][:10]
    primary["temp_c"][:10] += 2.0              # primary runs 2 °C warmer than the fill
    primary["wind_dir_deg"][:10] = 100.0
    out = W.merge_fields(primary, fill, blend_h=6.0)
    assert np.allclose(out["temp_c"][:10], primary["temp_c"][:10])
    expect = fill["temp_c"][10:, 0] + 2.0 * np.clip(1 - (t[10:] - 9) / 6, 0, 1)
    assert np.allclose(out["temp_c"][10:, 0], expect)
    assert np.allclose(out["temp_c"][16:], fill["temp_c"][16:])
    assert np.all(np.isfinite(out["wind_dir_deg"])) and 90.0 <= out["wind_dir_deg"][12, 0] <= 100.0
    assert np.allclose(out["wind_dir_deg"][16:], 90.0)


def test_finalize_fields_fills_gaps_and_derives() -> None:
    T, P = 12, 3
    f = {
        "temp_c": np.tile(np.linspace(10, 21, T)[:, None], (1, P)), "rh_pct": np.full((T, P), 40.0),
        "dewpoint_c": np.full((T, P), np.nan), "wind_speed_ms": np.full((T, P), 4.0), "wind_dir_deg": np.full((T, P), 350.0),
        "wind_gust_ms": np.full((T, P), np.nan), "precip_mm": np.full((T, P), np.nan),
    }
    f["wind_dir_deg"][:, 1] = 10.0
    f["temp_c"][4:7, 0] = np.nan
    f["rh_pct"][:, 2] = np.nan                 # a point without RH at all
    warn: list[str] = []
    out = W.finalize_fields(f, warn)
    assert np.allclose(out["temp_c"][:, 0], np.linspace(10, 21, T))
    assert np.allclose(out["rh_pct"][:, 2], 40.0)
    assert np.allclose(out["dewpoint_c"], W.dewpoint_from_rh(out["temp_c"], out["rh_pct"]))
    assert np.allclose(out["wind_gust_ms"], 6.0) and np.all(out["precip_mm"] == 0.0)
    assert any("interpolated" in w for w in warn) and any("no rh_pct" in w for w in warn) and any("gusts" in w for w in warn)
    for k in W.FIELDS:
        assert np.all(np.isfinite(out[k])), k
    bad = {**f, "temp_c": np.full((T, P), np.nan)}
    with pytest.raises(W.WeatherError):
        W.finalize_fields(bad, [])


# ----------------------------------------------------------------------------------------------------------------
# Mock Open-Meteo
# ----------------------------------------------------------------------------------------------------------------
def truth(var: str, lat: float, lon: float, ts: np.ndarray) -> np.ndarray:
    """Synthetic 'true' hourly weather (smooth in time, distinct per location)."""
    h = ts / 3600.0
    day = np.sin(2 * np.pi * (h % 24 - 9) / 24)
    if var == "temperature_2m":
        return 12.0 + 40.0 * (lat - 34.0) + 6.0 * day
    if var == "relative_humidity_2m":
        return np.clip(45.0 - 20.0 * day + 10.0 * (lon + 118.0), 3.0, 100.0)
    if var == "dew_point_2m":
        return W.dewpoint_from_rh(truth("temperature_2m", lat, lon, ts), truth("relative_humidity_2m", lat, lon, ts))
    if var == "wind_speed_10m":
        return 4.0 + 2.0 * np.cos(2 * np.pi * h / 72.0) + 10.0 * (lat - 34.0)
    if var == "wind_direction_10m":
        return np.full_like(h, (40.0 + 200.0 * (lon + 118.0)) % 360.0)
    if var == "wind_gusts_10m":
        return 1.6 * truth("wind_speed_10m", lat, lon, ts)
    if var == "precipitation":
        return np.where((h % 240) < 2, 0.5, 0.0)
    raise KeyError(var)


class FakeOpenMeteo:
    """httpx handler answering forecast / historical-forecast / archive / ensemble requests with :func:`truth`."""

    def __init__(self, fail: frozenset[str] = frozenset(), hrrr_hole: tuple[int, int] | None = None, gfs_bias_everywhere: bool = False,
                 *, hrrr_forecast_h: int = HRRR_FORECAST_H, rrfs_empty: bool = False,
                 reject_models: frozenset[str] = frozenset(), quota: frozenset[str] = frozenset(),
                 quota_models: frozenset[str] = frozenset()):
        self.fail = set(fail)
        self.hrrr_hole = hrrr_hole              # (start_ms, end_ms) with HRRR null at point 0 (historical)
        self.gfs_bias_everywhere = gfs_bias_everywhere   # seamless = pure GFS (+1 °C) even where HRRR exists
        self.hrrr_forecast_h = hrrr_forecast_h  # HRRR null from this many hours after the current hour (1: empty)
        self.rrfs_empty = rrfs_empty            # RRFS answers with nulls only
        self.reject_models = set(reject_models)  # a request naming one of these models gets a 400 error body
        self.quota = set(quota)                 # request kinds answered with a daily-limit 429
        self.quota_models = set(quota_models)   # requests naming one of these models get a daily-limit 429
        self.calls: list[tuple[str, dict]] = []

    def models_of(self, i: int) -> str:
        return self.calls[i][1].get("models", "")

    def __call__(self, request: httpx.Request) -> httpx.Response:
        host = request.url.host
        kind = {"api.open-meteo.com": "forecast", "historical-forecast-api.open-meteo.com": "historical",
                "archive-api.open-meteo.com": "archive", "ensemble-api.open-meteo.com": "ensemble"}[host]
        q = dict(request.url.params)
        self.calls.append((kind, q))
        if kind in self.quota or self.quota_models & set(q.get("models", "").split(",")):
            return httpx.Response(429, json=QUOTA_BODY)
        if kind in self.fail:
            return httpx.Response(400, json={"error": True, "reason": "test failure"})
        bad = sorted(self.reject_models & set(q.get("models", "").split(",")))
        if bad:   # Open-Meteo names the model it cannot serve in an error body
            return httpx.Response(400, json={"error": True, "reason": f"Invalid model '{bad[0]}'"})
        lats = [float(v) for v in q["latitude"].split(",")]
        lons = [float(v) for v in q["longitude"].split(",")]
        d0, d1 = date.fromisoformat(q["start_date"]), date.fromisoformat(q["end_date"])
        t0 = int(datetime(d0.year, d0.month, d0.day, tzinfo=timezone.utc).timestamp())
        n = ((d1 - d0).days + 1) * 24
        ts = t0 + 3600 * np.arange(n)
        variables = q["hourly"].split(",")
        models = q.get("models", "").split(",") if q.get("models") else []
        locs = []
        for p, (la, lo) in enumerate(zip(lats, lons)):
            hourly: dict = {"time": [int(x) for x in ts]}
            for var in variables:
                base = truth(var, la, lo, ts.astype(float))
                if kind == "ensemble":
                    size = {"gfs025": 31, "ecmwf_ifs025": 51, "ecmwf_aifs025": 51}[models[0]]
                    for k in range(size):
                        key = var if k == 0 else f"{var}_member{k:02d}"
                        val = base + (0.1 * k if var == "temperature_2m" else 0.0)
                        hourly[key] = [float(x) for x in val]
                elif kind == "archive":
                    hourly[var] = [float(x) + (0.5 if var == "temperature_2m" else 0.0) for x in base]
                else:
                    hrrr = base.astype(object)
                    if kind == "forecast":
                        hrrr[ts * 1000 >= floor_hour_ms(NOW) + self.hrrr_forecast_h * HOUR_MS] = None
                    if self.hrrr_hole and p == 0:
                        hrrr[(ts * 1000 >= self.hrrr_hole[0]) & (ts * 1000 < self.hrrr_hole[1])] = None
                    bias = 1.0 if var == "temperature_2m" else 0.0
                    # like Open-Meteo, gfs_seamless equals gfs_hrrr wherever HRRR exists (unless gfs_bias_everywhere)
                    seamless = base + bias if self.gfs_bias_everywhere else np.where(hrrr == None, base + bias, base)  # noqa: E711
                    rrfs = (base + (RRFS_TEMP_OFFSET if var == "temperature_2m" else 0.0)).astype(object)
                    rrfs[ts * 1000 >= floor_hour_ms(NOW) + RRFS_FORECAST_H * HOUR_MS] = None
                    if self.rrfs_empty:
                        rrfs[:] = None
                    series = {"gfs_hrrr": hrrr, "gfs_seamless": seamless.astype(object), "ncep_rrfs_conus": rrfs}
                    for model in models:
                        # several models: keys suffixed with the model; one model: bare keys (as Open-Meteo answers)
                        key = f"{var}_{model}" if len(models) > 1 else var
                        hourly[key] = [None if x is None else float(x) for x in series[model]]
            locs.append({"latitude": la, "longitude": lo, "hourly": hourly})
        return httpx.Response(200, json=locs if len(locs) > 1 else locs[0])


@pytest.fixture
def fake_om(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> FakeOpenMeteo:
    fake = FakeOpenMeteo()
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    return fake


POINTS = [(34.10 + 0.02 * j, -118.20 + 0.03 * i) for j in range(4) for i in range(4)]


def expected(var: str, t_ms: np.ndarray) -> np.ndarray:
    return np.stack([truth(var, la, lo, t_ms / 1000.0) for la, lo in POINTS], axis=1)


def test_deterministic_live_window(fake_om: FakeOpenMeteo) -> None:
    src = W.OpenMeteoSource()
    a, b = NOW - 10 * DAY_MS, NOW + 96 * HOUR_MS
    r = src.deterministic(POINTS, a, b)
    t = r["t_ms"]
    assert t[0] == floor_hour_ms(a) and t[-1] == W.ceil_hour_ms(b) and np.all(np.diff(t) == HOUR_MS)
    assert len(fake_om.calls) == 1                          # one multi-location request for all 16 points
    kind, q = fake_om.calls[0]
    assert kind == "forecast" and len(q["latitude"].split(",")) == 16 and q["models"] == "gfs_hrrr,gfs_seamless"
    assert q["timeformat"] == "unixtime" and q["wind_speed_unit"] == "ms"
    hrrr_end = floor_hour_ms(NOW) + HRRR_FORECAST_H * HOUR_MS
    assert np.array_equal(r["hrrr"], t < hrrr_end)
    assert r["source"] == "open-meteo:gfs_hrrr+gfs_seamless" and r["anchor"] == "hrrr"
    assert r["forecast_from_ms"] == floor_hour_ms(NOW) + HOUR_MS
    for f, var in (("rh_pct", "relative_humidity_2m"), ("wind_speed_ms", "wind_speed_10m"), ("wind_dir_deg", "wind_direction_10m")):
        assert np.allclose(r[f], expected(var, t), atol=1e-6), f
    temp = expected("temperature_2m", t)
    assert np.allclose(r["temp_c"][t < hrrr_end], temp[t < hrrr_end])
    assert np.allclose(r["temp_c"][t >= hrrr_end], temp[t >= hrrr_end] + 1.0)   # GFS fill (seamless) after HRRR
    for f in W.FIELDS:
        assert r[f].shape == (len(t), 16) and np.all(np.isfinite(r[f])), f
    assert not r["warnings"]


def test_deterministic_historical_chunks_and_hrrr_gap(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> None:
    hole = (iso_to_ms("2025-01-20T00:00:00Z"), iso_to_ms("2025-01-20T05:00:00Z"))
    fake = FakeOpenMeteo(hrrr_hole=hole, gfs_bias_everywhere=True)
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    a, b = iso_to_ms("2025-01-01T03:00:00Z"), iso_to_ms("2025-02-15T00:00:00Z")
    r = W.OpenMeteoSource().deterministic(POINTS, a, b)
    assert [c[0] for c in fake.calls] == ["historical", "historical"]
    assert [(c[1]["start_date"], c[1]["end_date"]) for c in fake.calls] == [("2025-01-01", "2025-01-31"), ("2025-02-01", "2025-02-15")]
    assert r["source"] == "open-meteo:historical-forecast:gfs_hrrr+gfs_seamless"
    assert r["forecast_from_ms"] is None
    t = r["t_ms"]
    in_hole = (t >= hole[0]) & (t < hole[1])
    assert np.array_equal(r["hrrr"], ~in_hole)
    assert np.allclose(r["temp_c"][~in_hole], expected("temperature_2m", t)[~in_hole])
    # the gap at point 0 is filled from GFS shifted by the HRRR-GFS offset around it, i.e. continuous
    assert np.allclose(r["temp_c"][in_hole, 0], expected("temperature_2m", t)[in_hole, 0], atol=1e-6)
    assert any("filled with GFS" in w for w in r["warnings"])
    # the cache makes a repeat free
    W.OpenMeteoSource().deterministic(POINTS, a, b)
    assert len(fake.calls) == 2


def test_deterministic_falls_back_to_era5(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeOpenMeteo(fail=frozenset({"historical"}))
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    a, b = iso_to_ms("2025-01-05T00:00:00Z"), iso_to_ms("2025-01-12T00:00:00Z")
    r = W.OpenMeteoSource().deterministic(POINTS, a, b)
    # a 4xx answer to the combined request is asked once more for GFS alone (brief 7, F11), then ERA5
    assert [c[0] for c in fake.calls] == ["historical", "historical", "archive"]
    assert fake.models_of(0) == "gfs_hrrr,gfs_seamless" and fake.models_of(1) == "gfs_seamless"
    assert r["source"] == "open-meteo:archive:era5" and r["era5"] is True and r["anchor"] == "gfs_seamless"
    assert not r["hrrr"].any()
    assert np.allclose(r["temp_c"], expected("temperature_2m", r["t_ms"]) + 0.5)
    assert any("failed" in w for w in r["warnings"]) and any("ERA5" in w for w in r["warnings"])


def test_deterministic_raises_when_everything_fails(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeOpenMeteo(fail=frozenset({"historical", "archive", "forecast"}))
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    with pytest.raises(W.WeatherError):
        W.OpenMeteoSource().deterministic(POINTS, iso_to_ms("2025-01-05"), iso_to_ms("2025-01-06"))


def test_deterministic_spanning_both_apis(fake_om: FakeOpenMeteo) -> None:
    a, b = NOW - 30 * DAY_MS, NOW + 24 * HOUR_MS
    r = W.OpenMeteoSource().deterministic(POINTS, a, b)
    kinds = [c[0] for c in fake_om.calls]
    assert kinds == ["historical", "forecast"]
    assert r["source"].startswith("open-meteo:historical-forecast+forecast:")
    assert np.all(np.diff(r["t_ms"]) == HOUR_MS) and np.all(np.isfinite(r["temp_c"]))


def test_ensemble_members(fake_om: FakeOpenMeteo) -> None:
    src = W.OpenMeteoSource()
    a, b = NOW - 72 * HOUR_MS, NOW + 72 * HOUR_MS
    for model, size in (("gfs025", 31), ("ecmwf_ifs025", 51)):
        e = src.ensemble(POINTS, a, b, model)
        assert e is not None
        T = len(e["t_ms"])
        assert e["members"][0] == "control" and e["members"][7] == "member07" and len(e["members"]) == size
        assert e["temp_c"].shape == (size, T, 16) and e["wind_dir_deg"].shape == (size, T, 16)
        assert np.allclose(e["temp_c"][7], expected("temperature_2m", e["t_ms"]) + 0.7)
        assert e["source"] == f"open-meteo:ensemble:{model}"
    assert all(c[1]["models"] in ("gfs025", "ecmwf_ifs025") for c in fake_om.calls)
    with pytest.raises(ValueError):
        src.ensemble(POINTS, a, b, "gefs05")


def test_ensemble_out_of_range_returns_none_without_request(fake_om: FakeOpenMeteo) -> None:
    src = W.OpenMeteoSource()
    assert src.ensemble(POINTS, iso_to_ms("2025-01-07"), iso_to_ms("2025-01-10"), "gfs025") is None
    assert src.last_error is not None and "days" in src.last_error
    assert fake_om.calls == []


def test_ensemble_failure_returns_none(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeOpenMeteo(fail=frozenset({"ensemble"}))
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    src = W.OpenMeteoSource()
    assert src.ensemble(POINTS, NOW - DAY_MS, NOW + DAY_MS, "gfs025") is None
    assert "test failure" in (src.last_error or "")      # the reason itself; member_weathers names the model


def test_protocol_and_points_validation() -> None:
    src = W.OpenMeteoSource()
    assert isinstance(src, W.WeatherSource)
    with pytest.raises(ValueError):
        src.deterministic([], NOW, NOW + HOUR_MS)
    with pytest.raises(ValueError):
        src.deterministic([(95.0, 0.0)], NOW, NOW + HOUR_MS)
    assert W.CHUNK_DAYS <= 31


# ----------------------------------------------------------------------------------------------------------------
# Brief 7: the anchor fallback HRRR -> RRFS -> GFS (PLAN-7 3.2, F11); request counts are asserted
# ----------------------------------------------------------------------------------------------------------------
from fire3d.weather import copy as wcopy  # noqa: E402

LIVE_A, LIVE_B = NOW - 2 * DAY_MS, NOW + 96 * HOUR_MS          # a live window inside the forecast host's past days
ANCHOR_TEXTS = set(wcopy.ANCHOR_WARNINGS)


def _run(fake: FakeOpenMeteo, monkeypatch: pytest.MonkeyPatch, a: int = LIVE_A, b: int = LIVE_B) -> dict:
    """One deterministic() call against ``fake`` with an empty HTTP cache (so every request reaches the fake)."""
    shutil.rmtree(Path(f3config.CACHE_DIR) / "http", ignore_errors=True)
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    W.clear_host_blocks()
    try:
        return W.OpenMeteoSource().deterministic(POINTS, a, b)
    finally:
        W.clear_host_blocks()


def _rrfs_calls(fake: FakeOpenMeteo) -> list[dict]:
    return [q for _, q in fake.calls if q.get("models") == "ncep_rrfs_conus"]


def test_anchor_hrrr_present_asks_once(tmp_data_dir, monkeypatch) -> None:
    fake = FakeOpenMeteo()
    r = _run(fake, monkeypatch)
    assert len(fake.calls) == 1 and fake.models_of(0) == "gfs_hrrr,gfs_seamless" and not _rrfs_calls(fake)
    assert r["anchor"] == "hrrr" and r["source"] == "open-meteo:gfs_hrrr+gfs_seamless"
    assert not ANCHOR_TEXTS & set(r["warnings"])


def test_anchor_rrfs_when_hrrr_is_empty(tmp_data_dir, monkeypatch) -> None:
    fake = FakeOpenMeteo(hrrr_forecast_h=1)                     # HRRR: past hours only, no forecast hour
    r = _run(fake, monkeypatch)
    ff = floor_hour_ms(NOW) + HOUR_MS
    assert r["forecast_from_ms"] == ff
    assert len(fake.calls) == 2 and fake.models_of(0) == "gfs_hrrr,gfs_seamless"
    rq = _rrfs_calls(fake)
    assert len(rq) == 1 and rq[0]["start_date"] == W.ms_to_iso(ff)[:10]      # the forecast part only
    assert fake.calls[1][0] == "forecast"
    assert r["anchor"] == "rrfs_conus" and r["source"] == "open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless"
    assert wcopy.ANCHOR_RRFS_USED in r["warnings"] and wcopy.ANCHOR_GFS_ONLY not in r["warnings"]
    t = r["t_ms"]
    temp = expected("temperature_2m", t)
    past = t < ff
    rrfs_h = (t >= ff) & (t < floor_hour_ms(NOW) + RRFS_FORECAST_H * HOUR_MS)
    late = t >= floor_hour_ms(NOW) + (RRFS_FORECAST_H + 6) * HOUR_MS
    assert np.allclose(r["temp_c"][past], temp[past])                         # HRRR keeps its hours
    assert np.allclose(r["temp_c"][rrfs_h], temp[rrfs_h] + RRFS_TEMP_OFFSET)  # RRFS fills the anchor slot
    assert np.allclose(r["temp_c"][late], temp[late] + 1.0)                   # GFS after RRFS's 84 h (blended)
    assert np.array_equal(r["hrrr"], t < floor_hour_ms(NOW) + RRFS_FORECAST_H * HOUR_MS)   # "the anchor had data"


def test_anchor_error_answer_retries_gfs_then_rrfs(tmp_data_dir, monkeypatch) -> None:
    fake = FakeOpenMeteo(reject_models=frozenset({"gfs_hrrr"}))         # a 400 error body naming the model
    r = _run(fake, monkeypatch)
    assert [fake.models_of(i) for i in range(len(fake.calls))] == ["gfs_hrrr,gfs_seamless", "gfs_seamless", "ncep_rrfs_conus"]
    assert r["anchor"] == "rrfs_conus" and r["source"] == "open-meteo:ncep_rrfs_conus+gfs_seamless"
    assert wcopy.ANCHOR_RRFS_AFTER_ERROR in r["warnings"] and wcopy.ANCHOR_RRFS_USED not in r["warnings"]
    assert any("Invalid model 'gfs_hrrr'" in w for w in r["warnings"])
    t = r["t_ms"]
    rrfs_h = (t >= floor_hour_ms(NOW) - 12 * HOUR_MS) & (t < floor_hour_ms(NOW) + RRFS_FORECAST_H * HOUR_MS)
    assert np.allclose(r["temp_c"][rrfs_h], expected("temperature_2m", t)[rrfs_h] + RRFS_TEMP_OFFSET)
    early = t < floor_hour_ms(NOW) - 30 * HOUR_MS                        # before the RRFS request's first day
    # the GFS-alone retry keeps these hours (the mock's seamless series, like Open-Meteo's, is HRRR where it exists)
    assert np.allclose(r["temp_c"][early], expected("temperature_2m", t)[early])
    assert np.all(np.isfinite(r["temp_c"]))


def test_anchor_gfs_only_when_both_are_empty(tmp_data_dir, monkeypatch) -> None:
    fake = FakeOpenMeteo(hrrr_forecast_h=1, rrfs_empty=True)
    r = _run(fake, monkeypatch)
    assert len(fake.calls) == 2 and len(_rrfs_calls(fake)) == 1
    assert r["anchor"] == "gfs_seamless" and r["source"] == "open-meteo:gfs_hrrr+gfs_seamless"
    assert wcopy.ANCHOR_GFS_ONLY in r["warnings"] and not {wcopy.ANCHOR_RRFS_USED, wcopy.ANCHOR_RRFS_AFTER_ERROR} & set(r["warnings"])
    t = r["t_ms"]
    late = t >= floor_hour_ms(NOW) + 7 * HOUR_MS
    assert np.allclose(r["temp_c"][late], expected("temperature_2m", t)[late] + 1.0)
    assert not r["hrrr"][t > floor_hour_ms(NOW)].any()
    # the error answer with an empty RRFS: three requests, GFS alone
    fake2 = FakeOpenMeteo(reject_models=frozenset({"gfs_hrrr"}), rrfs_empty=True)
    r2 = _run(fake2, monkeypatch)
    assert len(fake2.calls) == 3 and r2["anchor"] == "gfs_seamless" and r2["source"] == "open-meteo:gfs_seamless"
    assert wcopy.ANCHOR_GFS_ONLY in r2["warnings"] and not r2["hrrr"].any()


def test_past_windows_never_ask_for_rrfs(tmp_data_dir, monkeypatch) -> None:
    # a past window on the forecast host (within its past days), HRRR present
    fake = FakeOpenMeteo(hrrr_forecast_h=1)
    r = _run(fake, monkeypatch, NOW - 5 * DAY_MS, NOW - 2 * DAY_MS)
    assert len(fake.calls) == 1 and not _rrfs_calls(fake)
    assert r["forecast_from_ms"] is None and r["anchor"] == "hrrr" and not ANCHOR_TEXTS & set(r["warnings"])
    # an archived window whose combined request is refused: GFS alone, never RRFS; anchor is the fill
    fake2 = FakeOpenMeteo(reject_models=frozenset({"gfs_hrrr"}))
    a, b = iso_to_ms("2025-01-05T00:00:00Z"), iso_to_ms("2025-01-12T00:00:00Z")
    r2 = _run(fake2, monkeypatch, a, b)
    assert [c[0] for c in fake2.calls] == ["historical", "historical"] and not _rrfs_calls(fake2)
    assert fake2.models_of(1) == "gfs_seamless"
    assert r2["anchor"] == "gfs_seamless" and r2["source"] == "open-meteo:historical-forecast:gfs_seamless"
    assert any("filled with GFS" in w for w in r2["warnings"]) and not ANCHOR_TEXTS & set(r2["warnings"])
    assert np.allclose(r2["temp_c"], expected("temperature_2m", r2["t_ms"]))     # the mock's seamless series
    # an archived window with HRRR: anchor HRRR, one request
    fake3 = FakeOpenMeteo()
    assert _run(fake3, monkeypatch, a, b)["anchor"] == "hrrr" and len(fake3.calls) == 1


def test_quota_refusals_are_never_retried(tmp_data_dir, monkeypatch) -> None:
    fake = FakeOpenMeteo(quota=frozenset({"forecast"}))
    with pytest.raises(W.WeatherQuotaExceeded):
        _run(fake, monkeypatch)
    assert len(fake.calls) == 1                                       # no GFS-alone retry, no RRFS
    # HRRR empty and the RRFS request refused: a refusal too, after exactly two requests
    fake2 = FakeOpenMeteo(hrrr_forecast_h=1, quota_models=frozenset({"ncep_rrfs_conus"}))
    with pytest.raises(W.WeatherQuotaExceeded):
        _run(fake2, monkeypatch)
    assert len(fake2.calls) == 2 and len(_rrfs_calls(fake2)) == 1


@pytest.mark.parametrize("status, reason", [
    (429, "Too many concurrent requests"),      # a 429 that is not one of Open-Meteo's quota answers
    (403, "Forbidden"),                         # a proxy's refusal, say
    (404, "Not Found"),
])
def test_only_a_400_is_an_error_answer(tmp_data_dir, monkeypatch, no_backoff, status: int, reason: str) -> None:
    """Review R1 (brief 7): only an HTTP 400 error body takes the error-answer path (PLAN-7 7.1, F11). Any other 4xx,
    a non-quota 429 above all, keeps the old behaviour: fire3d.http's own retries of a 429, then the chunk is skipped
    with a warning. There is no GFS-alone retry and no RRFS request, so a rate-limited address is not asked 3 times."""
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(dict(request.url.params).get("models", ""))
        return httpx.Response(status, json={"error": True, "reason": reason})

    shutil.rmtree(Path(f3config.CACHE_DIR) / "http", ignore_errors=True)
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(handler))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    monkeypatch.setattr(fhttp.time, "sleep", lambda s: None)
    W.clear_host_blocks()
    try:
        with pytest.raises(W.WeatherError) as ei:
            W.OpenMeteoSource().deterministic(POINTS, LIVE_A, LIVE_B)
    finally:
        W.clear_host_blocks()
    assert not isinstance(ei.value, W.WeatherQuotaExceeded)
    assert calls and set(calls) == {"gfs_hrrr,gfs_seamless"}          # one request chain: no GFS alone, no RRFS
    assert len(calls) == (fhttp.DEFAULT_RETRIES + 1 if status == 429 else 1)   # http's own backoff retries a 429 only
    assert not ANCHOR_TEXTS & {str(ei.value)}


def test_server_errors_are_not_an_empty_hrrr(tmp_data_dir, monkeypatch, no_backoff) -> None:
    """A 5xx keeps today's behaviour (chunk skipped after http's retries); it does not trigger the RRFS request."""
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(dict(request.url.params).get("models", ""))
        return httpx.Response(503, text="down")

    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(handler))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    monkeypatch.setattr(fhttp.time, "sleep", lambda s: None)
    with pytest.raises(W.WeatherError):
        W.OpenMeteoSource().deterministic(POINTS, LIVE_A, LIVE_B)
    assert calls and set(calls) == {"gfs_hrrr,gfs_seamless"}           # retried by fire3d.http, never RRFS


# --- the recorded answer of 2026-12-10 (docs/redesign/audit-7/samples; HRRR 85 h, RRFS 115 h, GFS 120 h) ----------
SAMPLE = Path(__file__).parent / "data" / "weather7" / "open-meteo-hrrr-rrfs-2026-12-10.json"
SAMPLE_NOW = iso_to_ms("2026-12-10T16:08:00Z")       # when it was asked: HRRR reached 45 h ahead, RRFS 75 h


class RecordedOpenMeteo:
    """Serves the recorded one-point answer: the combined request gets HRRR + GFS (HRRR's forecast hours blanked
    with ``hrrr_empty``), a single-model request gets that model's columns with bare keys."""

    def __init__(self, hrrr_empty: bool = False):
        self.doc = json.loads(SAMPLE.read_text())
        self.hrrr_empty = hrrr_empty
        self.calls: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        q = dict(request.url.params)
        models = q["models"].split(",")
        self.calls.append(q["models"])
        h = self.doc["hourly"]
        out: dict = {"time": h["time"]}
        cut = floor_hour_ms(SAMPLE_NOW) + HOUR_MS
        for var in q["hourly"].split(","):
            for m in models:
                vals = list(h[f"{var}_{m}"])
                if m == "gfs_hrrr" and self.hrrr_empty:
                    vals = [None if t * 1000 >= cut else v for t, v in zip(h["time"], vals)]
                out[var if len(models) == 1 else f"{var}_{m}"] = vals
        return httpx.Response(200, json={k: v for k, v in self.doc.items() if k != "hourly"} | {"hourly": out})


def _sample_run(monkeypatch, fake: RecordedOpenMeteo) -> dict:
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: SAMPLE_NOW)
    point = [(fake.doc["latitude"], fake.doc["longitude"])]
    return W.OpenMeteoSource().deterministic(point, SAMPLE_NOW - 36 * HOUR_MS, SAMPLE_NOW + 72 * HOUR_MS)


def _sample_series(doc: dict, model: str, t: np.ndarray) -> np.ndarray:
    h = doc["hourly"]
    by_t = {int(tt) * 1000: v for tt, v in zip(h["time"], h[f"temperature_2m_{model}"])}
    return np.array([np.nan if by_t.get(int(x)) is None else by_t[int(x)] for x in t], dtype=float)


def test_recorded_answer_keeps_hrrr(tmp_data_dir, monkeypatch) -> None:
    fake = RecordedOpenMeteo()
    r = _sample_run(monkeypatch, fake)
    assert fake.calls == ["gfs_hrrr,gfs_seamless"] and r["anchor"] == "hrrr"
    t = r["t_ms"]
    hrrr = _sample_series(fake.doc, "gfs_hrrr", t)
    have = np.isfinite(hrrr)
    assert have.sum() > 60 and np.allclose(r["temp_c"][have, 0], hrrr[have])
    assert np.array_equal(r["hrrr"], have)


def test_recorded_answer_with_hrrr_blanked_uses_rrfs(tmp_data_dir, monkeypatch) -> None:
    fake = RecordedOpenMeteo(hrrr_empty=True)
    r = _sample_run(monkeypatch, fake)
    assert fake.calls == ["gfs_hrrr,gfs_seamless", "ncep_rrfs_conus"]
    assert r["anchor"] == "rrfs_conus" and wcopy.ANCHOR_RRFS_USED in r["warnings"]
    t = r["t_ms"]
    rrfs = _sample_series(fake.doc, "ncep_rrfs_conus", t)
    fut = t >= r["forecast_from_ms"]
    assert np.all(np.isfinite(rrfs[fut]))                        # RRFS reaches the whole 72 h window here
    assert np.allclose(r["temp_c"][fut, 0], rrfs[fut]) and r["hrrr"][fut].all()
    past = ~fut
    assert np.allclose(r["temp_c"][past, 0], _sample_series(fake.doc, "gfs_hrrr", t)[past])
