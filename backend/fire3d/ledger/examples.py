"""Example answers of the forecast-ledger routes for web tests (PLAN-7 3.5, F8a, N12).

``uv run python -m fire3d.ledger.examples`` (from ``backend/``) writes them into ``web/src/api/__fixtures__/ledger/``;
``backend/tests/test_ledger_fixtures.py`` checks each file against the pydantic contract and against what this module
makes now. They are made in a temporary ledger (never ``data/ledger/``) from the procedural fixture bundles
(``scripts/make_fixture.py``), never from the network:

- ``scorecard-empty.json``: ``GET /api/scorecard`` with nothing recorded, at ``SERVED_MS``;
- ``scorecard-backfilled.json``: the same after ``ledger backfill --include-fixtures`` of ``fixture-live`` (its ready
  run ``fx-001``, a live run) and ``fixture-flood`` (its NWS gauge forecasts and National Water Model series), an hour
  after ``fx-001`` was issued. These are synthetic test data, so they are saved (``ledger.records`` 9) but **not
  counted**: every row reads "Not yet tested" (review R1);
- ``scorecard-states.json``: the Scorecard of a ledger holding example records written directly (made-up
  ``*-example-*`` fires and flood, never real forecasts, never served by the app), at ``SERVED_MS``, so the web tests
  have every state: "Truth not in yet" and "Too few to say" rows, an RRFS-anchored GFS row in testing next to the GFS
  row, an AI row in testing, the no-ensemble row, three weather-at-the-fire rows, the National Water Model row (its
  analysis kept but not counted), the NWS row, ``historical_runs`` 2 and a ledger 85 % full (``warn``);
- ``ledger-list.json``: ``GET /api/ledger`` of the backfilled ledger at the same time;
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
NAMES = ("scorecard-empty.json", "scorecard-backfilled.json", "scorecard-states.json", "ledger-list.json",
         "ledger-record-fire.json")
STATES_FULL = 0.85                           # scorecard-states.json: how full its small ledger is (warn at 0.8)
HOUR = 3_600_000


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


def _example_records(at: int, version: str) -> list[tuple[dict, dict[str, bytes]]]:
    """The made-up records of ``scorecard-states.json`` (``*-example-*`` ids; never real forecasts)."""
    from ..weather import registry
    from . import hooks

    def fire(where: str, run: str, issued: int, models: list[str], mode: str = "live") -> tuple[dict, dict]:
        rec = hooks.base_record(
            id=f"fire/{where}/{run}", hazard="fire", product="spread_ensemble", kind="model", mode=mode,
            where_id=where, where_name="Example Fire", region="OSCC", issuer=hooks.FIRE_ISSUER.format(version=version),
            source="open-meteo", models=models, providers=[hooks.PROVIDER_OPEN_METEO],
            model_status=registry.lowest_status(models), issued_ms=issued, start_ms=issued, end_ms=issued + 72 * HOUR)
        return rec, {"forecast.json": b'{"example": true}\n', "burn_count.u8.npz": b"\x00" * 2048}

    def weather(model: str, issued: int) -> tuple[dict, dict]:
        row = registry.get(model)
        rec = hooks.base_record(
            id=f"weather/2026-example-fire-a/{model}/{issued}", hazard="weather", product="weather_at_fire",
            kind="model", mode="live", where_id="2026-example-fire-a", where_name="Example Fire", region="OSCC",
            issuer=row.issuer, source=f"open-meteo:{row.provider_model}", models=[model], providers=[row.provider],
            model_status=row.status, issued_ms=issued, start_ms=issued, end_ms=issued + 48 * HOUR)
        return rec, {"weather.json": b'{"example": true}\n'}

    def nwm(name: str, issued: int, start: int, end: int) -> tuple[dict, dict]:
        rec = hooks.base_record(
            id=f"nwm/2026-example-flood/100/{name}/{issued}", hazard="flood", product="nwm_series", kind="model",
            mode="live", where_id="2026-example-flood", where_name="Example River flood", issuer=hooks.NWM_ISSUER,
            source="NOAA National Water Model", providers=[hooks.PROVIDER_NWM], issued_ms=issued, start_ms=start,
            end_ms=end)
        return rec, {"series.json": b'{"example": true}\n'}

    def gauge(lid: str, issued: int) -> tuple[dict, dict]:
        rec = hooks.base_record(
            id=f"flood/2026-example-flood/{lid}/{issued}", hazard="flood", product="gauge_forecast", kind="official",
            mode="live", where_id="2026-example-flood", where_name="Example River flood",
            issuer="NWS Example River Forecast Center", source="NOAA National Water Prediction Service",
            providers=[hooks.PROVIDER_NWS], issued_ms=issued, start_ms=issued, end_ms=issued + 48 * HOUR,
            link=f"https://water.noaa.gov/gauges/{lid.lower()}")
        return rec, {"gauge.json": b'{"example": true}\n'}

    a, b, c = (f"2026-example-fire-{x}" for x in "abc")
    d = "2025-example-fire-d"
    # only the registry names a weather model (CONTRACT 18.0): the first 3 km anchor (HRRR) and its fallback in
    # testing (RRFS), the default ensemble (GFS 31) and the ensemble in testing (the AI model)
    anchor, anchor_testing = registry.anchor_ids()[:2]
    ens = registry.default_ensemble("live")
    ens_testing = next(m for m in registry.ensemble_ids() if registry.is_shadow(m))
    return [
        fire(a, "fx-1", at - 100 * HOUR, [ens, anchor]),                      # ended: the default row is "too few"
        fire(a, "fx-2", at - 2 * HOUR, [ens, anchor]),
        fire(b, "fx-1", at - 30 * HOUR, [ens, anchor]),
        fire(b, "fx-2", at - 3 * HOUR, [ens, anchor_testing]),                # RRFS anchor: its own row, in testing
        fire(a, "fx-3", at - 2 * HOUR, [ens_testing, anchor]),                # the AI model, in testing
        fire(c, "fx-1", at - 80 * HOUR, [anchor]),                            # no ensemble (perturbed)
        fire(d, "fx-1", at - 400 * HOUR, [ens, anchor], mode="historical"),   # back-tests: counted apart
        fire(d, "fx-2", at - 390 * HOUR, [ens, anchor], mode="historical"),
        *(weather(m, at - 2 * HOUR) for m in (anchor, ens, ens_testing)),
        nwm("short_range", at - 2 * HOUR, at - HOUR, at + 16 * HOUR),
        nwm("analysis_assimilation", at - 2 * HOUR, at - 25 * HOUR, at - HOUR),   # kept, not counted
        gauge("EXRF1", at - 60 * HOUR),
        gauge("EXRF1", at - 6 * HOUR),
        gauge("EXRF2", at - 6 * HOUR),
    ]


def states_example(at: int = SERVED_MS) -> dict:
    """``scorecard-states.json``: the Scorecard of a temporary ledger holding :func:`_example_records`, at ``at``,
    with a cap that puts it at ``STATES_FULL``."""
    from . import promotions, scorecard, store

    with tempfile.TemporaryDirectory(prefix="ledger-examples-states-") as tmp:
        empty = Path(tmp) / "none"
        with _temp_ledger(empty, empty, at):
            promotions.sync(now=at)
            version = scorecard.backtest_block(_accuracy())["model"].removeprefix("pyretechnics").strip()
            for rec, payloads in _example_records(at, version):
                store.write_record(rec, payloads)
            cap = -(-store.totals(at)["bytes"] * 100 // int(STATES_FULL * 100))      # ceil(bytes / 0.85)
            with mock.patch.object(config, "LEDGER_MAX_BYTES", cap):
                return scorecard.scorecard_answer(now=at)


def _accuracy() -> dict:
    from ..api.records import accuracy_payload

    return accuracy_payload()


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
    out["scorecard-states.json"] = states_example()
    return {name: out[name] for name in NAMES}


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
