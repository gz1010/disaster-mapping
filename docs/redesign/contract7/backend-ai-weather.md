# Brief 7 · backend-ai-weather · as built

The contract shapes are the ones backend-foundations wrote (PLAN-7 §4, CONTRACT §18): this role changed none of the
types in `contracts.py`, `modelTypes.ts` or `types.ts`. It filled in the routes, the AIFS path and the count layers,
and added four plain-words strings to `weather/copy.py`. SPEC.md §5.5 ("Model comparison and outlook, as built", the
ECMWF credit sentence, the count layers) and §8.4 (ensembles: values before the first value, the AI note, the time
budget) describe it.

## M1 · AIFS end to end (a2590b2)

- `sources/weather.OpenMeteoSource.ensemble` returns `first_value_ms`: the first hour any kept member has a value.
  Open-Meteo's AIFS ensemble starts at 00 UTC of the day it is asked, so a fire run's 72 h spin-up reaches back
  before it (critique F18).
- `build/weather_bundle.past_held_note(kind, first_value_ms, a_ms, gw, tz)`: when hours are held,
  `ENSEMBLE_PAST_HELD` (the anchor has hours under the held ones: the members are shifted onto it) or the new
  `ENSEMBLE_PAST_HELD_RAW` (no anchor hours there: the runs repeat their first hour). `member_weathers` adds it to
  the members' warnings, which reach the run as "weather: …". The time is the fire's local time
  (`timeutil.fmt_local`, e.g. "Dec 09, 16:00 PST").
- `spread/ensemble.model_note(kind)`: `AIFS_NOTE` for an AI-family registry ensemble, put first in the run's
  warnings. A run that fell back to perturbed members does not carry it.
- `weather/registry.py`: the ECMWF credit gains the sentence ECMWF's terms ask for ("These forecasts are based on
  data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF)."), placed after "Source:
  www.ecmwf.int." so the credit still starts "© {year} European Centre …". `ECMWF_TERMS_CHECKED = "2026-12-10"`
  (ecmwf.int open-data page and apps.ecmwf.int/datasets/licences/general/ read that day: CC BY 4.0).
- Timing on this computer (fixture-live copy, perturbed members, 72 h, 2 workers on 4 cores): 51 members 165.6 s,
  31 members 111.7 s, both inside the 240 s budget. Both fell back to the ×2 downsampled grid after a member passed
  the 20 s per-member cap (slowest about 25 s): the fallback comes from the two workers, not from AIFS.
