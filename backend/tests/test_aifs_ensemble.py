"""ECMWF AIFS as a third ensemble choice, end to end through the registry (brief 7, PLAN-7 3.4 and 7.3 M1).

Everything here runs offline on the recorded Open-Meteo answer of 2026-12-10 (``tests/data/weather7``; Open-Meteo data,
CC BY 4.0, "Weather data by Open-Meteo.com"): 51 series per variable, 240 hours from Dec 10 00 UTC, gusts all empty.
The answer has no hours before Dec 10 00 UTC, as Open-Meteo's AIFS ensemble had none when it was asked
(``forecast_days=10``), so a fire run's 72 h spin-up starts before the ensemble's first value (critique F18).
"""

from __future__ import annotations

import json
import shutil
from dataclasses import replace
from datetime import date, datetime, timezone
from pathlib import Path

import httpx
import numpy as np
import pytest

from fire3d import bundle
from fire3d import http as fhttp
from fire3d.build import weather_bundle as WB
from fire3d.contracts import ForecastManifest, contract_problems
from fire3d.sources import weather as W
from fire3d.spread import ensemble
from fire3d.timeutil import DAY_MS, HOUR_MS, floor_hour_ms, fmt_local, iso_to_ms
from fire3d.weather import copy as wcopy
from fire3d.weather import registry

SAMPLE = Path(__file__).parent / "data" / "weather7" / "open-meteo-aifs-ensemble-2026-12-10.json"
SAMPLE_NOW = iso_to_ms("2026-12-10T16:09:32Z")      # when it was asked
FIRST = iso_to_ms("2026-12-10T00:00:00Z")           # its first hour


def aifs_id() -> str:
    """The AI-family ensemble row (the registry names it; this test does not)."""
    ai = [m.id for m in registry.models() if m.role == "ensemble" and m.family == "ai"]
    assert len(ai) == 1
    return ai[0]


class RecordedEnsemble:
    """Serves the recorded AIFS answer for any number of locations, cut to the asked dates (as Open-Meteo does:
    hours outside the stored run are simply not there). Every location gets the same series, nudged by +0.01 °C per
    location so the points can be told apart. ``shift_ms`` (whole days) moves the answer to another day, for a
    fixture bundle made on another day (fixture-live's dates are relative to when ``make_fixture.py`` ran)."""

    def __init__(self) -> None:
        self.doc = json.loads(SAMPLE.read_text())
        self.calls: list[dict] = []
        self.shift_ms = 0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.url.host == "ensemble-api.open-meteo.com", request.url.host
        q = dict(request.url.params)
        self.calls.append(q)
        h = self.doc["hourly"]
        d0, d1 = date.fromisoformat(q["start_date"]), date.fromisoformat(q["end_date"])
        a = int(datetime(d0.year, d0.month, d0.day, tzinfo=timezone.utc).timestamp())
        b = int(datetime(d1.year, d1.month, d1.day, tzinfo=timezone.utc).timestamp()) + 86400
        shift = self.shift_ms // 1000
        keep = [i for i, t in enumerate(h["time"]) if a <= t + shift < b]
        variables = q["hourly"].split(",")
        lats = q["latitude"].split(",")
        locs = []
        for p, (la, lo) in enumerate(zip(lats, q["longitude"].split(","))):
            hourly: dict = {"time": [h["time"][i] + shift for i in keep]}
            for key, vals in h.items():
                if key == "time" or key.split("_member")[0] not in variables:
                    continue
                cut = [vals[i] for i in keep]
                if key.startswith("temperature_2m"):
                    cut = [None if v is None else v + 0.01 * p for v in cut]
                hourly[key] = cut
            locs.append({"latitude": float(la), "longitude": float(lo), "hourly": hourly})
        return httpx.Response(200, json=locs if len(locs) > 1 else locs[0])


