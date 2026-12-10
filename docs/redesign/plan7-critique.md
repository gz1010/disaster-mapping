# Brief 7 plan critique (plan-critic)

Independent critique of `docs/redesign/PLAN-7.md` and `docs/redesign/CONTRACT.md` §18 (commit 2fd2bc0, Dec 10, 2026),
checked against `BRIEF-7.md`, `ROADMAP-7.md`, the audit-7 sections that BRIEF-7 and PLAN-7 name, and the code at
2fd2bc0. Every finding below was verified in the code or the docs; each gives its evidence (file and line) and a
concrete fix for the revision.

**Verdict: revise before the build starts.** The plan is thorough and most of it is sound: scope, safety wording,
the exact contract and the ownership handovers. One finding breaks a BRIEF-7 rule as planned (F1), and ten major
findings need small, specific changes to the plan or the contract. None of them changes the package list or the
two-at-a-time schedule.

| Severity | Count | Findings |
|---|---|---|
| Blocker | 1 | F1 |
| Major | 10 | F2-F11 |
| Minor | 9 | F12-F20 |
| Nit | 12 | N1-N12 |

**Live checks.** I made no Open-Meteo request. The planner had already made three today, and the build roles need what
is left of this address's daily allowance. F11 says which single request would settle the open question.

---

## 1. Coverage against BRIEF-7

| BRIEF-7 item | In the plan | Note |
|---|---|---|
| P0: what the 3 km feed does now, anchor as a registry row, honest fallback message | §1.1, §3.2, D3, `ANCHOR_RRFS_USED` / `ANCHOR_GFS_ONLY` | Covered. The fallback misses one failure mode (F11). The RRFS / AIFS names are lost in the plain-language source text (F10) |
| P0: hindcast re-check if the anchor changes | D3 (no RRFS archive, so a ledger record plus a validation note instead) | Acceptable: the anchor stays HRRR |
| P0: weather-model registry | §3.1 | Backend only. The web keeps its own hand-written lists (F15) |
| P0: secrets table, no new key | §3.3 | Covered |
| P0: cache size cap | §3.3, D7 | Covers `data/cache/http` only (F13) |
| P0: web hazard table, `?page=` | §5.1, §5.2 | Covered. The acceptance check is vague (F14), and there is an `inert` trap (F19) |
| P1: AIFS as a third choice, "ECMWF AIFS 51 (AI)" | §3.4, §6.2 | Covered. An AIFS run becomes the default in Command (F1) |
| P1: model-disagreement panel | §3.4, §5.5, §6.2 | Covered. AIFS's 6-hour steps bias the comparison (F7) |
| P1: 10-day outlook, never merged with NWS | §3.4, D6, §6.2 | Covered: separate boxes, an "all-clear" line at zero |
| P2: ledger, hooks (fire, every driver, NWS / NWM) | §3.5, §4.6 | Covered. Hindcasts are not told apart from live forecasts (F5); tests write to the real data folder (F6) |
| P2: shadow first, promotion log, model cards | D2, §3.5, §6.4 | Covered. The WeatherNext row leaks into the cards and the log (F2) |
| P2: one-table Scorecard, "too few to say" | §6.4, web-scorecard | Covered (tabs: N9) |
| P4 A1 / E2 link / G2 / I1 | §5.4-5.6, §6.3-6.6 | Covered. Public shows AIFS glossary terms (F4) |
| Out: Google data, LLM, hurricanes, P5, briefing | §0 | Nothing built. The one exception is the `weathernext3` row (F2) |

## 2. Ownership check

**Files owned by more than one role.** Every pair below is joined by a dependency path, so each file is handed over
along `depends_on`:

- backend: `weather/**` (BF → BAI, then one line in `compare.py` by BL), `sources/weather.py`,
  `build/weather_bundle.py` and `types.py` (BF → BAI), `spread/ensemble.py`, `config.py`, `contracts.py` and `SPEC.md`
  (BF → BAI → BL), `cli.py`, `spread/validate.py` and `api/ledger.py` (BF → BL), `api/weather_models.py` (BF → BAI),
  `tests/test_spread_ensemble.py` and `tests/data/weather7/**` (BF → BAI);
