"""weather/compare.py: "Do the weather models agree?" at the fire (brief 7, PLAN-7 3.4, D5, F7, N5).

Offline: a fake Open-Meteo (httpx.MockTransport) answers the forecast host (the 3 km anchors) and the ensemble host
(the registry's ensembles) and counts the requests.
"""

from __future__ import annotations

from datetime import datetime, timezone

import httpx
import numpy as np
import pytest

from fire3d import config
from fire3d import http as fhttp
from fire3d.contracts import ModelCompareResponse, contract_problems
from fire3d.sources import weather as W
from fire3d.timeutil import HOUR_MS, floor_hour_ms, iso_to_ms
from fire3d.weather import compare as C
from fire3d.weather import copy as wcopy
from fire3d.weather import registry

NOW = iso_to_ms("2026-12-10T16:20:00Z")
LAT, LON = 34.2, -118.1
QUOTA_BODY = {"error": True, "reason": "Daily API request limit exceeded. Please try again tomorrow."}


def ens_ids() -> list[str]:
    return list(registry.ensemble_ids())


def token(model_id: str) -> str:
    return registry.provider_model(model_id)


def ai_ids() -> list[str]:
    return [m for m in ens_ids() if registry.get(m).family == "ai"]


def physics_ids() -> list[str]:
    return [m for m in ens_ids() if registry.get(m).family == "physics"]


class FakeOM:
    """Answers one-point requests from 00 UTC of NOW's day for ``forecast_days`` days. The anchor's values end 48 h
    after the current hour (``hrrr_h``; 0: empty); ensembles follow their registry reach."""

    def __init__(self, *, hrrr_h: int = 48, status: dict[str, int] | None = None, quota: set[str] | None = None,
                 now: int = NOW):
        self.hrrr_h = hrrr_h
        self.status = dict(status or {})          # provider token -> HTTP status to answer with
        self.quota = set(quota or ())             # provider tokens answered with a daily-limit 429
        self.now = int(now)                       # the fetch time: answers start at 00 UTC of its day
        self.calls: list[str] = []
        self.params: list[dict] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        q = dict(request.url.params)
        tok = q["models"]
        self.calls.append(tok)
        self.params.append(q)
        if tok in self.quota:
            return httpx.Response(429, json=QUOTA_BODY)
        if tok in self.status:
            return httpx.Response(self.status[tok], json={"error": True, "reason": f"Invalid model '{tok}'"})
        day0 = datetime.fromtimestamp(self.now / 1000, timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        t0 = int(day0.timestamp())
        n = int(q["forecast_days"]) * 24
        ts = t0 + 3600 * np.arange(n)
        mid = (ts * 1000 - floor_hour_ms(self.now)) / HOUR_MS
        rid = registry.token_of(tok)
        row = registry.get(rid)
        reach = self.hrrr_h if row.role == "anchor" else row.reach_h
        hourly: dict = {"time": [int(x) for x in ts]}
        size = row.members
        for var in q["hourly"].split(","):
            base = {"wind_speed_10m": 5.0 + 0 * ts, "relative_humidity_2m": 30.0 + 0 * ts,
                    "temperature_2m": 20.0 + 0 * ts, "precipitation": 0.0 * ts}[var]
            for k in range(size):
                key = var if k == 0 else f"{var}_member{k:02d}"
                vals = base + (0.01 * k if var == "temperature_2m" else 0.0)
                hourly[key] = [None if m > reach else float(v) for v, m in zip(vals, mid)]
        return httpx.Response(200, json={"latitude": LAT, "longitude": LON, "hourly": hourly})


@pytest.fixture
def om(tmp_data_dir, monkeypatch):
    def install(fake: FakeOM) -> FakeOM:
        monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(fake))
        return fake

    monkeypatch.setattr(W, "now_ms", lambda: NOW)
    monkeypatch.setattr(C, "now_ms", lambda: NOW)
    W.clear_host_blocks()
    C.clear_cache()
    yield install
    W.clear_host_blocks()
    C.clear_cache()


