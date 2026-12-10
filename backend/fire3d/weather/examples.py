"""Example answers of the brief-7 weather-model routes for web tests (PLAN-7 3.4, N12).

``uv run python -m fire3d.weather.examples`` (from ``backend/``) writes them into ``web/src/api/__fixtures__/models/``,
as the flood roles did in ``__fixtures__/floods/``; ``backend/tests/test_model_fixtures.py`` checks each file against
the pydantic contract and against what this module makes now, so a registry or method change fails that test until
the examples are made again. They come from the procedural fixture bundles (``scripts/make_fixture.py``), never from
the network:

- ``weather-models.json``: ``GET /api/weather-models`` at ``served_ms`` 1796860800000 (2026-12-10 00:00 UTC);
- ``model-compare-fixture-live.json`` and ``fire-weather-outlook-fixture-live.json``: ``fixture-live``;
- ``model-compare-live-only.json``: ``fixture-demo`` (a historical bundle);
- ``model-compare-one-unavailable.json``: ``fixture-live`` with the AI ensemble shown as not fetched.
"""

from __future__ import annotations

import sys
from pathlib import Path

import orjson

from .. import bundle, config
from ..timeutil import zone_of
from . import compare, outlook, registry, synthetic

SERVED_MS = 1796860800000                    # 2026-12-10 00:00 UTC: the credit's year is 2026
OUT_DIR = config.REPO_ROOT / "web" / "src" / "api" / "__fixtures__" / "models"
LIVE_ID = "fixture-live"
HISTORICAL_ID = "fixture-demo"


def _fixture(incident_id: str, root: Path | None) -> tuple[Path, dict]:
    bdir = Path(root if root is not None else config.INCIDENTS_DIR) / incident_id
    m = bundle.load_manifest(bdir)
    if not m:
        raise FileNotFoundError(f"{bdir} missing: run `uv run python scripts/make_fixture.py`")
    return bdir, m


def _ai_ids() -> tuple[str, ...]:
    return tuple(m.id for m in registry.models() if m.role == "ensemble" and m.family == "ai")


def examples(root: Path | None = None) -> dict[str, dict]:
    """File name -> answer dict, from the fixture bundles under ``root`` (default ``config.INCIDENTS_DIR``)."""
    from ..api.weather_models import weather_models_answer

    out: dict[str, dict] = {"weather-models.json": weather_models_answer(SERVED_MS)}
    bdir, m = _fixture(LIVE_ID, root)
    lat, lon = compare.fire_point(m)
    tz = zone_of(m)
    f = synthetic.fixture_fetch(LIVE_ID, bdir, m, lat, lon, tz)
    out["model-compare-fixture-live.json"] = compare.compare_response(f)
    out["fire-weather-outlook-fixture-live.json"] = outlook.outlook_response(f)
    one = synthetic.fixture_fetch(LIVE_ID, bdir, m, lat, lon, tz, unavailable=_ai_ids())
    out["model-compare-one-unavailable.json"] = compare.compare_response(one)
    _, hm = _fixture(HISTORICAL_ID, root)
    out["model-compare-live-only.json"] = compare.live_only_compare(HISTORICAL_ID, hm)
    return out


def encode(doc: dict) -> bytes:
    """Indented JSON for the small answers; one line for the hourly ones (about 80 KB instead of 200 KB)."""
    hourly = bool(doc.get("t_ms")) or bool(doc.get("days"))
    opt = orjson.OPT_SERIALIZE_NUMPY | (0 if hourly else orjson.OPT_INDENT_2)
    return orjson.dumps(doc, option=opt) + b"\n"


def write(out_dir: Path = OUT_DIR) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    written = []
    for name, doc in examples().items():
        p = out_dir / name
        p.write_bytes(encode(doc))
        written.append(p)
    return written


if __name__ == "__main__":
    for p in write(Path(sys.argv[1]) if len(sys.argv) > 1 else OUT_DIR):
        print(p)
