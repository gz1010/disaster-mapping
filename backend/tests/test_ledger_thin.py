"""Forecast ledger (brief 7, PLAN-7 3.5, D7): thinning by age, the cap with its 80 % warning, removal by provider and
the ``ledger`` commands. Records are made directly with the store, with payloads of known sizes."""

from __future__ import annotations

import orjson
import pytest

from fire3d import cli, config
from fire3d.contracts import LedgerRecord, LedgerTotals, contract_problems
from fire3d.ledger import hooks, store
from fire3d.timeutil import HOUR_MS

DAY = 24 * HOUR_MS
NOW = 1_800_000_000_000 - (1_800_000_000_000 % DAY)         # a UTC midnight
BIG = 10_000


def _fire(i: int, issued: int, *, where: str = "2026-alpha-fire-aaa111", models=("gfs025", "hrrr"),
          providers=("open-meteo",)) -> str:
    rid = f"fire/{where}/fc-{i:04d}"
    rec = hooks.base_record(id=rid, hazard="fire", product="spread_ensemble", kind="model", mode="live",
                            where_id=where, issuer="Disaster Mapping (pyretechnics 2026.8.10)",
                            source="open-meteo:gfs025", models=list(models), providers=list(providers),
                            model_status="default", issued_ms=issued, start_ms=issued, end_ms=issued + 72 * HOUR_MS)
    store.write_record(rec, {"forecast.json": b'{"run": %d}\n' % i, "arrival_p50.u16.npz": bytes([i % 251]) * BIG,
                             "burn_count.u8.npz": b"\x01" * BIG})
    return rid


def _gauge(lid: str, issued: int) -> str:
    rid = f"flood/fx-flood/{lid}/{issued}"
    rec = hooks.base_record(id=rid, hazard="flood", product="gauge_forecast", kind="official", mode="live",
                            where_id="fx-flood", issuer="NWS West Gulf River Forecast Center", source="nws",
                            providers=["nws"], issued_ms=issued, link="https://water.noaa.gov/gauges/" + lid)
    store.write_record(rec, {"gauge.json": b'{"rows": []}\n'})
    return rid


def _status(rid: str) -> str:
    return (store.get(rid, include_removed=True) or {}).get("status")


def _files_on_disk(rid: str) -> set[str]:
    rel = store.path_of(rid)
    return {p.name for p in (store.root() / rel).iterdir()}


def test_fire_maps_older_than_30_days_keep_one_run_per_6_hours() -> None:
    # 3-hourly runs: 4 recent days, then 4 days around 40 days ago, then 2 days around 400 days ago
    recent = [_fire(i, NOW - i * 3 * HOUR_MS) for i in range(1, 32)]                         # up to 3.9 days old
    mid = [_fire(100 + i, NOW - 40 * DAY + i * 3 * HOUR_MS) for i in range(16)]             # 40 to 38 days old
    old = [_fire(200 + i, NOW - 400 * DAY + i * 3 * HOUR_MS) for i in range(16)]            # 400 to 398 days old
    # a shadow model's runs on the same fire are thinned among themselves, never against the default runs
    shadow = [_fire(300 + i, NOW - 40 * DAY + i * 3 * HOUR_MS, models=("ecmwf_aifs025", "hrrr")) for i in range(4)]
    out = store.thin(now=NOW, cap=0)
    assert all(_status(r) == "recorded" for r in recent)
    assert [_status(r) for r in mid] == ["recorded", "thinned"] * 8                          # one per 6 h
    assert [_status(r) for r in shadow] == ["recorded", "thinned"] * 2
    assert [_status(r) for r in old] == ["recorded"] + ["thinned"] * 7 + ["recorded"] + ["thinned"] * 7  # per day
    assert out["by_age"] == 8 + 2 + 14 and out["by_cap"] == 0 and out["freed_bytes"] >= 24 * 2 * BIG
    # a thinned record keeps its record.json, its forecast.json and the receipt of every payload it had
    t = mid[1]
    rec = store.get(t)
    assert _files_on_disk(t) == {"record.json", "forecast.json"} and not contract_problems(LedgerRecord, rec)
    assert sorted(f["name"] for f in rec["files"]) == ["arrival_p50.u16.npz", "burn_count.u8.npz", "forecast.json"]
    assert store.read_payload(t, "forecast.json") == b'{"run": 101}\n' and store.read_payload(t, "burn_count.u8.npz") is None
    # the index agrees with the files; listing and filters still show thinned records
    row = next(r for r in store.index_rows() if r["id"] == t)
    assert row["status"] == "thinned" and row["bytes"] == store.folder_bytes(store.root() / row["path"])
    assert store.list_records({"product": "spread_ensemble"}, limit=200)[1] == 31 + 16 + 16 + 4
    # thinning again changes nothing
    again = store.thin(now=NOW, cap=0)
    assert again["by_age"] == 0 and again["by_cap"] == 0 and again["freed_bytes"] == 0