# --- requests: 4, plus RRFS only when HRRR has no forecast hours (N5) ---------------------------------------------
def test_four_requests_for_a_live_fire(om) -> None:
    fake = om(FakeOM())
    f = C.fetch_live("x", LAT, LON, "America/Los_Angeles", NOW)
    hrrr = registry.anchor_ids()[0]
    assert fake.calls == [token(hrrr)] + [token(m) for m in ens_ids()]
    assert f.requests == [hrrr, *ens_ids()] and f.state == "ok" and f.reason is None
    assert [m.id for m in f.models] == [hrrr, *ens_ids()]
    assert all(m.state == "ok" for m in f.models)
    assert [m.members for m in f.models] == [1] + [registry.members(m) for m in ens_ids()]
    assert f.expires_ms == NOW + int(config.MODEL_COMPARE_TTL_S * 1000)
    # usage counted against the soft cap (one weighted call each)
    assert W.open_meteo_usage(NOW)["weighted_calls"] == pytest.approx(4.0)


def test_rrfs_only_when_hrrr_is_empty(om) -> None:
    fake = om(FakeOM(hrrr_h=0))
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    hrrr, rrfs = registry.anchor_ids()[:2]
    assert fake.calls == [token(hrrr), token(rrfs)] + [token(m) for m in ens_ids()]
    assert f.model(hrrr).state == "unavailable" and f.model(rrfs).state == "ok"
    # review R5: it answered without forecast hours (not "no data could be fetched just now")
    assert f.model(hrrr).reason == wcopy.compare_anchor_empty(registry.label(hrrr), registry.label(rrfs)) == \
        "NOAA HRRR (3 km) returned no forecast hours; NOAA RRFS (3 km) is shown in its place."
    # ... and when RRFS fails too, the sentence does not claim it is shown
    om(FakeOM(hrrr_h=0, status={token(rrfs): 503}))
    f = C.fetch_live("y", LAT + 1, LON, "UTC", NOW)            # another point: nothing cached
    assert f.model(rrfs).state == "unavailable"
    assert f.model(hrrr).reason == wcopy.compare_anchor_empty(registry.label(hrrr)) == \
        "NOAA HRRR (3 km) returned no forecast hours."


def test_rrfs_after_an_error_answer_but_not_after_a_5xx_or_a_quota(om) -> None:
    hrrr, rrfs = registry.anchor_ids()[:2]
    fake = om(FakeOM(status={token(hrrr): 400}))
    C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert fake.calls[:2] == [token(hrrr), token(rrfs)]
    fake = om(FakeOM(status={token(hrrr): 503}))
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert token(rrfs) not in fake.calls and f.model(hrrr).reason == wcopy.compare_model_unavailable(registry.label(hrrr))
    W.clear_host_blocks()
    fake = om(FakeOM(quota={token(hrrr)}))
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert token(rrfs) not in fake.calls and f.model(hrrr).quota
    assert f.state == "ok"                                      # the ensemble host still answered


def test_one_model_failing_leaves_the_others(om) -> None:
    aifs = ai_ids()[0]
    om(FakeOM(status={token(aifs): 400}))
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert f.state == "ok" and f.model(aifs).state == "unavailable"
    assert f.model(aifs).reason == wcopy.compare_model_unavailable(registry.label(aifs)) == \
        "ECMWF AIFS 51 (AI): no data could be fetched just now."
    assert all(f.model(m).state == "ok" for m in physics_ids())
    assert f.expires_ms == NOW + int(C.PARTIAL_TTL_S * 1000)       # asked again sooner
    r = C.compare_response(f, NOW)
    assert contract_problems(ModelCompareResponse, r) == []
    ai_row = next(m for m in r["models"] if m["id"] == aifs)
    assert ai_row["wind_ms"] is None and ai_row["state"] == "unavailable"
    assert all(d["disagree"] == [] and not d["complete"] for d in r["days"])   # no AI family: nothing compared
    assert all([fam["family"] for fam in d["families"]] == ["physics"] for d in r["days"])


