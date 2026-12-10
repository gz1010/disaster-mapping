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
        return {k: ("<size>" if k in ("bytes", "sha256") else _shape(x)) for k, x in v.items()}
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
    for name in ("scorecard-backfilled.json", "ledger-list.json", "ledger-record-fire.json"):
        assert _shape(_read(name)) == _shape(made[name]), f"{name} is {HINT}"


def test_the_examples_show_what_the_pages_need() -> None:
    empty = _read("scorecard-empty.json")
    assert empty["ledger"]["records"] == 0 and {r["state"] for r in empty["live"] + empty["official"]} == {"not_yet_tested"}
    full = _read("scorecard-backfilled.json")
    states = {r["state"] for r in full["live"] + full["official"]}
    assert {"not_yet_tested", "too_few", "truth_not_in"} <= states
    assert any(r["model_status"] == "shadow" for r in full["live"])
    assert [r["kind"] for r in full["official"]] == ["official"] and all(r["kind"] == "model" for r in full["live"])
    assert full["ledger"]["records"] == len(_read("ledger-list.json")["records"]) > 1
    assert [c["id"] for c in full["models"]][1:] == registry.ids()
    assert all(c["history"] for c in full["models"][1:])
    rec = _read("ledger-record-fire.json")
    assert rec["id"] == examples.FIRE_RECORD_ID and rec["mode"] == "live" and rec["status"] == "recorded"
    assert rec["id"] in [r["id"] for r in _read("ledger-list.json")["records"]]
    kinds = {r["product"] for r in _read("ledger-list.json")["records"]}
    assert kinds == {"spread_ensemble", "gauge_forecast", "nwm_series"}


def test_the_flood_fixture_time_is_the_tests() -> None:
    from conftest import FLOOD_FIXTURE_NOW_MS

    assert examples.FLOOD_FIXTURE_NOW_MS == FLOOD_FIXTURE_NOW_MS
