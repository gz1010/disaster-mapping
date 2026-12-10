"""weather/outlook.py: the 10-day model fire-weather outlook (brief 7, PLAN-7 3.4, D6, N6).

Built on hand-made fetches (no request): every run is calm and humid (wind 2 m/s, humidity 50 %, 20 °C) except the
hours a test sets.
"""

from __future__ import annotations

import numpy as np
import pytest

from fire3d.contracts import FireWeatherOutlookResponse, contract_problems
from fire3d.spread.moisture import ffwi
from fire3d.timeutil import HOUR_MS, iso_to_ms
from fire3d.weather import compare as C
from fire3d.weather import copy as wcopy
from fire3d.weather import outlook as O
from fire3d.weather import registry

LA = "America/Los_Angeles"


def ens_ids() -> list[str]:
    return list(registry.ensemble_ids())


def physics_id() -> str:
    return next(m for m in ens_ids() if registry.get(m).family == "physics")


def ai_id() -> str:
    return next(m for m in ens_ids() if registry.get(m).family == "ai")


def make_fetch(t0_iso: str, tz: str = LA, hours: int = 11 * 24) -> C.Fetch:
    t0 = iso_to_ms(t0_iso)
    t = np.arange(t0, t0 + hours * HOUR_MS, HOUR_MS, dtype=np.int64)
    models = []
    for mid in ens_ids():
        n = registry.members(mid)
        vals = {"wind_ms": np.full((n, len(t)), 2.0), "rh_pct": np.full((n, len(t)), 50.0),
                "temp_c": np.full((n, len(t)), 20.0), "precip_mm": np.zeros((n, len(t)))}
        models.append(C.ModelSeries(mid, "ok", None, t0, vals))
    return C.Fetch("outlook-test", 34.2, -118.1, tz, t, models, "open-meteo", t0, t0 + 6 * HOUR_MS, "ok",
                   made_ms=t0)


