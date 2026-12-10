# Review: backend-foundations (brief 7)

- **Reviewer role:** `review-backend-foundations`. I am an independent reviewer and changed no code.
- **Date:** 2026-12-10.
- **Branch:** `claude/cool-mayer-ki7to6`.
- **Ports used:** API 8733 and web 5213. Both servers were stopped by PID afterwards, and both ports were confirmed closed.
- **Commits reviewed:**
  - `a44d8d7` M1 contracts;
  - `093fdde` M2 registry;
  - `90430ff` M3 anchor fallback;
  - `befcc40` M4 secrets table and cache cap;
  - `5ece593` notes and report.
- **Measured against:**
  - PLAN-7 §7.1 (the role), §4 (the data contract), §3.2, §6.1, §8 and the risk table;
  - CONTRACT §18;
  - consistency of SPEC.md, `contracts.py`, `types.ts` and `modelTypes.ts`;
  - BRIEF-7 scope;
  - the safety rules in CLAUDE.md.

## Verdict

**Approve with fixes. There is 1 major finding, 2 minor findings and 3 nits.**

The role did what PLAN-7 §7.1 asks:
- the contracts match;
- the registry rows and credits match;
- the anchor fallback works on the paths the plan names;
- secrets are refused before any request goes out;
- the cache cap trims as designed.

All gates pass, and the fire and flood views look the same as before.

The one major finding (R1) contradicts the plan, SPEC, CONTRACT, docs/validation.md and the code's own docstring. A 429 that is not one of Open-Meteo's quota answers goes into the "error answer" path and costs three times the requests. This is exactly the shared-address problem the plan is trying to avoid. The fix is one line plus a test.

## Gates and tests run

| Check | Result |
|---|---|
| `cd backend && uv run pytest -q` | 1537 passed, 9 skipped, exit 0 |
| The role's test files (registry, model contracts, secrets table, cache cap, weather source, weather bundle, spread ensemble, api, config, http, contracts) | 228 passed |
| `npm run typecheck` | exit 0 |
| `npm run lint` | 55 warnings, all in `src/scene` (the baseline); 0 errors |
| `npm test` | 160 files; 1984 passed, 3 skipped |
| `npm run build` | exit 0 |
| Exact WeatherNext / model-id grep | Ids appear only in `contracts.py` lines 29-30 and `weather/registry.py`. There is no WeatherNext row. |
| Count-only secret scan | The FIRMS key value appears in 0 tracked files, 0 lines of the role's diff and 0 of my logs. `EARTHDATA_TOKEN` is not set here. |
| Name of the reference demo (CLAUDE.md naming rule) | 0 hits in the role's diff |
| Google data or services | 0 new hosts; `SECRET_HEADERS` lists `x-goog-api-key` only so that it can be refused |

## What I checked and found correct

- **M1 contracts:**
  - `WeatherModelInfo`, `ForecastDriver`, `ForecastWeather.drivers/anchor/anchor_label`, `ForecastSummary.anchor`, `LedgerEntry`, `ModelScore` and the related types match PLAN-7 §4 field by field.
  - The same holds in `contracts.py`, `web/src/api/modelTypes.ts`, `web/src/api/types.ts` and SPEC §5.5 / §6.
  - `EnsembleKind` gains `ecmwf_aifs025` on both sides.
  - The SPEC sentence at lines 34-35 is verbatim.
- **M2 registry:**
  - There are six frozen rows. Statuses, families, member counts, resolutions and credits ({year} filled) match PLAN §3.1 and §6.1.
  - AIFS has `status: "shadow"`, family `ai` and 51 members.
  - `copy.py` strings are verbatim with §6.1.
  - POST forecast answers 422 for `weathernext`, `weathernext3`, `WeatherNext` and `hrrr` (checked on port 8733).
- **AIFS shadow-first, backend side:**
  - An AIFS-labelled run on a scratch bundle wrote `drivers[0].status == "shadow"`, family `ai`, 51 members, `init_ms: null` and an ECMWF credit with the year.
  - An AIFS POST on `fixture-live` fell back to perturbed members and finished `ready` with `anchor: "hrrr"`, label "NOAA HRRR (3 km)", and the summary anchor written only when ready.
