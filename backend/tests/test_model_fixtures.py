"""web/src/api/__fixtures__/models/: the example answers the web tests read (brief 7, PLAN-7 3.4, N12).

Each file must pass the pydantic contract and equal what ``fire3d.weather.examples`` makes now from the fixture
bundles, so a registry, copy or method change fails here until the examples are made again with
``uv run python -m fire3d.weather.examples``.
"""

from __future__ import annotations

import orjson
import pytest

from fire3d.contracts import (
    FireWeatherOutlookResponse,
    ModelCompareResponse,
    WeatherModelsResponse,
    contract_problems,
)
from fire3d.weather import examples, registry

CONTRACT = {
    "weather-models.json": WeatherModelsResponse,
    "model-compare-fixture-live.json": ModelCompareResponse,
    "model-compare-one-unavailable.json": ModelCompareResponse,
    "model-compare-live-only.json": ModelCompareResponse,
    "fire-weather-outlook-fixture-live.json": FireWeatherOutlookResponse,
}


def _read(name: str) -> dict:
    p = examples.OUT_DIR / name
    if not p.is_file():
        pytest.fail(f"{p} missing: run `uv run python -m fire3d.weather.examples`")
    return orjson.loads(p.read_bytes())


@pytest.mark.parametrize("name", sorted(CONTRACT))
def test_each_example_passes_the_contract(name) -> None:
    assert contract_problems(CONTRACT[name], _read(name)) == []


def test_the_folder_holds_only_the_examples() -> None:
    assert sorted(p.name for p in examples.OUT_DIR.glob("*.json")) == sorted(CONTRACT)


def test_weather_models_example_is_current() -> None:
    from fire3d.api.weather_models import weather_models_answer

    doc = _read("weather-models.json")
    assert doc == orjson.loads(examples.encode(weather_models_answer(examples.SERVED_MS)))
    assert [m["id"] for m in doc["models"]] == registry.ids()


def _shape(doc: dict) -> dict:
    """What an answer must keep when fixture-live is made again at another time (its dates are relative to the
    moment ``make_fixture.py`` ran, so the values move with it): keys, states, reasons, model rows, lengths."""
    out = {"keys": sorted(doc), "state": doc.get("state"), "reason": doc.get("reason"), "source": doc.get("source"),
           "time_zone": doc.get("time_zone"), "thresholds": doc.get("thresholds"), "t_ms": len(doc.get("t_ms") or []),
           "days": len(doc.get("days") or [])}
    out["models"] = [{k: v for k, v in m.items() if k != "fetched_ms" and (not isinstance(v, (dict, list)) or k == "models")}
                     for m in doc.get("models") or []]
    if doc.get("days"):
        out["day_keys"] = sorted(doc["days"][0])
        out["day_models"] = [[r.get("model_id") for r in d.get("models", [])] for d in doc["days"]]
    return out


def test_the_fixture_examples_are_current(fixture_live_bundle, fixture_bundle) -> None:
    made = {k: orjson.loads(examples.encode(v)) for k, v in examples.examples(fixture_live_bundle.parent).items()}
    assert sorted(made) == sorted(CONTRACT)
    hint = "out of date: run `uv run python -m fire3d.weather.examples`"
    same_fixture = _read("model-compare-fixture-live.json")["t_ms"][0] == made["model-compare-fixture-live.json"]["t_ms"][0]
    for name, doc in made.items():
        if same_fixture or name in ("weather-models.json", "model-compare-live-only.json"):
            assert _read(name) == doc, f"{name} is {hint}"
        else:      # fixture-live was made again at another time: the shape must still match
            assert _shape(_read(name)) == _shape(doc), f"{name} is {hint}"


def test_the_examples_show_each_state() -> None:
    live = _read("model-compare-fixture-live.json")
    assert live["state"] == "ok" and live["source"] == "fixture:synthetic"
    assert any(d["disagree"] for d in live["days"]) and any(not d["disagree"] for d in live["days"])
    one = _read("model-compare-one-unavailable.json")
    states = {m["id"]: m["state"] for m in one["models"]}
    ai = [m.id for m in registry.models() if m.role == "ensemble" and m.family == "ai"]
    assert ai and all(states[a] == "unavailable" for a in ai) and "ok" in states.values()
    assert _read("model-compare-live-only.json")["state"] == "live_only"
    out = _read("fire-weather-outlook-fixture-live.json")
    assert out["state"] == "ok" and len(out["days"]) == 10