@pytest.fixture
def recorded(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> RecordedEnsemble:
    fake = RecordedEnsemble()
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
    monkeypatch.setattr(W, "now_ms", lambda: SAMPLE_NOW)
    return fake


# --- the source: OpenMeteoSource.ensemble on the recorded answer ---------------------------------------------------
def test_recorded_aifs_through_the_registry(recorded: RecordedEnsemble) -> None:
    aifs = aifs_id()
    row = registry.get(aifs)
    assert row.family == "ai" and row.status == "shadow" and row.members == 51 and row.step_h == 6
    assert not row.has_gusts and row.selectable
    point = [(recorded.doc["latitude"], recorded.doc["longitude"])]
    r = W.OpenMeteoSource().ensemble(point, SAMPLE_NOW, SAMPLE_NOW + 72 * HOUR_MS, aifs)
    assert r is not None
    assert len(recorded.calls) == 1
    q = recorded.calls[0]
    assert q["models"] == row.provider_model and "wind_gusts_10m" not in q["hourly"].split(",")
    assert r["source"] == f"open-meteo:ensemble:{row.provider_model}" and r["model"] == aifs
    # 51 members: the control (bare keys) and member01..member50
    assert r["members"] == ["control"] + [f"member{k:02d}" for k in range(1, 51)]
    assert r["temp_c"].shape == (51, len(r["t_ms"]), 1)
    assert "wind_gust_ms" not in r                       # ensembles carry no gusts (AIFS has none at all)
    assert not [w for w in r["warnings"] if "of 51 members" in w]
    # the values are the recorded ones (member 7's humidity at 18 UTC)
    h = recorded.doc["hourly"]
    i = h["time"].index(iso_to_ms("2026-12-10T18:00:00Z") // 1000)
    k = int(np.flatnonzero(r["t_ms"] == iso_to_ms("2026-12-10T18:00:00Z"))[0])
    assert r["rh_pct"][7, k, 0] == pytest.approx(h["relative_humidity_2m_member07"][i])
    assert r["first_value_ms"] == int(r["t_ms"][0])      # the window starts after Dec 10 00 UTC: nothing held


def test_no_past_hours_are_held_and_reported(recorded: RecordedEnsemble) -> None:
    """A window that starts 72 h before the start (a fire run's spin-up) reaches back before the first value: the
    first value is held through those hours, and the result says where the values begin."""
    aifs = aifs_id()
    point = [(recorded.doc["latitude"], recorded.doc["longitude"])]
    a = SAMPLE_NOW - 72 * HOUR_MS
    r = W.OpenMeteoSource().ensemble(point, a, SAMPLE_NOW + 24 * HOUR_MS, aifs)
    assert r is not None and r["first_value_ms"] == FIRST
    t = r["t_ms"]
    held = t < FIRST
    assert held.sum() == (FIRST - t[0]) // HOUR_MS == 56
    k0 = int(np.flatnonzero(~held)[0])
    for f in ("temp_c", "rh_pct", "wind_speed_ms"):
        assert np.allclose(r[f][:, held, 0], r[f][:, k0:k0 + 1, 0]), f
    assert recorded.calls[0]["start_date"] == "2026-12-07"
    assert r["warnings"] == []          # review R3: the held hours are not "missing values ... interpolated"


def test_aifs_needs_no_secret_and_unknown_tokens_never_go_out(recorded: RecordedEnsemble) -> None:
    point = [(34.25, -118.0)]
    with pytest.raises(ValueError):
        W.OpenMeteoSource().ensemble(point, SAMPLE_NOW, SAMPLE_NOW + HOUR_MS, "weathernext3")
    assert recorded.calls == [] and registry.get(aifs_id()).needs_secret is None


# --- the members: bias-corrected onto the anchor, with the F18 sentence ---------------------------------------------
def _live_aifs_bundle(tmp_data_dir: Path, monkeypatch: pytest.MonkeyPatch, src_bundle: Path,
                      recorded: RecordedEnsemble, *, anchor_past: bool = True) -> tuple[Path, int]:
    """A copy of fixture-live whose sim/weather.npz looks like real HRRR-anchored weather fetched 10 minutes before
    the bundle's "now", so a live run reuses it and asks only the ensemble; the recorded answer is moved to the
    bundle's day. Returns the folder and the ensemble's first value (00 UTC of the bundle's day).
    ``anchor_past`` False: the anchor mask is empty before that hour (no 3 km hours under the held ones)."""
    bdir = tmp_data_dir / "incidents" / "aifs-live"
    shutil.copytree(src_bundle, bdir)
    man = bundle.load_manifest(bdir)
    now = int(man["time_range"]["now_ms"])
    recorded.shift_ms = (now // DAY_MS - FIRST // DAY_MS) * DAY_MS
    first = FIRST + recorded.shift_ms
    gw = WB.load_grid_weather(bdir)
    ff = int(gw.forecast_from_ms)
    mask = (gw.t_ms < ff + 40 * HOUR_MS) & ((gw.t_ms >= first) | anchor_past)
    WB.save_grid_weather(bdir, replace(gw, source="open-meteo:gfs_hrrr+gfs_seamless", anchor=registry.anchor_ids()[0],
                                       hrrr=mask, fetched_ms=now - 10 * 60_000))
    monkeypatch.setattr(WB, "now_ms", lambda: now)
    monkeypatch.setattr(W, "now_ms", lambda: now)
    monkeypatch.setattr(WB, "live_moisture_for", lambda *a, **k: (1.0, 1.2, "test moisture"))
    return bdir, first


def test_members_from_recorded_aifs(tmp_data_dir, monkeypatch, recorded, fixture_live_bundle) -> None:
    aifs = aifs_id()
    bdir, first = _live_aifs_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, recorded)
    man = bundle.load_manifest(bdir)
    start = int(man["time_range"]["now_ms"])
    ml = WB.member_weathers(bdir, start, 24, aifs)
    assert ml.ensemble == aifs and len(ml) == 51 and {m.driver for m in ml} == {aifs}
    assert ml.anchor == registry.anchor_ids()[0] and len(recorded.calls) == 1
    assert ml.source.startswith(f"open-meteo:ensemble:{registry.provider_model(aifs)} (bias-corrected")
    # F18: the window starts 72 h before the start (spin-up), the values at 00 UTC of the start's day: e.g. a 16:00
    # UTC start holds the first value for 56 hours ("... has no values before Dec 09, 16:00 PST. For the 56 hours")
    held = (first - floor_hour_ms(start - 72 * HOUR_MS)) // HOUR_MS
    assert 48 < held <= 72
    tz = man["summary"].get("time_zone") or ensemble.zone_of(man)
    note = wcopy.ensemble_past_held(registry.label(aifs), fmt_local(first, tz), held)
    assert note in ml.warnings, ml.warnings
    assert note.startswith(f"ECMWF AIFS 51 (AI) has no values before {fmt_local(first, tz)}. For the {held} hours")
    assert not any(w.endswith("its runs repeat their first hour.") for w in ml.warnings)     # not the raw variant
    # the members are centred on the anchor while it has values (the members' own output is the forecast part)
    det = WB.member_weathers(bdir, start, 24, "none")[0]
    temp = np.stack([m.temp_c for m in ml])
    assert np.allclose(temp.mean(0)[:24], det.temp_c[:24], atol=1e-6)
    assert temp.std(0)[:24].max() > 0.05                 # and keep the AI model's own spread


def test_raw_sentence_when_no_anchor_hours_under_the_held_ones(tmp_data_dir, monkeypatch, recorded,
                                                              fixture_live_bundle) -> None:
    aifs = aifs_id()
    bdir, _ = _live_aifs_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, recorded, anchor_past=False)
    start = int(bundle.load_manifest(bdir)["time_range"]["now_ms"])
    ml = WB.member_weathers(bdir, start, 24, aifs)
    said = [w for w in ml.warnings if w.startswith(registry.label(aifs) + " has no values before")]
    assert len(said) == 1 and said[0].endswith("its runs repeat their first hour.")
    assert "shifted onto" not in said[0]


def test_back_test_starting_before_the_first_value_uses_perturbed_members(tmp_data_dir, monkeypatch, recorded,
                                                                         fixture_live_bundle) -> None:
    """Review R1: a run whose own start lies before the ensemble's first value would repeat that value over forecast
    hours, not only the spin-up (every member the anchor plus a fixed offset there). It is not run on the ensemble:
    perturbed members are used, and the usual fallback warning says why in plain words."""
    aifs = aifs_id()
    bdir, first = _live_aifs_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, recorded)
    man = bundle.load_manifest(bdir)
    now = int(man["time_range"]["now_ms"])
    tz = man["summary"].get("time_zone") or ensemble.zone_of(man)
    start = now - 30 * HOUR_MS                    # the reviewer's case: 12 or more forecast hours before 00 UTC
    assert floor_hour_ms(start) < first
    ml = WB.member_weathers(bdir, start, 48, aifs)
    assert len(recorded.calls) == 1                                  # asked once, then not used
    assert ml.ensemble == "perturbed" and len(ml) == 31 and {m.driver for m in ml} == {""}
    reason = wcopy.ensemble_starts_after_run(fmt_local(first, tz), fmt_local(floor_hour_ms(start), tz))
    expect = f"{registry.label(aifs)} ensemble unavailable ({reason}); using 31 perturbed members instead"
    assert expect in ml.warnings, ml.warnings
    assert "after this run's start" in expect and fmt_local(first, tz) in expect
    assert not any("has no values before" in w for w in ml.warnings)   # no F18 note: the ensemble is not used
    assert not any(aifs in w for w in ml.warnings)                     # the label, never the raw id
    # the asked number of members is kept
    assert len(WB.member_weathers(bdir, start, 6, aifs, members=4)) == 4
    # a fire run that starts 3 hours before the first value is not labelled AIFS and carries no AIFS note
    s3 = first - 3 * HOUR_MS
    fm = ensemble.run_forecast(bdir, start_ms=s3, horizon_h=6, ensemble=aifs, members=3, workers=1)
    assert fm.weather.ensemble == "perturbed" and wcopy.AIFS_NOTE not in fm.warnings
    said = (f"weather: {registry.label(aifs)} ensemble unavailable ("
            f"{wcopy.ensemble_starts_after_run(fmt_local(first, tz), fmt_local(s3, tz))}); using 3 perturbed members instead")
    assert not (fm.weather.drivers or []) and said in fm.warnings, fm.warnings