- **D16, the default run is never a shadow run:**
  - Command opened `fx-001` (GFS 72 h), not the newer AIFS run that sat in the same manifest.
  - See `command-fixture-live-shadow-run-present.png`.
- **M3 anchor fallback:**
  - HRRR empty → exactly one RRFS request and `ANCHOR_RRFS_USED`.
  - Both empty → `ANCHOR_GFS_ONLY`.
  - An HTTP 400 → one GFS-alone retry, then RRFS and `ANCHOR_RRFS_AFTER_ERROR`.
  - A quota 429 raises `WeatherQuotaExceeded` after one request.
  - A 5xx is not treated as empty.
  - `sim/weather.npz` files without an anchor are read as `hrrr`.
  - The NAM live check (one request) is recorded in docs/validation.md §11.
- **M4 secrets:**
  - `check_auth_headers` refuses before the request in two cases: an auth header sent to a host the table does not list for it, and a configured secret's value sent anywhere but its own hosts.
  - `mask_secrets` covers both keys.
  - No secret is logged.
- **M4 cache cap:**
  - Checked on a scratch cache with `FIRE3D_CACHE_DIR` set.
  - `cache status` lists every folder.
  - `cache trim --max-mb` removes the oldest-written files first, down to 90 % of the cap, and keeps `.bin`/`.json` pairs together.
  - It keeps files younger than 10 minutes, and it never touches `firms/`, `floods/` or `open_meteo_usage.json`.
- **Safety wording:**
  - The new strings say "In testing", "has not been tested with this fire model yet" and "expect a coarser picture".
  - None of them says "safe" or "low risk", and none implies an all-clear.
  - Wording about the AI model is neutral.

## Findings

### R1 (major): a 429 that is not a quota answer is retried twice more and then reported as an "error answer"

- **File:** `backend/fire3d/sources/weather.py:763`, in `OpenMeteoSource.deterministic`.
- **What happens:**
  - The F11 error path catches every 4xx:
    ```python
    except http.HttpError as e:
        if e.status is None or not 400 <= e.status < 500:
            raise
    ```
  - `om_request` turns only Open-Meteo's own quota sentences ("Daily / Hourly / Minutely API request limit exceeded") into `WeatherQuotaExceeded`. Any other 429 comes through as a plain `HttpError(429)` after `fire3d.http` has already retried it with backoff, 5 attempts in all.
  - Such a 429 could be "Too many concurrent requests", a proxy's 429, or a changed quota wording. This code then:
    1. asks again for GFS alone (5 more attempts);
    2. asks for RRFS (5 more attempts).
  - If RRFS answers, the run says "Open-Meteo refused the request for NOAA HRRR…" (`ANCHOR_RRFS_AFTER_ERROR`). That message is wrong: HRRR was not refused, the address was rate-limited.
- **Failing input:** a mock transport that answers every request with `429 {"error": true, "reason": "Too many concurrent requests"}`.
  - My repro (scratch `repro/r429.py`) counted **15 HTTP attempts**: `gfs_hrrr,gfs_seamless` ×5, `gfs_seamless` ×5, `ncep_rrfs_conus` ×5.
  - Without this path there would be 5.
- **Why it matters:** the plan, SPEC, CONTRACT, docs/validation.md and the code's own docstring all say a 429 is never retried:
  - PLAN-7 line 401: "A 429 or a quota refusal stays a refusal … and is never retried".
  - PLAN-7 §7.1 line 1570 limits the retry to "an HTTP 400 error body naming the model".
  - PLAN-7 line 1574 and F11 in the revision table: "a 429 is never retried".
  - CONTRACT line 5351.
  - SPEC line 962.
  - docs/validation.md line 1349.
  - The docstring at `sources/weather.py:38`.

  Open-Meteo already refuses this cloud computer's shared address after a few requests a day. Tripling the requests on a rate-limit answer is the opposite of what the plan asks for.