- Tests: `backend/tests/test_aifs_ensemble.py` (10), on the recorded answer `tests/data/weather7/` (moved to
  fixture-live's day, so the tests do not depend on when the fixture was made).

## M2 · routes (b4da31b)

- `GET /api/weather-models` (`api/weather_models.weather_models_answer(served_ms)`): `registry.info` of every
  allowed row, `anchor_order`, `served_ms`; `Cache-Control: public, max-age=3600`.
- `weather/compare.py`:
  - `fetch_live(incident_id, lat, lon, tz, now)`: HRRR (5 days, forecast host), then each `registry.ensemble_ids()`
    (12 days, ensemble host): 4 requests (5 and 12 since the review fix R2; were 4 and 11). RRFS only when HRRR has no forecast hours or answered HTTP 400 (HRRR is
    then `unavailable`). Requests go through `W.om_request` (block-aware, counted, disk-cached
    `MODEL_COMPARE_TTL_S`). Over `OPEN_METEO_DAILY_SOFT_CAP` only `http.peek_cache` answers are used.
  - `get_fetch(incident_id, bdir, manifest, now)`: the memory cache, per incident with a lock. A fetch keeps
    `made_ms` (the clock time it was made) and `expires_ms` (6 h; 30 min when a model failed; 10 min when all did).
    Fixtures (`fixture-*` or a `weather.json` source starting "fixture") answer `synthetic.fixture_fetch`.
  - **Hook for backend-ledger:** `compare.after_fetch(fetch)` is called once after every live fetch (not for
    fixtures, not for cache hits). Here it is a no-op; the ledger replaces its body (or wraps it) to record the
    weather at the fire. It must never raise.
  - `compare_response(fetch, now)`, `compare_day`, `family_middles`, `local_days`, `percentile_rows`
    (`inverted_cdf`), `live_only_compare` (empty `t_ms`, `models`, `days`).
- `weather/synthetic.py`: made-up values from the fixture's `weather.json` (`source "fixture:synthetic"`). The AI
  runs carry +12 humidity points on local day 2 and +3.5 m/s wind on local day 3, so the "disagree" state shows.
- `weather/examples.py`: `uv run python -m fire3d.weather.examples` writes the five example answers into
  `web/src/api/__fixtures__/models/`. `tests/test_model_fixtures.py` checks the contract, that
  `weather-models.json` equals the route's answer at `SERVED_MS` (2026-12-10 00:00 UTC), and that the fixture-live
  examples equal what the module makes now. When fixture-live was made again at another time (its dates are relative
  to when `make_fixture.py` ran) it compares their shape instead: keys, states, reasons, model rows and lengths.

## M3 · outlook (acdc549)

- `weather/outlook.py`: `dry_windy(rh, wind)` = humidity ≤ 15 % and wind ≥ 6.7056 m/s in the same hour (both
  boundaries count; a 1e-9 allowance for float noise; a missing value never counts). `model_day` gives
  `members`, `members_dry_windy`, `ffwi_p50_max` (1 decimal), `wind_p90_max_ms` (2), `rh_p10_min_pct` (1), or the
  empty row (`members 0`, nulls). `outlook_response` lists every allowed ensemble row in registry order, even a model
  missing from the fetch. Today counts from the current whole hour. `live_only_outlook` keeps the model rows.

## M4 · count layers (db04a15)

- `spread/ensemble.burned_counts(stack, start_h, horizon_h)`: `burned_count_24h` / `burned_count_48h`, uint8 with
  units "members". Each pixel counts the members whose arrival is at or before start + lead (with
  `burned_mask`'s 1e-3 h tolerance), only when the horizon is longer than the lead; more than 255 members raise.
  `aggregate` makes them and `run_forecast` writes them (`COUNT_LAYER_SPECS`) next to the other layers.
- `scripts/make_fixture.py` adds them to fixture-live's `fx-001` with the same function. fixture-demo's hindcast
  has none: it stands for a run made before brief 7.

## Strings added to `weather/copy.py` (not in PLAN-7 §6.1)

| name | text |
|---|---|
| `ENSEMBLE_PAST_HELD_RAW` | "{label} has no values before {time}. For the {n} hours before that, its runs repeat their first hour." |
| `OUTLOOK_LIVE_ONLY` | "The model fire-weather outlook is for live fires only: weather services keep these forecasts for about 90 days." |
| `COMPARE_ALL_UNAVAILABLE` | "No weather model data could be fetched just now. Try again in a few minutes." |
| `COMPARE_BUDGET` | "Disaster Mapping's daily budget of weather requests is used up; model data return after the reset (00:00 UTC)." |
| `ENSEMBLE_STARTS_AFTER_RUN` (fix R1) | "its values begin at {time}, after this run's start at {start}" (the reason inside "{label} ensemble unavailable ({reason}); using {n} perturbed members instead") |
| `COMPARE_ANCHOR_EMPTY` (fix R5) | "{label} returned no forecast hours." |
| `COMPARE_ANCHOR_REPLACED` (fix R5) | "{label} returned no forecast hours; {other} is shown in its place." |

## Differences from PLAN-7

- None in the contract shapes.
- `live_only` compare answers have empty `models` (no values to show). The outlook's `live_only` answer keeps its
  model rows (labels only), so the web can lay out the strip.
- The live AIFS check with `past_days=3` could not be made: Open-Meteo answered with its daily-limit refusal (HTTP
  429) to this cloud computer's shared address. The F18 handling covers both cases. If past hours exist, nothing is
  held. If they do not, the note appears.

## After the review (backend-ai-weather-fix)

The review `docs/redesign/reviews-7/backend-ai-weather.md` and its "Fixes" section list each change. In short:
- **R1:** a run whose own start lies before an ensemble's first value uses perturbed members (reason
  `ENSEMBLE_STARTS_AFTER_RUN`); only spin-up hours are ever held. AIFS having no past hours is an assumption: the
  `past_days=3` check was refused again (HTTP 429 daily limit, 2026-12-10).
- **R2:** windows of 5 and 12 days; the out-of-reach sentence only when the model's own reach ends its values
  (`ModelSeries.answer_end_ms`, the last hour the answer covered).
- **R3:** the ensemble's control-run warnings skip the hours before its first value, use the registry label and say
  "interpolated" only between values; the fallback warning names the model by its label.
- **R4:** `disagree` is decided on the served (rounded) values.
- **R5:** an empty HRRR answer has its own sentence.
- **R6:** `after_fetch` is guarded.
- **R7:** a fixture answer's `expires_ms` is `fetched_ms` + 6 h; its memory entry runs on the clock
  (`Fetch.cache_until_ms`).
