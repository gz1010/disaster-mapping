"""Brief 7 forecast ledger, M1 (PLAN-7 3.5 and 4.6): the store and the fire-run hook.

A ready run is recorded once, compactly, with its mode (live / back-test), its weather models and the lowest of their
statuses; the record never changes afterwards; a failing ledger never fails the run.
"""

from __future__ import annotations

import numpy as np
import orjson
import pytest

import fire3d.build.weather_bundle as weather_bundle
from fire3d import bundle, config
from fire3d.contracts import LedgerRecord, contract_problems
from fire3d.ledger import compact, hooks, store
from fire3d.spread import ensemble
from fire3d.weather import registry
from test_spread_support import ORIGIN, H, make_bundle, make_weather


def _members(kind: str = "gfs025", anchor: str = "hrrr", n: int = 3, source: str | None = None):
    """member_weathers stand-in: ``n`` members that name their ensemble and anchor."""

    def fake(bundle_dir, start_ms, horizon_h, ens, members=None):
        items = [make_weather(t0=ORIGIN - 72 * H, hours=300, speed_kmh=10.0 + 5 * i, label=f"member{i:02d}")
                 for i in range(members or n)]
        for it in items:
            it.driver = kind if registry.is_ensemble(kind) else ""
        return weather_bundle.MemberList(items, source=source or f"open-meteo:ensemble:{kind} (raw)", ensemble=kind,
                                         warnings=[], anchor=anchor)

    return fake


def _live_bundle(tmp_data_dir, iid: str = "2026-ledger-fire-aaa111"):
    return make_bundle(tmp_data_dir / "incidents", iid=iid, m=32, ignition_rc=(16, 10), mode="live", data_end_h=10.0)


def test_a_live_run_is_recorded_compactly(tmp_data_dir, monkeypatch) -> None:
    bdir = _live_bundle(tmp_data_dir)
    monkeypatch.setattr(weather_bundle, "member_weathers", _members("gfs025", "hrrr"))
    fm = ensemble.run_forecast(bdir, horizon_h=6, ensemble="gfs025", workers=1)
    rid = f"fire/2026-ledger-fire-aaa111/{fm.run_id}"
    rec = store.get(rid)
    assert rec is not None and contract_problems(LedgerRecord, rec) == []
    assert rec["mode"] == "live" and rec["hazard"] == "fire" and rec["product"] == "spread_ensemble"
    assert rec["kind"] == "model" and rec["status"] == "recorded" and rec["shown"] is True
    assert rec["models"] == ["gfs025", "hrrr"] and rec["model_status"] == "default"
    assert rec["providers"] == ["open-meteo"] and rec["where_name"] == "Spread Test Fire"
    assert rec["issuer"].startswith("Disaster Mapping (pyretechnics ")
    assert rec["issued_ms"] == fm.issued_ms and rec["start_ms"] == fm.start_ms
    assert rec["end_ms"] == fm.start_ms + 6 * H and rec["metrics_version"] == 1
    assert rec["app_version"] == config.VERSION and rec["settings_hash"]
    names = [f["name"] for f in rec["files"]]
    assert names == sorted(["forecast.json", "burn_count.u8.npz", "arrival_p10.u16.npz", "arrival_p50.u16.npz",
                            "arrival_p90.u16.npz", "flame_length_p50.f16.npz", "members.f16.npz"])
    # the folder layout of PLAN-7 4.6, and every checksum matches its file
    rel = store.path_of(rid)
    dt = __import__("fire3d.timeutil", fromlist=["ms_to_dt"]).ms_to_dt(fm.issued_ms)
    assert rel == f"records/fire/{dt:%Y}/{dt:%m}/fire__2026-ledger-fire-aaa111__{fm.run_id}"
    d = config.LEDGER_DIR / rel
    for f in rec["files"]:
        data = (d / f["name"]).read_bytes()
        assert len(data) == f["bytes"] and compact.sha256(data) == f["sha256"]
    assert (d / "forecast.json").read_bytes() == (bdir / "forecasts" / fm.run_id / "forecast.json").read_bytes()
    # the compact layers give back the run's own values
    fdoc = orjson.loads((d / "forecast.json").read_bytes())
    start_h = (fdoc["start_ms"] - fdoc["time_origin_ms"]) / H
    bp = bundle.read_array(bdir, fdoc["layers"]["burn_probability"])
    count = compact.load_npz((d / "burn_count.u8.npz").read_bytes())
    assert int(count["members"]) == 3 and np.array_equal(count["count"], np.rint(bp * 3).astype(np.uint8))
    p50 = bundle.read_array(bdir, fdoc["layers"]["arrival_p50"])
    back = compact.u16_to_arrival(compact.load_npz((d / "arrival_p50.u16.npz").read_bytes())["tenths_h"], start_h)
    burned = p50 < config.NEVER * 0.5
    assert np.array_equal(back >= config.NEVER * 0.5, ~burned)
    assert np.all(back[burned] >= np.maximum(p50[burned], start_h) - 1e-4)          # rounded up, never earlier
    assert np.all(back[burned] - np.maximum(p50[burned], start_h) < 0.1 + 1e-4)       # within a tenth of an hour
    mem = compact.load_npz((d / "members.f16.npz").read_bytes())
    assert mem["wind_ms"].shape == (3, 7, 16) and mem["wind_ms"].dtype == np.float16
    assert list(mem["labels"]) == ["member00", "member01", "member02"] and set(mem["drivers"]) == {"gfs025"}
    assert abs(float(mem["wind_ms"][2, 0, 0]) - 20.0 / 3.6) < 0.01 and int(mem["t_ms"][0]) == fm.start_ms