def test_quota_refusal_makes_the_answer_unavailable(om) -> None:
    hrrr = registry.anchor_ids()[0]
    fake = om(FakeOM(quota={token(hrrr), *(token(m) for m in ens_ids())}))
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert f.state == "unavailable" and f.reason == W.QUOTA_DAILY_MESSAGE
    assert f.expires_ms == NOW + int(C.FAILED_TTL_S * 1000)
    n = len(fake.calls)
    assert n == 2              # one refusal per host: the blocked host is not asked again (no network call)
    r = C.compare_response(f, NOW)
    assert r["state"] == "unavailable" and r["days"] == [] and contract_problems(ModelCompareResponse, r) == []


def test_every_model_failing_otherwise(om) -> None:
    om(FakeOM(status={token(m): 400 for m in [*registry.anchor_ids(), *ens_ids()]}))
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert f.state == "unavailable" and f.reason == wcopy.COMPARE_ALL_UNAVAILABLE


def test_over_the_daily_budget_only_cached_answers_are_used(om, monkeypatch) -> None:
    fake = om(FakeOM())
    C.fetch_live("x", LAT, LON, "UTC", NOW)                    # fills the disk cache
    assert len(fake.calls) == 4
    monkeypatch.setattr(config, "OPEN_METEO_DAILY_SOFT_CAP", 0.0)
    f = C.fetch_live("x", LAT, LON, "UTC", NOW)
    assert len(fake.calls) == 4 and f.state == "ok"            # served from the cache, no new request
    C.clear_cache()
    f = C.fetch_live("y", LAT + 1, LON, "UTC", NOW)            # another point: nothing cached
    assert len(fake.calls) == 4 and f.state == "unavailable" and f.reason == wcopy.COMPARE_BUDGET


def test_the_fetch_is_kept_six_hours_per_incident(om, tmp_data_dir, fixture_live_bundle, monkeypatch) -> None:
    import shutil

    from fire3d import bundle

    fake = om(FakeOM())
    bdir = tmp_data_dir / "incidents" / "live-a"
    shutil.copytree(fixture_live_bundle, bdir)
    monkeypatch.setattr(C, "is_fixture", lambda iid, b: False)     # treat the copy as a real live fire
    m = bundle.load_manifest(bdir)
    f1 = C.get_fetch("live-a", bdir, m, NOW)
    f2 = C.get_fetch("live-a", bdir, m, NOW + 5 * HOUR_MS)
    assert f1 is f2 and C.get_fetch("live-a", bdir, m, NOW) is f1 and len(fake.calls) == 4
    assert f1.made_ms == NOW and f1.expires_ms == NOW + 6 * HOUR_MS
    assert C.get_fetch("live-a", bdir, m, NOW - 1) is not f1                # a clock going back: made again
    f3 = C.get_fetch("live-a", bdir, m, NOW + 6 * HOUR_MS + 1)   # the memory entry expired: fetched again ...
    assert f3 is not f1 and f3.made_ms == NOW + 6 * HOUR_MS + 1
    assert len(fake.calls) == 4                                  # ... from the disk cache (wall-clock TTL, still fresh)
    assert (f1.lat, f1.lon) == C.fire_point(m)


# --- the answer -------------------------------------------------------------------------------------------------
def test_answer_shape_bands_and_reach(om) -> None:
    om(FakeOM())
    f = C.fetch_live("x", LAT, LON, "America/Los_Angeles", NOW)
    r = C.compare_response(f, NOW)
    assert contract_problems(ModelCompareResponse, r) == []
    t = r["t_ms"]
    assert t[0] == floor_hour_ms(NOW) and len(t) == 241 and t[-1] - t[0] == 240 * HOUR_MS
    assert r["thresholds"] == {"wind_ms": 3.0, "rh_pct": 10.0, "temp_c": 3.0, "sample_hours_utc": [0, 6, 12, 18]}
    assert r["source"] == "open-meteo" and r["time_zone"] == "America/Los_Angeles" and len(r["days"]) == 10
    hrrr = r["models"][0]
    assert hrrr["role"] == "anchor" and len(hrrr["wind_ms"]["p50"]) == 241
    assert hrrr["wind_ms"]["p50"][48] == 5.0 and hrrr["wind_ms"]["p50"][49] is None   # 48 h of reach
    assert hrrr["reason"] == wcopy.compare_out_of_reach(registry.label(hrrr["id"]), registry.get(hrrr["id"]).reach_h)
    gfs = next(m for m in r["models"] if m["id"] == physics_ids()[0])
    # order statistics across the 31 runs (temperature 20.00 .. 20.30): p10 = rank ceil(3.1) = 4th, p90 = 28th
    assert gfs["temp_c"]["p10"][0] == 20.03 and gfs["temp_c"]["p50"][0] == 20.15 and gfs["temp_c"]["p90"][0] == 20.27
    assert gfs["family"] == "physics" and gfs["status"] == registry.get(gfs["id"]).status
    aifs = next(m for m in r["models"] if m["id"] == ai_ids()[0])
    assert aifs["family"] == "ai" and aifs["status"] == "shadow" and aifs["step_h"] == 6 and aifs["reason"] is None
    # an answer built later from the same fetch starts at that later hour
    later = C.compare_response(f, NOW + 3 * HOUR_MS)
    assert later["t_ms"][0] == floor_hour_ms(NOW) + 3 * HOUR_MS and later["fetched_ms"] == r["fetched_ms"]


