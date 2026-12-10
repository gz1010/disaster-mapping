"""Brief 7 contracts (PLAN-7 section 4, CONTRACT 18.1): contracts.py <-> web/src/api/modelTypes.ts and types.ts parity.

For every TS interface of ``modelTypes.ts`` the Python model has the same field names and the same optional /
required marks; every string-literal union, named or inline, has the same values on both sides. ``types.ts``
re-exports the file. The three fire types brief 7 changed (critique F3) are checked field by field too:
``ForecastManifest``'s inline ``weather`` (Python ``ForecastWeather``), ``ForecastLayers`` and ``ForecastSummary``, and
the ``EnsembleKind`` / ``EnsembleRequest`` literals. Until brief 7 no parity test read ``types.ts`` for fire types.
"""

from __future__ import annotations

import re
import types
import typing
from typing import Any, Literal, get_args, get_origin

import pytest
from pydantic import BaseModel

from fire3d import config, contracts
from fire3d.contracts import contract_problems, dump

MODEL_TS_PATH = config.REPO_ROOT / "web" / "src" / "api" / "modelTypes.ts"
TYPES_TS_PATH = config.REPO_ROOT / "web" / "src" / "api" / "types.ts"


def _strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    return re.sub(r"//[^\n]*", "", text)


def _interfaces(text: str) -> dict[str, tuple[str | None, str]]:
    """name -> (base interface or None, body)."""
    out: dict[str, tuple[str | None, str]] = {}
    for m in re.finditer(r"export interface (\w+)(?:<[^>{]*>)?(?:\s+extends\s+(\w+))?\s*\{", text):
        i, depth = m.end(), 1
        while depth:
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        out[m.group(1)] = (m.group(2), text[m.end():i - 1])
    return out


def _fields(body: str) -> dict[str, tuple[bool, str]]:
    """Top-level fields of an interface or inline object body: name -> (optional, type text)."""
    parts, depth, cur = [], 0, ""
    for ch in body:
        if ch in "{[(<":
            depth += 1
        elif ch in "}])>":
            depth -= 1
        if depth == 0 and ch in ";\n":
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    parts.append(cur)
    out: dict[str, tuple[bool, str]] = {}
    for p in parts:
        m = re.match(r"\s*(\w+)(\?)?\s*:\s*(.*)", p, flags=re.DOTALL)
        if m:
            out[m.group(1)] = (bool(m.group(2)), m.group(3).strip())
    return out


def _aliases(text: str) -> dict[str, str]:
    """``export type X = ...`` (one line or a leading-``|`` continuation) -> right-hand side."""
    out: dict[str, str] = {}
    lines = text.splitlines()
    for i, ln in enumerate(lines):
        m = re.match(r"\s*export type (\w+)\s*=\s*(.*)", ln)
        if not m:
            continue
        rhs = [m.group(2)]
        j = i + 1
        while j < len(lines) and lines[j].strip().startswith("|"):
            rhs.append(lines[j].strip())
            j += 1
        out[m.group(1)] = " ".join(" ".join(rhs).split())
    return out


def _py_fields(model: type[BaseModel]) -> dict[str, bool]:
    return {n: not f.is_required() for n, f in model.model_fields.items()}


def _literal_values(tp: Any) -> set[Any] | None:
    """Every Literal value inside an annotation (None excluded); None when it holds no Literal."""
    vals: set[Any] = set()
    found = False
    stack = [tp]
    while stack:
        t = stack.pop()
        if get_origin(t) is Literal:
            found = True
            vals.update(get_args(t))
        elif get_origin(t) in (typing.Union, types.UnionType, list):
            stack.extend(get_args(t))
    return vals if found else None


def _ts_literals(type_text: str) -> set[Any] | None:
    """The values of a literal-only TS union (``'a' | 'b' | null``); None for any other type."""
    text = " ".join(type_text.split())
    if text.endswith("[]"):
        inner = text[:-2].strip()
        text = inner[1:-1] if inner.startswith("(") and inner.endswith(")") else inner
    toks = [t.strip() for t in text.split("|") if t.strip()]
    vals: set[Any] = set()
    for t in toks:
        if t == "null":
            continue
        if re.fullmatch(r"'[^']*'", t):
            vals.add(t[1:-1])
        elif re.fullmatch(r"\d+", t):
            vals.add(int(t))
        elif t in ("true", "false"):
            vals.add(t == "true")
        else:
            return None
    return vals or None


