# Brief 7 · backend-ledger · as built

The contract shapes are the ones backend-foundations wrote (PLAN-7 §4.4-4.6, CONTRACT §18): this role changed none of
the types in `contracts.py`, `modelTypes.ts` or `types.ts`. It built the forecast ledger behind them, the hooks that
fill it, the live loop's shadow rule, the Scorecard roll-up and model cards, the three routes, the `ledger` commands,
the web client `web/src/api/ledger.ts` and four example answers. SPEC.md §5.5 ("The forecast ledger … As built")
describes it for readers of the spec.

In plain words: every forecast the app makes or keeps is now saved once, compactly, in `data/ledger/`, with when it
was made, what made it and whether it was made before the period it covers (`live`) or afterwards (`historical`, a
back-test). Nothing is scored yet; the Scorecard counts what has been saved and says "Too few to say" or "Truth not in
yet". `data/ledger/` is the one folder under `data/` that cannot be rebuilt from public sources: back it up.

## M1 · the store, the fire-run hook, test isolation (4c95ff6)

- `ledger/store.py`: `index.sqlite` (WAL, `busy_timeout` 5000 ms) with one row per record, indexes on (hazard,
  where_id, issued_ms), (product, issued_ms), (mode, hazard); `records/<hazard>/<yyyy>/<mm>/<safe id>/record.json`
  plus payloads. Safe id: `/` → `__`, any other character outside `[A-Za-z0-9._-]` → `-`. `config.LEDGER_DIR`,
  `LEDGER_ENABLED` and `LEDGER_MAX_BYTES` are read on every call (F6).
  - `write_record(rec, payloads)`: payloads first, then `record.json`, each atomically, then the index row. An id
    already recorded is never rewritten (`(stored record, False)`); a `record.json` on disk without an index row is
    indexed. The record is validated against `LedgerRecord` before any file is written and again after.
  - `get`, `read_payload`, `list_records(filters, limit, cursor)` (newest `issued_ms` first, ties by id; removed
    records hidden; the cursor is opaque base64url of `[issued_ms, id]`, anything else is a ValueError), `totals()`
    (`LedgerTotals`), `reindex()`. A missing ledger reads as empty and is not created by reads.
- `ledger/compact.py`: `burn_count.u8` = round(probability × members); `arrival_p10/p50/p90.u16` in tenths of an hour
  after `start_ms`, rounded up (0 at or before the start, 65535 never); `flame_length_p50.f16`;
  `burned_count_24h/48h.u8`; `members.f16.npz` (wind m/s, wind-from degrees, temperature °C, RH % on the 4 × 4 grid,
  shape members × hours × 16, with labels and drivers). The npz files are byte-for-byte deterministic (fixed zip
  dates), so the same run gives the same sha256 in any ledger.
- `ledger/hooks.py`: every entry point is `@guarded`: off when `FIRE3D_LEDGER=0`, and any exception is logged
  (secrets masked) and swallowed. `record_fire_run(bdir, run_id, setup, mode)` is called by
  `spread/ensemble.run_forecast` right after the run is marked ready (`run_forecast(ledger=False)` skips it; the
  validation code never calls `run_forecast`, and a test scans it to keep it so). Mode: `live` when the bundle is
  live and the call had no `start_ms`, else `historical` (D15). Fire record id `fire/<incident>/<run_id>`; models =
  the drivers (or the registry ensemble of a run made before brief 7) plus the anchor; `model_status` the lowest. A
  run on fixture weather (`fixture:`) or ERA5 alone names no anchor and has provider `fixture` or none
  (backend-foundations-fix request).
- `tests/conftest.py`: a session-wide and a per-test autouse fixture point `config.LEDGER_DIR` at fresh temporary
  folders; `tmp_data_dir` also patches it to `<tmp data>/ledger`. `test_ledger_isolation.py` checks that a real
  `run_forecast` on a fixture-live copy records into the temporary folder and that the repository's `data/ledger/`
  gains nothing.

