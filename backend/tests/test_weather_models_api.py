"""api/weather_models.py: GET /api/weather-models, /api/incidents/{id}/model-compare and /fire-weather-outlook
(brief 7, PLAN-7 4.4, CONTRACT 18.2).

Offline: the fixture bundles answer without a request; a live copy of fixture-live is answered by the fake Open-Meteo
of test_weather_compare.py, which counts the requests.
"""

from __future__ import annotations

import dataclasses
import shutil

import httpx
import orjson
import pytest

from fire3d import bundle, config
from fire3d import http as fhttp
from fire3d.api import app as app_mod
from fire3d.api import weather_models as routes
from fire3d.api.jobs import JobManager, set_manager
from fire3d.contracts import (
    FireWeatherOutlookResponse,
    ModelCompareResponse,
    WeatherModelsResponse,
    contract_problems,
)
from fire3d.sources import weather as W
from fire3d.timeutil import iso_to_ms
from fire3d.weather import compare as C
from fire3d.weather import copy as wcopy
from fire3d.weather import registry
from test_weather_compare import NOW, FakeOM

try:
    from fastapi.testclient import TestClient
except ImportError:  # pragma: no cover
    pytest.skip("fastapi testclient missing", allow_module_level=True)

LIVE_COPY = "2026-live-copy-eee555"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(config, "LIVE_ENABLED", False)
    m = JobManager()
    set_manager(m)
    C.clear_cache()
    W.clear_host_blocks()
    with TestClient(app_mod.app) as c:
        yield c
    m.shutdown()
    assert m.drain(30)
    set_manager(None)
    C.clear_cache()
    W.clear_host_blocks()


@pytest.fixture
def served_fixtures(tmp_data_dir, monkeypatch, fixture_live_bundle) -> list[str]:
    """Serve the read-only fixture bundles (fixture-live and fixture-demo); returns the list of requests made."""
    monkeypatch.setattr(config, "INCIDENTS_DIR", fixture_live_bundle.parent)
    asked: list[str] = []

    def refuse(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url.host))
        return httpx.Response(599)

    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(refuse))
    return asked


def _j(r) -> dict:
    return orjson.loads(r.content)


# --- GET /api/weather-models --------------------------------------------------------------------------------------
def test_weather_models_lists_the_allowed_rows(client) -> None:
    r = client.get("/api/weather-models")
    assert r.status_code == 200 and r.headers["cache-control"] == "public, max-age=3600"
    doc = _j(r)
    assert contract_problems(WeatherModelsResponse, doc) == []
    assert [m["id"] for m in doc["models"]] == registry.ids()
    assert doc["anchor_order"] == registry.anchor_order()
    assert all("{year}" not in m["credit"] for m in doc["models"])
    ai = [m for m in doc["models"] if m["family"] == "ai"]
    assert ai and all(m["status"] == "shadow" and m["selectable"] and not m["has_gusts"] for m in ai)
    assert [m["selectable"] for m in doc["models"]] == [m["role"] == "ensemble" for m in doc["models"]]


def test_a_not_allowed_row_is_never_served(client, monkeypatch) -> None:
    row = dataclasses.replace(registry.get(registry.ensemble_ids()[0]), id="not-allowed-test-row",
                              provider_model="not_allowed_test_token", allowed=False,
                              not_allowed_reason="test: the project may not use this model")
    monkeypatch.setattr(registry, "ROWS", (*registry.ROWS, row))
    doc = _j(client.get("/api/weather-models"))
    assert "not-allowed-test-row" not in [m["id"] for m in doc["models"]]
    assert len(doc["models"]) == len(registry.models())
    assert registry.find("not-allowed-test-row") is None


def test_the_credit_year_follows_the_served_time() -> None:
    doc = routes.weather_models_answer(iso_to_ms("2027-03-01T00:00:00Z"))
    assert contract_problems(WeatherModelsResponse, doc) == []
    ecmwf = [m for m in doc["models"] if "ECMWF" in m["credit"]]
    assert ecmwf and all(m["credit"].startswith("© 2027 European Centre") for m in ecmwf)
    assert all("based on data and products of the European Centre" in m["credit"] for m in ecmwf)


# --- 404s -------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("route", ["model-compare", "fire-weather-outlook"])
def test_unknown_and_invalid_incidents_are_404(client, tmp_data_dir, route) -> None:
    assert client.get(f"/api/incidents/no-such-fire-zzz999/{route}").status_code == 404
    assert client.get(f"/api/incidents/.hidden/{route}").status_code == 404
    (tmp_data_dir / "incidents" / "no-manifest").mkdir()
    assert client.get(f"/api/incidents/no-manifest/{route}").status_code == 404