def test_a_start_at_the_first_value_still_uses_the_ensemble(tmp_data_dir, monkeypatch, recorded,
                                                           fixture_live_bundle) -> None:
    """The boundary: a start exactly at the first value holds only the 72 spin-up hours (F18 note), never a forecast
    hour, so the ensemble is used."""
    aifs = aifs_id()
    bdir, first = _live_aifs_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, recorded)
    man = bundle.load_manifest(bdir)
    tz = man["summary"].get("time_zone") or ensemble.zone_of(man)
    ml = WB.member_weathers(bdir, first, 24, aifs)
    assert ml.ensemble == aifs and len(ml) == 51
    assert wcopy.ensemble_past_held(registry.label(aifs), fmt_local(first, tz), 72) in ml.warnings
    temp = np.stack([m.temp_c for m in ml])
    assert temp.std(0)[:12].max() > 0.05          # the forecast hours keep the model's own spread


def test_ensemble_hole_notes_name_only_hours_after_the_first_value() -> None:
    """Review R3: hours before the first value are F18's (not counted); hours between values were interpolated;
    hours after the last value repeat it (and are not called interpolated)."""
    T, P = 20, 2

    def fields() -> dict[str, np.ndarray]:
        return {f: np.full((T, P), 5.0) for f in ("temp_c", "rh_pct", "wind_speed_ms", "wind_dir_deg")}

    f = fields()
    for a in f.values():
        a[:6] = np.nan                            # 6 leading hours: not counted
    assert W._ensemble_hole_notes(f, "ECMWF AIFS 51 (AI), control run") == []
    f["rh_pct"][9:11, 1] = np.nan                 # 2 hours between values
    f["temp_c"][17:] = np.nan                     # 3 trailing hours
    notes = W._ensemble_hole_notes(f, "X, control run")
    assert notes == ["X, control run: 2 of 20 h had missing values; interpolated in time",
                     "X, control run: no values for its last 3 h; its last value was repeated"]
    g = fields()
    g["rh_pct"][:, 0] = np.nan                    # a point with no humidity at all: finalize_fields' own note
    assert W._ensemble_hole_notes(g, "X, control run") == []