def test_over_the_cap_the_oldest_maps_go_first_and_small_records_stay() -> None:
    runs = [_fire(i, NOW - (10 - i) * HOUR_MS) for i in range(10)]          # all recent: no thinning by age
    gauges = [_gauge(f"G{i}", NOW - (20 - i) * HOUR_MS) for i in range(3)]  # older than every run
    full = store.totals()["bytes"]
    cap = full - 3 * 2 * BIG                                                   # three runs' maps too many
    out = store.thin(now=NOW, cap=cap)
    assert out["by_age"] == 0 and out["by_cap"] == 3 and not out["over_cap"] and out["bytes"] <= cap
    assert [_status(r) for r in runs] == ["thinned"] * 3 + ["recorded"] * 7   # oldest first
    assert all(_status(g) == "recorded" for g in gauges)                      # nothing droppable: kept as they are
    assert store.read_payload(gauges[0], "gauge.json") == b'{"rows": []}\n'
    # a cap below what the small records need: every map goes, every record stays, the result says so
    out = store.thin(now=NOW, cap=1000)
    assert out["over_cap"] and all(_status(r) == "thinned" for r in runs) and store.totals()["records"] == 13


def test_the_80_percent_warning(monkeypatch, capsys) -> None:
    _fire(1, NOW)
    nbytes = store.totals()["bytes"]
    monkeypatch.setattr(config, "LEDGER_MAX_BYTES", int(nbytes / 0.79))
    t = store.totals()
    assert not t["warn"] and not contract_problems(LedgerTotals, t)
    monkeypatch.setattr(config, "LEDGER_MAX_BYTES", int(nbytes / 0.8))
    assert store.totals()["warn"] is True
    assert cli.main(["ledger", "status"]) == 0
    text = capsys.readouterr().out
    assert "fire/live" in text and "records: 1 kept (recorded 1)" in text
    assert "WARNING: the forecast record is 80 % full. The oldest saved maps will be thinned first; the small " \
           "records are kept." in text
    monkeypatch.setattr(config, "LEDGER_MAX_BYTES", 0)                       # 0 = no cap: never a warning
    assert store.totals()["warn"] is False


def test_removal_by_provider() -> None:
    fires = [_fire(i, NOW - i * HOUR_MS) for i in range(3)]
    fixture = _fire(9, NOW - 9 * HOUR_MS, providers=("fixture",))
    gauges = [_gauge("G1", NOW - 2 * HOUR_MS), _gauge("G2", NOW - 3 * HOUR_MS)]
    line = store.remove_provider("open-meteo", now=NOW)
    assert line["provider"] == "open-meteo" and line["records"] == 3 and line["bytes"] >= 3 * 2 * BIG
    for r in fires:
        assert store.get(r) is None and _status(r) == "removed"               # hidden; record.json kept
        assert _files_on_disk(r) == {"record.json"} and store.read_payload(r, "forecast.json") is None
        assert store.exists(r)                                                 # so it is never recorded again
    recs, total, _ = store.list_records(limit=200)
    assert total == 3 and {x["id"] for x in recs} == {fixture, *gauges}
    assert store.list_records(include_removed=True)[1] == 6
    # recording a removed id again changes nothing
    _fire(0, NOW)
    assert _status(fires[0]) == "removed" and store.totals()["records"] == 3
    # removed.jsonl: one line per removal, in the documented shape
    assert store.removals() == [{"at_ms": NOW, "provider": "open-meteo", "records": 3, "bytes": line["bytes"]}]
    assert store.remove_provider("open-meteo", now=NOW + 1)["records"] == 0      # nothing left
    assert store.remove_provider("nws", now=NOW + 2)["records"] == 2
    lines = (store.root() / store.REMOVED_NAME).read_bytes().splitlines()
    assert [orjson.loads(x)["provider"] for x in lines] == ["open-meteo", "open-meteo", "nws"]
    assert store.totals()["records"] == 1
    # removed records stay removed after a reindex
    store.reindex()
    assert _status(fires[1]) == "removed" and store.list_records()[1] == 1


def test_a_missing_ledger_is_left_alone() -> None:
    assert store.thin(now=NOW)["bytes"] == 0
    assert store.remove_provider("open-meteo")["records"] == 0
    assert store.removals() == [] and not any(store.root().iterdir())      # (the test's folder exists, empty)


