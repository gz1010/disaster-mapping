"""Brief 7 (PLAN-7 3.5, critique F6): tests never write to the real forecast ledger.

A fire run on a copy of ``fixture-live`` with the default test fixtures records into the test's temporary ledger,
and the repository's ``data/ledger/`` gains no file: its listing and modification times are the same before and after.
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path

import fire3d.build.weather_bundle as weather_bundle
from fire3d import bundle, config
from fire3d.ledger import store
from fire3d.spread import ensemble
from test_spread_support import H, make_weather

REAL_LEDGER = Path(os.environ.get("FIRE3D_DATA_DIR") or config.REPO_ROOT / "data") / "ledger"


def _snapshot(d: Path) -> object:
    if not d.exists():
        return "missing"
    return sorted((p.relative_to(d).as_posix(), p.stat().st_mtime_ns, p.stat().st_size) for p in d.rglob("*"))


def test_runs_record_into_the_tests_own_ledger(tmp_data_dir, monkeypatch, fixture_live_bundle) -> None:
    real = REAL_LEDGER.resolve()
    assert Path(config.LEDGER_DIR).resolve() != real
    assert Path(config.LEDGER_DIR).resolve() == (tmp_data_dir / "ledger").resolve()
    before = _snapshot(real)
    bdir = tmp_data_dir / "incidents" / "fixture-live"
    shutil.copytree(fixture_live_bundle, bdir)
    origin = int(bundle.load_manifest(bdir)["time_origin_ms"])

    def two_members(bundle_dir, start_ms, horizon_h, ens, members=None):
        return weather_bundle.MemberList(
            [make_weather(t0=origin - 72 * H, hours=400, speed_kmh=15.0, label=f"member{i:02d}") for i in range(2)],
            source="fixture:synthetic-gfs025", ensemble="gfs025", anchor="hrrr")

    monkeypatch.setattr(weather_bundle, "member_weathers", two_members)
    fm = ensemble.run_forecast(bdir, horizon_h=2, ensemble="gfs025", workers=1)
    rec = store.get(f"fire/fixture-live/{fm.run_id}")
    assert rec is not None and rec["mode"] == "live" and rec["providers"] == ["fixture"]
    assert any((tmp_data_dir / "ledger" / "records").rglob("record.json"))
    assert _snapshot(real) == before


def test_every_test_gets_a_fresh_ledger(_temp_ledger) -> None:
    assert Path(config.LEDGER_DIR) == _temp_ledger and not any(_temp_ledger.iterdir())
    assert Path(config.LEDGER_DIR).resolve() != REAL_LEDGER.resolve()