SRC = _strip_comments(MODEL_TS_PATH.read_text())
IFACES = _interfaces(SRC)
ALIASES = _aliases(SRC)
TYPES_SRC = _strip_comments(TYPES_TS_PATH.read_text())
TYPES_IFACES = _interfaces(TYPES_SRC)
TYPES_ALIASES = _aliases(TYPES_SRC)


def _all_fields(name: str, ifaces: dict[str, tuple[str | None, str]] = IFACES) -> dict[str, tuple[bool, str]]:
    base, body = ifaces[name]
    out = dict(_all_fields(base, ifaces)) if base else {}
    out.update(_fields(body))
    return out


def _alias_values(rhs: str) -> set[Any] | None:
    """A literal union that may name other aliases of modelTypes.ts or types.ts (``'auto' | EnsembleKind``)."""
    vals: set[Any] = set()
    for tok in (t.strip() for t in rhs.split("|") if t.strip()):
        named = ALIASES.get(tok) or TYPES_ALIASES.get(tok)
        sub = _alias_values(named) if named else _ts_literals(tok)
        if sub is None:
            return None
        vals |= sub
    return vals or None


# ------------------------------------------------------------------------------------------------------------------
# modelTypes.ts <-> contracts.py
# ------------------------------------------------------------------------------------------------------------------
def test_types_ts_reexports_the_model_types() -> None:
    raw = TYPES_TS_PATH.read_text()
    assert "export * from './modelTypes'" in raw
    assert "import type { ForecastDriver } from './modelTypes'" in raw
    assert "import type { AccuracyStatus } from './types'" in MODEL_TS_PATH.read_text()


def test_every_ts_interface_has_a_python_model() -> None:
    missing = sorted(n for n in IFACES if not isinstance(getattr(contracts, n, None), type))
    assert not missing, missing
    assert len(IFACES) >= 24                      # PLAN-7 4.2 and 4.3: 24 interfaces


@pytest.mark.parametrize("ts_name", sorted(IFACES))
def test_field_names_and_optionality(ts_name: str) -> None:
    model = getattr(contracts, ts_name)
    ts = _all_fields(ts_name)
    py = _py_fields(model)
    assert set(ts) == set(py), f"{ts_name}: only TS {sorted(set(ts) - set(py))}, only Python {sorted(set(py) - set(ts))}"
    for name, (optional, _) in ts.items():
        assert optional == py[name], f"{ts_name}.{name}: TS optional={optional}, Python optional={py[name]}"


@pytest.mark.parametrize("alias", sorted(ALIASES))
def test_named_unions_match(alias: str) -> None:
    ts_vals = _ts_literals(ALIASES[alias])
    assert ts_vals is not None, f"{alias} is not a literal union: {ALIASES[alias]}"
    py = getattr(contracts, alias, None)
    assert py is not None, f"contracts.{alias} missing"
    assert _literal_values(py) == ts_vals, alias


def _field_cases() -> list[tuple[str, str, str]]:
    out = []
    for name in sorted(IFACES):
        for f, (_, text) in _all_fields(name).items():
            if _ts_literals(text) is not None:
                out.append((name, f, text))
    return out


def test_inline_unions_match() -> None:
    """Inline literal unions (none in brief 7's shapes today; a later additive one is checked here)."""
    for ts_name, field, text in _field_cases():
        py = _literal_values(getattr(contracts, ts_name).model_fields[field].annotation)
        assert py == _ts_literals(text), f"{ts_name}.{field}: TS {text}"


def test_named_union_fields_use_the_same_alias() -> None:
    """A TS field typed by a named union (``status: ModelStatus``, ``disagree: CompareVariable[]``) has the same
    values in Python; ``AccuracyStatus`` comes from types.ts."""
    checked = 0
    for name in sorted(IFACES):
        model = getattr(contracts, name)
        for f, (_, text) in _all_fields(name).items():
            alias = " ".join(text.split()).replace("| null", "").strip().removesuffix("[]")
            rhs = ALIASES.get(alias) or TYPES_ALIASES.get(alias)
            if rhs is not None:
                assert _literal_values(model.model_fields[f].annotation) == _ts_literals(rhs), f"{name}.{f}"
                checked += 1
    assert checked >= 25