def at(f: C.Fetch, iso: str) -> int:
    return int((iso_to_ms(iso) - int(f.t_ms[0])) // HOUR_MS)


def day_of(r: dict, date: str) -> dict:
    return next(d for d in r["days"] if d["date"] == date)


def row(day: dict, model_id: str) -> dict:
    return next(m for m in day["models"] if m["model_id"] == model_id)


# --- the thresholds (N6): both boundaries count --------------------------------------------------------------------
def test_threshold_values() -> None:
    assert O.RH_MAX_PCT == 15.0 and O.WIND_MIN_MS == pytest.approx(6.7056, abs=1e-12)
    assert O.thresholds() == {"rh_max_pct": 15.0, "wind_min_ms": O.WIND_MIN_MS}


@pytest.mark.parametrize("rh,wind,expect", [
    (15.0, 6.7056, True),          # both exactly at the boundary
    (15.0, 20.0, True),
    (3.0, 6.7056, True),
    (15.01, 6.7056, False),        # humidity just above 15 %
    (15.0, 6.70, False),           # wind just below 15 mph
    (14.99, 6.7057, True),
    (float("nan"), 20.0, False),   # a missing value never counts
    (5.0, float("nan"), False),
])
def test_dry_windy_boundaries(rh, wind, expect) -> None:
    assert bool(O.dry_windy(np.array([rh]), np.array([wind]))[0]) is expect


def test_fifteen_mph_from_km_per_hour_noise_still_counts() -> None:
    assert O.dry_windy(np.array([15.0 + 1e-12]), np.array([24.14016 / 3.6]))[0]


# --- counting runs ------------------------------------------------------------------------------------------------
def test_runs_with_a_dry_and_windy_hour_in_the_same_hour() -> None:
    f = make_fetch("2026-12-10T00:00:00Z")
    gfs = f.model(physics_id())
    h = at(f, "2026-12-11T22:00:00Z")                       # Dec 11, 14:00 PST
    w, rh = gfs.values["wind_ms"], gfs.values["rh_pct"]
    w[0, h], rh[0, h] = 6.7056, 15.0                          # counts: both at the boundary
    w[1, h], rh[1, h] = 10.0, 15.01                           # humidity too high
    w[2, h], rh[2, h] = 6.70, 5.0                             # wind too low
    rh[3, h], w[3, h + 1] = 10.0, 10.0                        # dry and windy, but in different hours
    w[4, h], rh[4, h] = 12.0, np.nan                          # humidity missing
    w[5, h], rh[5, h] = 12.0, 8.0                             # counts
    w[5, h + 2], rh[5, h + 2] = 12.0, 8.0                     # a second hour of the same run: still one run
    r = O.outlook_response(f, iso_to_ms("2026-12-10T16:20:00Z"))
    d = row(day_of(r, "2026-12-11"), gfs.id)
    assert d["members"] == registry.members(gfs.id) and d["members_dry_windy"] == 2
    others = [m for dd in r["days"] if dd["date"] != "2026-12-11" for m in dd["models"]]
    assert all(m["members_dry_windy"] == 0 for m in others)
    assert contract_problems(FireWeatherOutlookResponse, r) == []


def test_day_statistics_are_order_statistics_across_runs() -> None:
    f = make_fetch("2026-12-10T00:00:00Z")
    gfs = f.model(physics_id())
    n = gfs.members
    k = np.arange(n, dtype=float)[:, None]
    gfs.values["wind_ms"] = np.repeat(0.5 * k, len(f.t_ms), axis=1)        # run k: 0.5·k m/s
    gfs.values["rh_pct"] = np.repeat(60.0 - k, len(f.t_ms), axis=1)        # run k: 60 − k %
    r = O.outlook_response(f, iso_to_ms("2026-12-10T16:20:00Z"))
    d = row(day_of(r, "2026-12-12"), gfs.id)
    # 31 runs: the 90th percentile is the 28th smallest (rank ceil(27.9)), the 10th the 4th smallest (ceil(3.1))
    assert d["wind_p90_max_ms"] == 13.5 and d["rh_p10_min_pct"] == 33.0
    fw = ffwi(np.full(n, 20.0), 60.0 - k[:, 0], 0.5 * k[:, 0])
    assert d["ffwi_p50_max"] == round(float(np.sort(fw)[int(np.ceil(0.5 * n)) - 1]), 1)
    assert d["members_dry_windy"] == 0


# --- local days ---------------------------------------------------------------------------------------------------
def test_ten_local_days_with_today_from_the_current_hour() -> None:
    f = make_fetch("2026-12-10T00:00:00Z")
    gfs = f.model(physics_id())
    for iso, run in (("2026-12-10T15:00:00Z", 0), ("2026-12-10T16:00:00Z", 1), ("2026-12-11T07:00:00Z", 2),
                     ("2026-12-11T08:00:00Z", 3)):
        gfs.values["wind_ms"][run, at(f, iso)], gfs.values["rh_pct"][run, at(f, iso)] = 9.0, 9.0
    r = O.outlook_response(f, iso_to_ms("2026-12-10T16:20:00Z"))
    assert [d["date"] for d in r["days"]] == [f"2026-12-{10 + i}" for i in range(10)]
    d0 = r["days"][0]
    assert d0["start_ms"] == iso_to_ms("2026-12-10T08:00:00Z") and d0["end_ms"] == iso_to_ms("2026-12-11T08:00:00Z")
    # 15 UTC is before the current hour (not counted); 16 UTC is the current hour; 07 UTC Dec 11 is 23:00 PST Dec 10
    assert row(d0, gfs.id)["members_dry_windy"] == 2
    assert row(r["days"][1], gfs.id)["members_dry_windy"] == 1             # 08 UTC Dec 11 is 00:00 PST Dec 11
    assert r["time_zone"] == LA and r["source"] == "open-meteo" and r["state"] == "ok"


@pytest.mark.parametrize("now_iso,date,length_h", [
    ("2026-10-31T19:30:00Z", "2026-11-01", 25),   # DST ends: 01:00-02:00 happens twice
    ("2026-03-07T19:30:00Z", "2026-03-08", 23),   # DST starts: 02:00-03:00 never happens
])
def test_dst_days(now_iso, date, length_h) -> None:
    f = make_fetch(now_iso[:11] + "00:00:00Z")
    gfs = f.model(physics_id())
    d = day_of(O.outlook_response(f, iso_to_ms(now_iso)), date)
    assert (d["end_ms"] - d["start_ms"]) // HOUR_MS == length_h
    # a dry and windy hour in the last local hour of that day belongs to it, not to the next day
    last = (d["end_ms"] - HOUR_MS - int(f.t_ms[0])) // HOUR_MS
    gfs.values["wind_ms"][7, last], gfs.values["rh_pct"][7, last] = 9.0, 9.0
    r = O.outlook_response(f, iso_to_ms(now_iso))
    i = [x["date"] for x in r["days"]].index(date)
    assert row(r["days"][i], gfs.id)["members_dry_windy"] == 1
    assert row(r["days"][i + 1], gfs.id)["members_dry_windy"] == 0
    assert contract_problems(FireWeatherOutlookResponse, r) == []


# --- zero days and missing model days -----------------------------------------------------------------------------
def test_no_days_when_nothing_was_fetched() -> None:
    f = make_fetch("2026-12-10T00:00:00Z")
    f.state, f.reason = "unavailable", wcopy.COMPARE_ALL_UNAVAILABLE
    r = O.outlook_response(f, iso_to_ms("2026-12-10T16:20:00Z"))
    assert r["days"] == [] and r["state"] == "unavailable" and r["reason"] == wcopy.COMPARE_ALL_UNAVAILABLE
    assert [m["id"] for m in r["models"]] == ens_ids()                       # the rows stay for the web's layout
    assert contract_problems(FireWeatherOutlookResponse, r) == []


def test_a_model_without_data_has_empty_rows() -> None:
    f = make_fetch("2026-12-10T00:00:00Z")
    ai = f.model(ai_id())
    ai.state, ai.reason, ai.values = "unavailable", wcopy.compare_model_unavailable(registry.label(ai.id)), {}
    gfs = f.model(physics_id())
    cut = at(f, "2026-12-15T08:00:00Z")                                        # Dec 15 00:00 PST
    for k in gfs.values:
        gfs.values[k][:, cut:] = np.nan                                       # the model's reach ends
    r = O.outlook_response(f, iso_to_ms("2026-12-10T16:20:00Z"))
    empty = {"members": 0, "members_dry_windy": None, "ffwi_p50_max": None, "wind_p90_max_ms": None,
             "rh_p10_min_pct": None}
    for d in r["days"]:
        assert {k: row(d, ai.id)[k] for k in empty} == empty
        g = row(d, gfs.id)
        if d["date"] >= "2026-12-15":
            assert {k: g[k] for k in empty} == empty
        else:
            assert g["members"] == gfs.members and g["members_dry_windy"] == 0 and g["ffwi_p50_max"] is not None
    assert contract_problems(FireWeatherOutlookResponse, r) == []


def test_a_model_missing_from_the_fetch_still_has_a_row() -> None:
    f = make_fetch("2026-12-10T00:00:00Z")
    f.models = [m for m in f.models if m.id != ai_id()]
    r = O.outlook_response(f, iso_to_ms("2026-12-10T16:20:00Z"))
    assert [m["id"] for m in r["models"]] == ens_ids()
    assert all(row(d, ai_id())["members"] == 0 and row(d, ai_id())["members_dry_windy"] is None for d in r["days"])


def test_models_rows_carry_family_and_status() -> None:
    r = O.outlook_response(make_fetch("2026-12-10T00:00:00Z"), iso_to_ms("2026-12-10T16:20:00Z"))
    for m in r["models"]:
        rw = registry.get(m["id"])
        assert (m["label"], m["family"], m["status"], m["members"]) == (rw.label, rw.family, rw.status, rw.members)
    assert next(m for m in r["models"] if m["id"] == ai_id())["status"] == "shadow"


# --- historical -------------------------------------------------------------------------------------------------
def test_live_only(fixture_bundle) -> None:
    from fire3d import bundle

    m = bundle.load_manifest(fixture_bundle)
    r = O.live_only_outlook("fixture-demo", m)
    assert r["state"] == "live_only" and r["reason"] == wcopy.OUTLOOK_LIVE_ONLY and r["days"] == []
    assert r["fetched_ms"] is None and [x["id"] for x in r["models"]] == ens_ids()
    assert contract_problems(FireWeatherOutlookResponse, r) == []


def test_outlook_wording_is_neutral() -> None:
    for s in (wcopy.OUTLOOK_LIVE_ONLY, O.__doc__ or ""):
        low = s.lower()
        assert "safe" not in low.replace("unsafe", "") and "low risk" not in low and "red flag warning" not in low
