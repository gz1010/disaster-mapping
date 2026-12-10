"""weather/registry.py (brief 7, PLAN-7 3.1): the one table of weather models, read by every model list.

Checks the six allowed rows, that the run literal and the registry cannot drift (Python and TypeScript), that a
not-allowed row is listed nowhere, never requested and never selectable (a fake row, in memory only: the registry
has no such row), the contract dicts, and the exact grep of PLAN-7 7.1 M2 (no other backend file names a model).
"""

from __future__ import annotations

import dataclasses
import re
import typing
from pathlib import Path

import httpx
import pytest

import fire3d.build.weather_bundle as weather_bundle
from fire3d import config
from fire3d import http as fhttp
from fire3d.contracts import EnsembleKind, EnsembleRequest, ForecastDriver, WeatherModelInfo, validate_strict
from fire3d.sources.weather import OpenMeteoSource, deterministic_models
from fire3d.spread import ensemble as spread_ensemble
from fire3d.timeutil import HOUR_MS, iso_to_ms
from fire3d.weather import copy as wcopy
from fire3d.weather import registry

BACKEND = Path(__file__).resolve().parents[1]
TYPES_TS = config.REPO_ROOT / "web" / "src" / "api" / "types.ts"
MODEL_IDS_RE = re.compile(r"[\"'](gfs025|ecmwf_ifs025|ecmwf_aifs025|gfs_hrrr|gfs_seamless|ncep_rrfs_conus|rrfs_conus)[\"']")


def _fake_blocked_row() -> registry.WeatherModel:
    """A not-allowed ensemble row (in memory only; D1: such a row is listed nowhere and never requested)."""
    base = registry.get(registry.ensemble_ids()[0])
    return dataclasses.replace(base, id="blocked_test_model", label="Blocked test model", short_label="Blocked",
                               provider_model="blocked_test_token", allowed=False,
                               not_allowed_reason="test row: the project may not use this model")


@pytest.fixture
def blocked(monkeypatch) -> registry.WeatherModel:
    row = _fake_blocked_row()
    monkeypatch.setattr(registry, "ROWS", (*registry.ROWS, row))
    return row


# --- the table ----------------------------------------------------------------------------------------------------
def test_six_allowed_rows_in_order() -> None:
    rows = registry.models()
    assert len(rows) == 6 and all(m.allowed for m in rows)
    assert len({m.id for m in rows}) == 6 and len({m.provider_model for m in rows}) == 6
    assert [m.role for m in rows] == ["anchor", "anchor", "fill", "ensemble", "ensemble", "ensemble"]
    assert registry.anchor_order() == ["hrrr", "rrfs_conus", "gfs_seamless"]
    assert registry.anchor_ids() == ["hrrr", "rrfs_conus"] and registry.fill_id() == "gfs_seamless"
    assert registry.ensemble_ids() == ("gfs025", "ecmwf_ifs025", "ecmwf_aifs025")
    assert registry.ensemble_kinds() == ("gfs025", "ecmwf_ifs025", "ecmwf_aifs025", "perturbed", "none")
    assert not any("weathernext" in m.id or "weathernext" in m.provider_model for m in registry.models(allowed_only=False))
    assert not any("google" in (m.issuer + m.provider).lower() for m in registry.models(allowed_only=False))


def test_rows_carry_credit_terms_and_status() -> None:
    for m in registry.models():
        assert m.provider == registry.OPEN_METEO and m.needs_secret is None
        assert m.credit and m.credit_url.startswith("https://") and m.terms_url.startswith("https://")
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", m.terms_checked)
        assert m.status in registry.STATUS_RANK and m.members >= 1 and m.reach_h > 0 and m.grid_km > 0
        assert m.note and "safe" not in m.note.lower() and "better" not in m.note.lower()
        assert m.selectable == (m.role == "ensemble")
    assert registry.get("ecmwf_aifs025").family == "ai" and registry.is_shadow("ecmwf_aifs025")
    assert registry.is_shadow("rrfs_conus") and not registry.is_shadow("hrrr")
    assert [m.id for m in registry.models() if m.family == "ai"] == ["ecmwf_aifs025"]
    assert registry.get("gfs025").status == "default" and registry.get("ecmwf_ifs025").status == "shown"
    assert registry.members("gfs025") == 31 and registry.members("ecmwf_ifs025") == registry.members("ecmwf_aifs025") == 51
    assert registry.get("ecmwf_aifs025").step_h == 6 and not registry.get("ecmwf_aifs025").has_gusts


