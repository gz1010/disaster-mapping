"""spread/ensemble.py: quantile semantics, run_forecast end to end on a synthetic bundle, fallbacks, manifest."""

from __future__ import annotations

import re

import numpy as np
import pytest

import fire3d.build.weather_bundle as weather_bundle
from fire3d import bundle, config
from fire3d.contracts import ForecastManifest, contract_problems
from fire3d.spread import ensemble
from test_spread_support import ORIGIN, H, make_bundle, make_weather

NEVER = np.float32(config.NEVER)


def _fake_members(calls: list | None = None, n: int = 10, windy: tuple[int, ...] = (0,)):
    """member_weathers stand-in: ``windy`` members get a strong west wind, the others calm."""

    def fake(bundle_dir, start_ms, horizon_h, ens, members=None):
        if calls is not None:
            calls.append((start_ms, horizon_h, ens, members))
        k = members or n
        return [make_weather(t0=ORIGIN - 72 * H, hours=300, speed_kmh=40.0 if i in windy else 0.0,
                             label=f"member{i:02d}") for i in range(k)]

    return fake


def test_order_statistic_quantiles() -> None:
    assert ensemble.order_rank(10, 10) == 0 and ensemble.order_rank(10, 50) == 4 and ensemble.order_rank(10, 90) == 8
    assert ensemble.order_rank(31, 50) == 15 and ensemble.order_rank(31, 10) == 3 and ensemble.order_rank(31, 90) == 27
    assert ensemble.order_rank(1, 90) == 0 and ensemble.order_rank(51, 50) == 25
    stack = np.full((10, 2, 2), NEVER, np.float32)
    stack[3, 0, 0] = 5.0                                        # 1 of 10 members burns pixel (0, 0)
    stack[:, 1, 1] = np.arange(10, 20)                          # every member burns pixel (1, 1)
    stack[:5, 0, 1] = 7.0                                       # half the members burn pixel (0, 1)
    q = ensemble.quantile_maps(stack)
    assert q[10][0, 0] == 5.0 and q[50][0, 0] == NEVER and q[90][0, 0] == NEVER
    assert q[10][1, 1] == 10 and q[50][1, 1] == 14 and q[90][1, 1] == 18
    assert q[50][0, 1] == 7.0 and q[90][0, 1] == NEVER
    bp = ensemble.burn_probability(stack, 100.0)
    assert bp[0, 0] == pytest.approx(0.1) and bp[0, 1] == pytest.approx(0.5) and bp[1, 1] == 1.0 and bp[1, 0] == 0.0
    # P(burned by t) >= K%  <=>  arrival_pK <= t, at every pixel and time
    for t in (4.0, 5.0, 7.0, 12.0, 14.0, 19.0):
        frac = (stack <= t).mean(axis=0)
        for k, m in q.items():
            np.testing.assert_array_equal(frac >= k / 100.0 - 1e-9, m <= t)


def test_flame_area_and_ros_series() -> None:
    arr = np.full((3, 4, 4), NEVER, np.float32)
    arr[:, 0, 0] = 10.0
    arr[0, 0, 1] = 11.5
    arr[1, 0, 1] = 12.0
    flame = np.zeros((3, 4, 4), np.float32)
    flame[0, 0, 1], flame[1, 0, 1], flame[2, 0, 1] = 2.0, 4.0, 99.0     # member 2 did not burn (0, 1)
    fl = ensemble.flame_length_p50(arr, flame)
    assert fl[0, 1] == pytest.approx(3.0) and fl[3, 3] == 0.0
    a = ensemble.area_acres_series(arr[0], 10.0, 3, 30.0)
    cell = 900.0 / config.ACRE_M2
    np.testing.assert_allclose(a, [cell, cell, 2 * cell, 2 * cell])
    ros = np.zeros((4, 4), np.float32)
    ros[0, 1] = 10.0                                            # m/min
    ign = np.zeros((4, 4), bool)
    ign[0, 0] = True
    s = ensemble.ros_series_ch_h(arr[0], ros, ign, 10.0, 3)
    np.testing.assert_allclose(s, [0.0, 0.0, 10.0 * 60 / config.CHAIN_M, 0.0])
    sq = ensemble.series_quantile(np.array([[1.0, 5.0], [2.0, 6.0], [3.0, 7.0]]), 50)
    np.testing.assert_allclose(sq, [2.0, 6.0])