def test_brief7_fields_the_critique_added() -> None:
    """PLAN-7 7.1 M1: the fields the plan review added are present on both sides."""
    assert _all_fields("CompareThresholds")["sample_hours_utc"] == (False, "number[]")
    assert _all_fields("LedgerTotals")["warn"] == (False, "boolean")
    assert _all_fields("Scorecard")["historical_runs"] == (False, "number")
    assert _all_fields("LedgerRecord")["mode"] == (False, "LedgerMode")
    assert _literal_values(contracts.LedgerMode) == {"live", "historical"}
    assert "allowed" not in _all_fields("WeatherModelInfo") and "not_allowed_reason" not in _all_fields("WeatherModelInfo")


# ------------------------------------------------------------------------------------------------------------------
# The three changed fire types of types.ts (PLAN-7 4.1, critique F3)
# ------------------------------------------------------------------------------------------------------------------
FIRE_CASES = {
    "ForecastSummary": contracts.ForecastSummary,
    "ForecastLayers": contracts.ForecastLayers,
}


@pytest.mark.parametrize("ts_name", sorted(FIRE_CASES))
def test_changed_fire_types_match(ts_name: str) -> None:
    ts = _all_fields(ts_name, TYPES_IFACES)
    py = _py_fields(FIRE_CASES[ts_name])
    assert set(ts) == set(py), f"{ts_name}: only TS {sorted(set(ts) - set(py))}, only Python {sorted(set(py) - set(ts))}"
    for name, (optional, _) in ts.items():
        assert optional == py[name], f"{ts_name}.{name}: TS optional={optional}, Python optional={py[name]}"


def test_forecast_manifest_inline_weather_matches() -> None:
    text = _all_fields("ForecastManifest", TYPES_IFACES)["weather"][1]
    ts = _fields(text[text.index("{") + 1:text.rindex("}")])
    py = _py_fields(contracts.ForecastWeather)
    assert set(ts) == set(py), f"only TS {sorted(set(ts) - set(py))}, only Python {sorted(set(py) - set(ts))}"
    for name, (optional, _) in ts.items():
        assert optional == py[name], f"ForecastManifest.weather.{name}"
    assert ts["drivers"] == (True, "ForecastDriver[]")
    assert set(_all_fields("ForecastManifest", TYPES_IFACES)) == set(contracts.ForecastManifest.model_fields)


def test_ensemble_literals_match() -> None:
    kind = _alias_values(TYPES_ALIASES["EnsembleKind"])
    assert kind == _literal_values(contracts.EnsembleKind)
    assert "ecmwf_aifs025" in kind
    assert _alias_values(TYPES_ALIASES["EnsembleRequest"]) == _literal_values(contracts.EnsembleRequest)
    for bad in ("weathernext", "weathernext3"):          # the Google rule (BRIEF-7 decision 1a)
        assert bad not in _literal_values(contracts.EnsembleRequest)


# ------------------------------------------------------------------------------------------------------------------
# Behaviour of the models (strict checks; optional fields omitted from dumps)
# ------------------------------------------------------------------------------------------------------------------
DRIVER = {"id": "ecmwf_aifs025", "label": "ECMWF AIFS 51 (AI)", "family": "ai", "issuer": "ECMWF", "members": 51,
          "grid_km": 25.0, "step_h": 6, "status": "shadow", "credit": "c", "credit_url": "https://www.ecmwf.int/",
          "init_ms": None}