# --- historical and fixture bundles: no request -------------------------------------------------------------------
def test_a_historical_bundle_is_live_only(client, served_fixtures) -> None:
    r = client.get("/api/incidents/fixture-demo/model-compare")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-cache"
    doc = _j(r)
    assert contract_problems(ModelCompareResponse, doc) == []
    assert doc["state"] == "live_only" and doc["reason"] == wcopy.COMPARE_LIVE_ONLY and doc["days"] == []
    assert doc["models"] == [] and doc["t_ms"] == [] and doc["fetched_ms"] is None
    o = _j(client.get("/api/incidents/fixture-demo/fire-weather-outlook"))
    assert contract_problems(FireWeatherOutlookResponse, o) == []
    assert o["state"] == "live_only" and o["reason"] == wcopy.OUTLOOK_LIVE_ONLY and o["days"] == []
    assert served_fixtures == []


def test_the_live_fixture_answers_synthetic_values(client, served_fixtures) -> None:
    doc = _j(client.get("/api/incidents/fixture-live/model-compare"))
    assert contract_problems(ModelCompareResponse, doc) == []
    assert doc["state"] == "ok" and doc["source"] == "fixture:synthetic" and len(doc["days"]) == C.DAYS
    assert sum(1 for d in doc["days"] if d["disagree"]) >= 1          # the made-up AI offsets show "disagree"
    o = _j(client.get("/api/incidents/fixture-live/fire-weather-outlook"))
    assert contract_problems(FireWeatherOutlookResponse, o) == []
    assert o["state"] == "ok" and len(o["days"]) == C.DAYS
    assert [m["id"] for m in o["models"]] == list(registry.ensemble_ids())
    assert served_fixtures == []


# --- a live bundle: one fetch (4 requests) shared by both routes ----------------------------------------------------
@pytest.fixture
def live_copy(tmp_data_dir, fixture_live_bundle, monkeypatch):
    bdir = tmp_data_dir / "incidents" / LIVE_COPY
    shutil.copytree(fixture_live_bundle, bdir)
    wj = bundle.read_json(bdir / "weather.json")
    wj["source"] = "open-meteo:gfs_hrrr+gfs_seamless"
    (bdir / "weather.json").write_bytes(orjson.dumps(wj))
    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    monkeypatch.setattr(C, "now_ms", lambda: NOW)
    fake = FakeOM()
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    return fake


def test_a_live_bundle_costs_four_requests_per_six_hours(client, live_copy) -> None:
    fake = live_copy
    assert not C.is_fixture(LIVE_COPY, config.INCIDENTS_DIR / LIVE_COPY)
    r = client.get(f"/api/incidents/{LIVE_COPY}/model-compare")
    assert r.status_code == 200
    doc = _j(r)
    assert contract_problems(ModelCompareResponse, doc) == []
    assert doc["state"] == "ok" and doc["source"] == "open-meteo" and len(fake.calls) == 4
    assert doc["t_ms"][0] == C.axis_from(NOW, 0)[0]
    client.get(f"/api/incidents/{LIVE_COPY}/model-compare")
    o = _j(client.get(f"/api/incidents/{LIVE_COPY}/fire-weather-outlook"))
    assert len(fake.calls) == 4                                    # the repeat and the outlook share the fetch
    assert contract_problems(FireWeatherOutlookResponse, o) == [] and o["state"] == "ok"
    assert all(len(d["models"]) == len(registry.ensemble_ids()) for d in o["days"])


def test_a_provider_failure_is_a_200_with_a_reason(client, live_copy, monkeypatch) -> None:
    bad = FakeOM(status={registry.provider_model(m): 400 for m in [*registry.anchor_ids(), *registry.ensemble_ids()]})
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(bad))
    r = client.get(f"/api/incidents/{LIVE_COPY}/model-compare")
    assert r.status_code == 200
    doc = _j(r)
    assert doc["state"] == "unavailable" and doc["reason"] == wcopy.COMPARE_ALL_UNAVAILABLE and doc["days"] == []
    o = _j(client.get(f"/api/incidents/{LIVE_COPY}/fire-weather-outlook"))
    assert o["state"] == "unavailable" and o["reason"] == wcopy.COMPARE_ALL_UNAVAILABLE and o["days"] == []
    assert contract_problems(FireWeatherOutlookResponse, o) == []