def test_resolve_ensemble_and_run_id() -> None:
    assert ensemble.resolve_ensemble("live", "auto") == "gfs025"
    assert ensemble.resolve_ensemble("historical", "auto") == "perturbed"
    assert ensemble.resolve_ensemble("historical", "ECMWF_IFS025") == "ecmwf_ifs025"
    with pytest.raises(ValueError):
        ensemble.resolve_ensemble("live", "hrrr")
    rid = ensemble.make_run_id(1736362800000, "perturbed", "x")
    assert re.fullmatch(r"fc-20250108T1900-perturbed-[0-9a-f]{4}", rid)
    assert ensemble.make_run_id(1736362800000, "perturbed", "y") != rid


def test_run_forecast_end_to_end(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents")
    calls: list = []
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(calls, n=10, windy=(0,)))
    start = ORIGIN + 8 * H
    fm = ensemble.run_forecast(bdir, start_ms=start, horizon_h=12, ensemble="auto", workers=1)
    assert calls == [(start, 12, "perturbed", None)]
    assert re.fullmatch(r"fc-\d{8}T\d{4}-perturbed-[0-9a-f]{4}", fm.run_id)
    doc = (bdir / "forecasts" / fm.run_id / "forecast.json").read_bytes()
    assert contract_problems(ForecastManifest, doc) == []
    assert fm.status == "ready" and fm.weather.members == 10 and fm.weather.ensemble == "perturbed"
    assert fm.start_ms == start and fm.horizon_h == 12 and fm.time_origin_ms == ORIGIN
    assert fm.model.engine == "pyretechnics" and fm.model.grid_res_m == 30.0 and fm.model.crown
    man = bundle.load_manifest(bdir)
    assert man["forecasts"][0]["run_id"] == fm.run_id and man["forecasts"][0]["status"] == "ready"
    assert man["forecasts"][0]["file"] == f"forecasts/{fm.run_id}/forecast.json"
    m = 48
    lay = {k: bundle.read_array(bdir, getattr(fm.layers, k).model_dump()) for k in
           ("arrival_p10", "arrival_p50", "arrival_p90", "burn_probability", "flame_length_p50")}
    for k, a in lay.items():
        assert a.shape == (m, m) and a.dtype == np.float32, k
    start_h = (start - ORIGIN) / H
    for k in ("arrival_p10", "arrival_p50", "arrival_p90"):
        a = lay[k]
        assert np.all(a[a < NEVER] >= start_h - 1e-4)                   # no arrival before the start
        assert np.all(a[a < NEVER] <= start_h + 12 + 1e-3)
    assert np.all(lay["arrival_p10"] <= lay["arrival_p50"]) and np.all(lay["arrival_p50"] <= lay["arrival_p90"])
    # pixels only the windy member reaches: p10 finite, p50 NEVER, burn probability 0.1
    only_one = (lay["arrival_p10"] < NEVER) & (lay["arrival_p50"] >= NEVER)
    assert only_one.sum() > 20
    np.testing.assert_allclose(lay["burn_probability"][only_one], 0.1, atol=1e-6)
    assert np.all(lay["burn_probability"][lay["arrival_p50"] < NEVER] >= 0.5)
    assert lay["flame_length_p50"][only_one].max() > 0
    obs = bundle.read_layer(bdir, "observed_arrival")
    init = obs <= start_h
    assert np.all(lay["arrival_p90"][init] == np.float32(start_h)) and np.all(lay["burn_probability"][init] == 1.0)
    s = fm.series
    assert len(s.t_ms) == 13 and s.t_ms[0] == start and s.t_ms[-1] == start + 12 * H
    assert s.area_acres_p10[0] == pytest.approx(init.sum() * 900 / config.ACRE_M2, abs=0.051)   # rounded to 0.1 ac
    assert all(np.diff(s.area_acres_p50) >= 0) and all(a <= b <= c for a, b, c in zip(s.area_acres_p10, s.area_acres_p50, s.area_acres_p90))
    # 1 windy member of 10 is above the 90th percentile (rank 9 of 10 is a calm member): p90 == p50 here
    assert s.area_acres_p90[-1] == s.area_acres_p50[-1] and s.area_acres_p50[-1] > s.area_acres_p50[0]
    assert fm.skill and [e.lead_h for e in fm.skill] == [12.0]        # 24-72 h exceed the 12 h horizon
    assert 0.0 <= fm.skill[0].sorensen <= 1.0 and fm.skill[0].observed_acres > 0
    assert any(w.startswith("timing:") for w in fm.warnings)


