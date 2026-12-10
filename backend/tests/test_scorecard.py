"""Brief 7 (PLAN-7 3.5, 4.4, 6.4; CONTRACT 18.2): the Scorecard, the model cards, the promotion log and the ledger
routes. Records are made directly with the store; nothing is fetched."""

from __future__ import annotations

import dataclasses
import re

import orjson
import pytest

from fire3d import config
from fire3d.api import app as app_mod
from fire3d.api.jobs import JobManager, set_manager
from fire3d.contracts import LedgerListResponse, LedgerRecord, ModelCard, Scorecard, contract_problems
from fire3d.ledger import cards, hooks, promotions, scorecard, store
from fire3d.timeutil import HOUR_MS, now_ms
from fire3d.weather import registry

try:
    from fastapi.testclient import TestClient
except ImportError:  # pragma: no cover
    pytest.skip("fastapi testclient missing", allow_module_level=True)

NOW = now_ms()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(config, "LIVE_ENABLED", False)
    m = JobManager()
    set_manager(m)
    with TestClient(app_mod.app) as c:
        yield c
    m.shutdown()
    assert m.drain(30)
    set_manager(None)


def _fire(where: str, run: str, issued: int, models: list[str], *, mode: str = "live", horizon_h: int = 72,
          providers=("open-meteo",)) -> str:
    rid = f"fire/{where}/{run}"
    status = registry.lowest_status(models) if models else None
    rec = hooks.base_record(id=rid, hazard="fire", product="spread_ensemble", kind="model", mode=mode, where_id=where,
                            where_name=where.split("-")[1].title() + " Fire", region="OSCC",
                            issuer="Disaster Mapping (pyretechnics 2026.8.10)", source="open-meteo:gfs025",
                            models=models, providers=list(providers), model_status=status, issued_ms=issued,
                            start_ms=issued, end_ms=issued + horizon_h * HOUR_MS)
    store.write_record(rec, {"forecast.json": b"{}\n", "burn_count.u8.npz": b"\x00" * 64})
    return rid


def _gauge(flood: str, lid: str, issued: int, *, end_h: int = 48) -> str:
    rid = f"flood/{flood}/{lid}/{issued}"
    rec = hooks.base_record(id=rid, hazard="flood", product="gauge_forecast", kind="official", mode="live",
                            where_id=flood, issuer="NWS West Gulf River Forecast Center", source="nws:nwps",
                            providers=["nws"], issued_ms=issued, start_ms=issued, end_ms=issued + end_h * HOUR_MS,
                            link=f"https://water.noaa.gov/gauges/{lid.lower()}")
    store.write_record(rec, {"gauge.json": b'{"rows": []}\n'})
    return rid


def _nwm(flood: str, issued: int) -> str:
    rid = f"nwm/{flood}/123/short_range/{issued}"
    rec = hooks.base_record(id=rid, hazard="flood", product="nwm_series", kind="model", mode="live", where_id=flood,
                            issuer=hooks.NWM_ISSUER, source="noaa-nwm", providers=["noaa-nwm"], issued_ms=issued,
                            start_ms=issued, end_ms=issued + 18 * HOUR_MS)
    store.write_record(rec, {"series.json": b"{}\n"})
    return rid


def _weather(where: str, model: str, issued: int) -> str:
    row = registry.get(model)
    rid = f"weather/{where}/{model}/{issued}"
    rec = hooks.base_record(id=rid, hazard="weather", product="weather_at_fire", kind="model", mode="live",
                            where_id=where, issuer=row.issuer, source=f"open-meteo:{row.provider_model}",
                            models=[model], providers=[row.provider], model_status=row.status, issued_ms=issued,
                            start_ms=issued, end_ms=issued + 48 * HOUR_MS)
    store.write_record(rec, {"weather.json": b"{}\n"})
    return rid


def _by(rows: list[dict], **k) -> dict:
    return next(r for r in rows if all(r.get(a) == b for a, b in k.items()))