def test_a_fetch_served_after_00_utc_keeps_its_last_hours(om) -> None:
    """Review R2: Open-Meteo counts forecast_days from 00 UTC of the day it is asked. A fetch made late in the UTC
    day and served after 00 UTC (memory and disk keep it up to 6 h each) still covers the whole 240 h, and only a
    model whose own reach ends its values gets the out-of-reach sentence."""
    late = iso_to_ms("2026-12-10T22:10:00Z")
    fake = om(FakeOM(now=late))
    f = C.fetch_live("x", LAT, LON, "America/Los_Angeles", late)
    asked = {registry.token_of(q["models"]): q["forecast_days"] for q in fake.params}
    assert asked == {**{a: "5" for a in registry.anchor_ids()[:1]}, **{m: "12" for m in ens_ids()}}
    assert all(W.request_cost(q) == 1.0 for q in fake.params)          # each still one weighted call
    for served in ("2026-12-11T01:30:00Z", "2026-12-11T03:30:00Z", "2026-12-11T10:10:00Z"):   # up to 12 h later
        r = C.compare_response(f, iso_to_ms(served))
        assert contract_problems(ModelCompareResponse, r) == []
        for m in r["models"]:
            row = registry.get(m["id"])
            reach_end = floor_hour_ms(late) + (fake.hrrr_h if row.role == "anchor" else row.reach_h) * HOUR_MS
            ends_inside = reach_end < r["t_ms"][-1]
            assert (m["wind_ms"]["p50"][-1] is None) == ends_inside, (served, m["id"])
            # the sentence only where the model's own reach ends the values (HRRR 48 h; GFS 31's 240 h from 22 UTC)
            expect = wcopy.compare_out_of_reach(row.label, row.reach_h) if ends_inside else None
            assert m["reason"] == expect, (served, m["id"], m["reason"])
        ecmwf = [m for m in r["models"] if registry.get(m["id"]).reach_h >= 360]
        assert len(ecmwf) == 2 and all(m["reason"] is None for m in ecmwf)


def test_the_request_window_ending_never_says_out_of_reach(om, monkeypatch) -> None:
    """With the old 11-day window the last hours served after 00 UTC are empty: they stay empty, but the rows do not
    claim that the model's reach ended them (review R2)."""
    monkeypatch.setattr(C, "ENSEMBLE_FORECAST_DAYS", 11)
    late = iso_to_ms("2026-12-10T22:10:00Z")
    om(FakeOM(now=late))
    f = C.fetch_live("x", LAT, LON, "UTC", late)
    r = C.compare_response(f, iso_to_ms("2026-12-11T01:30:00Z"))
    for m in r["models"]:
        if registry.get(m["id"]).reach_h >= 360:          # ECMWF 51 and AIFS: the window, not the model, ended
            p50 = m["wind_ms"]["p50"]
            assert p50[-1] is None and p50[-24] is not None
            assert m["reason"] is None, m


