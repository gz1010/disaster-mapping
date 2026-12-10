# Brief 7 · backend-ledger · progress

Role: small P2 backend (PLAN-7 §7.6): the forecast ledger, its hooks, the live loop's shadow rule, thinning and
removal, the Scorecard and model cards, the ledger routes and the web client. Ports for this run: API 8751, web 5231
(no web server was needed: this role adds no UI). Branch `claude/cool-mayer-ki7to6`.

## Log

- 2026-12-10 · **M1 the store, the fire-run hook, test isolation** (4c95ff6).
  - `backend/fire3d/ledger/` (store, compact, hooks, promotions). Every fire run is recorded right after it is ready;
    a hindcast is `historical`. A failing ledger never fails a run (tests make the store and the hook raise).
  - Tests never write to `data/ledger/`: conftest points the ledger at a temporary folder for every test.
  - Size on fixture-live `fx-001` (512² grid, 31 members, 72 h): 0.61 MB without member weather, about 0.73 MB with
    it; 0.09 s to record. The 1,024 MB cap fills in about 92 days with 3 live fires and 31 days with 6, then the
    oldest maps are dropped and the small records stay. These are best cases, at 8 runs per fire per day; a
    fast-growing fire can make more (a run also starts when the mapped area grows by more than 2 %): at 16 a day,
    about 32 and 15 days (review R4). No real live bundle in this container, so no real-sized measurement.
- 2026-12-10 · **M2 the live loop and the other hooks** (98a0f77).
  - A newer shadow (AIFS) run no longer stops a due regular run; pruning keeps 4 regular and 2 shadow runs and saves
    each run in the ledger before it leaves.
  - NWS gauge forecasts (one record per gauge per issue time, verbatim rows, the River Forecast Center as issuer, the
    gauge's NWS page), NWM series (one per range per reference time) and each model's weather at the fire from a live
    comparison fetch are recorded. Tested with the fixture-flood gauges, the recorded Platte River flood and a fake
    comparison fetch.
- 2026-12-10 · **M3 thinning, the cap, removal, commands** (0ad8d13).
  - Old fire maps thin to one run per 6 hours (per day after a year) per fire and weather set; over the cap the
    oldest maps go first; small records always stay. `ledger remove --provider <id>` hides and empties a provider's
    records and logs it in `removed.jsonl`.
  - `ledger status [--reindex]` prints the warning line at 80 % of the cap; `ledger backfill`, `ledger thin`.
- 2026-12-10 · **M4 Scorecard, model cards, routes, web client** (2ed1764).
  - `GET /api/scorecard` (back-tests from the regional accuracy file, live counts of live records only, NWS river
    forecasts in their own list, back-tests made in the app counted apart, model cards, the ledger's size);
    `GET /api/ledger` and `GET /api/ledger/{id}`.
  - `web/src/api/ledger.ts` and four example answers in `web/src/api/__fixtures__/ledger/`, checked by
    `backend/tests/test_ledger_fixtures.py`.
  - Checked on a running API (port 8751, a scratch data folder): backfill, the Scorecard, paging, filters, 422 and
    404, and a 6-hour back-test recorded as `historical`. The server was stopped by its PID.
- 2026-12-10 · **Gates** (see the report): backend pytest, web typecheck, lint (55 warnings, all in `src/scene`),
  tests and build.
- 2026-12-10 · **Review fixes** (backend-ledger-fix; `docs/redesign/reviews-7/backend-ledger.md`, section Fixes).
  Synthetic demo records are never counted on the Scorecard and `ledger backfill` skips the demo bundles unless
  `--include-fixtures` (R1); NWM analyses are not counted as forecasts (R2); RRFS-anchored fire runs get their own row
  in testing (R3); the size numbers are best cases (R4); the no-ensemble row's label (R5), `historical_runs` documented
  as fire runs (R6), a fifth example answer `scorecard-states.json` (R7), and a row's issuer from its newest record (R8).

## Notes

- Open-Meteo refuses this computer after a few requests a day, so the weather-at-the-fire hook was tested with a fake
  comparison fetch, not a live one.
- `data/ledger/` cannot be rebuilt from public sources (the forecasts were made at the time). It should be backed up
  with the rest of the user's data; README advice is a request to the orchestrator (README is not this role's file).