# --- the Scorecard ----------------------------------------------------------------------------------------------
def test_scorecard_with_an_empty_ledger(client) -> None:
    r = client.get("/api/scorecard")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-cache"
    sc = r.json()
    assert not contract_problems(Scorecard, sc)
    assert sc["enabled"] is True and sc["min_events"] == 2 and sc["min_forecasts"] == 16 and sc["metrics_version"] == 1
    assert [x["model_id"] for x in sc["live"] if x["hazard"] == "fire"] == list(registry.ensemble_ids())
    assert all(x["state"] == "not_yet_tested" and x["forecasts"] == 0 for x in sc["live"] + sc["official"])
    assert [x["product"] for x in sc["official"]] == ["gauge_forecast"] and sc["historical_runs"] == 0
    assert sc["ledger"] == {"records": 0, "bytes": 0, "cap_bytes": config.LEDGER_MAX_BYTES, "oldest_ms": None,
                            "newest_ms": None, "warn": False}
    # the back-test block is the regional accuracy file's
    bt = sc["backtest"]
    assert bt["model"].startswith("pyretechnics") and bt["metric"] == "growth_sorensen" and bt["leads_h"] == [12, 24, 48, 72]
    assert len(bt["regions"]) == 10 and sum(x["n_fires"] for x in bt["regions"]) == 15
    assert _by(bt["regions"], region_id="NWCC")["growth_ratio_median"] == 0.26
    assert _by(bt["regions"], region_id="OSCC")["in_sample"] is True
    assert _by(bt["regions"], region_id="RMCC")["status"] == "untested"
    # a GET writes nothing
    assert not (store.root() / store.INDEX_NAME).exists() and not (store.root() / store.PROMOTIONS_NAME).exists()


def test_scorecard_with_the_ledger_switched_off(client, monkeypatch) -> None:
    _fire("2026-alpha-fire-aaa111", "fc-1", NOW - 100 * HOUR_MS, ["gfs025", "hrrr"])
    monkeypatch.setattr(config, "LEDGER_ENABLED", False)
    sc = client.get("/api/scorecard").json()
    assert not contract_problems(Scorecard, sc) and sc["enabled"] is False
    assert _by(sc["live"], model_id="gfs025")["forecasts"] == 1            # what was recorded stays readable


def test_scorecard_counts_live_records_by_model_and_keeps_official_apart(client) -> None:
    old, recent = NOW - 200 * HOUR_MS, NOW - 2 * HOUR_MS
    _fire("2026-alpha-fire-aaa111", "fc-1", old, ["gfs025", "hrrr"])                 # its 72 h have passed
    _fire("2026-alpha-fire-aaa111", "fc-2", recent, ["gfs025", "hrrr"])
    _fire("2026-bravo-fire-bbb222", "fc-1", old + HOUR_MS, ["gfs025", "rrfs_conus"])  # RRFS anchor: a shadow record
    _fire("2026-alpha-fire-aaa111", "fc-3", recent, ["ecmwf_aifs025", "hrrr"])       # truth not in yet
    _fire("2026-alpha-fire-aaa111", "fc-4", old, [], providers=("fixture",))          # no ensemble named
    _fire("2025-old-fire-ccc333", "fc-1", NOW - 50 * HOUR_MS, ["gfs025", "hrrr"], mode="historical")
    _fire("2025-old-fire-ccc333", "fc-2", NOW - 40 * HOUR_MS, ["gfs025", "hrrr"], mode="historical")
    gone = _fire("2026-alpha-fire-aaa111", "fc-9", old, ["ecmwf_ifs025", "hrrr"], providers=("gone",))
    store.remove_provider("gone")
    for lid in ("AGYM7", "AGYM7", "BRGM7"):
        _gauge("2026-platte-flood", lid, old if lid == "BRGM7" else old + len(store.index_rows()))
    _nwm("2026-platte-flood", old)
    for m in ("hrrr", "gfs025", "ecmwf_aifs025"):
        _weather("2026-alpha-fire-aaa111", m, recent)
    sc = scorecard.scorecard_answer(now=NOW)
    assert not contract_problems(Scorecard, sc)
    gfs = _by(sc["live"], model_id="gfs025", hazard="fire")
    assert (gfs["forecasts"], gfs["events"], gfs["scored"], gfs["state"]) == (3, 2, 0, "too_few")
    assert gfs["first_ms"] == old and gfs["last_ms"] == recent and gfs["model_status"] == "default"
    assert gfs["label"] == "Fire spread model with GFS 31 weather" and gfs["issuer"].startswith("Disaster Mapping")
    ai = _by(sc["live"], model_id="ecmwf_aifs025", hazard="fire")
    assert (ai["forecasts"], ai["state"], ai["model_status"]) == (1, "truth_not_in", "shadow")
    ifs = _by(sc["live"], model_id="ecmwf_ifs025", hazard="fire")
    assert ifs["forecasts"] == 0 and ifs["state"] == "not_yet_tested"              # the removed record is not counted
    other = _by(sc["live"], hazard="fire", model_id=None)
    assert other["forecasts"] == 1 and other["label"] == scorecard.FIRE_OTHER_LABEL
    w = [x for x in sc["live"] if x["hazard"] == "weather"]
    assert [x["model_id"] for x in w] == ["hrrr", "gfs025", "ecmwf_aifs025"] and all(x["forecasts"] == 1 for x in w)
    assert _by(w, model_id="ecmwf_aifs025")["model_status"] == "shadow"
    nwm = _by(sc["live"], product="nwm_series")
    assert nwm["forecasts"] == 1 and nwm["kind"] == "model" and nwm["state"] == "too_few"
    # official forecasts: their own list; events are gauges; never in the model rows
    (nws,) = sc["official"]
    assert (nws["forecasts"], nws["events"], nws["kind"], nws["model_status"]) == (3, 2, "official", None)
    assert all(x["kind"] == "model" for x in sc["live"])
    # back-tests made in the app: counted apart, never in the rows
    assert sc["historical_runs"] == 2
    assert sc["ledger"]["records"] == len(store.index_rows()) - 1 and store.get(gone) is None