- **Test gap:** `test_quota_refusals_are_never_retried` (`tests/test_weather_source.py:471`) uses only the quota body "Daily API request limit exceeded". No test covers a non-quota 429. The same branch also catches 403 and 404, for example a 403 from a proxy.
- **Fix:**
  - Re-raise when `e.status == 429`.
  - Better, follow PLAN line 1570 and take the F11 path only for `e.status == 400`.
  - Add a test with a non-quota 429 body that asserts a single request chain: no `gfs_seamless`-alone call and no `ncep_rrfs_conus` call.

### R2 (minor): a run on stored bundle weather is RRFS- or GFS-anchored but has no anchor sentence in its warnings

- **Files:**
  - `backend/fire3d/build/weather_bundle.py:753-757`: stored weather is reused when it was fetched less than `LIVE_WEATHER_REFETCH_S` (1 h) ago;
  - `backend/fire3d/spread/ensemble.py` (`weather_entry`, around line 1027).
- **What happens:** when a forecast reuses weather stored less than an hour ago, nothing is fetched, so the anchor sentence is never produced for the run. This is the usual case for the live loop's own runs, which follow a build update.
  - The run's `weather.anchor` correctly says `rrfs_conus`.
  - The run's own `ForecastManifest.warnings` lacks `ANCHOR_RRFS_USED`.
  - The sentence exists only in the build manifest, prefixed "Weather: ".
- **Failing input:** a scratch `fixture-live` whose stored weather has `anchor="rrfs_conus"` and was fetched 10 minutes ago, then `run_forecast(..., ensemble="none")`. My repro (scratch `repro/rrfs_run_warning.py`) printed:
  - `run anchor: rrfs_conus`;
  - `ANCHOR_RRFS_USED in run warnings: False`.
- **Why it matters:**
  - PLAN-7 §6.1 (line 1108) lists these as "Run warnings (`ForecastManifest.warnings`)".
  - Risk R2 (line 1952) says RRFS use is "never silent".
  - A user who opens the run sees an RRFS-driven forecast with no sentence saying RRFS "has not been tested with this fire model yet".
  - The role listed this as a known issue in its report. The issue is real, but it is not acceptable as it stands.
- **Fix:** in `weather_entry` or `prepare_forecast`, when the anchor is `rrfs_conus` (or `gfs_seamless` with forecast hours) and the copy sentence is missing from the member-list warnings, add the matching `weather/copy.py` sentence. Add a test with stored RRFS-anchored weather.

### R3 (minor): cap sizes from the environment. A negative value means "no cap", and `inf` stops the app from starting

- **File:** `backend/fire3d/config.py:226-232` (`_env_mb_bytes`):
  ```python
  return int(max(0.0, mb) * 1024 * 1024)
  ```
- **Failing inputs** (checked by importing `fire3d.config` with each value):
  - `FIRE3D_CACHE_MAX_MB=-5` and `FIRE3D_CACHE_MAX_MB=nan` both give `0` bytes. A cap of 0 means "no cap" for the trim. The docstring says "a missing, unreadable or negative value gives the default".
  - `FIRE3D_CACHE_MAX_MB=inf` or `1e400` raises `OverflowError: cannot convert float infinity to integer` while `fire3d.config` is imported. The API, the CLI and the live loop all fail to start.
  - The same function reads `FIRE3D_LEDGER_MAX_MB`. A ledger cap of 0 would make the ledger's "over cap" warning always true and could make thinning act on every entry, once backend-ledger uses it.
- **Fix:**
  - Treat values that are not finite or are negative as the default: `if not math.isfinite(mb) or mb < 0: mb = default_mb`.
  - Add a parametrised test for `-5`, `nan`, `inf` and `abc`.

### R4 (nit): `anchor_label` can name a model that was not used

- **Files:**
  - `backend/fire3d/sources/weather.py:819`;
  - `backend/fire3d/weather/registry.py:251-261` (`anchor_from_source`).
- **What happens:**
  - A window with no forecast hours, served only by ERA5 (archive), gets `anchor "gfs_seamless"` and label "NOAA GFS (13 km)". The test asserts `source == "open-meteo:archive:era5" and anchor == "gfs_seamless"`.
  - Synthetic fixture weather ("fixture:synthetic (shaped like open-meteo:gfs_hrrr+…)") is parsed by `anchor_from_source` as `hrrr` / "NOAA HRRR (3 km)".