def test_run_forecast_process_pool_matches_serial(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="pool-test", m=32, ignition_rc=(16, 10))
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(n=3, windy=(0, 2)))
    start = ORIGIN + 6 * H
    a = ensemble.run_forecast(bdir, start_ms=start, horizon_h=4, workers=2)
    b = ensemble.run_forecast(bdir, start_ms=start, horizon_h=4, workers=1)
    assert a.run_id != b.run_id
    for k in ("arrival_p10", "arrival_p50", "burn_probability"):
        np.testing.assert_array_equal(bundle.read_array(bdir, getattr(a.layers, k).model_dump()),
                                      bundle.read_array(bdir, getattr(b.layers, k).model_dump()))
    runs = [f["run_id"] for f in bundle.load_manifest(bdir)["forecasts"]]
    assert runs[:2] == [b.run_id, a.run_id]                            # newest first


def test_downsample_fallback_when_members_are_too_slow(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="slow-test")
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(n=3, windy=(1,)))
    monkeypatch.setattr(ensemble, "MIN_MEMBER_CAP_S", 0.0)
    monkeypatch.setattr(ensemble, "CHUNK_H", 1.0)
    fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=6, workers=1, budget_s=1e-6)
    assert fm.model.grid_res_m == 60.0
    assert any("downsampled grid" in w for w in fm.warnings)
    p50 = bundle.read_array(bdir, fm.layers.arrival_p50.model_dump())
    assert p50.shape == (48, 48) and (p50 < NEVER).sum() > 0


def test_weather_json_fallback(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="fallback-test", m=32, ignition_rc=(16, 10))

    def broken(*a, **k):
        raise NotImplementedError("member_weathers is not ready")

    monkeypatch.setattr(weather_bundle, "member_weathers", broken)
    fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=6, members=4, workers=1)
    assert fm.weather.ensemble == "perturbed" and fm.weather.members == 4
    assert "fallback" in fm.weather.source
    assert any("unavailable" in w for w in fm.warnings)
    mws, kind = ensemble.members_from_weather_json(bdir, ORIGIN + 8 * H, 6, "perturbed", 3)
    assert kind == "perturbed" and [m.label for m in mws] == ["control", "perturbed-01", "perturbed-02"]
    assert mws[0].t_ms[0] <= ORIGIN + 8 * H and mws[0].t_ms[-1] >= ORIGIN + 14 * H
    assert not np.allclose(mws[1].wind_speed_10m_kmh, mws[0].wind_speed_10m_kmh)
    assert np.all((mws[1].fm1 > 0) & (mws[1].fm1 < 0.6))
    one, kind1 = ensemble.members_from_weather_json(bdir, ORIGIN + 8 * H, 6, "none")
    assert kind1 == "none" and len(one) == 1


def test_ignition_fallback_when_nothing_burned_yet(tmp_data_dir, monkeypatch) -> None:
    obs = np.full((48, 48), NEVER, np.float32)
    fuel = np.full((48, 48), 102, np.int16)
    fuel[24, 16] = 91                                                  # the ignition cell itself is urban
    bdir = make_bundle(tmp_data_dir / "incidents", iid="ign-test", observed=obs, fuel=fuel, t_ign_h=10.0)
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(n=2, windy=()))
    fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 4 * H, horizon_h=12, workers=1)
    p50 = bundle.read_array(bdir, fm.layers.arrival_p50.model_dump())
    assert p50.min() == pytest.approx(10.0)                           # ignites at the ignition time, not the start
    assert p50[24, 16] >= NEVER and (p50 < NEVER).sum() > 1
    assert any("ignited the ignition cell" in w for w in fm.warnings)
    assert any("not burnable" in w for w in fm.warnings)
    assert fm.series.area_acres_p50[0] == 0.0


def test_failed_run_is_recorded(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="err-test", m=32, ignition_rc=(16, 10))

    def bad(*a, **k):
        w = make_weather(t0=ORIGIN, hours=40)
        w.t_ms = w.t_ms * 2                                            # not hourly -> simulate raises
        return [w]

    monkeypatch.setattr(weather_bundle, "member_weathers", bad)
    with pytest.raises(ensemble.ForecastError):
        ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=6, ensemble="none", workers=1)
    entry = bundle.load_manifest(bdir)["forecasts"][0]
    assert entry["status"] == "error" and entry["ensemble"] == "none"
    doc = (bdir / entry["file"]).read_bytes()
    assert contract_problems(ForecastManifest, doc) == []
    assert bundle.read_json(bdir / entry["file"])["error"]


