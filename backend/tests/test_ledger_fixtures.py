"""web/src/api/__fixtures__/ledger/: the example answers the Scorecard and data-health web tests read (brief 7, PLAN-7
3.5, F8a, N12).

Each file must pass the pydantic contract and equal what ``fire3d.ledger.examples`` makes now from the fixture bundles
(apart from the fixture's own times, sizes and checksums, which move when ``make_fixture.py`` runs again), so a
contract, copy or roll-up change fails here until the examples are made again with
``uv run python -m fire3d.ledger.examples``.
"""

from __future__ import annotations

import re
from typing import Any

import orjson
import pytest

from fire3d.contracts import LedgerListResponse, LedgerRecord, Scorecard, contract_problems
from fire3d.ledger import examples
from fire3d.weather import registry

CONTRACT = {
    "scorecard-empty.json": Scorecard,
    "scorecard-backfilled.json": Scorecard,
    "scorecard-states.json": Scorecard,
    "ledger-list.json": LedgerListResponse,
    "ledger-record-fire.json": LedgerRecord,
}
HINT = "out of date: run `uv run python -m fire3d.ledger.examples`"


def _read(name: str) -> dict:
    p = examples.OUT_DIR / name
    if not p.is_file():
        pytest.fail(f"{p} missing: run `uv run python -m fire3d.ledger.examples`")
    return orjson.loads(p.read_bytes())


def _shape(v: Any) -> Any:
    """The answer without what moves with the fixture bundles' making time: epoch-ms numbers and ids that hold one,
    sizes and checksums."""
    if isinstance(v, dict):
        return {k: ("<size>" if k in ("bytes", "sha256", "cap_bytes") else _shape(x)) for k, x in v.items()}
    if isinstance(v, list):
        return [_shape(x) for x in v]
    if isinstance(v, int) and not isinstance(v, bool) and v > 10**12:
        return "<ms>"
    if isinstance(v, str):
        return re.sub(r"\d{13}", "<ms>", v)
    return v


@pytest.mark.parametrize("name", sorted(CONTRACT))
def test_each_example_passes_the_contract(name) -> None:
    assert contract_problems(CONTRACT[name], _read(name)) == []


def test_the_folder_holds_only_the_examples() -> None:
    assert sorted(p.name for p in examples.OUT_DIR.glob("*.json")) == sorted(CONTRACT) == sorted(examples.NAMES)


def test_the_examples_are_current(fixture_live_bundle, flood_fixture_data) -> None:
    made = {k: orjson.loads(examples.encode(v))
            for k, v in examples.examples(fixture_live_bundle.parent, flood_fixture_data / "floods").items()}
    assert sorted(made) == sorted(CONTRACT)
    assert _read("scorecard-empty.json") == made["scorecard-empty.json"], f"scorecard-empty.json is {HINT}"
    for name in ("scorecard-backfilled.json", "scorecard-states.json", "ledger-list.json", "ledger-record-fire.json"):
        assert _shape(_read(name)) == _shape(made[name]), f"{name} is {HINT}"


def test_the_examples_show_what_the_pages_need() -> None:
    empty = _read("scorecard-empty.json")
    assert empty["ledger"]["records"] == 0 and {r["state"] for r in empty["live"] + empty["official"]} == {"not_yet_tested"}
    # the demo bundles' records are saved but never counted (review R1)
    full = _read("scorecard-backfilled.json")
    assert {r["state"] for r in full["live"] + full["official"]} == {"not_yet_tested"}
    assert full["historical_runs"] == 0
    assert full["ledger"]["records"] == len(_read("ledger-list.json")["records"]) > 1
    assert {tuple(r["providers"]) for r in _read("ledger-list.json")["records"]} == {("fixture",)}
    # every state the Scorecard page draws
    sc = _read("scorecard-states.json")
    assert {r["state"] for r in sc["live"] + sc["official"]} == {"not_yet_tested", "too_few", "truth_not_in"}
    assert [r["kind"] for r in sc["official"]] == ["official"] and all(r["kind"] == "model" for r in sc["live"])
    gfs = [(r["model_status"], r["forecasts"]) for r in sc["live"]
           if r["hazard"] == "fire" and r["model_id"] == "gfs025"]
    assert gfs == [("default", 3), ("shadow", 1)]                                  # review R3
    assert any(r["model_id"] == "ecmwf_aifs025" and r["model_status"] == "shadow" for r in sc["live"])
    assert any(r["hazard"] == "fire" and r["model_id"] is None for r in sc["live"])
    assert len([r for r in sc["live"] if r["hazard"] == "weather"]) == 3
    assert [r["forecasts"] for r in sc["live"] if r["product"] == "nwm_series"] == [1]  # analysis not counted (R2)
    assert sc["historical_runs"] == 2 and sc["ledger"]["warn"] is True and sc["enabled"] is True
    for block in (sc["live"], sc["official"]):
        assert len({r["label"] for r in block}) == len(block)                   # rows are keyed by label
    assert 0.8 <= sc["ledger"]["bytes"] / sc["ledger"]["cap_bytes"] < 0.9
    for doc in (full, sc):
        assert [c["id"] for c in doc["models"]][1:] == registry.ids()
        assert all(c["history"] for c in doc["models"][1:])
    rec = _read("ledger-record-fire.json")
    assert rec["id"] == examples.FIRE_RECORD_ID and rec["mode"] == "live" and rec["status"] == "recorded"
    assert rec["id"] in [r["id"] for r in _read("ledger-list.json")["records"]]
    kinds = {r["product"] for r in _read("ledger-list.json")["records"]}
    assert kinds == {"spread_ensemble", "gauge_forecast", "nwm_series"}


def test_the_flood_fixture_time_is_the_tests() -> None:
    from conftest import FLOOD_FIXTURE_NOW_MS

    assert examples.FLOOD_FIXTURE_NOW_MS == FLOOD_FIXTURE_NOW_MS
