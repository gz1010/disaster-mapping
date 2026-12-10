# Review: backend-ai-weather (brief 7)

- **Reviewer role:** `review-backend-ai-weather`. I am an independent reviewer and changed no code.
- **Date:** 2026-12-10.
- **Branch:** `claude/cool-mayer-ki7to6`, reviewed at `cac0f3d`.
- **Ports used:** API 8741 and web 5221. Both servers were stopped by PID afterwards, and both ports were confirmed
  closed.
- **Commits reviewed:**
  - `a2590b2` M1 AIFS end to end;
  - `b4da31b` M2 weather-models and model-compare routes;
  - `acdc549` M3 fire-weather outlook tests;
  - `db04a15` M4 burned_count_24h/48h layers;
  - `bf11722` report, as-built note, time-independent fixture tests.
- **Measured against:**
  - PLAN-7 §7.3 (the role), §3.4, §4.2, §4.4, §6.1 and decisions D4, D5, D6 and D14;
  - CONTRACT §18;
  - consistency of SPEC.md, `contracts.py`, `types.ts` and `modelTypes.ts`;
  - BRIEF-7 scope and its shadow-first rule;
  - the safety rules in CLAUDE.md.

## Verdict

**Approve with fixes: 3 minor findings and 4 nits. There are no blockers and no major findings.**

The role did what PLAN-7 §7.3 asks:
- AIFS works end to end through the registry as a third ensemble;
- the three routes answer with the contract shapes;
- days are compared only at 00, 06, 12 and 18 UTC, and the 3-hourly against 6-hourly test really bites;
- the outlook thresholds count at the boundary;
- the count layers equal the members' arrivals.

The tests are thorough and offline. The wording is neutral, and no Google source or new secret was added. All gates pass on the committed tree, and the fire and flood views look as before.

The three minor findings are about honesty at the edges:
- **R1:** an AIFS back-test can run part of its forecast on frozen values while it is still labelled AIFS.
- **R2:** for up to 6 hours after 00 UTC each day, the comparison shows empty last hours and an out-of-reach sentence that is not true.
- **R3:** every AIFS run carries a technical warning that says "interpolated" when the values were held.

## Gates and tests run