def test_lookup_helpers() -> None:
    assert registry.provider_model("hrrr") == "gfs_hrrr" and registry.token_of("ncep_rrfs_conus") == "rrfs_conus"
    assert registry.token_of("not_a_token") is None and registry.find("nope") is None
    with pytest.raises(registry.UnknownModel):
        registry.get("nope")
    assert registry.default_ensemble("live") == "gfs025" and registry.default_ensemble("historical") == "perturbed"
    assert registry.label("rrfs_conus") == "NOAA RRFS (3 km)"
    assert registry.lowest_status(["gfs025", "hrrr"]) == "default"
    assert registry.lowest_status(["ecmwf_ifs025", "hrrr"]) == "shown"
    assert registry.lowest_status(["ecmwf_aifs025", "hrrr"]) == "shadow"       # an AIFS driver on the HRRR anchor
    assert registry.lowest_status(["gfs025", "rrfs_conus"]) == "shadow"        # an RRFS-anchored GFS run
    assert registry.lowest_status([]) is None
    assert deterministic_models() == ("gfs_hrrr", "gfs_seamless")


def test_anchor_from_source() -> None:
    assert registry.anchor_from_source("open-meteo:gfs_hrrr+gfs_seamless") == "hrrr"
    assert registry.anchor_from_source("open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless") == "rrfs_conus"
    assert registry.anchor_from_source("open-meteo:gfs_seamless") == "gfs_seamless"
    assert registry.anchor_from_source("open-meteo:historical-forecast+forecast:gfs_hrrr+gfs_seamless+era5") == "hrrr"
    assert registry.anchor_from_source("fixture:synthetic") == "hrrr"          # older / synthetic: HRRR-anchored
    assert registry.anchor_from_source("") == "hrrr"


def test_credit_year_and_contract_dicts() -> None:
    issued = iso_to_ms("2027-01-02T00:00:00Z")
    c = registry.credit("ecmwf_aifs025", issued)
    assert c.startswith("© 2027 European Centre for Medium-Range Weather Forecasts (ECMWF).") and "{year}" not in c
    assert "Weather data by Open-Meteo.com." in c
    for mid in registry.ids():
        info = registry.info(mid, issued)
        validate_strict(WeatherModelInfo, info)
        assert set(info) == set(WeatherModelInfo.model_fields) and "{year}" not in info["credit"]
        d = registry.driver(mid, issued, init_ms=issued - 6 * HOUR_MS)
        validate_strict(ForecastDriver, d)
        assert set(d) == set(ForecastDriver.model_fields) and d["init_ms"] == issued - 6 * HOUR_MS
    assert registry.driver("gfs025", issued)["init_ms"] is None


def test_copy_strings_name_no_model_id_and_never_reassure() -> None:
    texts = [v for k, v in vars(wcopy).items() if k.isupper() and isinstance(v, str)]
    assert len(texts) >= 7
    for t in texts:
        assert not MODEL_IDS_RE.search(t)
        low = t.lower()
        assert "safe" not in low and "low risk" not in low and "better" not in low
    assert wcopy.ANCHOR_WARNINGS == (wcopy.ANCHOR_RRFS_USED, wcopy.ANCHOR_RRFS_AFTER_ERROR, wcopy.ANCHOR_GFS_ONLY)
    assert "In testing: not yet scored." in wcopy.AIFS_NOTE
    assert wcopy.compare_out_of_reach("AIFS", 360) == "AIFS reaches 360 hours ahead; later hours are empty."


# --- the literal and the registry cannot drift -----------------------------------------------------------------------
def test_python_literals_equal_the_registry() -> None:
    assert tuple(typing.get_args(EnsembleKind)) == registry.ensemble_kinds()
    assert tuple(typing.get_args(EnsembleRequest)) == ("auto", *registry.ensemble_kinds())


def test_typescript_literal_equals_the_registry() -> None:
    ts = TYPES_TS.read_text()
    m = re.search(r"export type EnsembleKind\s*=\s*([^\n]+)", ts)
    assert m, "EnsembleKind not found in types.ts"
    assert tuple(re.findall(r"'([^']+)'", m.group(1))) == registry.ensemble_kinds()
    assert re.search(r"export type EnsembleRequest\s*=\s*'auto'\s*\|\s*EnsembleKind\b", ts)