def test_disagree_is_decided_on_the_served_values() -> None:
    """Review R4: humidity 15.05 against 25.14 is served as 15.1 and 25.1, exactly 10 points apart, so it does not
    disagree; 25.16 (served 25.2) does."""
    for ai_rh, served, expect in ((25.14, 25.1, []), (25.16, 25.2, ["rh"])):
        f = _cycle_fetch("UTC")
        for m in f.models:
            m.values["rh_pct"] = np.full_like(m.values["rh_pct"], ai_rh if registry.get(m.id).family == "ai" else 15.05)
        _, a, b = C.local_days(int(f.t_ms[0]), "UTC", 3)[1]
        day = C.compare_day(f, "d", a, b, f.t_ms[:241])
        fams = {x["family"]: x for x in day["families"]}
        assert fams["physics"]["rh_p50_min_pct"] == 15.1 and fams["ai"]["rh_p50_min_pct"] == served
        assert day["disagree"] == expect, day


def test_a_failing_after_fetch_hook_breaks_nothing(om, tmp_data_dir, fixture_live_bundle, monkeypatch) -> None:
    """Review R6: the ledger's hook is guarded; the routes still answer and the fetch is still cached."""
    import shutil

    from fire3d import bundle

    fake = om(FakeOM())
    bdir = tmp_data_dir / "incidents" / "live-b"
    shutil.copytree(fixture_live_bundle, bdir)
    monkeypatch.setattr(C, "is_fixture", lambda iid, b: False)
    seen = []

    def boom(fetch: C.Fetch) -> None:
        seen.append(fetch.incident_id)
        raise RuntimeError("ledger disk full")

    monkeypatch.setattr(C, "after_fetch", boom)
    m = bundle.load_manifest(bdir)
    f1 = C.get_fetch("live-b", bdir, m, NOW)
    assert f1.state == "ok" and seen == ["live-b"]
    assert C.get_fetch("live-b", bdir, m, NOW + HOUR_MS) is f1 and len(fake.calls) == 4 and seen == ["live-b"]


def test_fixture_answers_keep_their_own_times(tmp_data_dir, fixture_live_bundle) -> None:
    """Review R7: a fixture's answer has expires_ms = fetched_ms + 6 h (as the committed example), while the memory
    cache runs on the clock."""
    from fire3d import bundle

    C.clear_cache()
    m = bundle.load_manifest(fixture_live_bundle)
    wall = iso_to_ms("2030-01-01T00:00:00Z")                   # far from the fixture's own day
    f = C.get_fetch("fixture-live", fixture_live_bundle, m, wall)
    r = C.compare_response(f, wall)
    ttl = int(config.MODEL_COMPARE_TTL_S * 1000)
    assert r["source"] == "fixture:synthetic" and r["expires_ms"] == r["fetched_ms"] + ttl
    assert C.get_fetch("fixture-live", fixture_live_bundle, m, wall + ttl - 1) is f          # kept on the clock
    assert C.get_fetch("fixture-live", fixture_live_bundle, m, wall + ttl) is not f
    C.clear_cache()


def test_days_are_local_and_the_first_is_incomplete(om) -> None:
    om(FakeOM())
    f = C.fetch_live("x", LAT, LON, "America/Los_Angeles", NOW)
    r = C.compare_response(f, NOW)
    d0 = r["days"][0]
    assert d0["date"] == "2026-12-10" and d0["start_ms"] == iso_to_ms("2026-12-10T08:00:00Z")
    assert d0["end_ms"] == iso_to_ms("2026-12-11T08:00:00Z") and not d0["complete"]   # 18 UTC only is left today
    assert r["days"][1]["complete"] and r["days"][1]["disagree"] == []
    fams = r["days"][1]["families"]
    assert [x["family"] for x in fams] == ["physics", "ai"] and fams[0]["models"] == physics_ids()
    assert fams[1]["models"] == ai_ids() and fams[0]["wind_p50_max_ms"] == 5.0