# --- model cards and promotions -------------------------------------------------------------------------------
def test_model_cards() -> None:
    gen = 1792765441275
    out = cards.model_cards(NOW, gen, lines=[])
    assert [c["id"] for c in out] == ["fire_spread", *(m.id for m in registry.models())]
    for c in out:
        assert not contract_problems(ModelCard, c), c["id"]
    fire = out[0]
    assert fire["title"] == "Fire spread model (pyretechnics)" and fire["kind"] == "fire_model"
    assert fire["last_tested"] == "2026-10-23" and fire["status"] == "default" and len(fire["known_limits"]) == 5
    assert "Eclipse Public License 2.0" in fire["maker"] and fire["licence"] == "Eclipse Public License 2.0"
    for c, m in zip(out[1:], registry.models(), strict=True):
        assert c["title"] == m.long_label and c["maker"] == m.issuer and c["status"] == m.status
        assert c["what"] == m.note and c["terms_url"] == m.terms_url
        assert c["tested_on"] == (m.tested_note or registry.DEFAULT_TESTED_NOTE)
        assert c["last_tested"] == ("2026-10-23" if m.tested_note else None)
        assert (cards.AI_LIMIT in c["known_limits"]) == (m.family == "ai")
        assert "{year}" not in c["credit"] and c["licence"].endswith("(CC BY 4.0)")
        assert f"about {m.grid_km:g} km" in c["known_limits"][0]
    # cards.py names no weather model in code: weather cards come from the registry rows (the fire card's fixed
    # PLAN-7 6.4 text says what weather the fire model uses, in words)
    src = (config.PACKAGE_DIR / "ledger" / "cards.py").read_text()
    for m in registry.models(allowed_only=False):
        for word in {m.id, m.provider_model}:
            assert not re.search(rf"\b{re.escape(word)}\b", src), word


def test_a_model_that_is_not_allowed_gets_no_card_and_no_line(monkeypatch) -> None:
    fake = dataclasses.replace(registry.get("ecmwf_aifs025"), id="fake_ai", label="Fake", allowed=False,
                               not_allowed_reason="terms")
    monkeypatch.setattr(registry, "ROWS", (*registry.ROWS, fake))
    assert "fake_ai" not in [c["id"] for c in cards.model_cards(NOW, None, lines=[])]
    assert "fake_ai" not in [e["model_id"] for e in promotions.sync(now=NOW)]


def test_promotion_log(monkeypatch) -> None:
    first = promotions.sync(now=NOW)
    assert [e["model_id"] for e in first] == [m.id for m in registry.models()]
    by = {e["model_id"]: e for e in first}
    assert by["ecmwf_aifs025"]["reason"] == "Added in brief 7" and by["ecmwf_aifs025"]["to_status"] == "shadow"
    assert by["rrfs_conus"]["reason"] == "Added in brief 7"
    assert by["gfs025"]["reason"] == promotions.FIRST_REASON and by["gfs025"]["from_status"] is None
    assert promotions.sync(now=NOW + 1) == []                                  # nothing changed: no line
    # a status change in the table appends one line, never rewrites the old ones
    rows = tuple(dataclasses.replace(m, status="shown") if m.id == "ecmwf_aifs025" else m for m in registry.ROWS)
    monkeypatch.setattr(registry, "ROWS", rows)
    (line,) = promotions.sync(now=NOW + 2)
    assert (line["model_id"], line["from_status"], line["to_status"], line["reason"]) == \
           ("ecmwf_aifs025", "shadow", "shown", promotions.CHANGE_REASON)
    raw = promotions.path().read_bytes().splitlines()
    assert len(raw) == len(first) + 1 and orjson.loads(raw[0]) == first[0]
    hist = promotions.history("ecmwf_aifs025")
    assert [h["to_status"] for h in hist] == ["shadow", "shown"]
    card = next(c for c in cards.model_cards(NOW, None) if c["id"] == "ecmwf_aifs025")
    assert card["history"] == hist and card["status"] == "shown"


