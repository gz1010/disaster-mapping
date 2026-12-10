# Review of backend-ledger (brief 7)

Reviewer: review-backend-ledger, 2026-12-10, on `claude/cool-mayer-ki7to6` at 691b6d4. I did not build this role.
Commits reviewed: 4c95ff6 (M1), 98a0f77 (M2), 0ad8d13 (M3), 2ed1764 (M4), 62223ff (notes and report).
Authority: BRIEF-7, PLAN-7 §2.2 (D2, D4, D7, D8, D15, D16), §3.5, §4.3-4.6, §6.4, §7.6, CONTRACT §18.

## In plain words

The forecast record works. Every finished fire run is saved once, in a compact form, together with the fire maps,
the weather that each run used, whether it was a live forecast or a back-test, and the lowest model status
("In testing" wins). The live loop no longer treats an AI-model (AIFS) run as its own forecast. Pruning keeps
regular runs and AI runs apart, and saves every run before deleting it. Thinning, the size cap with its 80 % warning,
removal by provider and the four `ledger` commands all did what they should when I tried them. The three routes answer
as the contract says, and tests never touch the real `data/ledger/`.

There is one real problem (R1). Synthetic demo data is counted as real on the Scorecard. The demo flood's made-up
river forecasts are counted under "NWS river forecasts", with the issuer "National Weather Service". The demo fire's
runs are counted as live forecasts made by this app. On the user's own computer, the demo bundles exist, so one
`ledger backfill` (which the README will recommend), or one forecast run on a demo fire, puts them there. The other
findings are smaller: river-flow analyses are counted as forecasts (R2); runs that used the in-testing RRFS weather are
counted in the default model's row with no tag (R3); the "days until the cap fills" numbers are best cases (R4); and
some wording and contract notes need a touch-up (R5-R8).

Count: **0 blockers, 1 major, 3 minor, 4 nits.**

## Gates and checks I ran

- **Backend gate** `cd backend && uv run pytest -q`: 1686 passed, 9 skipped (the skips need real bundles or
  fixture-east). The role's own files (test_ledger_*, test_scorecard, test_live_housekeeping, test_floods_live,
  test_floods_build, test_model_contracts) passed alone too: 148 passed. Afterwards the repository's `data/` still had
  no `ledger/` folder, so tests did not write to the real ledger.