- **Why it matters:** the contract says `anchor` is never None, so a value is needed. Later, though, the ledger records the anchor per run (risk R1, PLAN line 1951). Past-window and fixture runs would then be counted as GFS or HRRR runs in the scoring.
- **Fix:** document in SPEC §5.5 that for windows with no forecast hours, `anchor` is "the fill model by convention". Alternatively, have backend-ledger skip `synthetic` and archive-only runs when grouping by anchor.

### R5 (nit): `EARTHDATA_AUTH_HOSTS` and the secrets table can drift apart

- **File:** `backend/fire3d/config.py:184`.
- **What happens:**
  - The `SECRETS` row copies `EARTHDATA_AUTH_HOSTS` when the module is imported.
  - The comment says `config.EARTHDATA_AUTH_HOSTS` stays because tests patch it.
  - I checked that patching the attribute to add `data.example.org` still gets the request refused by `check_auth_headers`, because the table keeps the old tuple.
- **Impact:** this fails in the safe direction (a refusal, not a leak), but there are now two sources of truth for where the token may go.
- **Fix:** derive the old attribute from `SECRETS["EARTHDATA_TOKEN"].hosts` (or the reverse) and update the tests to patch the table.

### R6 (nit): cache trimming runs inside the download that triggered it

- **File:** `backend/fire3d/http.py:542-552` (`maybe_trim_cache`, called from `_cache_write` at line 461).
- **What happens:**
  - At most once per 10 minutes per process, the request that writes a cache entry also walks the whole trimmed cache.
  - On a scratch cache of about 40,000 files, the walk took about 2 s.
  - The plan allows this, and the role documented it.
- **Impact:** a live-loop download or a user request can pause for a few seconds. On the user's Mac with a large cache, the pause could be longer.
- **Fix (optional):** run `trim_cache()` on a daemon thread from `maybe_trim_cache`, keeping the lock and the 10-minute gate.

## Notes for the integrator (not defects of this role)

- **Live loop and shadow runs:**
  - POST forecast now accepts `ecmwf_aifs025`.
  - `api/live.py` (`_newest_forecast`, `needs_forecast` and the keep-4 pruning) still counts every ensemble, shadow runs included. A user's AIFS run could therefore count as "the newest forecast", or push a default run out of the keep-4.
  - This file belongs to backend-ledger (PLAN-7 §7), which should exclude shadow runs there.
- **Forensic run list:**
  - The Forensic Analysis run list shows the AIFS run as "AIFS ×4" with no "In testing" tag.
  - The ensemble select has no AIFS option. This is web-model-compare's job, so the gap is expected for now; see `forensic-analysis-run-list.png`.
  - The tag must land before the run can be called from the UI.
- **README** (not owned by this role) does not yet mention `fire3d.cli cache status|trim`, `FIRE3D_CACHE_MAX_MB` or the RRFS fallback. The role recorded this as a cross-role request.
- **Running the cache CLI:** `CACHE_DIR` follows `FIRE3D_CACHE_DIR` and not `FIRE3D_DATA_DIR`, so `cache trim` with only a scratch `FIRE3D_DATA_DIR` acts on the real `data/cache`.
  - That is the designed behaviour ("shared even when DATA_DIR moves").
  - Anyone testing `cache trim` in a scratch folder must set `FIRE3D_CACHE_DIR` too. I did this by mistake once; it removed nothing, because every file there was younger than 10 minutes.

## Screenshots

All are in `docs/redesign/shots-7/review-backend-foundations/`. They were taken with `scripts/shot.mjs --backend swiftshader` against API 8733, using a scratch data folder. I looked at each one.

| File | What it shows |
|---|---|
| `command-fixture-live-shadow-run-present.png` | Command workspace with an AIFS (shadow) run present. It opens `fx-001` GFS 72 h, so D16 holds. |
| `forensic-analysis-run-list.png` | Forensic Analysis run list showing "AIFS ×4" with no "In testing" tag (integrator note above). |
| `public-fixture-live-phone.png` | Public at phone width. No model output is shown, as before. |
| `command-fixture-flood-desktop.png` | The flood view is unchanged. |

## How the findings were verified