- the web part of the contract: `web/src/api/types.ts` and `modelTypes.ts` (BF → BAI → BL), `ui/options.ts` (BF → WMC);
- web: `state/runtime.ts`, `state/workspace.ts`, `state/history.ts` and `ui/forensic-flood/FloodHeader.tsx`
  (WF → WOL), `ui/shell/LayersPanel.tsx` (WF → WGC → WMC), `ui/layerinfo/**` (WGC → WDH), and the eight slot stubs
  (WF → their owners).

**Roles that run at the same time with no dependency between them.** In the §8.2 schedule these are:

- BF with WF;
- BAI with WGC, and BAI with WOL;
- BL with WOL, and BL with WMC;
- WDH with WMC, and WDH with WS.

In every pair the owned files are disjoint, as I checked: Appendix A is correct. The ownership problems are files
that nobody owns but somebody needs:

- `web/src/state/store.ts` is frozen, but F1 needs a change there;
- `backend/tests/conftest.py` is not owned, but F6 needs it;
- `build/pipeline.py` is not owned, but BL's M5 needs the bundle lock (N11);
- `web/src/api/ledger.ts` arrives after the role that needs it (F8).

**Hot shared files.** Each has one owner per stage:

- `App.tsx`: WF only, but WOL needs a mount point (F8d);
- `workspace.ts`: WF → WOL;
- `mapController.ts`: WF only (no later role needs it);
- `LayersPanel.tsx`: WF → WGC → WMC;
- `MapLegend.tsx`: WGC;
- `TopBar.tsx`: no owner, and none is needed, because AppMenu goes into each chrome's `right` slot;
- `contracts.py`, `types.ts` and `SPEC.md`: BF → BAI → BL;
- `CONTRACT.md`: the planner and the orchestrator only;
- `api/app.py`: BF only (routers mounted empty).

## 3. Contract and order of web against backend

- The new names do not collide with anything in `contracts.py`, `types.ts` or `floodTypes.ts`. I checked all 20.
- **The changed fire types are not covered by any parity test.** `test_contracts.py` does not read `types.ts`, and
  the new `test_model_contracts.py` covers `modelTypes.ts` only. So the hand-edited inline `weather: {…}` at
  `types.ts:307`, `ForecastLayers` and `ForecastSummary` drift silently (F3 says what to add).
- **Order.** In §8.2 every web role that reads a new route starts after its backend role has been fixed:
  - WMC starts at 15:45, after BAI;
  - WS starts at 21:30, after BL;
  - WDH starts at 18:15, after BL.

  So the "fixtures and fake responses" rule of §8.1 is only needed for a role that starts out of order. No example
  responses are specified for web tests, though (N12). Two dependencies are missing: WOL needs BAI's M4, and WDH needs
  WS's API client (F8).

---

## 4. Findings

### F1 (blocker). A manually started AIFS run becomes the default forecast in Command and silences the live loop's normal run

- **Evidence: the web.** The web opens the newest ready run of any ensemble: `web/src/state/store.ts:449-450`,
  `590-592` and `933-937`.
- **Evidence: the backend.** The live loop also takes the newest ready run of any ensemble to decide whether a fire
  needs a new forecast. `backend/fire3d/api/live.py:330-339` (`_newest_forecast`, `needs_forecast`, 3 h rule).
  Pruning keeps the newest 4 ready runs whatever their ensemble (`live.py:298-327`).
- **What happens.** One person starts "ECMWF AIFS 51 (AI)" in Forensic (D4). Then:
  - every Command viewer of that fire gets the AIFS run by default, on the map, in the readout dots and in the run
    line;
  - the live loop skips its regular GFS run for 3 hours;
  - four AIFS runs push the default runs out of the bundle.
- **Why it matters.** BRIEF-7 says AIFS "sits behind a choice or a switch" in Command. Here it would be the default.
  `store.ts` is frozen for every role (Appendix A), so no role can fix this as planned.