### Size (F16), measured on fixture-live `fx-001`

The fixture's fire grid is 512 × 512 cells, 31 members, 72 h, with 146,484 cells burned at p10:

| file | bytes |
| --- | ---: |
| arrival_p10.u16.npz | 120,885 |
| arrival_p50.u16.npz | 101,831 |
| arrival_p90.u16.npz | 78,803 |
| burn_count.u8.npz | 20,362 |
| burned_count_24h.u8.npz | 16,106 |
| burned_count_48h.u8.npz | 19,652 |
| flame_length_p50.f16.npz | 216,344 |
| forecast.json | 8,782 |
| record total without member weather | 610,267 |
| members.f16.npz (31 members; 51 members: 202,491) | 123,574 |

So one live run is about 0.73 MB (0.70 MiB) with its member weather; recording it took 0.09 s.

How fast the 1,024 MB cap fills depends on how many runs each fire makes. These are **best cases**, at the live loop's
timer of one run per 3 hours per fire (8 a day), with thinning to 4 a day after 30 days: about **92 days with 3 live
fires** and about **31 days with 6**. A fast-growing fire can make more runs: the loop also starts a run whenever a
refresh with new satellite detections grows the mapped area by more than 2 % (`api/live.py` `needs_forecast`,
`FORECAST_AREA_CHANGE`), and refreshes run every 15 minutes. At **16 runs per fire per day**, the cap fills in about
**32 days with 3 fires** and about **15 days with 6** (review R4, backend-ledger-fix). Either way the folder stays
bounded: once the cap is reached, the oldest maps are dropped and the small records (about 10 KB a run) stay, so only
the oldest runs' maps are lost, never the records themselves. No real live bundle exists in this container, so a real
fire's size could not be measured; real grids are the same size (512²) but compress differently, so the real numbers
may differ.

## M2 · the live loop and the other hooks (98a0f77)

- `api/live.py` (F1, D16): `is_shadow_run(entry)` (its ensemble is a shadow registry model). `_newest_forecast` and so
  `needs_forecast` ignore shadow runs: a newer AIFS run never stops a due regular run, and a bundle with only shadow
  runs is due. `prune_live_forecasts` keeps the newest `KEEP_LIVE_FORECASTS` (4) regular and, apart from them, the
  newest `KEEP_SHADOW_FORECASTS` (2) shadow ready runs; all other rules are unchanged. Every ready run is recorded
  (`hooks.ensure_fire_run`) before it leaves the manifest, and every unlisted run folder before it is deleted; a
  failing ledger never stops pruning. A run with an RRFS anchor (shadow) but a regular ensemble is still a regular
  run for the loop.
- `ensure_fire_run` mode: a run scored against what burned (`skill`) is `historical`; otherwise the bundle's mode
  (a run of unknown start on a live bundle counts as `live`, PLAN-7 §3.5).
- Floods: `floods/live.append_bundle` records a gauge forecast when `gauges.json` changed; `floods/build.py` records
  the built gauges and NWM series after a successful build; `refresh_job_fn` after a rebuild. Gauge records:
  `flood/<flood>/<NWSLI>/<issued_ms>`, one per member gauge per NWS issue time, `kind "official"`, issuer the River
  Forecast Center as NWS names it ("NWS … River Forecast Center"), `link` the gauge's NWS page, payload `gauge.json`
  with the forecast rows of that issue verbatim, thresholds, units and attribution. NWM records:
  `nwm/<flood>/<reach>/<range>/<reference ms>`, issuer "NOAA/NWS National Water Center", payload `series.json`.
  Synthetic fixture floods have provider `fixture`.
- Weather at the fire: `weather/compare.after_fetch` calls `hooks.record_weather_at_fire`. One record per model that
  answered, `weather/<incident>/<model>/<fetched_ms>` (Open-Meteo does not state the model run time, so the fetch time
  stands in; a cached answer is not recorded twice), issuer and status from the registry row, payload `weather.json`
  with that model's p10/p50/p90 series at the fire as served. Fixture fetches are not recorded. Tested with a fake
  comparison fetch (the live Open-Meteo answer could not be asked from this computer).