def test_past_held_note_rules() -> None:
    t = np.arange(0, 10) * HOUR_MS
    gw = WB.GridWeather(t_ms=t, temp_c=np.zeros((10, 4, 4)), rh_pct=np.zeros((10, 4, 4)), dewpoint_c=np.zeros((10, 4, 4)),
                        wind_speed_ms=np.zeros((10, 4, 4)), wind_dir_deg=np.zeros((10, 4, 4)),
                        wind_gust_ms=np.zeros((10, 4, 4)), precip_mm=np.zeros((10, 4, 4)), hrrr=np.ones(10, dtype=bool),
                        source="open-meteo:gfs_hrrr+gfs_seamless")
    aifs = aifs_id()
    assert WB.past_held_note(aifs, None, 0, gw, "UTC") is None
    assert WB.past_held_note(aifs, 0, 0, gw, "UTC") is None              # values from the first hour: nothing held
    s = WB.past_held_note(aifs, 3 * HOUR_MS, 0, gw, "UTC")
    assert s == wcopy.ensemble_past_held(registry.label(aifs), "Jan 01, 03:00 UTC", 3)


# --- the run: AIFS_NOTE first, drivers, shadow status, the F18 sentence, a valid forecast.json ----------------------
def test_aifs_run_end_to_end(tmp_data_dir, monkeypatch, recorded, fixture_live_bundle) -> None:
    aifs = aifs_id()
    bdir, _ = _live_aifs_bundle(tmp_data_dir, monkeypatch, fixture_live_bundle, recorded)
    fm = ensemble.run_forecast(bdir, horizon_h=6, ensemble=aifs, members=3, workers=1)
    assert fm.weather.ensemble == aifs and fm.weather.members == 3
    assert fm.warnings[0] == wcopy.AIFS_NOTE
    assert any(w.startswith(f"weather: {registry.label(aifs)} has no values before") for w in fm.warnings)
    (drv,) = fm.weather.drivers or []
    assert drv.id == aifs and drv.family == "ai" and drv.status == "shadow" and drv.label == "ECMWF AIFS 51 (AI)"
    year = datetime.fromtimestamp(fm.issued_ms / 1000, timezone.utc).year
    assert drv.credit.startswith(f"© {year} European Centre for Medium-Range Weather Forecasts (ECMWF).")
    assert "based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF)" in drv.credit
    assert fm.weather.anchor == registry.anchor_ids()[0]
    assert registry.lowest_status([drv.id, fm.weather.anchor]) == "shadow"
    # review R3: the held spin-up hours are told once, in plain words; no raw id, no "interpolated" for held hours
    assert not [w for w in fm.warnings if aifs in w or "interpolated" in w], fm.warnings
    doc = bundle.read_json(bdir / "forecasts" / fm.run_id / "forecast.json")
    assert contract_problems(ForecastManifest, doc) == []
    summ = next(f for f in bundle.load_manifest(bdir)["forecasts"] if f["run_id"] == fm.run_id)
    assert summ["ensemble"] == aifs and summ["status"] == "ready" and aifs in fm.run_id


