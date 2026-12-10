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