Every finding has a concrete input that I ran. The repro scripts stayed in the session scratch folder and are not committed:
- `r429.py`: mock transport returning a non-quota 429, counting the requests;
- `rrfs_run_warning.py`: stored RRFS-anchored weather fetched 10 minutes earlier, then one run;
- `make_aifs_run.py`: one AIFS-labelled run on a scratch bundle;
- an inline import of `fire3d.config` with each R3 value.

Open-Meteo was never called live: every weather request in this review went to mock transports or recorded samples.

## Fixes

- **Fixer role:** `backend-foundations-fix`, 2026-12-10, branch `claude/cool-mayer-ki7to6`.
- **Ports used:** API 8731 and web 5211. Both servers were stopped by PID afterwards, and both ports were confirmed
  closed.
- **Method:** each finding was checked first, by a test that failed on the old code (R1, R2) or by running the old
  code (R3). Then came the fix, and then the same test passing.
- **Commits:** `3ecff48` (R1), `8be84a1` (R2), `bf32952` (R3, R4, R5).

| Finding | Result | Commit |
|---|---|---|
| R1 (major) | Fixed | `3ecff48` |
| R2 (minor) | Fixed | `8be84a1` |
| R3 (minor) | Fixed | `bf32952` |
| R4 (nit) | Fixed in the docs, as the review suggested; the code is unchanged | `bf32952` |
| R5 (nit) | Fixed | `bf32952` |
| R6 (nit, optional) | Not fixed; reasons below | none |

### R1: only an HTTP 400 is an "error answer" now

- **Checked:** the new test `test_only_a_400_is_an_error_answer` failed on the old code for all three cases:
  - a 429 "Too many concurrent requests";
  - a 403;
  - a 404.

  Each time the requests went `gfs_hrrr,gfs_seamless`, then `gfs_seamless`, then `ncep_rrfs_conus`.
- **Fix** (`backend/fire3d/sources/weather.py`): the error-answer path (F11) now runs only for `e.status == 400`, as
  PLAN-7 §7.1 says. Any other 4xx keeps the old behaviour:
  - a 429 gets `fire3d.http`'s own backoff retries;
  - then the chunk is skipped with a warning;
  - there is no GFS-alone retry, no RRFS request and no `ANCHOR_RRFS_AFTER_ERROR`.