## M3 · thinning, the cap, removal, commands (0ad8d13)

- `store.thin(now, cap)`: fire-run maps older than 30 days keep one run per 6 hours (older than 365 days: per UTC day)
  **per fire and weather set** (the record's `models`), the earliest of each step kept. Then, while the ledger is over
  `LEDGER_MAX_BYTES`, the maps of the oldest records go first. Thinning drops every payload except the small JSON one
  (`forecast.json`, `gauge.json`, `series.json`, `weather.json`), sets `status "thinned"` and keeps the `files` list as
  a receipt; no record is deleted. It runs after a write at most once an hour per process (with the promotion-log
  sync) and by `ledger thin`.
- `store.remove_provider(provider)`: every record naming it is marked `removed`, loses all its payloads (record.json
  stays, so the id is never recorded again), and one line `{"at_ms", "provider", "records", "bytes"}` is appended to
  `removed.jsonl`. Lists and `GET /api/ledger/{id}` hide removed records; `totals` does not count them.
- `LedgerTotals.warn` is true at 80 % of the cap or more (0 = no cap, never a warning).
- CLI (`fire3d/cli.py`): `ledger status [--reindex]` (records and MB by hazard/mode, counts by status, issue-time
  range, size of the cap, and at 80 %: "WARNING: the forecast record is {p} % full. The oldest saved maps will be
  thinned first; the small records are kept. Raise FIRE3D_LEDGER_MAX_MB to keep more."), `ledger backfill` (ready
  runs of every incident bundle, gauge forecasts and NWM series of every ready flood bundle; nothing twice; the demo
  bundles `fixture-*` and synthetic floods only with `--include-fixtures`: review R1),
  `ledger thin [--max-mb N]`, `ledger remove --provider <id>`.

## M4 · Scorecard, model cards, routes, web client (2ed1764)

- `ledger/scorecard.py` `scorecard_answer(now)`: reads only (a GET writes nothing, not even the promotion log).
  - `backtest`: `regional_accuracy.json` through `api.records.accuracy_payload` (10 regions in fixed order, statuses
    recomputed): `model` = the engine ("pyretechnics 2026.8.10"), `metric`, `leads_h`, `weather`, `min_fires`,
    `min_leads`, `generated_ms`, and per region `n_fires`, `n_leads`, `growth_sorensen`, `growth_ratio_median`,
    `in_sample`.
  - **Synthetic test data is never counted** (review R1): records with provider `fixture` (fixture weather, the
    synthetic flood) or made on a demo bundle (`where_id` starting `fixture-`, whatever weather it used;
    `hooks.is_synthetic`) are left out of `live`, `official` and `historical_runs`. They stay in the ledger and in
    `ledger` (the folder's size and record count), and `ledger remove --provider fixture` still removes them.
  - `live` (records of `mode "live"` and `kind "model"` only): one row per selectable ensemble
    (`registry.ensemble_ids()`, always listed; label "Fire spread model with {registry label} weather", issuer from
    the row's newest record, "Disaster Mapping (pyretechnics …)" from the back-test file for a row without records
    (review R8), `model_status` the ensemble's status). A fire run counts in the row of the ensemble among its models,
    **except a run whose own status is below the ensemble's** (an RRFS anchor, in testing): those runs get their own
    row right after it, with the same `model_id`, the lower status and the label "{ensemble row's label}, NOAA RRFS
    (3 km) for the first hours" (the models that have that status now, by registry label; "{label} (runs made while
    a model was in testing)" when none has it any more after a promotion) (review R3). Then the row "Fire spread
    model with one weather forecast (small random changes, or a single run)" (`model_id` null; `perturbed` and
    `none` runs; review R5), only when such runs exist, its status the lowest among its runs, with RRFS-anchored runs
    split off the same way; one row per weather model at the fire **that has records** (label and issuer from the
    registry); and one "NOAA National Water Model (river flow)" row, always listed, counting **forecasts only**: the
    `analysis_assimilation` series (NOAA's estimate of past flow) and any series starting before its reference time
    are kept in the ledger but not counted (review R2).
  - **Rows are keyed by `label`**, which is unique within a block; `model_id` is not unique (the RRFS-anchored row
    shares its ensemble's id; the no-ensemble row and the NWM row are both null). The labels are backend copy, not
    web-scorecard's.
  - `official`: one row "NWS river forecasts", issuer "National Weather Service (River Forecast Centers)", events =
    gauges. Never mixed with `live`.
  - `events` = distinct fires or floods (gauges for the official row). `scored` = 0 in this pass. `state`:
    `not_yet_tested` with no records; `truth_not_in` while no record's `end_ms` has passed; else `too_few`
    (`scored` would need 16 forecasts on 2 events).
  - `historical_runs` = **fire runs** of `mode "historical"` (back-tests made in the app), which matches the web
    sentence "Also saved: {n} back-tests made in the app on past moments". Gauge forecasts and NWM series recorded
    from a past-flood bundle are also `historical`: they are kept in the ledger but shown nowhere on the Scorecard
    (review R6; the comments in `contracts.py` and `modelTypes.ts` now say "fire runs").
  - `models` = `cards.model_cards`; `ledger` = `store.totals()`; `enabled` = `FIRE3D_LEDGER`.
  - The index gained an `end_ms` column for the state (an index made before it is migrated in place).
- `ledger/cards.py`: the fire card (`id "fire_spread"`) with PLAN-7 §6.4's text, `licence` "Eclipse Public License
  2.0", `terms_url` the pyretechnics repository, `last_tested` the back-test file's date (`YYYY-MM-DD`, UTC). One weather
  card per allowed registry row, in registry order: title `long_label`, maker `issuer`, what `note`, the fixed inputs
  line, tested on `tested_note` or "Not yet tested with this fire model.", known limits worded from the row's grid,
  time step, reach, gusts and how long it is kept, plus the AI sentence for the `ai` family; `licence` "Creative
  Commons Attribution 4.0 (CC BY 4.0)" when the credit says CC BY 4.0; `credit` with its year; `last_tested` the
  back-test date only for a row with a `tested_note` (HRRR), else null ("Not yet"); `history` from
  `promotions.jsonl`. cards.py names no weather-model id (test). The promotion rule sentence is web copy;
  `promotions.PROMOTION_RULE` holds the same words.
- `ledger/promotions.py`: `sync()` appends one line per allowed model whose registry status differs from its last
  line: "Added in brief 7" for a model first seen in `shadow` (AIFS, RRFS), "In use when the forecast record started
  (brief 7)" for the others, "Status changed in the weather-model table" afterwards. Not-allowed rows never get a line.
- `api/ledger.py`: `GET /api/scorecard`, `GET /api/ledger` (`hazard`, `product`, `kind`, `mode` as literals; `where`,
  `model` exact strings; `limit` 1-200, default 50; `cursor`; 422 on any bad value or cursor), `GET
  /api/ledger/{record_id:path}` (404 for unknown or removed). Each answer is validated and sent with
  `Cache-Control: no-cache`.
- `web/src/api/ledger.ts`: `getScorecard(opts)`, `getLedger(query, opts)`, `getLedgerRecord(id, opts)`, plus
  `ledgerQuery(q)` (filters in a fixed order, limit kept in 1-200), `ledgerRecordPath(id)` (keeps the slashes, encodes
  each part), `fireRecordId(incidentId, runId)` and `LEDGER_LIMIT_MAX`.
- Example answers in `web/src/api/__fixtures__/ledger/` (`uv run python -m fire3d.ledger.examples`; made in a
  temporary ledger, never `data/ledger/`):
  - `scorecard-empty.json` (at 2026-12-10 00:00 UTC);
  - `scorecard-backfilled.json` (fixture-live `fx-001` and fixture-flood made at the tests' fixed time, an hour after
    `fx-001` was issued). These are synthetic, so since the fix they are saved (`ledger.records` 9) but every row reads
    "Not yet tested" (review R1);
  - `scorecard-states.json` (added by the fix, review R7): the Scorecard of a small ledger of example records written
    directly (made-up `2026-example-fire-a/b/c`, `2025-example-fire-d` and `2026-example-flood`; never real
    forecasts, never served by the app), at 2026-12-10 00:00 UTC. It has every state the page draws: GFS "Too few to
    say" (3 forecasts on 2 fires) followed by its RRFS-anchored row in testing ("Truth not in yet"), ECMWF "Not yet
    tested", AIFS in testing, the no-ensemble row, three weather-at-the-fire rows (HRRR, GFS 31, AIFS in testing), the
    NWM row (1 forecast; its analysis kept but not counted), the NWS row (3 forecasts at 2 gauges), `historical_runs`
    2 and a ledger 85 % full (`warn: true`);
  - `ledger-list.json` (the backfilled ledger: 9 records, 1 fire run, 2 gauge forecasts, 6 NWM series, all provider
    `fixture`) and `ledger-record-fire.json`.

  Not covered by an example (web tests set them on a copy): `enabled: false`, and a record with `status "thinned"`.
  `tests/test_ledger_fixtures.py` checks the contract, that the empty one equals what the module makes now, and that
  the others match apart from the fixture's own times, sizes and checksums (and the states ledger's cap, which is set
  from its size).

## Checked live (API on port 8751, scratch data folder with copies of fixture-live and fixture-flood)

`ledger backfill` recorded 9 records; `GET /api/scorecard` 200 `no-cache`; `GET /api/ledger?limit=3` paged with its
cursor; `kind=official` gave the 2 gauge forecasts; `limit=0`, `hazard=quake` and a bad cursor gave 422; the fire
record 200 and an unknown id 404. A 6-hour back-test posted to `POST /api/incidents/fixture-live/forecast` with
`start_ms` was recorded as `historical` and counted in `historical_runs`, not in the rows. `ledger status` with
`FIRE3D_LEDGER_MAX_MB=0.75` printed the 85 % warning line.

## Decisions within the plan (for the reviewer)

- Thinning keeps one run per 6 hours per fire **and weather set** (PLAN-7 §3.5 says "per fire"), so a shadow model's
  runs are thinned among themselves and never against the default runs they will be compared with.
- ~~Fixture records (provider `fixture`) count on the Scorecard after a backfill on a computer with the fixture
  bundles.~~ Changed by the fix (review R1, major): synthetic records are never counted on the Scorecard, because a
  demo flood's made-up gauge forecasts must not appear as the National Weather Service's, and a demo fire's runs are
  not forecasts of a real fire. PLAN-7 §7.6's CLI check ("so the Scorecard has rows for the screenshots") is met by
  `scorecard-states.json` for the web tests; on a real API the rows read "Not yet tested" until real forecasts are
  recorded.
- Weather rows on the Scorecard are listed only for models with records; fire rows for every selectable ensemble.

## Review fixes (backend-ledger-fix, after `docs/redesign/reviews-7/backend-ledger.md`)

- R1 (major): synthetic records left out of `live`, `official` and `historical_runs`; `ledger backfill` skips the demo
  bundles unless `--include-fixtures` (it prints how many it skipped). The hooks still record a run made on a demo
  bundle (the tests rely on it); the Scorecard ignores it.
- R2: the NWM row counts forecasts only (no `analysis_assimilation`).
- R3: fire runs whose status is below their ensemble's get their own tagged row (split, not the lowest status of the
  whole row, so the default row stays the default model's and future scores are never mixed).
- R4: the size numbers above are best cases; a 16-runs-a-day figure is added. No code change: the cap and thinning
  bound the folder.
- R5: the no-ensemble row's label. R6: `historical_runs` is fire runs only (documented). R7: `scorecard-states.json`.
  R8: a row's issuer comes from its newest record.
