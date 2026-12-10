# Brief 7 · backend-ai-weather · progress

Role: P1 backend (PLAN-7 §7.3): ECMWF AIFS as a third ensemble choice, the model comparison and the 10-day model
fire-weather outlook routes, and (cut line) the count layers. Ports for this run: API 8739, web 5219. Branch
`claude/cool-mayer-ki7to6`.

## Log

- 2026-12-10 · **M1 AIFS end to end.**
  - `OpenMeteoSource.ensemble` returns `first_value_ms` (the first hour any member had a value).
    `weather_bundle.member_weathers` adds `ENSEMBLE_PAST_HELD` when the run's window (the 72 h spin-up) starts before
    it, in the fire's local time, and `ENSEMBLE_PAST_HELD_RAW` (a new variant without "shifted onto NOAA's 3 km
    weather") when the anchor had none of the held hours.
  - `spread.ensemble.model_note(kind)`: an AI-family ensemble that drove the run puts `AIFS_NOTE` first in the run's
    warnings. A run that fell back to perturbed members has no `AIFS_NOTE`.
  - The ECMWF credit was checked on ECMWF's pages (open-data page and the "Use of data accessed via this service"
    terms, 2026-12-10). It matches the data-product attribution. The terms also ask that results say they are "based
    on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF)", so that sentence follows
    the source line. `ECMWF_TERMS_CHECKED = "2026-12-10"`.
  - Tests: `tests/test_aifs_ensemble.py` (10). They use the recorded answer of 2026-12-10: 51 members, no gusts, 56
    hours held before Dec 10 00 UTC, members centred on HRRR, and a run on a fixture-live copy with real-looking
    stored weather (AIFS_NOTE first, the driver with status shadow, the F18 sentence, a valid forecast.json).
  - **Timed run** on a scratch copy of `fixture-live` (perturbed members, because the fixture's weather is synthetic),
    72 h, 2 workers on this 4-core computer:
    - 51 members took 165.6 s, inside the 240 s budget;
    - 31 members took 111.7 s.

    Both runs moved to the x2 downsampled grid (62.5 m) after one member passed the 20 s per-member cap (slowest
    member about 25 s). So the coarse fallback comes from this computer's two workers, not from AIFS's 51 members.
    The user's Mac runs up to 10 workers.

## M2: weather models, model comparison (routes)

- `GET /api/weather-models` serves the allowed registry rows only (a test adds a not-allowed row and checks it is
  never served), `anchor_order`, `served_ms`; `public, max-age=3600`.
- `weather/compare.py`: one fetch per live fire (HRRR 4 days, then GFS 31, ECMWF 51, ECMWF AIFS 51 for 11 days:
  4 requests; RRFS as a fifth only when HRRR has no forecast hours or answered HTTP 400). Memory cache per incident:
  6 h from the clock time it was made, 30 min when a model failed, 10 min when all did. Over the app's daily budget,
  only cached answers.
- Day values only at 00/06/12/18 UTC; the 3-hourly against 6-hourly test checks UTC, Los Angeles and Kolkata days,
  and also that the same data compared over every hour would disagree (so the test bites).
- `weather/synthetic.py`: fixture bundles answer made-up values (no request).
- Example answers: `web/src/api/__fixtures__/models/` (5 files), made by `uv run python -m fire3d.weather.examples`,
  checked by `tests/test_model_fixtures.py`.
- New strings in `weather/copy.py`: `OUTLOOK_LIVE_ONLY`, `COMPARE_ALL_UNAVAILABLE`, `COMPARE_BUDGET`.
- Hook for backend-ledger: `compare.after_fetch(fetch)` runs once after every live fetch (a no-op here).

## M3: fire-weather outlook

- `weather/outlook.py` (route in M2): per local day and allowed ensemble row, runs with a dry and windy hour
  (humidity ≤ 15 % and wind ≥ 6.7056 m/s in the same hour; both boundaries count, a 1e-9 allowance for float noise),
  highest middle-run FFWI, highest p90 wind, lowest p10 humidity. Today counts from the current whole hour.
- `tests/test_weather_outlook.py` (21 tests): the boundaries (15 % and 6.7056 m/s count, 15.01 % and 6.70 m/s do
  not, missing values never count), same-hour rule, order statistics, ten local days, DST days (25 h on Nov 1, 2026;
  23 h on Mar 8, 2026) with the last local hour kept on its own day, zero days when nothing was fetched, empty rows
  for a model without data or beyond its reach, live-only, contract checks.

## M4: count layers (cut line, done)

- `spread/ensemble.burned_counts`: `burned_count_24h` / `burned_count_48h`, uint8, units "members", the members whose
  arrival is at or before start + 24 / 48 h (the same 1e-3 h tolerance as `burn_probability`), only when the horizon
  is longer than the lead. `aggregate` makes them, `run_forecast` writes them as optional `ForecastLayers` fields.
- `scripts/make_fixture.py` adds them to fixture-live's `fx-001` (computed with the same function); fixture-live was
  made again (its dates are relative to the moment the script runs), and the example answers with it.
- Tests (test_spread_ensemble.py): counts by each lead and the horizon rule; a 26 h run's layer equals the members'
  own arrivals (a spy on `aggregate`); short runs and fixture-demo's older-style run have none and still load;
  fixture-live's counts agree with its arrival quantiles (count ≥ rank K exactly where `arrival_pK` ≤ start + lead).
- `test_model_fixtures.py` compares the fixture-live examples value for value only when they were made from the
  same fixture-live; after fixture-live is made again at another time it compares their shape (keys, states,
  reasons, model rows, lengths), so the gate does not break on another computer.

## Final

- Gates (2026-12-10): backend 1627 passed, 9 skipped; web typecheck green, lint 55 warnings (baseline, all in
  src/scene), 160 test files 2002 passed 3 skipped, build green.
- API on port 8739 (FIRE3D_LIVE=0): the three routes answer as specified on fixture-live, fixture-demo and an
  unknown id; server stopped by PID.
- test_aifs_ensemble moves the recorded AIFS answer to fixture-live's day, and the credit year follows the run's
  issue time, so the tests hold whenever the fixture is made.
- Live check: not possible (Open-Meteo's daily limit, HTTP 429, for this computer's shared address).
- No screenshots: this role changed no web view (the model-comparison view is web-model-compare's).
- Report: docs/redesign/reports/brief7-backend-ai-weather.json; as built: docs/redesign/contract7/backend-ai-weather.md.