- **Fix.**
  1. backend-ledger (it owns `api/live.py`): `_newest_forecast` and the keep-count in `prune_live_forecasts` count only
     runs whose ensemble is not registry status `shadow`. Add a test.
  2. Unfreeze `store.ts` for web-model-compare, for one additive change: the default run (lines 450, 590-592 and
     934-937) is the newest ready run that is not a shadow run. Use a pure helper `defaultRunOf(forecasts)` in a new
     `web/src/models/status.ts` (see F8). Explicit choices are kept: a run the user picked, or the run a job just
     produced (line 697).
  3. Extend the Public guard test: with an AIFS run newest in the manifest, the default run is not AIFS.

### F2 (major). The `weathernext3` row ships in the registry with status "shadow"

- **Evidence.** `PLAN-7.md` §3.1, table row `weathernext3`, has status `shadow` and allowed `no`; D1 and §6.1 give its
  reason text.
- **Where the row would leak.**
  - `GET /api/weather-models` serves "one row per registry model; allowed and not allowed" (§4.2).
  - The weather model cards are built for "every other row" (§6.4).
  - `promotions.jsonl` "gets one line per model when its registry status first appears" (§3.5).
  - "Not used here" is a data-health state word (§6.6).
- **Why it matters.**
  - A Google product name would be served by the app and written to its promotion log as "→ shadow".
  - A model card or a list could read "Google WeatherNext 3: In testing: not yet scored".
  - BRIEF-7 decision 1 says "No WeatherNext".
- **Fix.** Drop the row from the shipped registry.
  - Test the not-allowed guard with a fake row added in memory, as §3.3 already does for a third secret.
  - Keep `weathernext` and `weathernext3` → 422 (`test_api.py:322`).
  - If the row must stay: give not-allowed rows `status: null`, and leave them out of `/api/weather-models`, the model
    cards, `promotions.jsonl` and every web list. Test each of those.

### F3 (major). The run lists cannot tag RRFS-anchored runs, and a GFS-only anchor looks like an old run

- **Evidence: the run lists.**
  - The run lists read `ForecastSummary`: `ui/shell/LayersPanel.tsx:190` and `ui/AnalysisTab.tsx:172` (`RunRow`).
  - `ForecastSummary` has no anchor and no status: `contracts.py:198-206`, written by `_summary_entry` at
    `spread/ensemble.py:1009-1019`.
  - Yet §5.5 and §6.2 put the "In testing" tag on RRFS-anchored runs in both run lists. That would mean loading every
    run's `forecast.json`.
- **Evidence: the anchor field.**
  - `ForecastWeather.anchor` is `Optional_()`, and `Optional_` leaves `None` out of dumps (`contracts.py:47-49`).
  - So a run made with GFS only (anchor `None`) looks the same as a run made before brief 7. WDH's receipt line
    ("first hours {anchor label}") cannot tell them apart.
- **Fix.**
  - Add `anchor?: string | null` to `ForecastSummary` in Python, TypeScript and SPEC, written by `_summary_entry`
    (BF, M2).
  - Write `anchor: "gfs_seamless"` (label "NOAA GFS (13 km)") when neither 3 km model had hours, never `None`.
  - Make `test_model_contracts.py` also check the changed fire types (`ForecastWeather`, `ForecastLayers`,
    `ForecastSummary`) against `types.ts`.

### F4 (major). Public would show AIFS through the glossary and the share link

- **The glossary.**
  - AppMenu in Public has "Words explained" (§5.5), and `?page=glossary` opens in Public.
  - The glossary lists `ai-weather-model` (34), `ecmwf` (40, "IFS (physics-based) and AIFS (AI)"), `aifs` (41),
    `model-disagreement` (44) and `in-testing` (45).
  - BRIEF-7: "nothing about it appears in Public". The Public guard test (§5.5) checks only the chromes.