def test_the_record_is_frozen(tmp_data_dir, monkeypatch) -> None:
    """A recorded run gives the same record and checksums for ever: recording it again (the hook, the prune guard,
    a backfill) changes nothing, and the payload bytes are reproducible."""
    bdir = _live_bundle(tmp_data_dir)
    monkeypatch.setattr(weather_bundle, "member_weathers", _members())
    fm = ensemble.run_forecast(bdir, horizon_h=4, ensemble="gfs025", workers=1)
    rid = f"fire/{bdir.name}/{fm.run_id}"
    d = config.LEDGER_DIR / store.path_of(rid)
    before = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in d.iterdir()}
    assert hooks.ensure_fire_run(bdir, fm.run_id) == rid
    assert hooks.record_fire_run(bdir, fm.run_id, mode="historical") == rid                # an id is written once
    after = {p.name: (p.read_bytes(), p.stat().st_mtime_ns) for p in d.iterdir()}
    assert after == before and store.get(rid)["mode"] == "live"
    # the same run recorded into another ledger gives the same layer bytes and checksums
    monkeypatch.setattr(config, "LEDGER_DIR", tmp_data_dir / "other-ledger")
    assert hooks.ensure_fire_run(bdir, fm.run_id) == rid
    other = store.get(rid)
    first = orjson.loads(before["record.json"][0])
    same = {f["name"]: f["sha256"] for f in first["files"] if f["name"] != "members.f16.npz"}
    assert {f["name"]: f["sha256"] for f in other["files"]} == same                       # no setup: no member file
    assert {k: v for k, v in other.items() if k not in ("files", "recorded_ms")} == \
        {k: v for k, v in first.items() if k not in ("files", "recorded_ms")}
    assert compact.npz_bytes(a=np.arange(5)) == compact.npz_bytes(a=np.arange(5))


def test_a_hindcast_is_recorded_as_a_back_test(tmp_data_dir, monkeypatch) -> None:
    live = _live_bundle(tmp_data_dir)
    past = make_bundle(tmp_data_dir / "incidents", iid="2025-past-fire-bbb222", m=32, ignition_rc=(16, 10))
    monkeypatch.setattr(weather_bundle, "member_weathers", _members())
    a = ensemble.run_forecast(live, start_ms=ORIGIN + 6 * H, horizon_h=4, ensemble="gfs025", workers=1)
    b = ensemble.run_forecast(past, horizon_h=4, ensemble="gfs025", workers=1)
    assert store.get(f"fire/{live.name}/{a.run_id}")["mode"] == "historical"      # a start given on a live bundle
    assert store.get(f"fire/{past.name}/{b.run_id}")["mode"] == "historical"      # a past-event bundle
    assert ensemble.ledger_mode("live", None) == "live" and ensemble.ledger_mode("live", 5) == "historical"
    assert ensemble.ledger_mode("historical", None) == "historical"