def test_live_defaults_and_stale_entries(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="live-test", m=32, ignition_rc=(16, 10), mode="live", data_end_h=10.0)
    bundle.update_manifest(bdir, lambda m: m.__setitem__("forecasts", [
        {"run_id": "fc-old", "status": "running", "issued_ms": 1, "start_ms": ORIGIN, "horizon_h": 72,
         "ensemble": "gfs025", "members": 31, "file": "forecasts/fc-old/forecast.json"}]))
    calls: list = []
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(calls, n=2))
    fm = ensemble.run_forecast(bdir, horizon_h=6, workers=1)
    assert calls[0][0] == ORIGIN + 10 * H and calls[0][2] == "gfs025"     # live: start = now_ms, auto = gfs025
    assert fm.start_ms == ORIGIN + 10 * H and fm.weather.ensemble == "gfs025"
    assert fm.skill is None                                               # nothing observed after "now"
    fl = bundle.load_manifest(bdir)["forecasts"]
    assert fl[0]["run_id"] == fm.run_id and fl[1] == {**fl[1], "run_id": "fc-old", "status": "error"}


def test_default_historical_start() -> None:
    man = {"mode": "historical", "time_origin_ms": ORIGIN, "ignition": {"t_ms": ORIGIN + 2 * H}}
    assert ensemble.default_start_ms(man) == ORIGIN + 26 * H
    man2 = {"mode": "historical", "time_origin_ms": ORIGIN, "summary": {"started_ms": ORIGIN + H}}
    assert ensemble.default_start_ms(man2) == ORIGIN + 25 * H
    # a historical bundle's final extent stays valid after growth ends: until containment, else end + 7 days
    assert ensemble.data_end_ms({"mode": "historical", "time_range": {"end_ms": 5, "now_ms": 5}}) == 5 + ensemble.HISTORICAL_FINAL_MS
    assert ensemble.data_end_ms({"mode": "historical", "time_range": {"end_ms": 5, "now_ms": 5},
                                 "summary": {"contained_ms": 9 * H}}) == 9 * H


# --- brief 7: drivers and anchor in forecast.json and in the run summary (PLAN-7 3.2, F3) ---------------------------
def _fake_member_list(kind: str, anchor: str, n: int = 2):
    """member_weathers stand-in returning a MemberList that names its ensemble kind and anchor."""

    def fake(bundle_dir, start_ms, horizon_h, ens, members=None):
        items = [make_weather(t0=ORIGIN - 72 * H, hours=300, speed_kmh=20.0, label=f"member{i:02d}") for i in range(n)]
        return weather_bundle.MemberList(items, source=f"test:{kind}", ensemble=kind, warnings=[], anchor=anchor)

    return fake


def test_forecast_json_records_drivers_and_anchor(tmp_data_dir, monkeypatch) -> None:
    from fire3d.weather import registry

    bdir = make_bundle(tmp_data_dir / "incidents", iid="drivers-test", m=32, ignition_rc=(16, 10), mode="live",
                       data_end_h=10.0)
    kind = registry.ensemble_ids()[-1]                       # the AI ensemble row (shadow)
    rrfs = registry.anchor_ids()[1]
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_member_list(kind, rrfs))
    fm = ensemble.run_forecast(bdir, horizon_h=6, ensemble=kind, workers=1)
    doc = bundle.read_json(bdir / "forecasts" / fm.run_id / "forecast.json")
    assert contract_problems(ForecastManifest, doc) == []
    w = doc["weather"]
    assert w["ensemble"] == kind and w["anchor"] == rrfs and w["anchor_label"] == registry.label(rrfs)
    assert [d["id"] for d in w["drivers"]] == [kind]
    d = w["drivers"][0]
    assert d["status"] == registry.get(kind).status == "shadow" and d["family"] == "ai" and d["members"] == 51
    assert d["init_ms"] is None and str(registry.get(kind).credit).split("{year}")[0] in d["credit"]
    entry = bundle.load_manifest(bdir)["forecasts"][0]
    assert entry["run_id"] == fm.run_id and entry["status"] == "ready" and entry["anchor"] == rrfs