- **Test:** the test now asserts a single request chain: 5 attempts for the 429 (http's backoff), 1 for the 403 and
  the 404. The error is a `WeatherError`, not a quota refusal.
- **Wording:** "HTTP 400" now appears in all of these:
  - the module docstring;
  - SPEC §5.5, §8.4 and the data-source table;
  - docs/validation.md.
- **Not changed (not owned by this role):** PLAN-7 §3.2 (line 395) and CONTRACT §18 (line 5350) still say "4xx".
  This is recorded as a cross-role request.

### R2: a run on stored weather now says which anchor it used

- **Checked:** I wrote an end-to-end test on a copy of `fixture-live`. Its stored weather is RRFS-anchored and was
  fetched 10 minutes earlier, and the network is blocked. On the old code the run had `anchor: rrfs_conus` but no
  `ANCHOR_RRFS_USED` in its warnings.
- **Fix** (`backend/fire3d/build/weather_bundle.py`): `deterministic_grid` now adds the `weather/copy.py` sentence on
  both stored-weather paths: weather reused as it is, and weather used after a failed fetch. The new helpers are
  `anchor_note` and `has_anchor_note`. The rules:
  - **RRFS:** `ANCHOR_RRFS_AFTER_ERROR` when the build that stored the weather wrote it in the manifest warnings;
    otherwise `ANCHOR_RRFS_USED`.
  - **GFS:** `ANCHOR_GFS_ONLY`, but only when the run's window reaches forecast hours (`forecast_from_ms`).
  - **HRRR, and past windows:** nothing.
  - A sentence is never added twice, and the synthetic fixtures get none.

  The weather.json fallback in `backend/fire3d/spread/ensemble.py` does the same, with the usual "weather: " prefix.
- **Tests:**
  - in `test_spread_ensemble.py`: `test_run_on_stored_rrfs_weather_says_so` and
    `test_run_on_stored_weather_keeps_the_builds_anchor_sentence` (end to end, no network), and
    `test_weather_json_fallback_names_an_rrfs_anchor`;
  - in `test_weather_bundle.py`: `test_members_on_stored_weather_name_their_anchor` and `test_anchor_note_rules`.
- **Screenshot:** `docs/redesign/shots-7/backend-foundations-fix/forensic-rrfs-run-warnings.png`.
  - Setup: a scratch copy of `fixture-live` with RRFS-anchored stored weather, then Forensic → Analysis → that run.
  - Result: the run's first warning is the RRFS sentence, in plain words.
  - The "weather: scratch moisture" line comes from the scratch setup, which fixed the moisture to avoid network
    calls. It is not app text.
- **Edge case left as is:** a live bundle with RRFS-anchored stored weather, plus a run whose window lies wholly in
  the past.
  - Such a run still reads `anchor: rrfs_conus`, because `GridWeather.run_anchor` reports it, and it now carries the
    RRFS sentence.
  - So the sentence matches the anchor field, but RRFS may not have driven any of that run's hours.
  - This case is rare.

### R3: a bad cap size gives the default

- **Checked:** I ran the old `_env_mb_bytes`:
  - `-5` → 0 bytes ("no cap");
  - `nan` → 0 bytes;
  - `inf` → `OverflowError`.
- **Fix** (`backend/fire3d/config.py`): a value that is not finite or is negative gives the default. Only an explicit
  `0` means "no cap".
- **Tests:**
  - `test_env_cap_sizes_never_mean_no_cap_by_mistake` covers `-5`, `nan`, `inf`, `-inf`, `1e400`, `abc`, empty, `0`,
    `512` and `2.5`;
  - `test_an_infinite_cap_does_not_stop_the_import` imports the config in a fresh interpreter with `inf` and `-5`,
    and both caps come out at 1 GiB.

### R4: the anchor convention is documented

- **SPEC §5.5** now says that for a window with no forecast hours, `anchor` is:
  - `hrrr` when HRRR had an hour in the window;
  - otherwise `gfs_seamless` **by convention**, even where ERA5 filled the hours.

  It also says that the synthetic fixtures read as `hrrr`, and that `weather.source` (`archive:era5`, `fixture:`)
  should be read before grouping runs by anchor.
- `contracts.py` and `types.ts` carry the same note.
- The code is unchanged, because the contract says `anchor` is never null.
- **Cross-role request to backend-ledger:** skip `fixture:` and archive-only runs when grouping scores by anchor.

### R5: one list of Earthdata hosts

- The hosts now live only in the `SECRETS` row. `config.EARTHDATA_AUTH_HOSTS` is a read-only copy (the same tuple
  object).
- The docstrings in `config.py` and `http.py` point to the table.
- No code patched the old attribute (grep), so no caller changed.
- **Test:** `test_the_table_is_the_only_list_of_earthdata_hosts`. Adding a host to the row alone lets the header
  through.

### R6: not fixed

- The review marks this fix as optional, and the plan allows trimming inline. The trim is already limited to once per
  10 minutes per process.
- A daemon thread brings its own risks:
  - it can be killed when a short CLI run exits, in the middle of a trim, which would leave a `.bin` without its
    `.json` partner;
  - the cache-cap tests would have to wait for the thread to finish.
- The gain is small: one pause of about 2 s, at most once per 10 minutes, on a cache of about 40,000 files.
- This is left as a follow-up for the integrator, in case the pause shows up on the user's Mac.

### Gates after the fixes

| Check | Result |
|---|---|
| `cd backend && uv run pytest -q` | 1557 passed, 9 skipped |
| `npm run typecheck` | exit 0 |
| `npm run lint` | 55 warnings, all in `src/scene` (the baseline) |
| `npm test` | 160 files; 1984 passed, 3 skipped |
| `npm run build` | exit 0 |
| Count-only secret scan | The FIRMS key is in 0 tracked files, 0 lines of `git diff fb26646..HEAD` and 0 scratch files. `EARTHDATA_TOKEN` is not set. |
| Name of the reference demo | 0 hits in the diff |
| Live requests | None. Open-Meteo was not contacted, because the tests use fake transports. |