def test_shadow_models_give_the_lowest_status(tmp_data_dir, monkeypatch) -> None:
    """An AI-driven run anchored on HRRR, and a GFS run anchored on RRFS, are both 'shadow' (D2)."""
    ai = registry.ensemble_ids()[-1]
    rrfs = registry.anchor_ids()[1]
    bdir = _live_bundle(tmp_data_dir)
    monkeypatch.setattr(weather_bundle, "member_weathers", _members(ai, "hrrr"))
    a = ensemble.run_forecast(bdir, horizon_h=4, ensemble=ai, workers=1)
    monkeypatch.setattr(weather_bundle, "member_weathers", _members("gfs025", rrfs))
    b = ensemble.run_forecast(bdir, horizon_h=4, ensemble="gfs025", workers=1)
    ra, rb = store.get(f"fire/{bdir.name}/{a.run_id}"), store.get(f"fire/{bdir.name}/{b.run_id}")
    assert ra["models"] == [ai, "hrrr"] and ra["model_status"] == "shadow"
    assert rb["models"] == ["gfs025", rrfs] and rb["model_status"] == "shadow"


def test_fixture_weather_names_no_anchor() -> None:
    """Synthetic fixture weather and ERA5-only weather have a conventional anchor: it is not listed as a model."""
    w = {"source": "fixture:synthetic-gfs025", "ensemble": "gfs025", "members": 31}
    assert hooks.fire_models(w) == (["gfs025"], "default") and hooks.providers_of(w["source"]) == ["fixture"]
    w = {"source": "open-meteo:archive:era5 + perturbed AR(1)", "ensemble": "perturbed", "members": 31, "anchor": "hrrr"}
    assert hooks.fire_models(w) == (["hrrr"], "default")
    assert hooks.fire_models({"source": "open-meteo:archive:era5", "ensemble": "none", "anchor": "hrrr"}) == ([], None)
    w = {"source": "open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless", "ensemble": "none"}   # a run before brief 7
    assert hooks.fire_models(w) == (["rrfs_conus"], "shadow")


def test_a_failing_ledger_never_fails_the_run(tmp_data_dir, monkeypatch, caplog) -> None:
    bdir = _live_bundle(tmp_data_dir)
    monkeypatch.setattr(weather_bundle, "member_weathers", _members())

    def boom(*a, **k):
        raise OSError("disk full")

    monkeypatch.setattr(store, "write_record", boom)
    fm = ensemble.run_forecast(bdir, horizon_h=4, ensemble="gfs025", workers=1)
    assert fm.status == "ready" and bundle.load_manifest(bdir)["forecasts"][0]["status"] == "ready"
    assert "disk full" in caplog.text
    monkeypatch.setattr(hooks, "record_fire_run", boom)                      # even the hook itself raising
    fm2 = ensemble.run_forecast(bdir, horizon_h=4, ensemble="gfs025", workers=1)
    assert fm2.status == "ready" and store.list_records() == ([], 0, None)


def test_ledger_off_and_ledger_false_record_nothing(tmp_data_dir, monkeypatch) -> None:
    bdir = _live_bundle(tmp_data_dir)
    monkeypatch.setattr(weather_bundle, "member_weathers", _members())
    ensemble.run_forecast(bdir, horizon_h=4, ensemble="gfs025", workers=1, ledger=False)
    monkeypatch.setattr(config, "LEDGER_ENABLED", False)
    ensemble.run_forecast(bdir, horizon_h=4, ensemble="gfs025", workers=1)
    assert not (tmp_data_dir / "ledger").exists()