def test_perturbed_runs_have_no_drivers_and_an_anchor(tmp_data_dir, monkeypatch) -> None:
    from fire3d.weather import registry

    bdir = make_bundle(tmp_data_dir / "incidents", iid="anchor-test", m=32, ignition_rc=(16, 10))
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(n=2))   # a plain list: no anchor given
    fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=4, ensemble="perturbed", workers=1)
    doc = bundle.read_json(bdir / "forecasts" / fm.run_id / "forecast.json")
    assert "drivers" not in doc["weather"]
    assert doc["weather"]["anchor"] in registry.anchor_order()            # never None
    assert doc["weather"]["anchor_label"] == registry.label(doc["weather"]["anchor"])
    assert bundle.load_manifest(bdir)["forecasts"][0]["anchor"] == doc["weather"]["anchor"]


def test_running_summary_has_no_anchor() -> None:
    setup = type("S", (), {"start_ms": 1, "horizon_h": 6, "ensemble": "none", "anchor": "x"})()
    assert "anchor" not in ensemble._summary_entry("fc-x", "running", 5, setup, 1)
    assert ensemble._summary_entry("fc-x", "ready", 5, setup, 1)["anchor"] == "x"
    assert "anchor" not in ensemble._summary_entry("fc-x", "error", 5, setup, 1)


# --- review R2 (brief 7): a run on stored weather still says which anchor it used (PLAN-7 6.1, risk R2) ------------
def _stored_weather_bundle(tmp_data_dir, monkeypatch, src_bundle, anchor: str, *, manifest_warning: str | None = None):
    """A copy of fixture-live whose sim/weather.npz looks like real Open-Meteo weather anchored on ``anchor``, fetched
    10 minutes before the bundle's "now" (so a live run reuses it and fetches nothing). No request may go out."""
    import shutil
    from dataclasses import replace

    import httpx

    from fire3d import http as fhttp
    from fire3d.weather import registry

    bdir = tmp_data_dir / "incidents" / f"stored-{anchor}"
    shutil.copytree(src_bundle, bdir)
    now = int(bundle.load_manifest(bdir)["time_range"]["now_ms"])
    gw = weather_bundle.load_grid_weather(bdir)
    ff = int(gw.forecast_from_ms)
    tokens = {registry.anchor_ids()[0]: "gfs_hrrr+gfs_seamless", registry.fill_id(): "gfs_hrrr+gfs_seamless"}
    source = "open-meteo:" + tokens.get(anchor, "gfs_hrrr+ncep_rrfs_conus+gfs_seamless")
    mask = gw.t_ms < (ff if anchor == registry.fill_id() else ff + 80 * H)
    weather_bundle.save_grid_weather(bdir, replace(gw, source=source, anchor=anchor, hrrr=mask, fetched_ms=now - 10 * 60_000))
    if manifest_warning:
        bundle.update_manifest(bdir, lambda m: m.__setitem__("warnings", [*m.get("warnings", []), manifest_warning]))
    monkeypatch.setattr(weather_bundle, "now_ms", lambda: now)
    monkeypatch.setattr(weather_bundle, "live_moisture_for", lambda *a, **k: (1.0, 1.2, "test moisture"))

    def no_network(request: httpx.Request) -> httpx.Response:
        raise AssertionError(f"unexpected request to {request.url.host}")

    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(no_network))
    return bdir


def test_run_on_stored_rrfs_weather_says_so(tmp_data_dir, monkeypatch, fixture_live_bundle) -> None:
    from fire3d.weather import copy as wcopy
    from fire3d.weather import registry

    rrfs = registry.anchor_ids()[1]
    bdir = _stored_weather_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, rrfs)
    fm = ensemble.run_forecast(bdir, horizon_h=6, ensemble="none", workers=1)
    assert fm.weather.anchor == rrfs and fm.weather.anchor_label == registry.label(rrfs)
    assert f"weather: {wcopy.ANCHOR_RRFS_USED}" in fm.warnings
    assert sum(any(s in w for s in wcopy.ANCHOR_WARNINGS) for w in fm.warnings) == 1       # said once, not twice
    doc = bundle.read_json(bdir / "forecasts" / fm.run_id / "forecast.json")
    assert contract_problems(ForecastManifest, doc) == [] and f"weather: {wcopy.ANCHOR_RRFS_USED}" in doc["warnings"]