# --- F7: compare at the hours every model computes ----------------------------------------------------------------
def _cycle(t: np.ndarray, step_h: int) -> dict[str, np.ndarray]:
    """A strong daily cycle peaking at 15 UTC, computed every ``step_h`` hours and filled in to hourly by straight
    lines (as Open-Meteo fills 3-hourly and 6-hourly models)."""
    h = (t // HOUR_MS) % 24
    ph = 2 * np.pi * (h - 15) / 24.0
    full = {"wind_ms": 12.0 + 12.0 * np.cos(ph), "rh_pct": 40.0 - 35.0 * np.cos(ph), "temp_c": 20.0 + 12.0 * np.cos(ph),
            "precip_mm": 0.0 * ph}
    keep = h % step_h == 0
    x = np.arange(len(t), dtype=float)
    return {f: np.interp(x, x[keep], a[keep]) for f, a in full.items()}


def _cycle_fetch(tz: str) -> C.Fetch:
    t0 = iso_to_ms("2026-12-10T00:00:00Z")
    t = np.arange(t0, t0 + 11 * 24 * HOUR_MS, HOUR_MS, dtype=np.int64)
    models = []
    for mid in ens_ids():
        row = registry.get(mid)
        series = _cycle(t, 6 if row.family == "ai" else 3)
        models.append(C.ModelSeries(mid, "ok", None, t0, {f: np.repeat(a[None, :], row.members, 0)
                                                         for f, a in series.items()}))
    return C.Fetch("cyc", LAT, LON, tz, t, models, "test", t0, t0 + 6 * HOUR_MS, "ok")


@pytest.mark.parametrize("tz", ["UTC", "America/Los_Angeles", "Asia/Kolkata"])
def test_three_hourly_against_six_hourly_never_disagree(tz) -> None:
    f = _cycle_fetch(tz)
    days = [C.compare_day(f, d, a, b, f.t_ms[:241]) for d, a, b in C.local_days(int(f.t_ms[0]), tz, 9)]
    assert days and all(d["disagree"] == [] for d in days), [d["disagree"] for d in days]
    assert any(d["complete"] for d in days)
    # the test bites: over every hour of a day the 6-hourly model misses the 15 UTC peak by more than each threshold
    _, a, b = C.local_days(int(f.t_ms[0]), "UTC", 3)[1]
    hours = np.arange(a, b, HOUR_MS, dtype=np.int64)
    _, phys = C.family_middles(f, "physics", hours)
    _, ai = C.family_middles(f, "ai", hours)
    assert np.nanmax(phys["wind_ms"]) - np.nanmax(ai["wind_ms"]) > C.WIND_MS
    assert np.nanmin(ai["rh_pct"]) - np.nanmin(phys["rh_pct"]) > C.RH_PCT
    assert np.nanmax(phys["temp_c"]) - np.nanmax(ai["temp_c"]) > C.TEMP_C


def _shifted_fetch(field: str, shift: float) -> C.Fetch:
    f = _cycle_fetch("UTC")
    for m in f.models:
        if registry.get(m.id).family == "ai":
            m.values[field] = m.values[field] + shift
    return f


@pytest.mark.parametrize("field,var,thr", [("wind_ms", "wind", C.WIND_MS), ("rh_pct", "rh", C.RH_PCT),
                                           ("temp_c", "temp", C.TEMP_C)])
def test_disagree_only_beyond_the_threshold(field, var, thr) -> None:
    # beyond: 0.15 more, so even humidity's one-decimal rounding (R4) keeps the served gap above the threshold
    for shift, expect in ((thr, []), (-thr, []), (thr + 0.15, [var]), (-(thr + 0.15), [var])):
        f = _shifted_fetch(field, shift)
        _, a, b = C.local_days(int(f.t_ms[0]), "UTC", 3)[1]
        day = C.compare_day(f, "d", a, b, f.t_ms[:241])
        assert day["disagree"] == expect, (shift, day)


def test_sample_hours_and_dst_day_lengths() -> None:
    days = C.local_days(iso_to_ms("2026-10-31T12:00:00Z"), "America/Los_Angeles", 3)
    assert [d for d, _, _ in days] == ["2026-10-31", "2026-11-01", "2026-11-02"]
    assert [(b - a) // HOUR_MS for _, a, b in days] == [24, 25, 24]       # DST ends Nov 1, 2026
    spring = C.local_days(iso_to_ms("2026-03-08T12:00:00Z"), "America/Los_Angeles", 1)
    assert (spring[0][2] - spring[0][1]) // HOUR_MS == 23