- **Web gate** `cd web && npm run typecheck && npm run lint && npm test && npm run build`: typecheck passed; lint gave
  55 warnings, all in `src/scene` (the baseline); 171 test files, 2194 passed, 3 skipped; the build passed. (Another
  agent was working at the same time; the count is higher than in the builder's report because of their new tests.)
- **Live API** on port 8753, with `FIRE3D_LIVE=0` and a scratch data folder holding copies of fixture-live,
  fixture-demo and fixture-flood:
  - `ledger status` before anything was recorded printed "No forecasts recorded yet." and the cap.
  - `ledger backfill` recorded 10 records: fixture-demo `fx-001` (historical), fixture-live `fx-001` (live), 2 gauge
    forecasts and 6 NWM series.
  - `GET /api/scorecard` gave 200 with `Cache-Control: no-cache`. `GET /api/ledger` gave 422 for `limit=0`,
    `hazard=quake` and `cursor=abc`. `GET /api/ledger/fire/fixture-live/fx-001` gave 200, and an unknown id gave 404.
  - A 6-hour live run posted to `POST /api/incidents/fixture-live/forecast` (`ensemble` auto, which fell back to
    perturbed on the synthetic bundle) finished in 71 s. It was recorded at once as `mode "live"`, with 7 payload
    files and the member weather.
  - With `FIRE3D_LEDGER_MAX_MB=1.4`, `ledger status` printed the warning line at 81 %, and `totals().warn` was true.
  - On a copy of that ledger, `ledger thin --max-mb 0.5` thinned the two oldest fire runs for the cap and kept their
    `forecast.json` and `record.json`. `ledger remove --provider fixture` then removed all 11 records, and the
    Scorecard went back to "Not yet tested" everywhere.
  - Both servers were stopped by their PIDs, and ports 8753 and 5233 were closed afterwards.
- **Screenshots** (SwiftShader, opened and looked at), in `docs/redesign/shots-7/review-backend-ledger/`. The role has
  no screen of its own (the web client is for web-scorecard and web-data-health), so I checked that the views it hooks
  into did not regress:
  - `command-fixture-live-after-ledger-run.png`: Command on fixture-live opens the new 6-hour run (issued 14:27 PST),
    with the fixed lines in place and no page errors.
  - `command-fixture-flood.png`: the fixture flood in Command works after the flood hooks. Note its own line, "Demo
    data: a simulated flood, not an NWS product or gauge reading", which is the opposite of what the Scorecard says
    about the same data (R1).
- **Leak scan (count only):** `FIRMS_MAP_KEY` is set and `EARTHDATA_TOKEN` is not. Across the 78 files I scanned (every
  file the role's commits touched, the scratch ledger and both server logs) there were 0 hits.
- **Wording scan** of `ledger/*.py`, `api/ledger.py`, `web/src/api/ledger.ts` and the example answers for "safe", "low
  risk", the reference demo's name, "better", "smarter", "advanced", "more accurate", "Google", "WeatherNext" and
  "all-clear": no hits. The AIFS card says "Another model, experimental".
- **Phones and reduced motion:** do not apply, because the role ships no UI.

## Findings

### R1 (major): synthetic demo records are counted as real forecasts on the Scorecard, and demo river forecasts as NWS's

- **Where:**
  - `backend/fire3d/ledger/scorecard.py` lines 83-114 (`live_rows`, `official_rows`) and 124-131 count every live
    record, whatever its provider.
  - `official_rows` gives the official row the fixed label "NWS river forecasts" and the issuer "National Weather
    Service (River Forecast Centers)" (lines 33-34).
  - The hooks do mark the demo data: `providers ["fixture"]` (`hooks.py` lines 175-179, 319, 360). But nothing reads
    that mark when counting.
  - `tests/test_scorecard.py` line 124 even expects a `fixture`-provider run to be counted in the live block.
- **Failing input:**
  - In a data folder that holds the demo bundles (every developer computer: CLAUDE.md "Test fixtures", and the user's
    `data/incidents/fixture-*`), run `uv run python -m fire3d.cli ledger backfill`, then `GET /api/scorecard`.
  - My run on port 8753:
    ```
    official | NWS river forecasts | National Weather Service (River Forecast Centers) | 2 forecasts, 2 gauges
    model    | Fire spread model with GFS 31 weather | 1 forecast, 1 fire (fixture-live, synthetic weather)
    model    | NOAA National Water Model (river flow) | NOAA/NWS National Water Center | 6 forecasts
    historical_runs 1   (fixture-demo's run, made by make_fixture.py, not "in the app")
    ```
  - The records behind the official row have the issuer "Example River Forecast Center (synthetic)" and the provider
    `fixture`.
  - The committed example `web/src/api/__fixtures__/ledger/scorecard-backfilled.json` shows the same rows, so
    web-scorecard will build its page to this shape.
  - A person's forecast run on fixture-live (any run, not only backfill) also lands in the live block. My POST added a
    row, "Fire spread model with a single weather forecast (no ensemble): 1".
- **Why it matters:**
  - CLAUDE.md and BRIEF-7: official information keeps its issuer and is never merged. Here made-up gauge forecasts
    are shown under the National Weather Service's name. The flood view itself labels the same data "not an NWS
    product".
  - The Scorecard's live block promises "Forecasts recorded by this app", and `data/ledger/` is the one folder that
    cannot be rebuilt. Demo runs inflate it for good: `ledger remove --provider fixture` hides them, but the ids are
    then never recorded again.
  - The orchestrator will tell users to run `ledger backfill` (the role's own cross-role request), and most users
    have the demo bundles.
- **Fix (suggested):**
  - In `scorecard.py`, leave records whose `providers` contain `fixture` out of the live and official rows and out of
    `historical_runs`.
  - If the screenshots need rows, either count them in one clearly labelled extra row (e.g. label "Synthetic test
    data (not a real forecast)", issuer from the records), or make the examples with an explicit switch.
  - Optionally, make `ledger backfill` skip `fixture-*` bundles unless `--include-fixtures` is given.
  - Update the examples, the contract7 note and the cross-role note to web-scorecard.

### R2 (minor): National Water Model analyses are counted as forecasts and change the row's state

- **Where:**
  - `hooks.nwm_records` (lines 343-363) records every series of an `nwm_series_*` file, including
    `analysis_assimilation`. That series is NOAA's estimate of past and current flow, not a forecast.
  - `scorecard.live_rows` (lines 104-106) counts all of them in the "NOAA National Water Model (river flow)" row.
- **Failing input:** after the backfill above, `GET /api/ledger?product=nwm_series`:
  - `analysis_assimilation` records: start = issue − 23 h, end = issue + 1 h, so they have ended;
  - `short_range` and `medium_range_blend` records: end hours to days later, so they are still open.
  - The NWM row reads 6 forecasts with state `too_few` ("Too few to say"). Without the two analyses it would read 4
    forecasts, `truth_not_in` ("Truth not in yet").
  - So, on any fresh live flood, the row skips "Truth not in yet" at once, and its count is one third too high.
- **Why it matters:** the Scorecard's words are "{n} forecasts", and future scoring would compare an analysis with
  the readings it was built from.
- **Fix:**
  - Keep recording the analyses (they are what the app showed).
  - Leave `analysis_assimilation` out of the counted forecasts in `live_rows`, or count only records whose
    `start_ms >= issued_ms`.
  - Say so in the contract7 note.

### R3 (minor): runs that used the in-testing RRFS weather are counted in the default GFS row, with status "default" and no tag

- **Where:**
  - `scorecard.live_rows` (lines 87-91) groups fire runs only by their ensemble, and gives each row the ensemble's
    registry status.
  - `tests/test_scorecard.py` lines 122 and 138 assert this. The `bravo` run with `["gfs025", "rrfs_conus"]` is a
    shadow record, but it is counted in the GFS row, which reads `model_status == "default"`.
- **Failing input:** a live run anchored on RRFS (HRRR empty) is recorded with `model_status "shadow"`, but it appears
  only inside "Fire spread model with GFS 31 weather", marked "Used by default", with no "In testing" tag.
- **Why it matters:**
  - D2 and CONTRACT §18.0: a record with several models takes the lowest status, and shadow output is tagged wherever
    it appears.
  - Open-Meteo has announced that HRRR will end with RRFSv2 (the HRRR card says so). From then on every live run is
    RRFS-anchored, and the "Used by default" GFS row would be made entirely of shadow records.
  - When scoring arrives, the default model's numbers would be RRFS-anchored scores with no tag.
- **Fix (pick one, and note it in contract7):**
  - split the fire rows by ensemble **and** the record's `model_status`, so a GFS row with an RRFS anchor gets its own
    tagged row; or
  - give the row the lowest `model_status` among its records.

### R4 (minor): the "cap fills in 92 / 31 days" estimate assumes at most 8 runs per fire per day, which the live loop does not guarantee

- **Where:** the report, `docs/redesign/contract7/backend-ledger.md` ("Size"), and the progress note.
  - The estimate uses "at most one run per 3 hours per fire".
  - But `api/live.py` `needs_forecast` (lines 372-381) also queues a run whenever a refresh with new detections grows
    the mapped area by more than 2 % (`FORECAST_AREA_CHANGE`).
  - Refreshes run every 15 minutes (`REFRESH_INTERVAL_S`) when new detections arrive.
- **Failing input:** a fire growing more than 2 % between satellite passes (common in its first days) gets a run after
  every pass with new detections, which can be well over 8 a day. The 1,024 MB cap then fills sooner than 92 days with
  3 fires.
- **Why it matters:** the orchestrator will quote these numbers to the user (PLAN-7 D7).
- **Fix:** state them as best cases ("at 8 runs per fire per day; a fast-growing fire can make more"). Optionally add
  the number at 16 runs a day. No code change is needed, because the cap and thinning still bound the folder.

### R5 (nit): new user-facing row label "a single weather forecast (no ensemble)" is not in PLAN §6.4, and it misdescribes perturbed runs

- **Where:** `scorecard.py` line 31 `FIRE_OTHER_LABEL`.
- **Failing input:**
  - My live run on fixture-live (31 members, ensemble `perturbed`) lands in "Fire spread model with a single weather
    forecast (no ensemble)".
  - The app's own select calls these runs "Perturbed HRRR" (`web/src/ui/options.ts` line 34), and the fire card says
    the model runs "31 to 51 times with slightly different weather".
- **Fix:** use wording such as "Fire spread model with one weather forecast, varied (perturbed)". List the label in
  the contract7 note as backend copy, so web-scorecard knows it is not theirs.

### R6 (nit): `historical_runs` counts fire runs only, but the contract says "records of mode historical"

- **Where:**
  - `scorecard.py` line 132 counts `product == "spread_ensemble"` only.
  - `contracts.py` line 1809, `modelTypes.ts` line 291 and PLAN-7 §4.3 say "records of mode historical (back-tests
    made in the app)".
- **Failing input:** gauge forecasts and NWM series recorded from a past-flood bundle are `historical`. They appear in
  neither block nor in `historical_runs`.
- **Fix:** the fire-only count fits the web sentence ("back-tests made in the app"). Say so in the contract7 note, and
  ask the triple's next owner to align the comment, or note that past-flood records are kept but not shown.

### R7 (nit): the example answers do not cover several states web-scorecard must draw

- **Where:** `web/src/api/__fixtures__/ledger/`. None of the four examples has:
  - a weather-at-the-fire row (the PLAN §6.4 weather line);
  - `historical_runs > 0` (the "Also saved" line);
  - `ledger.warn: true` (the 80 % line);
  - `enabled: false`;
  - a `thinned` record.
- **Why it matters:** `test_ledger_fixtures.py` pins the folder to exactly these four files, so web-scorecard will
  hand-edit copies.
- **Fix:** optional. Add one more example (for instance `scorecard-states.json`, made in the same temporary ledger with
  a fake weather fetch, a back-test and a small cap), or list these gaps in the cross-role note.

### R8 (nit): the live rows' issuer takes its pyretechnics version from the back-test file, not from the runs

- **Where:** `scorecard.py` line 126 builds `fire_issuer` from `backtest["model"]` (`regional_accuracy.json`'s engine).
- **Failing input:** after a pyretechnics upgrade, every live fire row would still name the back-test's version, while
  each record carries the right one (`hooks.FIRE_ISSUER` with `fdoc.model.version`).
- **Fix:** take the issuer from the newest record of the row (or drop the version from the row's issuer).

## Checked and fine (no finding)

- **D15 mode:**
  - `run_forecast` passes `live` only for a live bundle without `start_ms`, and the web never sends `start_ms` on a
    live bundle (`AnalysisTab.tsx` line 81).
  - The builder's known issue (a back-test recorded later by pruning reads as live) needs a run that has a given
    start, no skill rows and a failed hook. A start with observations after it gets `skill`, and so `historical`. A
    start without them is in effect a live forecast. I could not make a case that matters.
- **D16 and the live loop:**
  - `_newest_forecast` and `needs_forecast` ignore shadow runs, and an RRFS-anchored GFS run still counts.
  - Pruning keeps 4 regular and 2 shadow runs, and saves each ready run while it is still listed.
  - A failing ledger never stops pruning. The tests cover each rule.
- **Guarded hooks:**
  - Every entry point is `@guarded`, and the import is guarded too. A raising ledger leaves `run_forecast`'s run ready
    (test).
  - Failures are logged with `config.mask_secrets`.
- **Store:**
  - WAL and a 5 s busy timeout; config is read at call time; atomic writes; byte-identical npz files (the frozen
    test).
  - The cursor is opaque and validated, and the `model` filter is an exact match on the JSON id.
  - Removed records are hidden and never recorded again, and `reindex` rebuilds the index from the records.
- **No Google data and no WeatherNext rows:** the cards and promotions read allowed registry rows only, and there is a
  test with a fake not-allowed row.
- **Open-Meteo politeness:** the weather hook only reads the comparison fetch that already happened. It makes no
  request, and a cached answer is not recorded twice.
- **Privacy:** records hold fire or gauge points and NWS pages only, never a user location or search.
- **Model cards:**
  - the fire card text matches PLAN-7 §6.4 word for word;
  - the AIFS card adds the AI limit sentence;
  - "Not yet" appears for untested rows;
  - each card's licence and credit come from its registry row.
- **Contract triple:**
  - Unchanged by this role, and `test_model_contracts.py` passes.
  - SPEC §5.5 and §6 match the routes as built (422 and 404, `no-cache`, `limit` 1-200).

## Fixes

By backend-ledger-fix, 2026-12-10, on `claude/cool-mayer-ki7to6`. Commits: **0e5f3e8** (code, tests, examples),
**8e538db** (SPEC §5.5, the contract7 note, the progress note), **de6ac03** (the example records take their model ids
from the registry: the registry grep test caught quoted ids in `ledger/examples.py`), and the commit that adds this
section and the report.
I checked each finding against the code first; all eight were right.

In plain words: demo data no longer counts as real forecasts anywhere on the Scorecard, and the demo flood's made-up
river forecasts are never shown under the National Weather Service's name. River-flow analyses are no longer counted
as forecasts. Fire runs that used the in-testing RRFS weather now have their own row with the "In testing" status, so
the "Used by default" row holds only runs of the default weather. The size estimate now says it is a best case.

| Finding | Done | What changed |
|---|---|---|
| R1 (major) | Fixed | `scorecard.py` leaves out every record of synthetic test data (`hooks.is_synthetic`: provider `fixture`, or `where_id` starting `fixture-` whatever weather it used) from `live`, `official` and `historical_runs`. They stay in the ledger and in `ledger` (the folder's size). `ledger backfill` skips the demo bundles (`fixture-*`, flood bundles marked synthetic) unless `--include-fixtures` and prints how many it skipped; `hooks.backfill(include_fixtures=False)` returns `skipped_fixtures`. A run made on a demo bundle is still recorded by the hook (the isolation test relies on it) and still not counted. I chose leaving them out over one "Synthetic test data" row: the contract has no flag for such a row, its kind would be wrong in either block, and web-scorecard could not hide it reliably. |
| R2 (minor) | Fixed | The NWM row counts only forecasts (`scorecard.is_nwm_forecast`): not `analysis_assimilation`, and not a series that starts before its reference time. The analyses are still recorded. |
| R3 (minor) | Fixed (split) | `scorecard.fire_rows`: a fire run whose status is below its ensemble's gets its own row right after the ensemble's row, with the same `model_id`, the lower status, and the label "{row label}, NOAA RRFS (3 km) for the first hours" (the models that have that status now). If those runs' models were promoted later, the label is "{row label} (runs made while a model was in testing)". The no-ensemble row is split the same way. Rows are keyed by `label`, which is unique in each block (tested); `model_id` is not unique. Splitting keeps the default row's future scores free of in-testing runs, which the "lowest status of the row" option would not. |
| R4 (minor) | Fixed (docs) | The contract7 note and the progress note now call 92 / 31 days best cases at 8 runs per fire per day, explain the 2 % area rule, and add about 32 / 15 days at 16 runs a day. No code change: the cap and thinning bound the folder. |
| R5 (nit) | Fixed | The no-ensemble row reads "Fire spread model with one weather forecast (small random changes, or a single run)". It covers both `perturbed` and `none` runs, which the index cannot tell apart; the words follow `plainLanguage.ensemblePhrase`. The note lists the labels as backend copy. |
| R6 (nit) | Fixed (docs) | `historical_runs` stays fire runs only (it fits "Also saved: {n} back-tests made in the app"). The comments in `contracts.py` and `modelTypes.ts` (both owned by this role) now say "fire runs", and the note says past-flood records are kept but not shown. |
| R7 (nit) | Fixed in part | New example `scorecard-states.json`: example records written straight into a temporary ledger (made-up `*-example-*` fires and flood, never real forecasts, never served). It has weather rows, an RRFS row in testing, the AI row in testing, the no-ensemble row, the NWM row with its analysis left out, the NWS row, `historical_runs` 2 and `warn: true` (85 % full). `test_ledger_fixtures.py` checks it. Not covered: `enabled: false` and a `thinned` record. These are one-field edits on a copy in a web test, and the note says so. |
| R8 (nit) | Fixed | A row's issuer comes from its newest record. A row with no records still names the back-test file's version. |

Tests added or changed: `test_scorecard.py` (synthetic data not counted, `is_synthetic`, NWM analyses, split rows and
the label after a promotion, the issuer from the newest record; the main roll-up test now expects the RRFS row),
`test_ledger_thin.py` (backfill skips the demo bundles unless asked), `test_ledger_fixtures.py` (the new example, all
rows "Not yet tested" in the backfilled one, unique labels).

Checks:

- **Backend gate:** `uv run pytest -q` gave 1692 passed and 9 skipped. The skipped tests need real bundles or
  fixture-east. The first full run had one failure, the registry grep test, which de6ac03 fixed. The role's own tests
  (154) also passed on their own.
- **Web gate:** typecheck passed; lint gave 55 warnings, all in `src/scene`; 174 test files, 2212 passed and 3
  skipped; the build passed.
- **Live API** on port 8751, with `FIRE3D_LIVE=0` and a scratch data folder holding copies of fixture-live,
  fixture-demo and fixture-flood:
  - `ledger backfill` recorded 0 and said it skipped 3 demo bundles. `--include-fixtures` recorded 10.
  - `GET /api/scorecard` (200, `no-cache`) had every row "Not yet tested" and `historical_runs` 0, with
    `ledger.records` 10.
  - After the example records were written into the same scratch ledger, the rows matched `scorecard-states.json`:
    GFS (3, too few), then GFS with RRFS (1, in testing), and the NWM row at 1 forecast (its analysis kept, as
    `GET /api/ledger` showed).
  - A 6-hour run posted on fixture-live was recorded (`live`, provider `fixture`) and changed no count.
  - The server was stopped by its PIDs, and the port was closed afterwards.
- **Screenshots:** none. No screen changed. The Scorecard page is still web-foundations' stub, because web-scorecard
  is not built yet.
- **Leak scan (count only):** 0 files with the FIRMS key among the changed files, the scratch ledger and the server
  log. `EARTHDATA_TOKEN` is not set.

For web-scorecard: key the rows by `label`, and use `scorecard-states.json` for state tests. On a real API, the
Scorecard's live and official rows read "Not yet tested" until real forecasts are recorded, because demo data never
counts.

For the orchestrator (README): `ledger backfill` records only real bundles. `--include-fixtures` adds the demo ones,
which are saved but never counted.