| Check | Result |
|---|---|
| `cd backend && uv run pytest -q` | 1627 passed, 9 skipped, exit 0. The skips need real bundles or fixture-east. |
| The role's test files (compare, outlook, models API, AIFS, model fixtures, spread ensemble) plus `test_model_contracts.py` | 135 passed |
| `npm run typecheck` on the committed tree (`git archive HEAD`) | exit 0 |
| `npm run typecheck` / `npm run build` in the shared checkout | exit 2, only at `src/location/locationCheck.ts(272)`. The cause is the other agent's uncommitted `web/src/location/types.ts` (web-odds-links, in progress), not this role. |
| `npm run build` on the committed tree | exit 0 |
| `npm run lint` | 55 warnings, all in `src/scene` (the baseline); 0 errors. This role changed no web source file. |
| `npm test` | 160 files; 2002 passed, 3 skipped |
| Count-only secret scan (role's files and my API log) | `FIRMS_MAP_KEY` value: 0 hits. `EARTHDATA_TOKEN` is not set here. The only `MAP_KEY=` lines are SPEC's `…` placeholders, which were already there. |
| Name of the reference demo | 0 new hits. SPEC's existing rule line and the reference image path were there before. |
| Google data | No WeatherNext or Google row, host or source |
| Banned words ("safe", "low risk", "better", "smarter", "advanced", "more accurate") in the new strings | 0. The tests guard this too. |

### Live API on port 8741 (`FIRE3D_LIVE=0`)

| Request | Answer |
|---|---|
| `GET /api/weather-models` | 200, `public, max-age=3600`. Six rows: AIFS and RRFS `shadow`, IFS `shown`, the others `default`. Only the three ensembles are `selectable`. `anchor_order` is hrrr, rrfs_conus, gfs_seamless. |
| `fixture-live` model-compare and fire-weather-outlook | 200 `no-cache`, `ok`, `fixture:synthetic`, 10 days |
| `fixture-demo` (historical), both routes | 200 `no-cache`, `live_only`, no request |
| An unknown id, and `..%2F..%2Fetc` | 404 |
| `/api/incidents`, `/api/incidents/fixture-live`, `/api/floods` | 200 (no regression) |

## What I checked and found correct

- **Contract:**
  - No shape changed. `contracts.py`, `modelTypes.ts` and `types.ts` are untouched by this role, and `test_model_contracts.py` passes.
  - All five example answers in `web/src/api/__fixtures__/models/` pass the pydantic contract.
  - `weather-models.json` equals the route's answer at `SERVED_MS`.
  - The new SPEC §5.5 "as built" text and the §8.4 additions match the code. R1 has one exception.
- **Strings:**
  - `AIFS_NOTE`, `ENSEMBLE_PAST_HELD`, `COMPARE_LIVE_ONLY`, `COMPARE_MODEL_UNAVAILABLE` and `COMPARE_OUT_OF_REACH` are verbatim with PLAN-7 §6.1.
  - The four added strings are recorded in `contract7/backend-ai-weather.md`, and they are plain and neutral.
  - The ECMWF credit gains ECMWF's "based on data and products of …" sentence. PLAN-7 §6.1 allows this ("the user-facing credit follows ECMWF's page"), and the note records it.
- **Shadow first:**
  - AIFS keeps `status: "shadow"` in the registry and in each run's `ForecastDriver`.
  - `auto` never picks it.
  - An AIFS run opens its warnings with `AIFS_NOTE`. A run that fell back to perturbed members does not carry the note.
  - The backend serves the AIFS rows. Hiding them in Public and putting them behind a switch is the web's job (web-model-compare).
- **Comparison (D5, F7):**
  - Families are the physics ensembles pooled against AIFS, and the anchors are left out of the day comparison.
  - Days are local and follow DST (23 h and 25 h days are tested).
  - `complete` and `disagree` follow the contract.
  - Exactly the threshold does not disagree. R4 adds a display-rounding caveat.
  - The 3-hourly against 6-hourly test fails if every hour is compared, so it really tests the rule.
- **Requests and politeness:**
  - A live fire makes 4 requests. RRFS is asked only after an empty HRRR answer or an HTTP 400, never after a 5xx or a quota refusal.
  - Every request goes through `om_request`, so host blocks and the weighted count apply. Each costs 1.0 weighted call.
  - When the app's daily budget is spent, only cached answers are used.
  - The fetch is kept 6 h in memory per incident, with a lock. A failed model is asked again after 30 min, and a failure of every model after 10 min.
  - Logged errors are masked and cut to 160 characters.
- **Outlook (D6):**
  - The constants are 15 % and 6.7056 m/s, and both boundaries count.
  - A missing value never counts as a dry and windy hour.
  - `members_dry_windy` is `null`, not 0, when a model has no data that day.
  - FFWI is `spread.moisture.ffwi` (mph inside) per run and hour, then the hourly median.
  - Nothing is called a "Red Flag".
- **Count layers (M4):**
  - The layers are uint8 with units "members". They are written only when the horizon is longer than the lead, and more than 255 members raises an error (the API caps members at 101).
  - fixture-live's `fx-001` has both layers (0-31), and the Forensic and Command views load it unchanged.
- **Phones and reduced motion:** not applicable, because the role changed no web code. The Public phone view still shows no model output.

## Findings

### R1 (minor): an AIFS back-test can run part of its forecast, not only its spin-up, on held values

- **Where:** `backend/fire3d/build/weather_bundle.py:775-793` (`past_held_note`) and `:894`, `backend/fire3d/sources/weather.py:971` (`first_value_ms`), SPEC.md:1066.
- **What:** `fill_gaps` holds each member's first value back to the start of the window, and `past_held_note` says so. Nothing checks whether the held hours reach past the run's start. A run with a start time (a back-test) whose start lies before the ensemble's first value therefore runs its first forecast hours on held values. There, `bias_corrected_members` makes every member equal to the 3 km anchor plus a constant offset, so the run's spread is frozen. The run is still labelled "ECMWF AIFS 51 (AI)". Its only signal is the F18 sentence, and that sentence reads as if only the 72 h fuel-moisture warm-up was affected.
- **How I reproduced it:**
  - Setup: the role's own recorded-AIFS harness (`_live_aifs_bundle` on a copy of fixture-live), with `member_weathers(bdir, start = bundle now − 30 h, 48, "ecmwf_aifs025")`.
  - The ensemble's first value is 12 h after the start, so the first 12 forecast hours are held.
  - The largest per-member deviation from the member mean over those hours has a standard deviation of **6.6e-15 °C**, which means fixed offsets. Over the next 24 h it is **1.27 °C**.
  - The warning reads "ECMWF AIFS 51 (AI) has no values before Dec 09, 16:00 PST. For the 84 hours before that, its runs repeat their first hour, shifted onto NOAA's 3 km weather."
  - With a start 2 days back and a 72 h horizon, about 48 of the 72 forecast hours would be frozen.
- **How it is reached:**
  - Through the API or CLI, any `start_ms` on a live bundle.
  - In Forensic, a recent historical bundle whose start slider straddles 00 UTC of today.
  - It only happens if AIFS really has no past hours.
- **That assumption is unverified:**
  - SPEC.md:1066 and the `sources/weather.py` docstring state as recorded fact that "Open-Meteo's AIFS ensemble begins at 00 UTC of the day it is asked".
  - The recording used `forecast_days=10` only. Open-Meteo always starts such an answer at 00 UTC of today, so the recording cannot show whether past hours exist.
  - The role's own report says the `past_days=3` check could not be made.
- **Fix:**
  - When `first_value_ms > floor_hour(start_ms)`, fall back to perturbed members with the usual "ensemble unavailable … using perturbed members" warning. At least, say how many forecast hours are held.
  - Add a test with a start before the first value.
  - Reword SPEC and the docstring as an assumption until the live check is made.

### R2 (minor): after 00 UTC, the comparison's last hours are empty and the ECMWF rows say "reaches 360 hours ahead; later hours are empty"

- **Where:** `backend/fire3d/weather/compare.py:63` (`ENSEMBLE_FORECAST_DAYS = 11`) and `:415-417` (the out-of-reach reason).
- **What:**
  - Ensembles are asked with `forecast_days=11`. Open-Meteo counts that from 00 UTC of the day of the fetch, so the data end at 23:00 UTC of day 10.
  - The answer runs from the current hour to +240 h, and a fetch is served from memory, and from the disk cache, for up to 6 h.
  - A fetch made late in the UTC day and served after 00 UTC is therefore short of the last hours.
  - `_compare_model` then gives every such model the out-of-reach sentence. For ECMWF IFS and AIFS that sentence is untrue: they reach 360 h, and only the request window ended.
- **How I reproduced it:**
  - Setup: the role's `FakeOM`, a fetch at 22:10 UTC with time zone America/Los_Angeles.
  - Served at 01:30 UTC: the ECMWF 51 row says "ECMWF 51 reaches 360 hours ahead; later hours are empty.", the AIFS row says the same, and the last 3 hourly p50 values of every ensemble are `null`.
  - Served at 03:30 UTC: the last 4 hours are already null, and this grows by 1 h per hour.
  - Fetches made between 18 and 24 UTC are US daytime (10:00-16:00 PST), so this shows for several hours every day.
- **Fix:**
  - Ask `forecast_days=12`. `request_cost` stays 1.0, because 12/14 < 1.
  - Only give the out-of-reach sentence when the hours are missing because of the model's own reach, not because of the request window.
  - Add a test that serves a fetch across 00 UTC.

### R3 (minor): every AIFS run also says "ecmwf_aifs025 control: … had missing values; interpolated in time"

- **Where:** `backend/fire3d/sources/weather.py:958` (the control's `finalize_fields` warnings are forwarded) and `:612` (the sentence).
- **What:**
  - When AIFS has no past hours (the recorded case and the role's own tests), every AIFS fire run's warnings also hold a technical line.
  - The line uses the raw registry id, so it is not plain English.
  - It says "interpolated" when the hours were held (`fill_gaps` holds the edges).
  - It sits next to the plain F18 sentence that describes the same hours correctly.
- **How I reproduced it:** `run_forecast(..., ensemble="ecmwf_aifs025")` on the role's recorded harness. Its warnings are:
  1. `AIFS_NOTE`;
  2. "weather: ecmwf_aifs025 control: 54 of 80 h had missing values; interpolated in time";
  3. "weather: ECMWF AIFS 51 (AI) has no values before Dec 09, 16:00 PST. For the 54 hours before that, …".
- **Fix:** in `OpenMeteoSource.ensemble`, do not count hours before `first_value_ms` as holes, because the F18 sentence covers them. Use the registry label in any warning that is left. Assert in `test_aifs_run_end_to_end` that no warning contains the raw id or "interpolated".

### R4 (nit): `disagree` is decided on unrounded values, so a day can show values exactly at the threshold and still disagree

- **Where:** `backend/fire3d/weather/compare.py:473`. The served values are rounded at `:466-467`.
- **How I reproduced it:**
  - Physics humidity 15.05 % and AI humidity 25.14 % at every sample hour.
  - The day serves 15.1 and 25.1, which are exactly 10.0 points apart, yet `disagree: ["rh"]`.
  - SPEC §5.5 says "exactly the threshold does not".
- **Fix:** compare the rounded values that are served: 1 decimal for humidity, 2 for wind and temperature.

### R5 (nit): when HRRR answers but has no forecast hours, its row says "NOAA HRRR (3 km): no data could be fetched just now."

- **Where:** `backend/fire3d/weather/compare.py:241`.
- **What:**
  - The data was fetched; it was empty.
  - Open-Meteo has announced the end of HRRR. Once it ends, this sentence shows on every live fire, for good. "Just now" suggests a passing failure.
  - Fire runs say "NOAA HRRR returned no forecast hours, so NOAA RRFS (3 km) was used in its place …" (`ANCHOR_RRFS_USED`).
- **Fix:** use a separate sentence for the empty case, for example "{label} returned no forecast hours; NOAA RRFS (3 km) is shown in its place." Add it to `weather/copy.py` and note it in `contract7`.

### R6 (nit): `after_fetch` is called without a guard before the fetch is cached

- **Where:** `backend/fire3d/weather/compare.py:320-321`.
- **What:**
  - The hook is documented as "never raises", and backend-ledger fills it.
  - If the hook ever raises, both routes answer 500 on every request, and the fetch is never cached.
  - A `try`/`except Exception` with a masked log line here costs nothing.
- **Owner:** `compare.py` is handed to backend-ledger next, so either role can add the guard.

### R7 (nit): fixture answers mix the fixture's clock and the wall clock

- **Where:** `backend/fire3d/weather/compare.py:316`.
- **What:**
  - For `fixture-*` bundles, `fetched_ms` is the fixture's fixed "now", but `get_fetch` sets `expires_ms` to the wall clock + 6 h.
  - From the route I got `fetched_ms` 2026-12-10 18:00 UTC and `expires_ms` 2026-12-11 02:28 UTC.
  - The committed example has `expires_ms` = `fetched_ms` + 6 h, so the route and the example disagree.
  - A web "next update" line would mislead on fixtures only.
- **Fix:** keep `made_ms` on the wall clock for the memory cache, but serve `expires_ms` as `fetched_ms` + TTL for fixtures.

## Notes for other roles (not findings against this role)

- **web-model-compare:**
  - `live_only` compare answers have empty `models`, while the outlook keeps its rows. The role documented this.
  - A day with no AI family has `disagree: []` and `complete: false`. The panel must not read that as agreement.
  - An outlook `members_dry_windy` of 0 is never an all-clear.
  - The AIFS outlook row comes from the backend in every answer; the web must keep it behind the switch and out of Public.
- **web-odds-links:** the count layers are uint8 with units "members". The denominator is `weather.members`.

## Screenshots

All are in `docs/redesign/shots-7/review-backend-ai-weather/`. They were taken with `scripts/shot.mjs --backend swiftshader` against API 8741, with the committed web tree served on port 5221. I looked at each one.

| File | What it shows |
|---|---|
| `command-fixture-live-desktop.png` | Command at 1440 × 1000. fixture-live with the remade `fx-001` (count layers) loads unchanged: modeled spread labelled "experimental", and the footer lines present. |
| `forensic-fixture-live-desktop.png` | Forensic 3D on fixture-live (low quality). The forecast probability layer and weather card are intact; no page errors. |
| `public-fixture-live-phone.png` | Public at 390 × 844. No model output, "Not an all-clear. Follow local officials." present. |
| `command-fixture-flood-desktop.png` | The flood view is unchanged after the `make_fixture.py` edits. |

The role has no web UI of its own. The panels that read these routes belong to web-model-compare.

## How the findings were verified

Every finding has a concrete input that I ran. The repro scripts stayed in the session scratch folder and are not committed:
- `test_probe_aifs.py` (R1, R3): the role's recorded AIFS harness, with a back-test start and with one run;
- `test_probe_compare.py` (R2): the role's `FakeOM`, a fetch at 22:10 UTC served at 23:30, 01:30 and 03:30 UTC;
- `round_probe.py` (R4): a crafted fetch through `compare_day`;
- curl against port 8741 (R7 and the route table above).

Open-Meteo was never called live. Every weather request in this review went to mock transports or recorded samples.

## Fixes

- **Fixer role:** `backend-ai-weather-fix`, 2026-12-10. Ports: API 8739 and web 5219, both stopped by PID and
  confirmed closed.
- **Commits:**
  - `ddb94e7`: R1 and R3;
  - `42d74a3`: R2, R4, R5, R6 and R7;
  - `dda5edf`: the wording guard for the new strings, and the screenshot;
  - the final commit: this section and `docs/redesign/reports/brief7-backend-ai-weather-fix.json`.
- **Result:** all 7 findings were verified and all 7 are fixed. None was left.

| Finding | Verified | What was done | Tests |
|---|---|---|---|
| R1 (minor) | Yes, with the recorded-AIFS harness: a start 30 h before the bundle's "now" ran on the ensemble with held forecast hours. | `member_weathers` no longer uses an ensemble whose first value comes after the run's own start (`floor_hour(start)`). It falls back to perturbed members with the usual warning, and the new plain reason `ENSEMBLE_STARTS_AFTER_RUN`: "ECMWF AIFS 51 (AI) ensemble unavailable (its values begin at {time}, after this run's start at {start}); using 31 perturbed members instead". So only spin-up hours are ever held, and the F18 sentence is true as written. SPEC §8.4 and the `sources/weather.py` docstring now call AIFS's missing past hours an assumption. | `test_back_test_starting_before_the_first_value_uses_perturbed_members` (the reviewer's case, the asked member count, and a full run that is not labelled AIFS); `test_a_start_at_the_first_value_still_uses_the_ensemble` (the boundary) |
| R2 (minor) | Yes, with `FakeOM` and a fetch at 22:10 UTC served at 01:30 UTC. | The ensembles are now asked for 12 days and the anchors for 5. Open-Meteo counts from 00 UTC, so the windows reach at least 264 h and 96 h past the fetch's hour. That covers the 240 h comparison and RRFS's 84 h, even when a fetch is served 12 h late (6 h in the disk cache plus 6 h in memory). Each request still costs one weighted call. The anchors went from 4 to 5 days for the same reason: after 11 UTC, a 4-day window cut RRFS before its own 84 h. The out-of-reach sentence is now given only when the model's own reach ended its values (`reach_ended`: its last value lies before the last hour its answer covered, kept as `ModelSeries.answer_end_ms`). | `test_a_fetch_served_after_00_utc_keeps_its_last_hours` (served 3 h, 5 h and 12 h later; the ECMWF rows are full; the sentence appears only for HRRR and for GFS 31's own 240 h); `test_the_request_window_ending_never_says_out_of_reach` (the old 11-day window: empty hours, no false sentence) |
| R3 (minor) | Yes: every AIFS run said "ecmwf_aifs025 control: 54 of 80 h had missing values; interpolated in time". | `OpenMeteoSource.ensemble` words the control run's missing hours itself (`_ensemble_hole_notes`). Hours before its first value are not counted, because F18 covers them. Hours between values say "interpolated in time", and hours after the last value say "its last value was repeated". The registry label replaces the raw id: "ECMWF AIFS 51 (AI), control run: …". The same goes for the dropped-run and member-count lines, and for the fallback warning in `member_weathers`. `last_error` is now the bare reason, so the fallback no longer reads "X ensemble unavailable (X ensemble unavailable (…))". `finalize_fields` gained `report_holes=False` for this; the deterministic wording is unchanged. | `test_aifs_run_end_to_end` asserts that no warning has the raw id or "interpolated"; `test_no_past_hours_are_held_and_reported` asserts no warnings; `test_ensemble_hole_notes_name_only_hours_after_the_first_value`; `test_ensemble_failure_returns_none` now checks the reason text |
| R4 (nit) | Yes, by reasoning and with a crafted fetch. | `disagree` is decided on the values as served (humidity to 1 decimal, wind and temperature to 2). Two values shown exactly a threshold apart never disagree. SPEC §5.5 says so. | `test_disagree_is_decided_on_the_served_values` (15.05 against 25.14 does not disagree; against 25.16 it does). The existing "beyond" shifts went from +0.05 to +0.15, so humidity's rounding cannot hide them. |
| R5 (nit) | Yes. | An empty HRRR answer gets the new sentence: "NOAA HRRR (3 km) returned no forecast hours; NOAA RRFS (3 km) is shown in its place." When RRFS failed too, the last clause is left out (`COMPARE_ANCHOR_EMPTY` / `COMPARE_ANCHOR_REPLACED` in `weather/copy.py`, recorded in `contract7/backend-ai-weather.md`). | `test_rrfs_only_when_hrrr_is_empty` (both variants) |
| R6 (nit) | Yes. | `after_fetch` is called inside `try`/`except Exception`, with a masked log line of at most 160 characters. The answer is still served and cached. backend-ledger can fill the hook as planned. | `test_a_failing_after_fetch_hook_breaks_nothing` |
| R7 (nit) | Yes: the route's `expires_ms` was wall clock + 6 h. | A fixture answer keeps `expires_ms` = `fetched_ms` + 6 h, its own fixed time, as in the committed example. The memory entry runs on the clock through the new `Fetch.cache_until_ms`. On port 8739, the route's `expires_ms` now equals the example's. | `test_fixture_answers_keep_their_own_times` |

### Checks after the fixes

| Check | Result |
|---|---|
| `cd backend && uv run pytest -q` | 1635 passed, 9 skipped. The skips need real bundles or fixture-east. |
| `npm run typecheck`, `npm run build` | exit 0 |
| `npm run lint` | 55 warnings, all in `src/scene` (the baseline); 0 errors |
| `npm test` | 170 files; 2163 passed, 3 skipped |
| Example answers (`uv run python -m fire3d.weather.examples`) | Made again: no byte changed. `test_model_fixtures` passes. |
| API on 8739 (`FIRE3D_LIVE=0`) | weather-models 200 with 6 rows. fixture-live compare and outlook: 200, `ok`, 10 days, `expires_ms` − `fetched_ms` = 6 h, equal to the example. Only HRRR has the out-of-reach sentence. fixture-demo is `live_only`; an unknown id gives 404. |
| Count-only secret scan | `FIRMS_MAP_KEY` value: 0 hits in the commits' diffs, the server logs and the note. `EARTHDATA_TOKEN` is not set. |
| Name, Google, banned words | 0 in the new lines. The neutral-wording test now covers the three new strings. |

### Live check

PLAN-7 §7.3 allows one AIFS request with `past_days=3`. I tried it once, through `om_request`. Open-Meteo refused it with its daily-limit answer (HTTP 429) to this cloud computer's shared address, and no other request was made.

So whether AIFS has past hours is still not known, and SPEC and the docstring say "assumed". The code is right either way:
- with no past hours, spin-up hours are held and said, and a start before the first value falls back;
- with past hours, nothing is held and nothing is said.

### Screenshot

`docs/redesign/shots-7/backend-ai-weather-fix/forensic-analysis-fallback-warning.png` shows Forensic's Analysis tab, taken with `--backend swiftshader --quality low`; I looked at it.

The run was made on a copy of fixture-live in a scratch data folder, so the shared fixture is untouched, and with the network refused. It is an `ecmwf_aifs025` run that fell back, because the fixture is synthetic. Its first warning now names the model in plain words: "weather: ECMWF AIFS 51 (AI) ensemble unavailable (synthetic fixture bundle); using 5 perturbed members instead". Before, it began with the raw id `ecmwf_aifs025`. The run is labelled "Perturbed HRRR" and "Experimental", and carries no AIFS note.

No other UI changed. The comparison panel that will read these routes belongs to web-model-compare.