def test_failed_runs_are_not_recorded(tmp_data_dir, monkeypatch) -> None:
    bdir = _live_bundle(tmp_data_dir)

    def bad(*a, **k):
        w = make_weather(t0=ORIGIN, hours=40)
        w.t_ms = w.t_ms * 2
        return [w]

    monkeypatch.setattr(weather_bundle, "member_weathers", bad)
    with pytest.raises(ensemble.ForecastError):
        ensemble.run_forecast(bdir, start_ms=ORIGIN + 8 * H, horizon_h=4, ensemble="none", workers=1)
    run_id = bundle.load_manifest(bdir)["forecasts"][0]["run_id"]
    assert hooks.ensure_fire_run(bdir, run_id) is None and store.list_records()[1] == 0


def test_store_lists_filters_and_pages(tmp_data_dir) -> None:
    def rec(i: int, **kw):
        base = hooks.base_record(id=f"weather/fire-{i % 2}/gfs025/{1000 + i}", hazard="weather",
                                 product="weather_at_fire", kind="model", mode="live", where_id=f"fire-{i % 2}",
                                 issuer="NOAA / NWS (NCEP)", source="open-meteo", models=["gfs025"],
                                 providers=["open-meteo"], model_status="default", issued_ms=1_796_000_000_000 + i * H)
        base.update(kw)
        return base

    for i in range(7):
        store.write_record(rec(i), {"weather.json": b"{}"})
    store.write_record(rec(7, mode="historical", models=["ecmwf_aifs025"], model_status="shadow"), {})
    recs, total, nxt = store.list_records(limit=3)
    assert total == 8 and len(recs) == 3 and nxt
    assert [r["issued_ms"] for r in recs] == sorted((r["issued_ms"] for r in recs), reverse=True)
    seen = [r["id"] for r in recs]
    while nxt:
        page, _, nxt = store.list_records(limit=3, cursor=nxt)
        seen += [r["id"] for r in page]
    assert len(seen) == len(set(seen)) == 8
    assert store.list_records({"where": "fire-1"})[1] == 4
    assert store.list_records({"mode": "historical"})[1] == 1
    assert store.list_records({"model": "ecmwf_aifs025"})[1] == 1 and store.list_records({"model": "gfs02"})[1] == 0
    with pytest.raises(ValueError):
        store.list_records(cursor="not-a-cursor")
    assert store.reindex() == 8 and store.list_records()[1] == 8
    t = store.totals()
    assert t["records"] == 8 and t["bytes"] > 0 and t["cap_bytes"] == config.LEDGER_MAX_BYTES and t["warn"] is False
    with pytest.raises(Exception):
        store.write_record({**rec(9), "mode": "later"}, {})                 # never an invalid record
    assert store.get("weather/fire-1/gfs025/1009") is None and not store.exists("weather/fire-1/gfs025/1009")


def test_a_missing_ledger_reads_as_empty(tmp_data_dir) -> None:
    assert store.list_records() == ([], 0, None) and store.get("fire/x/y") is None
    t = store.totals()
    assert t == {"records": 0, "bytes": 0, "cap_bytes": config.LEDGER_MAX_BYTES, "oldest_ms": None,
                 "newest_ms": None, "warn": False}
    assert not (tmp_data_dir / "ledger").exists()                          # reading creates nothing


def test_safe_ids() -> None:
    assert store.safe_id("flood/x y/AB1/17") == "flood__x-y__AB1__17"
    assert store.safe_id("fire/2026-a.b_c/fc-1") == "fire__2026-a.b_c__fc-1"


def test_validation_code_never_runs_the_ledger_hook() -> None:
    """Validation computes hindcasts with prepare_forecast / run_member_tasks, never run_forecast (which records): a
    later change that calls run_forecast there must pass ledger=False."""
    for rel in ("backend/fire3d/spread/validate.py", "backend/scripts/validate_us_fires.py"):
        text = (config.REPO_ROOT / rel).read_text()
        for line in text.splitlines():
            if "run_forecast(" in line and "def " not in line:
                assert "ledger=False" in line, f"{rel}: {line.strip()}"