def test_the_first_record_starts_the_promotion_log(monkeypatch) -> None:
    monkeypatch.setattr(hooks, "_after_write_at", {})
    _fire("2026-alpha-fire-aaa111", "fc-1", NOW, ["gfs025", "hrrr"])
    hooks._after_write()                       # direct writes skip the hook's gate; the hook runs it
    assert {e["model_id"] for e in promotions.read()} == {m.id for m in registry.models()}


# --- the ledger list and record routes -------------------------------------------------------------------------
def test_ledger_list_route(client) -> None:
    ids = [_fire("2026-alpha-fire-aaa111", f"fc-{i}", NOW - i * HOUR_MS, ["gfs025", "hrrr"]) for i in range(5)]
    ai = _fire("2026-bravo-fire-bbb222", "fc-1", NOW - 30 * HOUR_MS, ["ecmwf_aifs025", "hrrr"])
    hist = _fire("2025-old-fire-ccc333", "fc-1", NOW - 40 * HOUR_MS, ["gfs025", "hrrr"], mode="historical")
    g = _gauge("2026-platte-flood", "AGYM7", NOW - 50 * HOUR_MS)
    removed = _fire("2026-alpha-fire-aaa111", "fc-x", NOW, ["gfs025"], providers=("gone",))
    store.remove_provider("gone")
    r = client.get("/api/ledger")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-cache"
    body = r.json()
    assert not contract_problems(LedgerListResponse, body)
    assert [x["id"] for x in body["records"]] == [*ids, ai, hist, g] and body["total"] == 8
    assert body["next_cursor"] is None and removed not in [x["id"] for x in body["records"]]
    # paging: newest first, the cursor continues where the page ended
    p1 = client.get("/api/ledger", params={"limit": 3}).json()
    p2 = client.get("/api/ledger", params={"limit": 3, "cursor": p1["next_cursor"]}).json()
    p3 = client.get("/api/ledger", params={"limit": 3, "cursor": p2["next_cursor"]}).json()
    assert [x["id"] for x in p1["records"] + p2["records"] + p3["records"]] == [*ids, ai, hist, g]
    assert p3["next_cursor"] is None and p1["total"] == p3["total"] == 8
    # filters: exact matches
    q = lambda **k: [x["id"] for x in client.get("/api/ledger", params=k).json()["records"]]  # noqa: E731
    assert q(model="ecmwf_aifs025") == [ai] and q(model="ecmwf") == []
    assert q(mode="historical") == [hist] and q(kind="official") == [g] and q(hazard="flood") == [g]
    assert q(where="2026-bravo-fire-bbb222") == [ai] and q(product="gauge_forecast") == [g]
    assert q(hazard="fire", mode="live", model="gfs025") == ids
    # bad values: 422
    for params in ({"limit": 0}, {"limit": 201}, {"hazard": "quake"}, {"mode": "now"}, {"kind": "x"},
                   {"product": "x"}, {"cursor": "not-a-cursor"}, {"limit": "many"}):
        assert client.get("/api/ledger", params=params).status_code == 422, params


def test_ledger_record_route(client) -> None:
    rid = _fire("2026-alpha-fire-aaa111", "fc-1", NOW, ["gfs025", "hrrr"])
    r = client.get(f"/api/ledger/{rid}")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-cache"
    assert not contract_problems(LedgerRecord, r.json()) and r.json()["id"] == rid
    assert client.get("/api/ledger/fire/2026-alpha-fire-aaa111/fc-404").status_code == 404
    store.remove_provider("open-meteo")
    assert client.get(f"/api/ledger/{rid}").status_code == 404


def test_ledger_routes_with_a_missing_ledger(client) -> None:
    body = client.get("/api/ledger").json()
    assert body["records"] == [] and body["total"] == 0 and body["next_cursor"] is None
    assert client.get("/api/ledger", params={"cursor": "zz"}).status_code == 422
    assert client.get("/api/ledger/fire/x/y").status_code == 404
    assert not (store.root() / store.INDEX_NAME).exists()