- **The share link.**
  - Public's "Copy link" writes `run=<run_id>` (§5.4).
  - A run id names its ensemble: `fc-YYYYmmddTHHMM-{ensemble}-{hash4}` (`spread/ensemble.py:993-996`), so an AIFS run
    puts "ecmwf_aifs025" into a link copied in Public.
- **Fix.**
  - Each glossary term gets `views: ('public' | 'command' | 'forensic')[]` or a `modelOnly` flag. Under
    `preset=public`, the page and the dotted terms hide the model-only terms.
  - Never write `run=` from Public, which shows no model output anyway.
  - Extend the Public guard test to cover the glossary page and the Public share link.

### F5 (major). The ledger records hindcasts as if they were forecasts

- **Evidence: the hook.** The hook sits in `run_forecast` (§3.5), which every caller uses, including a hindcast that
  a person starts in Forensic on a past fire (`POST …/forecast` with `start_ms`).
- **Evidence: the record.** `LedgerRecord` (§4.3) and the index (§4.6) have no live / historical field. The Scorecard's
  live block counts "{n} forecasts on {m} fires".
- **Why it matters.** `benchmark-validation.md` §2.1 says the ledger only works because "the forecast was fixed before
  the truth existed". A hindcast is made after the truth is known.
- **Fix.**
  - Add `mode: 'live' | 'historical'` to `LedgerRecord`, as a column of the index and a filter of `GET /api/ledger`.
  - `ScorecardCount` and the live block count `mode == "live"` only.
  - Hindcast records are either kept but listed apart ("back-tests made in the app"), or not recorded. Decide which in
    the revision.

### F6 (major). Tests would write into the real `data/ledger/`, and nobody owns `conftest.py`

- **Evidence: the folder setting.** `LEDGER_DIR = DATA_DIR / "ledger"` is worked out once, when `config` is imported
  (§4.5).
- **Evidence: the test fixture.** `tmp_data_dir` patches `DATA_DIR`, `INCIDENTS_DIR`, `FLOODS_DIR` and `CACHE_DIR`
  only (`backend/tests/conftest.py:47-58`).
- **Evidence: the default.** `FIRE3D_LEDGER` is on by default.
- **What happens.** Existing tests that run `run_forecast` would fire the hook and write into the repository's
  `data/ledger/`. This covers spread ensemble, live forecast, pipeline, and flood build and live. BL's own tests use
  `tmp_path` (§7.6), but the other tests are not covered. `backend/tests/conftest.py` is in no role's owns list.
- **Fix.**
  - backend-ledger owns `conftest.py` for one additive change: an autouse fixture that turns the ledger off, or points
    `LEDGER_DIR` at a temporary folder, for every test unless the test opts in. `tmp_data_dir` also patches
    `LEDGER_DIR`.
  - The ledger code reads `config.LEDGER_DIR` when it is called, never at import.
  - Add a test that the suite leaves `data/ledger/` untouched.

### F7 (major). AIFS's 6-hour steps make the models look as if they disagree

- **The data.** Open-Meteo fills AIFS's 6-hourly steps in to hourly. The GFS and ECMWF ensembles are 3-hourly, filled
  in the same way (§6.1 notes). A daily maximum or minimum taken from straight-line filled values misses peaks that
  fall between the model's own steps.
- **Where it bites.**
  - D5 compares `wind_p50_max`, `rh_p50_min` and `temp_p50_max` per day.
  - D6 counts hours with humidity at or below 15 % and wind at or above 6.7 m/s.
- **What happens.** The AI family will often show a lower afternoon peak and fewer dry-and-windy hours. The cause is
  its time step, not its forecast. The panel would then say "the models disagree on humidity … Treat this day as
  uncertain" on many days.
- **Fix.**
  - In `weather/compare.py`, compute each day's family values only at the hours every model actually computes
    (00/06/12/18 UTC), or after sampling every model every 6 hours.
  - State this in the thresholds line.
  - Add a test: a synthetic daily cycle sampled at 3 h and at 6 h must not give "disagree".
  - In the outlook legend, add: "AIFS computes every 6 hours, so it can miss a short dry, windy spell between its
    steps."

