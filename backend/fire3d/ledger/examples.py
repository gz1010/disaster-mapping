"""Example answers of the forecast-ledger routes for web tests (PLAN-7 3.5, F8a, N12).

``uv run python -m fire3d.ledger.examples`` (from ``backend/``) writes them into ``web/src/api/__fixtures__/ledger/``;
``backend/tests/test_ledger_fixtures.py`` checks each file against the pydantic contract and against what this module
makes now. They are made in a temporary ledger (never ``data/ledger/``) from the procedural fixture bundles
(``scripts/make_fixture.py``), never from the network:

- ``scorecard-empty.json``: ``GET /api/scorecard`` with nothing recorded, at ``SERVED_MS``;
- ``scorecard-backfilled.json``: the same after ``ledger backfill`` of ``fixture-live`` (its ready run ``fx-001``, a
  live run) and ``fixture-flood`` (its NWS gauge forecasts and National Water Model series), an hour after ``fx-001``
  was issued: its row reads "Truth not in yet", the flood rows (made at ``FLOOD_FIXTURE_NOW_MS``, as the tests make
  them) "Too few to say", the other ensembles "Not yet tested";
- ``ledger-list.json``: ``GET /api/ledger`` of that ledger at the same time;
- ``ledger-record-fire.json``: ``GET /api/ledger/fire/fixture-live/fx-001``.

``fixture-live`` is made at the moment ``make_fixture.py`` runs, so its times move when it is made again (the test
then compares everything but the times, sizes and checksums). ``fixture-flood`` is made here, in a temporary folder,
at the fixed time the tests use.
"""

from __future__ import annotations

import contextlib
import sys
import tempfile
from collections.abc import Iterator
from pathlib import Path
from unittest import mock

import orjson

from .. import config

SERVED_MS = 1796860800000                    # 2026-12-10 00:00 UTC (as the weather-model examples)
FLOOD_FIXTURE_NOW_MS = 1793815200000         # 2026-11-04 18:00 UTC: tests/conftest.py's flood fixture time
OUT_DIR = config.REPO_ROOT / "web" / "src" / "api" / "__fixtures__" / "ledger"
DEFAULT_CAP_BYTES = 1024 * 1024 * 1024       # FIRE3D_LEDGER_MAX_MB's default
LIVE_ID = "fixture-live"
FLOOD_ID = "fixture-flood"
FIRE_RECORD_ID = f"fire/{LIVE_ID}/fx-001"
NAMES = ("scorecard-empty.json", "scorecard-backfilled.json", "ledger-list.json", "ledger-record-fire.json")


@contextlib.contextmanager
def _temp_ledger(incidents: Path, floods: Path, at: int) -> Iterator[None]:
    """A temporary ledger on a fixed clock: the fixture folders as the data, ``recorded_ms`` at ``at``, no commit id,
    no housekeeping pass."""
    from . import hooks

    with tempfile.TemporaryDirectory(prefix="ledger-examples-") as tmp, contextlib.ExitStack() as st:
        for name, value in (("LEDGER_DIR", Path(tmp) / "ledger"), ("LEDGER_ENABLED", True),
                            ("LEDGER_MAX_BYTES", DEFAULT_CAP_BYTES), ("INCIDENTS_DIR", incidents),
                            ("FLOODS_DIR", floods)):
            st.enter_context(mock.patch.object(config, name, value))
        st.enter_context(mock.patch.object(hooks, "now_ms", lambda: at))
        st.enter_context(mock.patch.object(hooks, "app_commit", lambda: None))
        st.enter_context(mock.patch.object(hooks, "_after_write", lambda: None))
        yield


def backfill_time(incidents: Path) -> int:
    """An hour after ``fx-001`` was issued (at least ``SERVED_MS``)."""
    fdoc = orjson.loads((incidents / LIVE_ID / "forecasts" / "fx-001" / "forecast.json").read_bytes())
    return max(SERVED_MS, int(fdoc["issued_ms"]) + 3_600_000)


def build_flood_fixture(root: Path) -> Path:
    """``<root>/floods/fixture-flood`` made by ``scripts/make_fixture.py`` at ``FLOOD_FIXTURE_NOW_MS`` (every request
    refused, as in the tests); returns ``<root>/floods``."""
    import importlib.util

    import httpx

    from .. import http as fhttp

    path = config.REPO_ROOT / "backend" / "scripts" / "make_fixture.py"
    spec = importlib.util.spec_from_file_location("make_fixture_for_ledger_examples", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    with mock.patch.object(fhttp, "_transport", httpx.MockTransport(lambda r: httpx.Response(599))):
        mod.build_flood_fixture(root, FLOOD_FIXTURE_NOW_MS)
    return root / "floods"


def examples(incidents: Path | None = None, floods: Path | None = None) -> dict[str, dict]:
    """File name -> answer dict, from ``<incidents>/fixture-live`` (default: the data folder's) and
    ``<floods>/fixture-flood`` (made at ``FLOOD_FIXTURE_NOW_MS``)."""
    from ..api.ledger import ledger_list_answer
    from . import hooks, promotions, scorecard, store

    incidents = Path(incidents if incidents is not None else config.INCIDENTS_DIR)
    floods = Path(floods if floods is not None else config.FLOODS_DIR)   # callers pass the fixed-time fixture
    for d in (incidents / LIVE_ID, floods / FLOOD_ID):
        if not (d / "manifest.json").is_file():
            raise FileNotFoundError(f"{d} missing: run `uv run python scripts/make_fixture.py`")
    out: dict[str, dict] = {}
    at = backfill_time(incidents)
    with _temp_ledger(incidents, floods, at):
        out["scorecard-empty.json"] = scorecard.scorecard_answer(now=SERVED_MS)
        promotions.sync(now=at)
        if not hooks.ensure_fire_run(incidents / LIVE_ID, "fx-001"):
            raise RuntimeError(f"{FIRE_RECORD_ID} was not recorded")
        hooks.record_flood_bundle(FLOOD_ID, floods / FLOOD_ID)
        out["scorecard-backfilled.json"] = scorecard.scorecard_answer(now=at)
        out["ledger-list.json"] = ledger_list_answer({}, 50, None, served_ms=at)
        out["ledger-record-fire.json"] = store.get(FIRE_RECORD_ID) or {}
    return out


def encode(doc: dict) -> bytes:
    return orjson.dumps(doc, option=orjson.OPT_INDENT_2) + b"\n"


def write(out_dir: Path = OUT_DIR) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    written = []
    with tempfile.TemporaryDirectory(prefix="ledger-examples-flood-") as tmp:
        made = examples(None, build_flood_fixture(Path(tmp)))
    for name, doc in made.items():
        p = out_dir / name
        p.write_bytes(encode(doc))
        written.append(p)
    return written


if __name__ == "__main__":
    for p in write(Path(sys.argv[1]) if len(sys.argv) > 1 else OUT_DIR):
        print(p)