def test_forecast_weather_and_summary_new_fields() -> None:
    old = {"source": "open-meteo:gfs_hrrr+gfs_seamless", "ensemble": "gfs025", "members": 31}
    assert contract_problems(contracts.ForecastWeather, old) == []                 # a run made before brief 7
    assert set(dump(contracts.ForecastWeather.model_validate(old))) == set(old)    # nothing new appears in dumps
    new = {**old, "ensemble": "ecmwf_aifs025", "members": 51, "drivers": [DRIVER], "anchor": "hrrr",
           "anchor_label": "NOAA HRRR (3 km)"}
    assert contract_problems(contracts.ForecastWeather, new) == []
    assert contract_problems(contracts.ForecastWeather, {**new, "drivers": [{**DRIVER, "status": "beta"}]})
    assert contract_problems(contracts.ForecastWeather, {**new, "ensemble": "weathernext3"})
    summ = {"run_id": "fc-x", "status": "ready", "issued_ms": 1, "start_ms": 1, "horizon_h": 72, "ensemble": "gfs025",
            "members": 31, "file": "forecasts/fc-x/forecast.json"}
    assert "anchor" not in dump(contracts.ForecastSummary.model_validate(summ))
    assert dump(contracts.ForecastSummary.model_validate({**summ, "anchor": "rrfs_conus"}))["anchor"] == "rrfs_conus"
    layer = {"file": "f.bin", "grid": "fire", "dtype": "uint8", "description": "d"}
    layers = {k: {**layer, "dtype": "float32"} for k in ("arrival_p10", "arrival_p50", "arrival_p90", "burn_probability",
                                                       "flame_length_p50")}
    assert contract_problems(contracts.ForecastLayers, layers) == []
    assert contract_problems(contracts.ForecastLayers, {**layers, "burned_count_24h": layer, "burned_count_48h": layer}) == []


def test_compare_and_scorecard_validate_strictly() -> None:
    band = {"p10": [1.0, None], "p50": [2.0, None], "p90": [3.0, None]}
    model = {"id": "gfs025", "label": "GFS 31", "family": "physics", "role": "ensemble", "status": "default",
             "members": 31, "grid_km": 25.0, "step_h": 3, "state": "ok", "reason": None, "fetched_ms": 1,
             "wind_ms": band, "rh_pct": band, "temp_c": None, "precip_mm": None}
    resp = {"incident_id": "fixture-live", "state": "ok", "reason": None, "lat": 34.0, "lon": -118.0,
            "time_zone": "America/Los_Angeles", "t_ms": [0, 3600000], "models": [model],
            "days": [{"date": "2026-12-11", "start_ms": 0, "end_ms": 1, "families": [
                {"family": "physics", "models": ["gfs025"], "wind_p50_max_ms": 2.0, "rh_p50_min_pct": None,
                 "temp_p50_max_c": None}], "disagree": ["wind"], "complete": False}],
            "thresholds": {"wind_ms": 3.0, "rh_pct": 10.0, "temp_c": 3.0, "sample_hours_utc": [0, 6, 12, 18]},
            "source": "fixture:synthetic", "fetched_ms": None, "expires_ms": None}
    assert contract_problems(contracts.ModelCompareResponse, resp) == []
    assert contract_problems(contracts.ModelCompareResponse, {**resp, "state": "maybe"})
    bad_day = {**resp["days"][0], "disagree": ["gusts"]}
    assert contract_problems(contracts.ModelCompareResponse, {**resp, "days": [bad_day]})
    totals = {"records": 0, "bytes": 0, "cap_bytes": 1, "oldest_ms": None, "newest_ms": None, "warn": False}
    card = {"id": "hrrr", "title": "t", "kind": "weather_model", "maker": "NOAA", "status": "default", "what": "w",
            "inputs": [], "tested_on": "x", "known_limits": [], "licence": "l", "credit": "c", "terms_url": "u",
            "last_tested": None, "history": [{"at_ms": 1, "model_id": "hrrr", "from_status": None, "to_status": "default",
                                              "app_version": "0.1", "reason": "r"}]}
    sc = {"generated_ms": 1, "metrics_version": 1, "enabled": True, "min_events": 2, "min_forecasts": 16,
          "backtest": {"model": "m", "metric": "growth_sorensen", "leads_h": [12, 24], "weather": "w", "min_fires": 2,
                       "min_leads": 16, "generated_ms": 1, "regions": [
                           {"region_id": "OSCC", "region_name": "Southern California", "status": "tested",
                            "in_sample": True, "n_fires": 3, "n_leads": 20, "growth_sorensen": 0.4,
                            "growth_ratio_median": None}]},
          "live": [], "official": [], "historical_runs": 0, "models": [card], "ledger": totals}
    assert contract_problems(contracts.Scorecard, sc) == []
    assert contract_problems(contracts.Scorecard, {k: v for k, v in sc.items() if k != "historical_runs"})
    assert contract_problems(contracts.Scorecard, {**sc, "ledger": {**totals, "warn": None}})