### F8 (major). Four work items have no owner or a missing dependency

- **(a) The forecast-record link in WDH's Source tab.** "Forecast record ›" (§6.6, §7.8 M3) needs
  `getLedgerRecord`.
  - `getLedgerRecord` lives in `web/src/api/ledger.ts`, which belongs to WS.
  - WS starts at 21:30, after WDH has started (18:15).
  - WDH does not own `web/src/api/**`.

  **Fix:** give `web/src/api/ledger.ts` to backend-ledger (it is next to the contract, additive, and finished before
  both roles start). Or move the record link to WS's M3 as an additive edit to `SourceTab.tsx`.
- **(b) The tag on the readout's run line.** §5.5 puts the tag on the "More" run line of Command's readout.
  - No milestone builds it: WMC's M1 lists only `LayersPanel` and `AnalysisTab`.
  - `location/CommandReadout.tsx` belongs to WOL, which runs before `models/registry.ts` exists.

  **Fix:** web-foundations' M1 creates a small `web/src/models/status.ts`, built from the contract and the run
  summaries, with no fetch:
  - `isShadowEnsemble(kind)`;
  - `isShadowRun(summary)` (uses F3's `anchor`);
  - `TAG_TEXT`;
  - `defaultRunOf` (F1).

  WOL tags the readout with it, WDH uses it for the receipt, and WMC uses it in the run lists. A backend test keeps
  its shadow list equal to the registry.
- **(c) The +24 h and +48 h stops.** WOL's stops and the screenshot `odds-command-desktop.png` need the count layers
  in `fixture-live`. Those come from BAI's M4, a cut line, and no dependency is declared.

  **Fix:** declare WOL → BAI (M4) for the screenshot, or take the stops screenshot in the final check. Unit tests use
  synthetic layers.
- **(d) Where the exact-view link is applied.** `applyExactView` has no place to run on start-up. `App.tsx` belongs to
  WF, and the slot table (§5.3) has no entry for it.

  **Fix:** WF mounts an `ExactViewSync` stub (owned by WOL) in `App.tsx`, as it does for the other slots.

### F9 (major). The backend registry leaves the web lists hand-written, so the web can drift from it

- **Evidence.** The web lists stay hand-written:
  - `ui/AnalysisTab.tsx:71-79`: the options, and member counts as a chain of ternaries;
  - `ui/options.ts:30-42`: two `Record` tables;
  - `lib/plainLanguage.ts:247-259`: `ensemblePhrase`;
  - `lib/plainLanguage.ts:222-244`: `weatherSourceName`.

  `web/src/models/labels.ts` appears in WMC's owns, but nothing says those four places read it.
- **Why it matters.** BRIEF-7 asks for "one table instead of about 17 hand-written lists", and about a third of the 17
  are on the web.
- **Fix.**
  - Make `web/src/models/labels.ts` the one web table (id, label, short, members, phrase, provider token), with
    `options.ts`, `AnalysisTab` and `plainLanguage` reading it.
  - A backend test parses it against `weather/registry.py`, as `test_flood_contracts.py` parses `floodTypes.ts`.

### F10 (major). The plain-language source text drops RRFS and hides that AIFS is an AI model

- **Evidence.** `lib/plainLanguage.ts:222-244` (`weatherSourceName`) maps the tokens of a source string to names:
  - `ncep_rrfs_conus` is unknown, so it is dropped. An RRFS-anchored bundle then reads "NOAA GFS weather model (via
    Open-Meteo)".
  - `ecmwf_aifs025` matches `startsWith('ecmwf')` and reads "ECMWF", with no "(AI)" and no tag.
- **Why it matters.** D3 promises that RRFS is "never silent". These texts appear in Command and Forensic.
- **Fix.** web-model-compare's M1 adds both tokens through F9's table ("NOAA RRFS", "ECMWF AIFS (AI model)"), with
  tests for the sources `open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless`, `open-meteo:ncep_rrfs_conus+gfs_seamless`
  and `open-meteo:ensemble:ecmwf_aifs025`.