def test_run_on_stored_weather_keeps_the_builds_anchor_sentence(tmp_data_dir, monkeypatch, fixture_live_bundle) -> None:
    """RRFS after an error answer at build time keeps that sentence; GFS alone says GFS; HRRR says nothing."""
    from fire3d.weather import copy as wcopy
    from fire3d.weather import registry

    rrfs, fill, hrrr = registry.anchor_ids()[1], registry.fill_id(), registry.anchor_ids()[0]
    b1 = _stored_weather_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, rrfs,
                                manifest_warning=weather_bundle.WARN_PREFIX + wcopy.ANCHOR_RRFS_AFTER_ERROR)
    fm1 = ensemble.run_forecast(b1, horizon_h=6, ensemble="none", workers=1)
    assert f"weather: {wcopy.ANCHOR_RRFS_AFTER_ERROR}" in fm1.warnings and fm1.weather.anchor == rrfs
    b2 = _stored_weather_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, fill)
    fm2 = ensemble.run_forecast(b2, horizon_h=6, ensemble="none", workers=1)
    assert fm2.weather.anchor == fill and f"weather: {wcopy.ANCHOR_GFS_ONLY}" in fm2.warnings
    b3 = _stored_weather_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, hrrr)
    fm3 = ensemble.run_forecast(b3, horizon_h=6, ensemble="none", workers=1)
    assert fm3.weather.anchor == hrrr and not any(s in w for w in fm3.warnings for s in wcopy.ANCHOR_WARNINGS)


def test_weather_json_fallback_names_an_rrfs_anchor(tmp_data_dir, monkeypatch) -> None:
    """The weather.json fallback fetches nothing either: an RRFS or GFS anchor still gets its sentence (review R2)."""
    from fire3d.weather import copy as wcopy
    from fire3d.weather import registry

    def broken(*a, **k):
        raise NotImplementedError("member_weathers is not ready")

    monkeypatch.setattr(weather_bundle, "member_weathers", broken)
    cases = [("open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless", ORIGIN, registry.anchor_ids()[1], wcopy.ANCHOR_RRFS_USED),
             ("open-meteo:gfs_seamless", ORIGIN, registry.fill_id(), wcopy.ANCHOR_GFS_ONLY),
             ("open-meteo:gfs_seamless", None, registry.fill_id(), None),           # a past window: GFS says nothing
             ("open-meteo:gfs_hrrr+gfs_seamless", ORIGIN, registry.anchor_ids()[0], None)]
    for i, (source, ff, anchor, sentence) in enumerate(cases):
        bdir = make_bundle(tmp_data_dir / "incidents", iid=f"fb-anchor-{i}", m=32, ignition_rc=(16, 10))
        wj = bundle.read_json(bdir / "weather.json")
        bundle.write_json(bdir / "weather.json", {**wj, "source": source, "forecast_from_ms": ff})
        fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=4, ensemble="none", workers=1)
        assert fm.weather.anchor == anchor, source
        said = [w for w in fm.warnings if any(s in w for s in wcopy.ANCHOR_WARNINGS)]
        assert said == ([f"weather: {sentence}"] if sentence else []), (source, ff)


# --- brief 7 count layers (PLAN-7 3.4, M4) ------------------------------------------------------------------------
def test_burned_counts_count_members_by_each_lead() -> None:
    start_h = 10.0
    arr = np.full((5, 2, 3), NEVER, dtype=np.float32)
    arr[:, 0, 0] = [5.0, 10.0, 34.0, 34.0005, 58.0]       # at or before the start, the 24 h lead (within tolerance)
    arr[:, 0, 1] = [34.2, 40.0, 57.9, 58.0, NEVER]         # just after 24 h; 48 h exactly
    arr[:, 1, 2] = [NEVER] * 4 + [11.0]
    c = ensemble.burned_counts(arr, start_h, 72)
    assert sorted(c) == ["burned_count_24h", "burned_count_48h"]
    assert all(a.dtype == np.uint8 and a.shape == (2, 3) for a in c.values())
    assert c["burned_count_24h"].tolist() == [[4, 0, 0], [0, 0, 1]]
    assert c["burned_count_48h"].tolist() == [[5, 4, 0], [0, 0, 1]]
    # only for a lead shorter than the horizon
    assert sorted(ensemble.burned_counts(arr, start_h, 48)) == ["burned_count_24h"]
    assert ensemble.burned_counts(arr, start_h, 24) == {} and ensemble.burned_counts(arr, start_h, 12) == {}
    with pytest.raises(ensemble.ForecastError):
        ensemble.burned_counts(np.full((256, 1, 1), NEVER, dtype=np.float32), start_h, 72)


