"""Forecast ledger (brief 7, PLAN-7 3.5): the weather at the fire, recorded from a live comparison fetch.

Offline: a fake comparison fetch (``weather.compare.Fetch``) stands in for Open-Meteo's answer.
"""

from __future__ import annotations

import shutil

import numpy as np
import orjson

from fire3d import bundle
from fire3d.contracts import LedgerRecord, contract_problems
from fire3d.ledger import hooks, store
from fire3d.timeutil import HOUR_MS, iso_to_ms
from fire3d.weather import compare as C
from fire3d.weather import registry

T0 = iso_to_ms("2026-12-10T16:00:00Z")


def _fake_fetch(iid: str, *, source: str = "open-meteo", fetched: int = T0) -> C.Fetch:
    t = np.arange(T0, T0 + 48 * HOUR_MS, HOUR_MS, dtype=np.int64)
    models = []
    hrrr = registry.anchor_ids()[0]
    for mid in [hrrr, *registry.ensemble_ids()]:
        n = registry.members(mid)
        base = np.linspace(5.0, 9.0, len(t))
        vals = {f: np.repeat(base[None, :], n, 0) + np.arange(n, dtype=float)[:, None] * 0.1
                for f in ("wind_ms", "rh_pct", "temp_c", "precip_mm")}
        models.append(C.ModelSeries(mid, "ok", None, fetched, vals))
    models[-1] = C.ModelSeries(models[-1].id, "unavailable", "No answer", None)   # one model did not answer
    return C.Fetch(iid, 34.2, -118.1, "America/Los_Angeles", t, models, source, fetched, fetched + 6 * HOUR_MS,
                   "ok", requests=[m.id for m in models])


def _live_copy(tmp_data_dir, fixture_live_bundle, iid: str = "2026-alpha-fire-aaa111"):
    bdir = tmp_data_dir / "incidents" / iid
    shutil.copytree(fixture_live_bundle, bdir)
    return bdir


def test_one_record_per_model_that_answered(tmp_data_dir, fixture_live_bundle) -> None:
    iid = "2026-alpha-fire-aaa111"
    _live_copy(tmp_data_dir, fixture_live_bundle, iid)
    f = _fake_fetch(iid)
    answered = [m.id for m in f.models if m.state == "ok"]
    assert hooks.record_weather_at_fire(iid, f) == len(answered)
    recs, total, _ = store.list_records({"product": "weather_at_fire"})
    assert total == len(answered) and {r["models"][0] for r in recs} == set(answered)
    for r in recs:
        assert not contract_problems(LedgerRecord, r)
        row = registry.get(r["models"][0])
        assert r["id"] == f"weather/{iid}/{row.id}/{T0}"
        assert r["hazard"] == "weather" and r["kind"] == "model" and r["mode"] == "live"
        assert r["issuer"] == row.issuer and r["providers"] == [row.provider]
        assert r["model_status"] == row.status and r["source"] == f"open-meteo:{row.provider_model}"
        assert r["issued_ms"] == T0 and r["start_ms"] == T0 and r["end_ms"] == T0 + 47 * HOUR_MS
        doc = orjson.loads(store.read_payload(r["id"], "weather.json"))
        band = doc["model"]
        assert band["id"] == row.id and band["state"] == "ok"
        assert len(band["wind_ms"]["p50"]) == 48 and band["wind_ms"]["p10"][0] <= band["wind_ms"]["p90"][0]
    # the shadow AI model is recorded with its own status (the scorecard counts it separately)
    shadow = [r for r in recs if registry.is_shadow(r["models"][0])]
    assert all(r["model_status"] == "shadow" for r in shadow)


def test_the_same_model_run_is_recorded_once(tmp_data_dir, fixture_live_bundle) -> None:
    iid = "2026-alpha-fire-aaa111"
    _live_copy(tmp_data_dir, fixture_live_bundle, iid)
    n = hooks.record_weather_at_fire(iid, _fake_fetch(iid))
    assert n > 0 and hooks.record_weather_at_fire(iid, _fake_fetch(iid)) == 0
    assert hooks.record_weather_at_fire(iid, _fake_fetch(iid, fetched=T0 + 6 * HOUR_MS)) == n   # a newer model run
    assert store.list_records({"product": "weather_at_fire"})[1] == 2 * n


def test_fixture_fetches_and_a_switched_off_ledger_record_nothing(tmp_data_dir, fixture_live_bundle,
                                                                   monkeypatch) -> None:
    from fire3d import config

    iid = "2026-alpha-fire-aaa111"
    _live_copy(tmp_data_dir, fixture_live_bundle, iid)
    assert hooks.record_weather_at_fire(iid, _fake_fetch(iid, source="fixture-synthetic")) == 0
    monkeypatch.setattr(config, "LEDGER_ENABLED", False)
    assert hooks.record_weather_at_fire(iid, _fake_fetch(iid)) == 0
    assert store.list_records()[1] == 0 and not (tmp_data_dir / "ledger").exists()


def test_a_live_fetch_is_recorded_through_get_fetch(tmp_data_dir, fixture_live_bundle, monkeypatch) -> None:
    iid = "2026-alpha-fire-aaa111"
    bdir = _live_copy(tmp_data_dir, fixture_live_bundle, iid)
    C.clear_cache()
    monkeypatch.setattr(C, "is_fixture", lambda i, b: False)
    monkeypatch.setattr(C, "fetch_live", lambda i, lat, lon, tz, now: _fake_fetch(i))
    try:
        m = bundle.load_manifest(bdir)
        f = C.get_fetch(iid, bdir, m, T0)
        answered = sum(x.state == "ok" for x in f.models)
        assert f.state == "ok" and answered >= 3 and store.list_records({"hazard": "weather"})[1] == answered
        # a ledger that fails never breaks the comparison fetch
        C.clear_cache()
        monkeypatch.setattr(store, "write_record", lambda *a, **k: (_ for _ in ()).throw(OSError("disk full")))
        assert C.get_fetch(iid, bdir, m, T0 + 7 * HOUR_MS).state == "ok"
    finally:
        C.clear_cache()