### F11 (major). The anchor fallback assumes HRRR fails as empty values, not as an error

- **Evidence.** `OpenMeteoSource.deterministic` asks for `models=gfs_hrrr,gfs_seamless` in one request. Any error
  answer is logged, and the code moves on with nothing for that date chunk (`sources/weather.py:710-720`).
- **What happens if Open-Meteo removes the model name** (when RRFS version 2 ships) and answers that combined request
  with a 4xx naming the unknown model, instead of empty HRRR values:
  - GFS is lost together with HRRR;
  - the one RRFS request of §3.2 covers "the forecast part only";
  - recent past hours have no fill (ERA5 is only used for hours older than its delay);
  - the build fails with "no weather data from Open-Meteo for the requested window".
- **Fix.** In §3.2:
  - On a 4xx answer to the combined request, retry once with `models=gfs_seamless`, then add RRFS for the forecast
    hours.
  - Test both shapes with fake transports: empty HRRR values, and an HTTP 400 error body naming the model.
  - If one live request is spent on this, spend it on NAM (`ncep_nam_conus`), which Open-Meteo marks "Discontinued
    2026-11-01". Its answer shows how a retired model behaves. I did not make this request.

### F12 (minor). Shadow first in the comparison panel and the outlook is left to interpretation

- **Evidence.** The panel and the outlook show the AIFS band and row by default once the Analysis drawer or tab is
  open (§5.5, §6.2). BRIEF-7 says AIFS sits "behind a choice or a switch labelled 'In testing: not yet scored'".