def test_run_forecast_writes_count_layers_equal_to_the_members(tmp_data_dir, monkeypatch) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="count-test")
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(n=6, windy=(0, 3)))
    seen: list = []
    real = ensemble.aggregate

    def spy(results, start_h, horizon_h, res_m):
        seen.append((np.stack([r["arrival_h"] for r in results]), start_h))
        return real(results, start_h, horizon_h, res_m)

    monkeypatch.setattr(ensemble, "aggregate", spy)
    fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=26, ensemble="auto", workers=1)
    assert fm.status == "ready" and fm.layers.burned_count_48h is None          # 48 h is beyond the horizon
    info = fm.layers.burned_count_24h
    assert info is not None and info.dtype == "uint8" and info.units == "members"
    assert info.file == f"forecasts/{fm.run_id}/burned_count_24h.bin"
    got = bundle.read_array(bdir, info.model_dump())
    (arr, start_h), = seen
    expect = ((arr < NEVER * 0.999) & (arr <= start_h + 24 + ensemble.TIME_TOL_H)).sum(axis=0)
    assert got.dtype == np.uint8 and np.array_equal(got, expect) and got.max() == 6 and info.max == 6.0
    prob = bundle.read_array(bdir, fm.layers.burn_probability.model_dump())
    assert np.all(got <= np.rint(prob * 6))                                     # never more than by the horizon
    assert contract_problems(ForecastManifest, (bdir / "forecasts" / fm.run_id / "forecast.json").read_bytes()) == []


def test_short_and_older_runs_have_no_count_layers(tmp_data_dir, monkeypatch, fixture_bundle) -> None:
    bdir = make_bundle(tmp_data_dir / "incidents", iid="short-test", m=32, ignition_rc=(16, 10))
    monkeypatch.setattr(weather_bundle, "member_weathers", _fake_members(n=2))
    fm = ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=4, ensemble="auto", workers=1)
    assert fm.layers.burned_count_24h is None and fm.layers.burned_count_48h is None
    assert sorted((bdir / "forecasts" / fm.run_id).glob("burned_count_*")) == []
    # a run made before brief 7 (fixture-demo's hindcast) still loads, without the fields
    doc = (fixture_bundle / "forecasts" / "fx-001" / "forecast.json").read_bytes()
    assert b"burned_count" not in doc and contract_problems(ForecastManifest, doc) == []
    old = ForecastManifest.model_validate_json(doc)
    assert old.layers.burned_count_24h is None and old.layers.burned_count_48h is None


def test_fixture_live_has_count_layers_matching_its_quantiles(fixture_live_bundle) -> None:
    fm = ForecastManifest.model_validate_json((fixture_live_bundle / "forecasts" / "fx-001" / "forecast.json").read_bytes())
    if fm.layers.burned_count_24h is None:          # a fixture-live made before brief 7 (data/ is not in git)
        pytest.skip("fixture-live has no count layers: run `uv run python scripts/make_fixture.py`")
    n = fm.weather.members
    start_h = (fm.start_ms - fm.time_origin_ms) / H
    for lead in (24, 48):
        cnt = bundle.read_array(fixture_live_bundle, getattr(fm.layers, f"burned_count_{lead}h").model_dump())
        assert cnt.dtype == np.uint8 and int(cnt.max()) <= n
        # P(burned by t) >= K % exactly when arrival_pK <= t: the K-th order statistic is the count's threshold
        for k in (10, 50, 90):
            q = bundle.read_array(fixture_live_bundle, getattr(fm.layers, f"arrival_p{k}").model_dump())
            rank = int(np.ceil(k / 100 * n))
            assert np.array_equal(cnt >= rank, ensemble.burned_mask(q, start_h + lead)), (lead, k)
    c24 = bundle.read_array(fixture_live_bundle, fm.layers.burned_count_24h.model_dump())
    c48 = bundle.read_array(fixture_live_bundle, fm.layers.burned_count_48h.model_dump())
    assert np.all(c24 <= c48) and (c48 > c24).any()