def test_writes_thin_at_most_hourly(monkeypatch) -> None:
    seen = []
    monkeypatch.setattr(store, "thin", lambda *a, **k: seen.append(1) or {})
    monkeypatch.setattr(hooks, "_after_write_at", {})
    for i in range(3):
        rec = hooks.base_record(id=f"flood/fx/G{i}/1", hazard="flood", product="gauge_forecast", kind="official",
                                mode="live", where_id="fx", issuer="NWS", source="nws", providers=["nws"],
                                issued_ms=NOW)
        assert hooks._write(rec, {"gauge.json": b"{}"})
    assert seen == [1]
    monkeypatch.setattr(hooks, "AFTER_WRITE_EVERY_S", 0.0)
    rec = hooks.base_record(id="flood/fx/G9/1", hazard="flood", product="gauge_forecast", kind="official",
                            mode="live", where_id="fx", issuer="NWS", source="nws", providers=["nws"], issued_ms=NOW)
    assert hooks._write(rec, {"gauge.json": b"{}"}) and seen == [1, 1]


def test_ledger_commands(tmp_data_dir, fixture_live_bundle, capsys, monkeypatch) -> None:
    import shutil

    from fire3d import bundle

    shutil.copytree(fixture_live_bundle, tmp_data_dir / "incidents" / "fixture-live")
    assert store.root() == tmp_data_dir / "ledger"
    # the demo bundles are skipped unless asked for (review R1): data/ledger/ cannot be rebuilt
    assert cli.main(["ledger", "backfill"]) == 0
    out = capsys.readouterr().out
    assert "recorded 0 new records" in out and "skipped 1 demo bundles" in out and "--include-fixtures" in out
    assert store.index_rows() == []
    assert cli.main(["ledger", "backfill", "--include-fixtures"]) == 0
    out = capsys.readouterr().out
    ready = [f for f in bundle.load_manifest(tmp_data_dir / "incidents" / "fixture-live")["forecasts"]
             if f.get("status") == "ready"]
    assert ready and f"recorded {len(ready)} new records" in out and "skipped" not in out
    rec = store.get(f"fire/fixture-live/{ready[0]['run_id']}")
    assert rec["mode"] == "live" and rec["providers"] == ["fixture"]
    assert cli.main(["ledger", "backfill", "--include-fixtures"]) == 0
    assert "recorded 0 new records" in capsys.readouterr().out
    (store.root() / store.INDEX_NAME).unlink()
    assert cli.main(["ledger", "status", "--reindex"]) == 0
    out = capsys.readouterr().out
    assert f"index rebuilt from {len(ready)} record files" in out and "WARNING" not in out
    assert cli.main(["ledger", "thin", "--max-mb", "0"]) == 0
    assert "thinned 0 records by age and 0 for the cap" in capsys.readouterr().out
    assert cli.main(["ledger", "remove", "--provider", "fixture"]) == 0
    assert f"removed {len(ready)} records of provider 'fixture'" in capsys.readouterr().out
    assert store.list_records()[1] == 0
    monkeypatch.setattr(config, "LEDGER_ENABLED", False)
    assert cli.main(["ledger", "backfill"]) == 0 and "switched off" in capsys.readouterr().out
    with pytest.raises(SystemExit):
        cli.main(["ledger", "remove"])                                          # --provider is required


def test_backfill_records_the_fixture_floods_gauge_forecasts(tmp_data_dir, flood_fixture_bundle) -> None:
    import shutil

    from fire3d import bundle

    shutil.copytree(flood_fixture_bundle, tmp_data_dir / "floods" / "fixture-flood")
    assert hooks.backfill() == {"fire_runs": 0, "flood_records": 0, "new_records": 0, "skipped_fixtures": 1}
    out = hooks.backfill(include_fixtures=True)
    recs, total, _ = store.list_records({"product": "gauge_forecast"}, limit=200)
    gauges = bundle.read_json(tmp_data_dir / "floods" / "fixture-flood" / "gauges.json")
    members = [g for g in gauges["gauges"] if g.get("member", True) and g.get("forecast")]
    assert total >= 1 and out["flood_records"] >= total and out["new_records"] == out["flood_records"]
    assert {r["where_id"] for r in recs} == {"fixture-flood"} and len(recs) <= len(members)
    for r in recs:
        assert r["kind"] == "official" and r["providers"] == ["fixture"] and r["model_status"] is None
        assert not contract_problems(LedgerRecord, r)
    assert hooks.backfill(include_fixtures=True)["new_records"] == 0           # deduplicated by issue time