- **Fix.** State the interpretation in the plan, and if needed confirm it with the user. Either:
  - (a) the comparison section starts collapsed, with its heading carrying the tag ("Do the weather models agree?
    Includes a model in testing"); or
  - (b) a switch "Show ECMWF AIFS (In testing: not yet scored)", on in Forensic and off in Command.

  The AI group's header carries the tag in both.

### F13 (minor). The cache cap covers one folder, and trimming by age removes fallback copies first

- **Evidence: the scope.** `trim_cache` (§3.3) covers `data/cache/http` only. Other download caches have no limit:
  - `opera/` (`sources/opera.py:440`);
  - `sentinel/` (`sources/sentinel.py:205`);
  - `extras/sentinel2/` (`api/extras.py:1562`);
  - `floods/satellite/` and `floods/timeline/`;
  - `firms/`.

  The 1.1 GB the audit measured was for all of `data/cache` (`code-integration.md` §4.1).
- **Evidence: the order.** Trimming oldest first deletes the last good copies that stale-if-error falls back to when a
  source is down (`http.py:395-399`). Write time cannot simply be refreshed on every read, because the cache's time
  limit uses `st_mtime` (`http.py:364`).
- **Fix.**
  - `cli cache status` reports every subfolder.
  - The trim also covers `opera/`, `sentinel/` and `extras/sentinel2/`.
  - It never trims `open_meteo_usage.json` or the FIRMS parquet files.
  - The plan says plainly that long-down sources lose their fallback copy first, or records the last-read time in a
    separate file.

### F14 (minor). Several acceptance checks are vague

- **WF M1** accepts when "the grep of section 5.1 is clean", but §5.1 gives no command. `'fire'` / `'flood'` appear
  on 114 non-test lines, most of them with other meanings (`map/framing.ts`, `official/localAlerts.ts`,
  `state/timeZone.ts`). Give the exact grep: comparisons such as `=== 'fire'` and `? 'fire' : 'flood'` outside
  `src/hazards/**` and tests. List the allowed lines by file and line.
- **BF M2's grep** misses `ecmwf_aifs025`, `gfs_hrrr`, `gfs_seamless` and `ncep_rrfs_conus`, and single-quoted
  strings. Extend it.
- **WDH** has no list of rows. `LiveStatus` and `FloodLiveStatus` give only the loop's last and next refresh
  (`contracts.py:552-558` and `992-997`), not a time per source. List the rows and the field behind each column, or
  say where a column shows "—".
- **Dotted terms.** No milestone says which existing texts get `withTerms` or `<Term>`. WGC owns only the legends and
  layer panels. List the places for each owning role, or say that dotted terms are limited to the new panels and the
  legends.

### F15 (minor). The hour estimates are below the research's own figures on the critical path

- **backend-foundations** is planned at 4.5 h. The research's own figures add up to about 7.5-9.5 h:
  - the registry, about 2-3 h;
  - the anchor, 2-3 h;
  - the secrets table, 1 h;
  - the cache cap, 1 h;
  - the whole contract at M1, 1.5 h.
- **backend-ledger** is planned at 5 h. Its parts add up to about 8 h:
  - store and hooks;
  - shadow first and the model cards;
  - the roll-up, three routes and four CLI commands;
  - caps, thinning and removal;
  - M5.
- **Why it matters.** Both are on the critical path (slot A).
- **Fix.**
  - Re-estimate both.
  - Drop BL's M5 (background shadow runs), which goes beyond "smallest P2" and needs `build/pipeline.py`, which BL does
    not own (N11).
  - Keep `ledger remove --provider` as a cut line.

### F16 (minor). The ledger cap and record status are not fully defined

- **The cap.** D7 caps the ledger at 1 GB. The research estimates 2-4 GB a year (`benchmark-validation.md` §6.2) and
  suggests a cap of about 10 GB. No scoring exists in this pass, so the cap will drop payloads nobody has scored yet.
- **The status.** `model_status` is one value, but a record lists several models (an AIFS driver and the HRRR
  anchor).
- **Fix.**
  - BL's M1 measures the bytes of one fire run from `fixture-live` and reports how many days fill the cap with 3 and
    with 6 live fires.
  - `ledger status` and the Scorecard's ledger line warn at 80 %.
  - `model_status` is the lowest status among the record's models.
  - The SQLite index uses a short timeout and WAL mode, because the API thread and command-line runs both write.

### F17 (minor). Some glossary definitions should quote the agency

- **The rule.** `ui-ideas.md` G2: "'Warning' and 'Watch' quote the NWS".
- **Red Flag Warning and Fire Weather Watch.** Terms 23-24 paraphrase them. Quote the NWS glossary's own text, in
  quotation marks with the link, when WGC opens the page once.
- **Evacuation terms.** Terms 25-26 describe California's terms only. Oregon zones use Levels 1-3, and the app shows
  both states. Add "Terms differ by state".
- **NWS product.** Term 53 reuses the README row as it is ("R"), and that row is about floods only. Add "For floods:"
  or widen it.

### F18 (minor). The AIFS warm-up hours are not proven

- **Evidence.**
  - The recorded AIFS sample asks for `forecast_days=10` only.
  - A fire run asks for 72 h before its start (`build/weather_bundle.py:49` and `780`).
  - If AIFS has no past hours, `fill_gaps` holds the first value through those hours (`sources/weather.py:522-533`).
    The run is still anchored there, but nobody has checked this.
- **Fix.** BAI's one live request adds `past_days=3`, or adds a test for "no past hours" that checks the warning.

### F19 (minor). The `?page=` overlay could make itself unusable

- **Evidence.** §5.2 makes the app root `inert` while a page is open. If `PageHost`, mounted in `App.tsx`, renders
  inside that root, the page, the toasts and the tooltips become inert too.
- **Fix.** Render the page through a portal on `document.body`, beside the root, or make only the workspace container
  inert. Add a test that focus and Esc work on the page.

### F20 (minor). The planned AIFS comparison history depends on viewers

- **Evidence.** D4 says the AIFS weather is "recorded from day one through the comparison fetch". That fetch runs only
  when someone opens the panel (§3.4).
- **Fix.** Either say that the record grows only for fires someone looks at, or have the live loop ask for the
  comparison once every 6 hours for each live fire. That costs 4 requests, already counted against the soft cap.

---

## 5. Nits

| # | Nit and fix |
|---|---|
| N1 | `SPEC.md` has no §5.5, so name the new section §5.5. Also update `SPEC.md:34-35`: WeatherNext is "out of scope for now (access pending)" there, but BRIEF-7 decision 1a says the Google rule stays. |
| N2 | `fstep=<pass key>` cannot point to a product-change step of the flood timeline: the cursor is in ms (`state/flood.ts:217`). Use `fstep=<cursor ms>`, rounded to the minute like `t`. |
| N3 | The "area error" words have no formula for ratios below 1 (Northwest is `0.26`). Use "{r}× too large" when r ≥ 1, else "{1/r}× too small". |
| N4 | The ECMWF credit hard-codes "© 2026". Take the year from the data, or use ECMWF's wording without a year. |
| N5 | CONTRACT §18.2 says "4 requests per live fire per 6 h", but the RRFS fallback adds a fifth. |
| N6 | The outlook threshold is 6.7 m/s, but 15 mph is 6.7056 m/s. Pick one as the constant so the boundary test and the legend agree. |
| N7 | There is no `plan7-roles.json`. The briefs 3 and 5 files had one, and the orchestrator could check ownership with it. |
| N8 | `web/index.html:11-15` loads Inter and JetBrains Mono from Google Fonts. This is not Google data and nothing in brief 7 adds it, but the final check should mention it to the user (`code-integration.md` §10 item 2). |
| N9 | The "one-table Scorecard" has three tabs, several blocks and model cards. The official and model blocks must stay apart, but the tabs could go: Floods and Weather hold one sentence each. |
| N10 | I1 opens data health from the top bar's status text. The plan opens it from AppMenu only. Consider making `TopBarStatus` open it too (WF owns the chromes). |
| N11 | BL's M5 shadow runs need the bundle lock (`build/pipeline.py run_forecast_locked`), and no role owns that file. |
| N12 | Web tests have no example responses. Have BAI and BL write `fixture-live` example answers for model-compare, outlook and scorecard into `web/src/api/__fixtures__/`, with a backend test that checks them against the contract. |

## 6. Checked and found sound

- §1.2's line references hold at 2fd2bc0:
  - `ENSEMBLE_SIZES` (81), `run_forecast` (1057) and the "ready" write (1176), `prune_live_forecasts` (298) and
    `KEEP_LIVE_FORECASTS` (66);
  - `mask_secrets` (160), `_cache_paths` (313), the routers (451-455), `shareUrl` (142), `ShareButton` (247), `copyLink`
    (26);
  - `ModelLine` (116) and `More` (146), `describe.ts` 606-610, `locationCheck.ts` 259-262;
  - FFWI (`moisture.py:212`), the README glossary (17 rows), and the 15 validated fires in 7 regions.
- The hazard checks are about 31 lines in 22 files: my grep finds 29 comparisons in 20 files, plus the selectors and
  `Terrain.tsx`.
- `options.ts`'s two `Record<EnsembleKind,…>` tables are the only typecheck break when the type grows. BF owns them
  at M1.
- `ForecastLayerName = keyof ForecastLayers` is used only through `Partial<Record<…>>` (`data/rasters.ts`), so the
  count layers will not break the typecheck.
- The recorded AIFS sample matches what §1.1 says: 51 runs, hourly values, 240 h, empty gusts, keys without a model
  suffix.
- `SelectionSource` (`state/workspace.ts:31`) already records where a selected point came from, so D11's privacy rule
  can be built.
- `useFlood.setCursor` exists for `fstep`.
- `official/fireWeather.ts` `listedAlerts` exists for the official block.
- No new dependency is needed: `d3-*`, `zustand` and `lucide-react` are in `web/package.json`, and SQLite and numpy are
  in the backend.
- Safety wording in §6 follows the rules:
  - zero is never an all-clear (dots, outlook, NWS block);
  - no banned words;
  - neutral words about AI;
  - official text in `data-verbatim` with issuer, times and link;
  - the two fixed lines on every page (`PageFrame`).
- Ports are unique for each role.
- The schedule never runs more than two agents at once.