def test_aifs_falling_back_carries_no_aifs_note(tmp_data_dir, monkeypatch, fixture_live_bundle) -> None:
    """On the synthetic fixture the AIFS request is not made (perturbed fallback): the run says so and is not
    labelled as AIFS weather."""
    aifs = aifs_id()
    bdir = tmp_data_dir / "incidents" / "fixture-live-copy"
    shutil.copytree(fixture_live_bundle, bdir)
    monkeypatch.setattr(WB, "live_moisture_for", lambda *a, **k: (1.0, 1.2, "test moisture"))
    fm = ensemble.run_forecast(bdir, horizon_h=4, ensemble=aifs, members=2, workers=1)
    assert fm.weather.ensemble == "perturbed" and wcopy.AIFS_NOTE not in fm.warnings
    assert any("unavailable" in w and "perturbed" in w for w in fm.warnings)


def test_model_note_only_for_ai_ensembles() -> None:
    assert ensemble.model_note(aifs_id()) == wcopy.AIFS_NOTE
    for kind in [*registry.ensemble_ids(), "perturbed", "none", "nonsense"]:
        if kind != aifs_id():
            assert ensemble.model_note(kind) is None


def test_aifs_note_wording_is_neutral() -> None:
    for s in (wcopy.AIFS_NOTE, wcopy.ENSEMBLE_PAST_HELD, wcopy.ENSEMBLE_PAST_HELD_RAW, registry.get(aifs_id()).note or "",
              wcopy.ENSEMBLE_STARTS_AFTER_RUN, wcopy.COMPARE_ANCHOR_EMPTY, wcopy.COMPARE_ANCHOR_REPLACED):
        low = s.lower()
        for bad in ("better", "smarter", "advanced", "cutting-edge", "more accurate", "safe", "low risk"):
            assert bad not in low, (bad, s)
    assert "In testing: not yet scored" in wcopy.AIFS_NOTE and "another model, experimental" in wcopy.AIFS_NOTE