def test_every_model_list_reads_the_registry() -> None:
    """cli and validate choices, resolve_ensemble (build and spread) and the default member counts."""
    from fire3d import cli
    from fire3d.spread import validate

    parser = cli.build_parser()
    for kind in ("auto", *registry.ensemble_kinds()):
        assert parser.parse_args(["forecast", "x", "--ensemble", kind]).ensemble == kind
        assert parser.parse_args(["hindcast", "x", "--start", "2026-10-01", "--ensemble", kind]).ensemble == kind
    for bad in ("weathernext", "weathernext3", "hrrr"):
        with pytest.raises(SystemExit):
            parser.parse_args(["forecast", "x", "--ensemble", bad])
        with pytest.raises(SystemExit):
            validate.main(["hindcast", "x", "--ensemble", bad])
    for kind in registry.ensemble_ids():
        assert weather_bundle.resolve_ensemble(kind, "live") == kind
        assert spread_ensemble.resolve_ensemble("live", kind) == kind
        assert weather_bundle.default_members(kind) == registry.members(kind)
    assert weather_bundle.default_members("perturbed") == 31 and weather_bundle.default_members("none") == 1
    assert weather_bundle.resolve_ensemble("auto", "live") == spread_ensemble.resolve_ensemble("live", "auto") == "gfs025"
    assert weather_bundle.ensemble_kinds() == registry.ensemble_kinds()


def test_exact_grep_names_models_only_in_the_registry() -> None:
    """PLAN-7 7.1 M2 (F14): the quoted model ids appear only in weather/registry.py and the two Literal lines."""
    hits: list[str] = []
    for path in sorted((BACKEND / "fire3d").rglob("*.py")):
        rel = path.relative_to(BACKEND).as_posix()
        for n, line in enumerate(path.read_text().splitlines(), 1):
            if MODEL_IDS_RE.search(line):
                hits.append(f"{rel}:{n}:{line.strip()[:60]}")
    outside = [h for h in hits if not h.startswith("fire3d/weather/registry.py:")]
    assert [h.split(":")[0] for h in outside] == ["fire3d/contracts.py"] * 2, outside
    assert outside[0].split(":", 2)[2].startswith("EnsembleKind = Literal[")
    assert outside[1].split(":", 2)[2].startswith("EnsembleRequest = Literal[")


# --- a not-allowed row: listed nowhere, never requested, never selectable (fake row, in memory) --------------------
def test_not_allowed_row_is_listed_nowhere(blocked) -> None:
    rid = blocked.id
    assert registry.find(rid) is None and registry.find(rid, allowed_only=False) is blocked
    with pytest.raises(registry.UnknownModel):
        registry.get(rid)
    assert rid not in registry.ids() and rid in registry.ids(allowed_only=False)
    assert rid not in registry.ensemble_ids() and rid not in registry.ensemble_kinds()
    assert not registry.is_ensemble(rid) and not blocked.selectable
    assert registry.token_of(blocked.provider_model) is None
    assert len(registry.models()) == 6 and registry.default_ensemble("live") == "gfs025"
    with pytest.raises(registry.UnknownModel):
        registry.driver(rid, 0)
    with pytest.raises(registry.UnknownModel):
        registry.info(rid)


def test_not_allowed_row_is_never_requested(blocked, tmp_data_dir, monkeypatch) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(500)

    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(handler))
    a = iso_to_ms("2026-10-16T00:00:00Z")
    with pytest.raises(ValueError):
        OpenMeteoSource().ensemble([(38.5, -122.5)], a, a + 24 * HOUR_MS, blocked.id)
    with pytest.raises(ValueError):
        weather_bundle.resolve_ensemble(blocked.id, "live")
    with pytest.raises(ValueError):
        spread_ensemble.resolve_ensemble("live", blocked.id)
    assert calls == []


def test_a_row_turned_not_allowed_disappears_everywhere(monkeypatch) -> None:
    """Flipping an existing row to not allowed removes it from every list (no other file to edit)."""
    aifs = registry.ensemble_ids()[-1]
    monkeypatch.setattr(registry, "ROWS", tuple(dataclasses.replace(m, allowed=False) if m.id == aifs else m
                                                for m in registry.ROWS))
    assert aifs not in registry.ensemble_kinds() and aifs not in weather_bundle.ensemble_kinds()
    with pytest.raises(ValueError):
        spread_ensemble.resolve_ensemble("live", aifs)
