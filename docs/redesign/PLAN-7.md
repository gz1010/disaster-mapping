# Brief 7 build plan: fix first, free AI weather, a forecast record and a UI that explains itself (PLAN-7)

Planner, 2026-12-10 (15:55-17:40 UTC), on branch `claude/cool-mayer-ki7to6` at b9001f2. Authority, in order:
`BRIEF-7.md` (the user's Dec 10 decisions), this plan and CONTRACT §18, `ROADMAP-7.md`, and the research in `audit-7/`
(`code-integration.md` §0, 1, 2.3, 4.2, 5.3, 7 A B D, 8, 9; `ai-weather.md` §3.1, 4 a b e, 6; `benchmark-validation.md`
§2.0, 2.1, 5.1, 5.6, 5.7, 6, 8.4, 9; `ui-ideas.md` §2, 3 A1 E2 G2 I1, 7). Every path, count and claim below was checked
against the code at b9001f2 today (section 1). Interfaces: **section 4 (data) and CONTRACT §18 (UI)**.

**Revised 2026-12-10 by the plan reviser** after `docs/redesign/plan7-critique.md` (commit 4093fc9). Every blocker and
major finding is fixed in place, as are the minors and nits that were plainly right. **Appendix C (Critique log)** lists
each finding, what changed and where, and the reason for the few that were applied differently or not at all. The role
list for the orchestrator is `docs/redesign/plan7-roles.json`. The main changes:
- an AIFS run is never the default run in any view, and the live loop ignores it (F1);
- no WeatherNext row ships (F2);
- run summaries carry their anchor (F3);
- Public shows no AIFS glossary term and never puts a run id in a link (F4);
- the ledger tells live forecasts from back-tests (F5) and tests never write to the real `data/ledger/` (F6);
- the models are compared only at the hours they all compute (F7);
- four ownership gaps are closed (F8);
- one web model table (F9, F10);
- the anchor fallback also survives an error answer (F11);
- background shadow runs are dropped (F15);
- hours and the schedule are re-estimated (F15).

**In plain words.** This pass does four things. (1) **Fix first:** the app's main 3 km weather feed still works today,
but its provider says it will end "with the future release of RRFSv2", so the app gets a weather-model table (one row per
model instead of about 17 hand-written lists), an honest fallback to NOAA's newer 3 km model (RRFS) when the old one
returns nothing, a table of secrets, a size limit on the download cache, a hazard table on the web (ready for a third
kind of event) and a simple full-page mechanism. (2) **Free AI weather:** ECMWF's AI weather model (AIFS, 51 runs,
free, CC BY 4.0) becomes a third weather choice for fire forecasts in Forensic, labelled "In testing: not yet scored",
plus a "Do the weather models agree?" panel and a 10-day model fire-weather outlook in Command and Forensic, always
next to (never merged with) the official NWS alerts. The AI model's part sits behind a choice or a switch, and it is
never the forecast a view opens by default. Nothing about it appears in Public. (3) **A forecast record:** every
forecast the app shows is saved, exactly as shown, so it can be checked later; a one-table Scorecard page shows the
existing tests on 15 past fires and what has been recorded, with "Too few to say" until scores exist. (4) **Understand
and trust:** model chances as dots you can count ("9 of 31 runs"), links that reopen the exact view, a glossary of
about 60 words with an "i" card on every layer (Is / Is not / How old), and a data-health panel with a Source tab on
each layer card. Nine build roles run at most two at a time; each gets one review and one fix step; the orchestrator
then integrates and runs the final check.

## 0. Scope and ground rules

- **In scope:** P0 (registry, anchor fallback, secrets table, cache cap, web hazard table, `?page=`), P1 (AIFS as a
  third ensemble, model disagreement panel, 10-day model fire-weather outlook), the smallest P2 (ledger, hooks, shadow
  first with a promotion log and model cards, one-table Scorecard), P4 (A1 odds as dots, E2 exact-view links only, G2
  glossary and layer cards, I1 data health and Source tab).
- **Out of scope (BRIEF-7):** hurricanes (P3), new layers (P5), any language-model feature (decision 3a, no
  `ANTHROPIC_API_KEY`), WeatherNext or any Google data (decision 1a: no registry row, no name in the API, cards, logs
  or UI), automatic scoring (a later slice), background shadow runs (critique F15: beyond the smallest P2), mixed
  ensembles and per-driver map outlines (B2), the printable briefing (E2 part b), a direct ECMWF GRIB reader.
- **Keep everything that works working.** Fire and flood contracts change only additively (one literal gains
  `"ecmwf_aifs025"`; optional fields elsewhere). The default live ensemble stays `gfs025`; the anchor stays HRRR while
  it answers. **The run a view opens by default is never a shadow-model run** (D16), and the live loop's own runs are
  never replaced by one. Public shows no model output (PLAN-4 decision a) and nothing about AIFS.
- **Standing rules** (CLAUDE.md, BRIEF-5, BRIEF-6, BRIEF-7): model output is experimental, never evacuation advice;
  never "safe" or "low risk"; outside the modeled area is unknown; official information keeps issuer, own times,
  verbatim wording and a link, is never merged with model output, and its absence is never an all-clear; a model
  outlook day below its thresholds is never labelled free of danger; every view keeps "Research prototype — not for
  operational use" and "Not an all-clear. Follow local officials."; every animation stops under
  `prefers-reduced-motion`; no Google data, no paid map services, no Nominatim; credit every source and check new
  terms on the official page; polite requests through `fire3d.http`; secrets only `FIRMS_MAP_KEY` and
  `EARTHDATA_TOKEN`, count-only scans; never the reference demo's name (CLAUDE.md); never commit `data/` or `.env`; **no new dependency** (none
  is needed: SQLite is in Python, numpy compresses, the web has React, d3 and lucide); no file names in one folder that
  differ only by case.
- **Neutral wording about AI** (BRIEF-7 rules): "another model", "experimental". Never "better", "smarter",
  "advanced", "cutting-edge" or "more accurate" for any model.
- **Gates:** `cd backend && uv run pytest -q`; `cd web && npm run typecheck && npm run lint && npm test && npm run build`;
  lint baseline 55 warnings, all in `src/scene`, add none (WOL edits three `src/scene` files: section 7.5). Keep `SPEC.md`,
  `backend/fire3d/contracts.py` and `web/src/api/types.ts` (with its re-exports `floodTypes.ts` and the new
  `modelTypes.ts`) consistent; `backend/tests/test_model_contracts.py` checks them.
- **Ports:** planner 8721 / 5201; roles 8722-8730 / 5202-5210 (section 7); reviewers 8731-8732 / 5211-5212;
  orchestrator integration and final check 8733 / 5213. Never 8000, 8710, 5173, 5180. Stop every server you start, by
  its PID.
- **CPU:** 4 cores, so at most **two agents** build, review or fix at once. One browser per agent; iterate with
  `npx vitest run <files>` and `uv run pytest -q <files>`; run the full gates at milestones.
- **Open-Meteo** refuses this cloud computer's shared address after a few requests a day: tests use recorded samples
  only; a role makes at most three live requests in total, never in a loop, and says plainly in its report when a live
  check could not be made. Two recorded answers from today are committed in `docs/redesign/audit-7/samples/`.
- **Per role:** progress notes `docs/redesign/progress/brief7-<role>.md`; report `docs/redesign/reports/brief7-<role>.json`
  (summary, files, verification, screenshots, contract_deviations, known_issues, cross_role_requests,
  notes_for_integrator); as-built note `docs/redesign/contract7/<role>.md` (CONTRACT.md itself is edited only by the
  planner and the orchestrator); screenshots `docs/redesign/shots-7/<role>/` (open every PNG with the Read tool).
  Commits: `brief 7 <role>: M<n> <what>`, staged with explicit `git add <paths>`, ending with the two attribution
  lines; push after every milestone; on rejection `git pull --no-rebase origin claude/cool-mayer-ki7to6` then push; on
  network errors retry after 2, 4, 8, 16 s; on `index.lock` wait 10 s. Never force-push, rebase or amend.

## 1. What I checked today (2026-12-10)

### 1.1 The 3 km weather feed (live, two polite requests)

| When (UTC) | Request | Answer |
|---|---|---|
| 16:08:19 | `api.open-meteo.com/v1/forecast`, one point 34.2 N 118.1 W, 7 hourly variables, `models=gfs_hrrr,ncep_rrfs_conus,gfs_seamless`, `past_days=1&forecast_days=4` | first attempt: connection reset by the proxy before TLS (no answer) |
| 16:08:49 | the same, once more after 4 s | **HTTP 200**, 14,401 bytes |
| 16:09:32 | `ensemble-api.open-meteo.com/v1/ensemble`, same point, 6 hourly variables, `models=ecmwf_aifs025&forecast_days=10` | **HTTP 200**, 340,831 bytes |

- **`gfs_hrrr` still answers.** 85 hours with data, Dec 9 00 UTC to Dec 12 12 UTC (45 hours ahead of 16 UTC), all seven
  variables including gusts. `gfs_seamless` equals `gfs_hrrr` where HRRR has data (at 16 UTC both 17.2 °C, 10 %,
  3.0 m/s).
- **`ncep_rrfs_conus` answers.** 115 hours, Dec 9 00 UTC to Dec 13 18 UTC (75 hours ahead), all seven variables
  including gusts. It differs from HRRR: over the 85 common hours at this one point the mean absolute difference was
  1.25 °C, **14.4 percentage points of humidity (RRFS wetter by 14.0 on average)**, 1.16 m/s of wind and 1.34 m/s of
  gusts. One point and 3.5 days is not a skill test, but a humidity shift that size changes fuel dryness, so RRFS must
  not silently replace HRRR (decision D3).
- **Open-Meteo's documentation changed since Nov 10.** The U.S. models page (`open-meteo.com/en/docs/gfs-api`, read
  16:0x UTC) now labels HRRR "Discontinues with future RRFSv2 release" and says "The HRRR weather model will be
  discontinued in the future with the release of RRFSv2."; NAM is "Discontinued 2026-11-01"; "The Rapid Refresh
  Forecast System (RRFS) is already available in this API. Please migrate to the RRFS models." No end date is given for
  HRRR any more. RRFS rows: North America 0.11° (about 13 km), hourly, 84 h, every 6 h; CONUS 3 km, hourly, 84 h, every
  6 h; CONUS 15 min, 3 km, 18 h, every hour. The page's checkbox ids give the API names `ncep_rrfs_conus` (tested),
  `ncep_rrfs_north_america` and `ncep_rrfs_conus_15min` (not tested).
- **No RRFS archive to back-test with.** The Historical Forecast page's model table lists HRRR "since 2018-01-01" and
  has no RRFS row (its model picker lists "NCEP RRFS U.S. CONUS" without a start date). A hindcast re-check with RRFS on
  the 15 test fires (all 2025) is therefore not possible; section 3.2 says what replaces it.
- **AIFS ensemble answers:** 51 series each of temperature, humidity, wind speed, wind direction and precipitation,
  240 hours with data; gusts all empty; keys `temperature_2m`, `temperature_2m_member01` … (no model suffix when one
  model is asked for, as for `gfs025` today).
- Both answers are saved for tests: `docs/redesign/audit-7/samples/open-meteo-hrrr-rrfs-2026-12-10.json` and
  `open-meteo-aifs-ensemble-2026-12-10.json` (Open-Meteo data, CC BY 4.0, "Weather data by Open-Meteo.com").
  backend-foundations and backend-ai-weather copy them into `backend/tests/data/weather7/`.
- **Not checked yet (critique F11, F18):**
  - how Open-Meteo answers a model it has retired: empty values, or an HTTP error naming the model;
  - whether AIFS has the 72 hours before the start that a fire run asks for (the recorded AIFS sample asked for
    `forecast_days=10` only).

  backend-foundations M3 and backend-ai-weather M1 each spend at most one request on these (sections 7.1 and 7.3).

### 1.2 Code facts re-verified at b9001f2

- **Hand-written model lists:** `sources/weather.py` (`ENSEMBLE_SIZES` line 81, `DETERMINISTIC_MODELS` line 82, the
  `ensemble()` check line 793), `build/weather_bundle.py` (`ENSEMBLE_KINDS` 55, `DEFAULT_MEMBERS` 56, `"auto"` 753,
  branch 787), `spread/ensemble.py` (`ENSEMBLES` 55, `"auto"` 170, branches 355 and 404), `contracts.py`
  (`EnsembleKind` 27, `EnsembleRequest` 28), `cli.py` 407, `spread/validate.py` 754, `web/src/api/types.ts` 98,
  `web/src/ui/AnalysisTab.tsx` 73-79, `web/src/ui/options.ts` 30-42 (two `Record<EnsembleKind, string>` tables, which
  fail the typecheck as soon as the literal grows), `web/src/lib/plainLanguage.ts` 247-259, `SPEC.md` lines 75, 288,
  360, 501, 903. `backend/tests/test_api.py` line 322 checks that `ensemble: "weathernext"` is refused (kept).
- **Forecast runs:** `spread/ensemble.py` `run_forecast` (line 1057) writes `forecast.json` and marks the run ready at
  lines 1175-1176; all callers pass through it (`pipeline._optional_steps` 715, `pipeline.run_forecast_locked` 913,
  `cli._run_forecast` 285). Layers: `arrival_p10/p50/p90`, `burn_probability`, `flame_length_p50` (`LAYER_SPECS` 984).
  `MemberWeather` (`types.py` 66) keeps a `label` but no model id. `api/live.py` `prune_live_forecasts` (line 298) keeps
  the newest 4 ready runs (`KEEP_LIVE_FORECASTS` 66) and deletes the rest.
- **Flood forecasts:** `floods/live.py` `append_bundle` (584) appends NWS product versions and member gauge readings
  to `warnings.json` / `gauges.json`; `refresh_job_fn` (892) rebuilds, and the NWM series files `nwm_series_*` are kept
  or replaced at 869-876.
- **Secrets:** `config.py` reads `FIRMS_MAP_KEY` (137) and `EARTHDATA_TOKEN` (143), `EARTHDATA_AUTH_HOSTS` (146),
  `mask_secrets` (160) loops over exactly those two values (166); `http.check_auth_headers` (263) knows one header and
  one host list.
- **Cache:** `http._cache_paths` (313) writes `data/cache/http/<2 hex>/<key>.bin|.json`; no size limit anywhere.
  `SPEC.md` line 40: "keep `data/` under 3 GB" (the Mac has about 28 GB free).
- **Routers:** `api/app.py` mounts five routers at lines 451-455; status routes exist: `GET /api/live/status`
  (`LiveStatus`), `GET /api/floods/status` (`FloodLiveStatus`), `GET /api/extras/sources`, `GET /api/accuracy-regions`,
  with web clients `getLiveStatus` (`api/client.ts` 122), `getFloodStatus` (`api/floods.ts` 35), the extras sources
  client (`extras/client.ts` 134) and `getAccuracyRegions` (`api/client.ts` 137).
- **Validated numbers:** `backend/fire3d/data/regional_accuracy.json`: 10 regions, 7 tested (2+2+2+2+2+2+3 = **15
  fires**), 3 untested (RMCC, EACC, ONCC); Southern California `in_sample: true`; method `growth_sorensen`, leads
  12/24/48/72 h, `min_fires` 2, `min_leads` 16, weather "archived HRRR (hindcast), no ERA5 fill".
- **Two-way hazard checks on the web** (superseded by section 1.3: 34 lines in 22 files): re-counted today, **31 lines
  in 22 files** test the hazard or the open event as
  fire-or-flood (the audit's 39 in 24 included three lines that are not hazard checks: `location/describe.ts` 396, 403,
  534 compare `w.where`, `lib/time.ts` 123 compares `whose`). The 22 files: `App.tsx`, `extras/client.ts`,
  `location/CoordinateStrip.tsx`, `location/LocationCard.tsx`, `location/SearchBox.tsx`, `map/LeaderLabels.tsx`,
  `map/MapAttribution.tsx`, `map/MapControls.tsx`, `map/floodController.ts`, `map/mapController.ts`,
  `official/runtime.ts`, `state/flood.ts`, `state/runtime.ts`, `state/workspace.ts`, `state/selectors.ts`
  (`eventKindOf`), `ui/public/HazardSwitch.tsx`, `ui/shell/ForensicWorkspace.tsx`, `ui/shell/LayersPanel.tsx`,
  `ui/shell/OverviewChrome.tsx`, `ui/shell/handoff.ts`, `ui/shell/views.ts` (`mapChromeOf`), `scene/terrain/Terrain.tsx`
  (a terrain shader variant chosen by the assets, left as it is).
- **Public shows no model output** (`location/publicCard.ts` lines 1-20, PLAN-4 decision a); the Public fire chrome has
  no Analysis pill. Command's point card is `location/CommandReadout.tsx` (`ModelLine` 116, `More` 146); its sentence
  "23 of 31 model runs burned this spot by …" comes from `location/describe.ts` 606-610 with `burnedMembers` from
  `location/locationCheck.ts` 259-262. Forensic's hover readout is `scene/overlays/SceneOverlays.tsx` (probe 280-340).
- **Sharing today:** `state/runtime.ts` `shareUrl()` (142: `incident`, `t`, `mode`) used by `ui/Menus.tsx`
  `ShareButton` (247) in Forensic; `ui/forensic-flood/FloodHeader.tsx` has its own `copyLink` (26). The map workspace
  has no share control. `?view=` and `?sel=` are read once and dropped (`state/workspace.ts` 5-7, 297-298).
- **Layer lists:** `MapLayerKey` (`state/workspace.ts` 106), `FloodLayerKey` (`state/flood.ts` 33), Forensic
  `LayerKey` (`state/store.ts` 43); legends `map/MapLegend.tsx`, `map/FloodLegend.tsx`, `ui/public/FireKey.tsx`,
  `ui/public/FloodKey.tsx`; layer rows `ui/shell/LayersPanel.tsx`, `ui/shell/FloodLayersPanel.tsx`, `ui/LayersTab.tsx`,
  `ui/forensic-flood/FloodLayersTab.tsx`. The Command run list with `ENSEMBLE_LABEL` is `LayersPanel.tsx` 174-194.
- **Glossary seed:** `README.md` "A few words explained" (lines 78-100), 17 rows.
- **FFWI** exists: `spread/moisture.py` `ffwi(temp_c, rh_pct, wind_ms)` (212), explained in `lib/plainLanguage.ts` 55.

### 1.3 Facts re-verified by the plan reviser at 4093fc9 (for the critique's findings)

- **Default run (F1).** `web/src/state/store.ts` opens the newest ready run of any ensemble:
  - in `loadBundleFiles` (line 450);
  - on a cached refresh (590-592);
  - on a live update (933-937).

  `selectFinishedForecast` (695-698) opens the run a job just made. `api/live.py` `_newest_forecast` (330-333) and the
  3 h rule of `needs_forecast` (335-344) count any ensemble. So does `prune_live_forecasts`'s keep-4 (298-327).
  `ForecastSummary` has `ensemble` (`contracts.py` 198-206), so a shadow run can be told from its summary.
- **Run summaries (F3).** `ForecastSummary` has no anchor. `_summary_entry` (`spread/ensemble.py` 1009-1019) writes it.
  `Optional_` leaves `None` out of dumps (`contracts.py` 47-49). Run ids name the ensemble
  (`make_run_id`, 993-996).
- **A forecast's start (F5).** `ForecastRequest.start_ms` is `None` for a normal run. Forensic passes a start time only
  for a hindcast (`AnalysisTab.tsx` line 81: `live ? {} : { start_ms }`).
- **Tests (F6).** `backend/tests/conftest.py` `tmp_data_dir` (47-58) patches `DATA_DIR`, `INCIDENTS_DIR`, `FLOODS_DIR`
  and `CACHE_DIR` only.
- **Web model lists (F9, F10).**
  - `ui/AnalysisTab.tsx` 71-79: the options, and the member counts as a chain of ternaries.
  - `ui/options.ts` 30-42: `ENSEMBLE_LABEL`, `ENSEMBLE_SHORT`.
  - `lib/plainLanguage.ts`: `weatherSourceName` (222-244) and `ensemblePhrase` (247-259).

  `weatherSourceName` drops the token `ncep_rrfs_conus` and turns `ecmwf_aifs025` into a plain "ECMWF".
  `ui/shell/dataStatus.ts` `weatherSourceLabel` (69-77) prints the raw token in brackets, so it already names RRFS.
- **Anchor request (F11).** `OpenMeteoSource.deterministic` asks for both models in one request per date chunk. On any
  HTTP or parse error it logs, adds a warning and skips that chunk (`sources/weather.py` 710-720). So an error answer
  loses GFS together with HRRR.
- **Cache folders (F13).**
  - `http/` (the HTTP cache);
  - `opera/` (`sources/opera.py` 440);
  - `sentinel/` (`sources/sentinel.py` 205);
  - `extras/sentinel2/` (`api/extras.py` 1562);
  - `floods/satellite/` and `floods/timeline/` (per flood, used by its bundle);
  - `firms/firms_us_{year}.parquet` (`sources/firms.py` 696).

  The cache's time limit reads `st_mtime` (`http.py` 364).
- **Hazard checks (F14).** The exact grep of section 5.1 finds **42 lines** today. 34 of them, in 22 files, are hazard
  checks. The other 8 are not, and section 5.1 lists them as allowed. Among the 34 is one that section 1.2's count
  missed: `scene/overlays/SceneOverlays.tsx` 187 (`const what = floodId != null ? 'flood' : 'fire'`). web-odds-links
  owns that file and converts the line.
- **Model ids in the backend (F14).** The exact grep of section 7.1 finds 20 lines in `cli.py`, `contracts.py`,
  `build/weather_bundle.py`, `sources/weather.py`, `spread/ensemble.py` and `spread/validate.py`.
- **Data status rows (F14).** `ui/shell/dataStatus.ts` already builds one row per fire source:
  - `buildDataStatus`: observations, perimeter, detection, forecast, weather, bundle;
  - `officialRows`: evacuation zones, NWS fire weather, the agency record.

  Each row (`StatusRow`) has its time, detail, age and stale flag. `LiveStatus` (552-558) and `FloodLiveStatus`
  (992-997) give only the loops' last and next refresh. `ExtrasSource` has a cadence and no times. A flood's
  `layer_status` gives each layer's state, reason, credit and own time.
- **Other web facts.**
  - `TopBarStatus` (`ui/shell/TopBar.tsx` 155) is mounted nowhere: only its test uses it.
  - `TooltipLayer` already renders through a portal on `document.body` (`ui/Tooltip.tsx` 104). `Toasts` render inside
    the app root (`App.tsx` 392).
  - Web tests already import JSON answers from `web/src/api/__fixtures__/floods/`.
  - `web/index.html` 11-15 loads Inter and JetBrains Mono from Google Fonts. That is not Google data, and brief 7 adds
    none (N8).
  - `SPEC.md` has §5.1, §5.3 and §5.4: the new section is **§5.5** (N1). `SPEC.md` 34-35 still says WeatherNext is
    "out of scope for now (access pending)".

## 2. Goals per package, and decisions taken in this plan

### 2.1 Goals

| Package | Goal (what is true when it is done) |
|---|---|
| **P0 backend** | One registry row per weather model, and no row for a model the project may not use. Nothing else names a model, and the literal and the registry cannot drift (test). Live forecasts keep HRRR as anchor while it answers. When HRRR returns no forecast hours, or the combined request fails with an error answer, RRFS 3 km is used and the run says so. When both fail, GFS is used with the existing warning, reworded. Every run and run summary records its anchor. A secrets table drives masking and the host check; a third secret would be one row (tested with a fake row, none added). The download caches (HTTP, OPERA, Sentinel) trim themselves to a cap. The contract triple holds every brief-7 shape; the two new routers are mounted empty. |
| **P0 web** | One hazard table and one "open event" module replace the 34 two-way checks; the map's click order is a list; `?page=` opens a full page over the app with Back / Esc / focus handled; one "More" menu (AppMenu) and slot files are mounted in every chrome so later roles never touch the chromes. The run a view opens by default is never a shadow-model run (`web/src/models/status.ts`). |
| **P1** | "ECMWF AIFS 51 (AI)" is a third ensemble choice in Forensic, labelled "In testing: not yet scored" wherever its runs appear, credited with ECMWF's line. Command and Forensic get a "Do the weather models agree?" panel at the fire (physics-based against AI, raw model values, per-day sentences, compared at the hours every model computes); it starts closed, with the tag in its heading. They also get a 10-day model fire-weather outlook below the official NWS fire-weather block; its AIFS row sits behind a switch, off by default. One web model table (`web/src/models/labels.ts`) names every model on the web. Never in Public. |
| **small P2** | Every fire run (every driver, AIFS included), every NWS gauge forecast and every NWM series the app keeps, and each model-comparison fetch, is saved compactly in `data/ledger/` with an index. Each record says whether it was a live forecast or a back-test made afterwards. Live runs are recorded before pruning; a cap and thinning bound it; records can be removed by provider; tests never write to the real ledger. Each model has a status (shadow / shown / default), a promotion log and a model card. `GET /api/scorecard` and a one-table Scorecard page show the 15-fire back-tests and the live ledger counts with "Too few to say". |
| **P4** | A1: exact counts as dots in Command's readout and Forensic's hover (stops at +24 / +48 h only when the run has count layers). E2: "Copy link to this view" everywhere, reopening hazard, event, view, camera, basemap, layers, selected point (privacy rule), time, flood step and run (never a run from Public), with a "Shared view" banner. G2: glossary page (65 terms, six of them not in Public), dotted-underline terms, an "i" card on every legend and layer row with Is / Is not / How old. I1: data-health panel (one row per source, state in words) and a Source tab on every layer card. |

### 2.2 Decisions (the build follows these; each can be revisited by the user)

- **D1 Registry ids.** Ensemble ids stay the Open-Meteo-shaped ids already stored in bundles (`gfs025`,
  `ecmwf_ifs025`) and AIFS is `ecmwf_aifs025`; anchors are `hrrr`, `rrfs_conus`, `gfs_seamless`. **No not-allowed row
  ships** (critique F2): the registry has six rows, all allowed. The `allowed` / `not_allowed_reason` fields stay on the
  backend dataclass so a future decision has a place. The guard is tested with a fake not-allowed row added in memory,
  as for the third secret. `/api/weather-models`, the model cards, `promotions.jsonl` and every web list read allowed
  rows only. `"weathernext"` and `"weathernext3"` stay 422 at `POST …/forecast`, because they are not in the literal.
- **D2 Statuses now:** `hrrr` default, `gfs_seamless` default (fill), `gfs025` default, `ecmwf_ifs025` shown,
  `rrfs_conus` shadow, `ecmwf_aifs025` shadow. "shadow" shows the words "In testing: not yet scored". Statuses are
  ordered shadow < shown < default. A run or record with several models takes **the lowest** of their statuses (F16).
- **D3 Anchor.** HRRR stays the anchor while it answers (the 15-fire scores were measured with it). RRFS is fetched
  **only** in two cases, and then fills HRRR's place with a run warning (no extra request otherwise):
  - HRRR returned no forecast hours for the window;
  - the combined HRRR + GFS request failed with an error answer (4xx). It is then retried once with GFS alone (F11).

  No hindcast re-check is possible (no RRFS archive). Instead the ledger records the anchor of every run, and
  docs/validation.md gets a dated note with today's one-point comparison. If HRRR stops during the build, nothing else
  changes: the fallback is the plan.
- **D4 AIFS runs only on request, never by default.** A person starts an AIFS fire run in Forensic. Such a run is never
  the run a view opens by default (D16), and the live loop neither counts it as its newest run nor lets it push
  normal runs out of the bundle (section 3.5). **Background shadow runs are not built in this pass** (critique F15).
  The AIFS weather at a fire is recorded in the ledger each time the comparison is fetched: when someone opens the
  Analysis drawer or tab of a live fire, at most once per 6 hours per fire. So the AIFS weather record grows for the
  fires people look at, not for every live fire (F20). A loop fetch for every live fire is a later choice: it costs 4
  requests per fire per 6 hours.
- **D5 Disagreement thresholds** (backend constants, shown in the panel's caption): wind middle values 3 m/s (about
  7 mph) apart, humidity 10 percentage points, temperature 3 °C. Families: physics-based = GFS 31 + ECMWF 51 pooled;
  AI = AIFS 51. HRRR / RRFS are drawn as thin lines for their reach and are not in the day comparison. **A day's family
  values are taken only at 00, 06, 12 and 18 UTC** (F7). Those are the hours every model computes: GFS and ECMWF IFS
  every 3 hours, AIFS every 6. Comparing hours that one model only filled in would make the AI model look calmer at
  every peak between its steps. The chart still draws every hour.
- **D6 Outlook measure:** "dry and windy hours": an hour with humidity at or below **15 %** and wind at or above
  **15 mph** at the fire point. The constant is `15 × 0.44704 = 6.7056 m/s` (N6), echoed in the answer. Per day and
  model, the outlook gives the count of runs with at least one such hour, plus the day's highest middle-run FFWI. Each
  model is counted on its own hourly values: models are not compared in the outlook. The legend says that AIFS
  computes every 6 hours and can miss a short spell between its steps (F7). Never called "Red Flag" anything; the
  thresholds are printed under the strip.
- **D7 Caps:**
  - **Download caches:** 1,024 MB in all (`FIRE3D_CACHE_MAX_MB`). The cap covers `data/cache/http/`, `opera/`,
    `sentinel/` and `extras/sentinel2/` (F13). It never trims `firms/` (the yearly FIRMS archives), `floods/` (inputs of
    flood bundles) or `open_meteo_usage.json`.
  - **Ledger:** 1,024 MB (`FIRE3D_LEDGER_MAX_MB`), keeping `data/` near SPEC's 3 GB guidance with today's bundles.
    backend-ledger measures one fire run's bytes and reports how many days fill the cap with 3 and with 6 live fires.
    `ledger status` and the Scorecard's ledger line warn at 80 % (F16). The user can raise the cap. The orchestrator's
    summary gives the measured numbers and says so.
- **D8 Ledger index:** SQLite (`index.sqlite`) plus one `record.json` per record; payloads compact (section 4.6). The
  database uses WAL mode and a 5-second busy timeout, because the API's threads and command-line runs both write (F16).
- **D9 Scorecard reach:** Command and Forensic (AppMenu item, a link under the regional accuracy line). Not linked from
  Public; a `?page=scorecard` opened with `preset=public` hides shadow rows and cards (defensive).
- **D10 Data health** is a panel, not a page; the glossary and the scorecard are pages (`?page=`).
- **D11 Exact-view privacy:** the link includes the selected point only when it was picked by a map click, typed
  coordinates, an event or the fire itself; never "my location" and never a searched address (their point is left out
  and the toast says so). Saved places do not exist yet.
- **D12 Odds dots are exact or absent:** dots only for exact member counts (end of run from `burn_probability`, +24 /
  +48 h from the new count layers); no "about" dots.
- **D13 No `score` job kind** this pass (automatic scoring is a later slice); the contract leaves room additively.
- **D14 "Behind a choice or a switch" in the panels (F12).** BRIEF-7 says AIFS sits behind a choice or a switch
  labelled "In testing: not yet scored" in Command and Forensic. In this plan that means:
  - **Fire runs:** the Forensic ensemble select is the choice. An AIFS run is never opened by default (D16).
  - **"Do the weather models agree?"** compares physics-based models with the AI model, so the whole panel is the
    choice. It is a closed disclosure in Command and Forensic, and it starts closed on every load. Its button shows
    the title with the tag line "Includes ECMWF AIFS, in testing: not yet scored". Opening it is the choice. Its AI
    group's header also carries the tag.
  - **The model outlook:** the GFS 31 and ECMWF 51 rows show by default. The AIFS row sits behind a switch, "Show
    ECMWF AIFS (In testing: not yet scored)", off by default in Command and Forensic. The switch is not remembered
    between loads.

  The user may revisit this reading. The orchestrator names it in the final summary.
- **D15 Live forecasts and back-tests in the ledger (F5).** Every record has `mode: 'live' | 'historical'`:
  - **live** for a forecast made before the period it covers had happened. That is a run on a live bundle without a
    start time (the live loop's run, Command's and Forensic's normal live run), and any gauge forecast, NWM series or
    weather fetch recorded from a live bundle.
  - **historical** for a back-test: a run given a start time (a hindcast), or anything recorded from a past-event
    bundle.

  Back-tests are recorded too, because BRIEF-7 says every AIFS forecast goes in. But they are never counted in the
  Scorecard's live block. The Scorecard gives them one line apart: "Also saved: {n} back-tests made in the app on past
  moments. They are not counted above, because they were made after the outcome was known."
- **D16 The default run (F1).** A view opens, by default, the newest ready run whose ensemble is not a shadow model.
  A run a person picked (the run list, a shared link's `run=`) and the run a forecast job just made are kept. When
  only shadow runs exist, no run opens by default, and the run list still offers them with the tag. RRFS-anchored runs
  are not excluded, because they are the live loop's own runs when HRRR is missing; they carry the tag. The rule is
  `defaultRunOf(forecasts)` in `web/src/models/status.ts` (web-foundations), used at the three places of section 1.3
  in `store.ts`. The live loop follows the same rule (section 3.5).
- **D17 Model-only words stay out of Public (F4).** Glossary terms about the AI model and the model comparison are
  listed in Command and Forensic only. Under `preset=public`, the glossary page, its search and the dotted terms skip
  them (section 6.5). A link copied in Public never carries `run=` (Public shows no model output, and a run id names
  its ensemble).

## 3. Backend design

### 3.1 The weather-model registry (`backend/fire3d/weather/registry.py`, backend-foundations)

A frozen dataclass `WeatherModel` has the fields of `WeatherModelInfo` (section 4.2) plus:
- `provider_model`: the Open-Meteo `models=` value;
- `needs_secret: str | None`: None for all rows;
- `allowed: bool` and `not_allowed_reason: str | None`: True and None for every shipped row (D1);
- `tested_note: str | None`: the model card's "Tested on" text when it differs from "Not yet tested with this fire
  model." (only `hrrr` has one).

Functions:
- `get(id)`, `models(allowed_only=True)`, `ensemble_ids(allowed_only=True)`;
- `anchor_order()` → `["hrrr", "rrfs_conus", "gfs_seamless"]`;
- `members(id)`, `provider_model(id)`, `token_of(provider_model)` (provider token back to id);
- `default_ensemble(mode)`: `gfs025` live, `perturbed` historical;
- `info(id, now_ms)` → `WeatherModelInfo` (fills the credit's `{year}`);
- `status_rank(status)` (shadow 0, shown 1, default 2), `lowest_status(ids)`;
- `is_shadow(id)`.

Nothing else in the backend names a model; `sources/weather.py`, `build/weather_bundle.py`, `spread/ensemble.py`,
`cli.py` and `spread/validate.py` read the registry. `contracts.EnsembleKind` stays a `Literal` (pydantic needs it);
`test_weather_registry.py` asserts `set(get_args(EnsembleKind)) == set(ensemble_ids()) | {"perturbed", "none"}` and the
same for the TypeScript literal. **Not-allowed guard (D1):** a test adds a fake row with `allowed=False` in memory and
checks the following:
- it is never requested (fake transport);
- it is not selectable (`POST …/forecast` 422);
- it is left out of `models()`, `/api/weather-models`, the model cards and `promotions.jsonl`.

| id | label | short | issuer | family | role | members | grid km | step h | reach h | provider model | status | allowed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `hrrr` | NOAA HRRR (3 km) | HRRR | NOAA / NWS (NCEP) | physics | anchor | 1 | 3 | 1 | 48 | `gfs_hrrr` | default | yes |
| `rrfs_conus` | NOAA RRFS (3 km) | RRFS | NOAA / NWS (NCEP) | physics | anchor | 1 | 3 | 1 | 84 | `ncep_rrfs_conus` | shadow | yes |
| `gfs_seamless` | NOAA GFS (13 km) | GFS | NOAA / NWS (NCEP) | physics | fill | 1 | 13 | 1 | 384 | `gfs_seamless` | default | yes |
| `gfs025` | GFS 31 | GFS | NOAA / NWS (NCEP) | physics | ensemble | 31 | 25 | 3 | 240 | `gfs025` | default | yes |
| `ecmwf_ifs025` | ECMWF 51 | ECMWF | ECMWF | physics | ensemble | 51 | 25 | 3 | 360 | `ecmwf_ifs025` | shown | yes |
| `ecmwf_aifs025` | ECMWF AIFS 51 (AI) | AIFS | ECMWF | ai | ensemble | 51 | 25 | 6 | 360 | `ecmwf_aifs025` | shadow | yes |

(The first plan had a seventh, not-allowed `weathernext3` row. It is gone: critique F2, D1.)

Long labels, notes, credits and terms are in section 6.1 (verbatim). `terms_checked` is the date the role read the
terms page; backend-ai-weather re-reads ECMWF's open-data licence page once and records the date. The ECMWF credit's
year is not fixed in the code (N4). The template holds `{year}`. A run's `ForecastDriver.credit` fills in the UTC year
of the run's issue time, and `/api/weather-models` the UTC year of `served_ms`. If ECMWF's page gives a wording
without a year, the registry follows the page.

### 3.2 The anchor fallback (`sources/weather.py`, backend-foundations)

`OpenMeteoSource.deterministic` asks `models=gfs_hrrr,gfs_seamless` exactly as today. Then:
- **HRRR empty.** If the answer has **no HRRR value at or after the first forecast hour** (`forecast_from_ms`) while
  the window reaches the future, it makes one more request for `ncep_rrfs_conus` over the forecast part only. It places
  RRFS values into the anchor slot for the hours HRRR lacks: RRFS first, then GFS for hours past RRFS's 84 h, blended
  over `BLEND_H` as today.
- **Error answer (F11).** If a date chunk of the combined request fails with an HTTP 4xx answer (an error body naming
  an unknown model, say), it does two things:
  1. it retries that chunk **once** with `models=gfs_seamless` alone, so the past hours keep GFS. This applies to both
     segments (`historical-forecast` and `forecast`);
  2. for the `forecast` segment, it then treats HRRR as empty and adds RRFS as above.

  A 429 or a quota refusal stays a refusal (`WeatherQuotaExceeded`, CONTRACT 14.12.2) and is never retried. 5xx and
  network errors keep today's behaviour (warning, chunk skipped, stale-if-error cache).

Results:
- `source` names what was used, e.g. `open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless`;
- the returned dict gains `anchor: "hrrr" | "rrfs_conus" | "gfs_seamless"`, the anchor of the first forecast hour.
  It is **never None** (F3): `gfs_seamless` when neither 3 km model had hours. The dict keeps the `hrrr` mask key (now
  "the anchor had data this hour"), so `sim/weather.npz` and `bias_corrected_members` keep working;
- `sim/weather.npz` gains an `anchor` string entry (older files without it are read as `"hrrr"`);
- warnings (verbatim, section 6.1): `ANCHOR_RRFS_USED`, `ANCHOR_GFS_ONLY`; the existing "HRRR missing for {n} h; filled
  with GFS" stays for past windows;
- `ForecastWeather.anchor` / `anchor_label` record it per run, and **`ForecastSummary.anchor`** in
  `manifest.forecasts` too (F3). `_summary_entry` writes it when the run is marked ready (a `running` entry has none).
  The run lists can then tag an RRFS-anchored run without loading its `forecast.json`. `weather.json`'s `source`
  already records it;
- historical windows never use RRFS (no archive): unchanged. A historical run's anchor is `hrrr`, or `gfs_seamless`
  when the archive had no HRRR hours.

### 3.3 Secrets table and cache cap (backend-foundations)

- `config.Secret(env, hosts, carrier, header=None)` with `carrier` `"url"` (FIRMS, inside the address) or `"header"`;
  `config.SECRETS = {"FIRMS_MAP_KEY": Secret("FIRMS_MAP_KEY", ("firms.modaps.eosdis.nasa.gov",), "url"),
  "EARTHDATA_TOKEN": Secret("EARTHDATA_TOKEN", ("archive.podaac.earthdata.nasa.gov",), "header", "authorization")}`.
  The module attributes `FIRMS_MAP_KEY`, `EARTHDATA_TOKEN` and `EARTHDATA_AUTH_HOSTS` stay (tests monkeypatch them);
  `secret_value(name)` reads the module attribute at call time. `mask_secrets` loops over `SECRETS` (plus today's
  patterns). `http.check_auth_headers` treats `authorization`, `x-api-key`, `x-goog-api-key` and `api-key` as
  secret-carrying; a carried value equal to a configured secret may go only to that secret's hosts; any other
  secret-carrying header may go only to hosts of header secrets; otherwise `ValueError` before any request. Tests add a
  fake third row in memory only. CLAUDE.md is unchanged (no new secret).
- **The cap.** `config.HTTP_CACHE_MAX_BYTES` (`FIRE3D_CACHE_MAX_MB`, default 1024) and
  `config.CACHE_TRIM_DIRS = ("http", "opera", "sentinel", "extras/sentinel2")`, relative to `CACHE_DIR` (F13).
- **`http.trim_cache(max_bytes=None, keep_newer_s=600) -> tuple[int, int]`** (files removed, bytes freed). The cap
  applies to the total size of the trimmed folders:
  - files are removed oldest modification time first, until the total is 90 % of the cap;
  - in `http/`, the `.bin` and `.json` of an entry go together; in the other folders each file is one entry;
  - entries younger than 10 minutes are kept;
  - `firms/`, `floods/` and `open_meteo_usage.json` are never touched.
- **When it runs.** After an HTTP cache write, at most once every 10 minutes (time-gated, in a `try`), and by
  `uv run python -m fire3d.cli cache trim`. It logs counts only.
- **`cli cache status`** reports files and bytes for **every** subfolder of `data/cache` (trimmed or not), the cap, and
  the trimmed folders' total.
- **Known trade-off (F13).** Reading a cached file does not refresh its modification time, because the cache's time
  limit uses `st_mtime` (`http.py` 364). So "oldest first" is "oldest written first". A source that has been down
  longest can lose its last good copy first, and then the stale-if-error fallback for it is gone. This is acceptable
  for a 1 GB cap: those copies are the oldest data. SPEC §5.5 and the cache-trim docstring say it plainly. A separate
  last-read file is not built.

### 3.4 AIFS, comparison and outlook (backend-ai-weather)

- **AIFS as a third choice** works through `OpenMeteoSource.ensemble` once the registry row exists (M2 of
  backend-foundations). backend-ai-weather proves it end to end with the recorded sample, checks the 240-second budget
  with 51 members on `fixture-live` (timed, reported), adds the run warning `AIFS_NOTE` and checks the credit against
  ECMWF's licence page (one polite read). The fire forecast anchors AIFS members to HRRR for the first hours as it does
  for GFS and ECMWF; the panel shows raw values.
- **AIFS and the hours before the start (F18).** A fire run asks for 72 hours before its start. If AIFS has no values
  for those hours, `fill_gaps` holds each member's first value through them. The run is still anchored to HRRR there,
  but nobody has checked this. backend-ai-weather adds two things:
  - a test: an AIFS answer with no past hours (the recorded sample) gives a finished run, anchored past hours, and the
    run warning `ENSEMBLE_PAST_HELD` (section 6.1);
  - if its one live request is spent (section 7.3), it adds `past_days=3` to it and reports whether AIFS has past hours.
- **One fetch per live fire, 6 hours** (`weather/compare.py`). At the fire point (the bundle's AOI centre, the
  manifest's `center`), it asks for the anchor (HRRR) for 4 days and the three ensembles for 10 days. That is **4
  requests, plus a fifth (RRFS) only when HRRR has no forecast hours** (N5). They count against
  `OPEN_METEO_DAILY_SOFT_CAP` with `request_cost`, and are cached in memory per incident for 6 hours and in
  `fire3d.http`'s cache (`ttl` 6 h). A refused request gives `state "unavailable"` with the existing quota sentence;
  one model failing leaves the others (`CompareModel.state`). The fetch runs when the web asks for the comparison or
  the outlook, which happens when someone opens the Analysis drawer or tab of a live fire (D4, F20).
- `GET /api/incidents/{id}/model-compare` → p10 / p50 / p90 per model per variable (wind speed, humidity, temperature,
  precipitation) hourly for 240 h, and per local day the family middles and the variables that disagree (D5). **Day
  values are sampled at 00, 06, 12 and 18 UTC only** (F7): for each family and day, `wind_p50_max_ms` is the largest
  hourly p50 among those hours of the local day, and likewise the others. `complete` means both families have values
  at every one of those hours in the day. The answer echoes the hours in `thresholds.sample_hours_utc`. A test feeds
  the same synthetic daily cycle sampled every 3 hours (physics) and every 6 hours, filled in to hourly (AI), and
  asserts that no day says "disagree".
- `GET /api/incidents/{id}/fire-weather-outlook` → per local day (10 days, the fire's time zone) and per ensemble model:
  members, members with a dry-and-windy hour (D6), the highest middle-run FFWI (`spread.moisture.ffwi` per member, then
  the hourly median), the highest 90th-percentile wind and the lowest 10th-percentile humidity.
- Historical bundles answer `state "live_only"` (200). Fixture bundles (`fixture-*`) answer from
  `weather/synthetic.py`: the bundle's own `weather.json` series plus deterministic spreads per model, `source
  "fixture:synthetic"`, no request.
- **Example answers for web tests (N12).** backend-ai-weather writes them into `web/src/api/__fixtures__/models/`, as
  the flood roles did in `__fixtures__/floods/`:
  - `weather-models.json`: `GET /api/weather-models` at a fixed `served_ms` of 1796860800000 (2026-12-10 00:00 UTC),
    so the credit's year is 2026;
  - `model-compare-fixture-live.json` and `fire-weather-outlook-fixture-live.json`;
  - `model-compare-live-only.json`;
  - `model-compare-one-unavailable.json`.

  `backend/tests/test_model_fixtures.py` checks each file against the pydantic contract. It also checks that
  `weather-models.json` equals what the route serves from the registry. So a registry change fails that test until the
  example is remade, and web-model-compare's web test then holds the web model table to the example (section 7.7).
- **Count layers (M4, cut line):** `run_forecast` writes `burned_count_24h` and `burned_count_48h` (uint8, members whose
  arrival is ≤ start + 24 h / 48 h; only when the horizon is longer than that) as optional `ForecastLayers` fields;
  `make_fixture.py` adds them to `fixture-live`'s `fx-001`.

### 3.5 The forecast ledger (backend-ledger)

- **Package** `backend/fire3d/ledger/`: `store.py` (index, write, read, list, remove, thin), `compact.py` (payload
  codecs), `hooks.py` (the guarded entry points), `promotions.py`, `cards.py` (fixed model-card text, section 6.4),
  `scorecard.py` (roll-up of counts + `regional_accuracy.json`).
- **Config at call time (F6).** The ledger reads `config.LEDGER_DIR`, `config.LEDGER_ENABLED` and
  `config.LEDGER_MAX_BYTES` each time it is called, never at import, so a test's monkeypatch takes effect.
- **Hooks (one guarded call each; a ledger failure is logged and never fails the caller):**
  - `spread/ensemble.py` `run_forecast`, right after the run is marked ready (line ~1176): `hooks.record_fire_run(bdir,
    run_id, setup, mode)`. `mode` is `"live"` when the bundle is live and the call had no `start_ms`, else
    `"historical"` (D15). This covers the live build, the API, the live loop and the command line. Validation scripts
    pass `ledger=False`.
  - `api/live.py` `prune_live_forecasts`, before a run directory is deleted: `hooks.ensure_fire_run(bdir, run_id)`
    (records runs made before the ledger existed or whose hook failed; mode from the run's summary as above, with a
    run of unknown start counted as `"live"` on a live bundle).
  - `floods/live.py` `append_bundle` after `gauges.json` is written: `hooks.record_gauge_forecasts(flood_id, new_g)`
    (one record per gauge per new NWS issue time, `kind "official"`, issuer = the River Forecast Center as NWS names
    it, link = the gauge's NWS page); `floods/build.py` after a successful build: the same for the built `gauges.json`
    and `hooks.record_nwm_series(flood_id, bdir)` for each `nwm_series_*` file; `refresh_job_fn` after a rebuild: the
    NWM series again (deduplicated by reference time).
  - `weather/compare.py` after a successful fetch: `hooks.record_weather_at_fire(incident_id, fetch)` (one record per
    model per model run, `hazard "weather"`, `product "weather_at_fire"`).
- **Removal by provider:** `uv run python -m fire3d.cli ledger remove --provider <id>` marks records `removed`, deletes
  their payloads and appends a line to `removed.jsonl`; `GET /api/ledger` hides removed records.
- **Cap and thinning:** `ledger thin` (also after each write, time-gated hourly): fire-run payloads older than 30 days
  kept at one per 6 hours per fire, older than 365 days one per day; when over `LEDGER_MAX_BYTES`, payloads are dropped
  oldest first (record kept, `status "thinned"`). Small records are never deleted.
- **Shadow first:**
  - A record carries the registry status of its models at the time. `model_status` is **the lowest** status among
    the record's models (D2; for example, an AIFS driver with the HRRR anchor gives `shadow`).
  - `promotions.jsonl` gets one line per **allowed** model when its registry status first appears or changes. The
    reason is "Added in brief 7" for AIFS and RRFS.
  - Promotion beyond shadow needs, written down now: at least 30 scored forecasts on at least 5 fires, at least as good
    as the default on the same cases, and the user's approval (model-card text).
- **The live loop and shadow runs (F1, D16)** (`api/live.py`):
  - `_newest_forecast` and so `needs_forecast`'s 3-hour rule count only runs whose ensemble is not a shadow model
    (`registry.is_shadow`).
  - `prune_live_forecasts` keeps the newest `KEEP_LIVE_FORECASTS` (4) non-shadow ready runs **and, apart from them**,
    the newest `KEEP_SHADOW_FORECASTS` (2) shadow ready runs. All other rules are unchanged (age, failed runs, grace
    time, the record before deletion).
  - Tests: an AIFS run newer than the newest GFS run does not stop a due regular run. Four AIFS runs do not push GFS
    runs out. A fifth AIFS run is pruned.
- **CLI:** `ledger backfill` (records ready runs, built gauge forecasts and NWM series already on disk), `ledger status`
  (counts by mode and bytes, the cap, a warning line at 80 %, `--reindex`), `ledger thin`, `ledger remove --provider
  <id>`.
- **Size measurement (F16).** At M1, backend-ledger records `fixture-live`'s `fx-001` and writes down its bytes in its
  report and contract7 note. For a real-sized run it scales that by the real grid size of the last built live fire,
  if there is one, or says that it could not. It then reports the days to fill the cap with 3 and with 6 live fires,
  at the live loop's rate of at most one run per 3 hours per fire, after thinning.
- **Web client (F8a).** backend-ledger also writes `web/src/api/ledger.ts` (`getScorecard`, `getLedger`,
  `getLedgerRecord`, built on `api/client.ts` `fetchJson` like `api/floods.ts`) and example answers in
  `web/src/api/__fixtures__/ledger/`: `scorecard-empty.json`, `scorecard-backfilled.json`, `ledger-list.json` and
  `ledger-record-fire.json`. `backend/tests/test_ledger_fixtures.py` checks them against the contract (N12). Then
  web-data-health and web-scorecard both use the client.
- **Tests never touch the real ledger (F6).** backend-ledger owns `backend/tests/conftest.py` for two additive changes:
  - an autouse fixture that points `config.LEDGER_DIR` at a fresh temporary folder for every test. A test that wants
    the ledger off sets `LEDGER_ENABLED` itself;
  - `tmp_data_dir` also patches `LEDGER_DIR` to `<tmp data>/ledger`.

  `test_ledger_isolation.py` runs `run_forecast` on a copy of `fixture-live` with the default fixtures. It asserts
  that a ledger record appears in the temporary folder, and that the repository's `data/ledger/` gains no file (its
  listing and modification times are the same before and after).
- **Background shadow runs are not built** (critique F15): no `FIRE3D_SHADOW_RUNS`, no `shadow` parameter, no edit
  of `build/pipeline.py`. `LedgerRecord.shown` stays in the contract and is `true` for every record in this pass.

## 4. Data contract (exact)

Written in full by backend-foundations at M1 (Python in a new "Brief 7" section at the end of `contracts.py`, TypeScript
in the new `web/src/api/modelTypes.ts` re-exported by `types.ts`, prose in a new `SPEC.md` section 5.5 and route rows in
§6). Later backend roles change it only additively, with a `contract7` note. Rules as CONTRACT §16.0: snake_case on both
sides, epoch ms UTC, a TS `x?: T` is `x: T | None = Optional_()` in Python, a TS `T | null` is required-nullable.

### 4.1 Changes to existing fire types (`contracts.py` and `types.ts`)

```python
EnsembleKind = Literal["gfs025", "ecmwf_ifs025", "ecmwf_aifs025", "perturbed", "none"]
EnsembleRequest = Literal["auto", "gfs025", "ecmwf_ifs025", "ecmwf_aifs025", "perturbed", "none"]
WeatherModelFamily = Literal["physics", "ai"]
WeatherModelRole = Literal["anchor", "fill", "ensemble"]
ModelStatus = Literal["shadow", "shown", "default"]

class ForecastDriver(ContractModel):            # one weather model behind a run (brief 7)
    id: str                                     # registry id: "gfs025" | "ecmwf_ifs025" | "ecmwf_aifs025"
    label: str                                  # "ECMWF AIFS 51 (AI)"
    family: WeatherModelFamily
    issuer: str                                 # "ECMWF"
    members: int
    grid_km: float
    step_h: int
    status: ModelStatus                         # registry status when the run was made
    credit: str
    credit_url: str
    init_ms: int | None                         # model run time when the provider states it (Open-Meteo: null)

class ForecastWeather(ContractModel):
    source: str
    ensemble: EnsembleKind
    members: int
    drivers: list[ForecastDriver] | None = Optional_()   # brief 7; absent in older runs and for perturbed / none
    anchor: str | None = Optional_()                     # brief 7: "hrrr" | "rrfs_conus" | "gfs_seamless"; written
                                                         # by every brief-7 run (never None); absent = made before brief 7
    anchor_label: str | None = Optional_()               # "NOAA HRRR (3 km)"

class ForecastLayers(ContractModel):            # the five existing layers stay required
    ...
    burned_count_24h: LayerInfo | None = Optional_()     # brief 7: uint8 count of members burned by start + 24 h
    burned_count_48h: LayerInfo | None = Optional_()     # brief 7: same by start + 48 h

class ForecastSummary(ContractModel):           # one entry of manifest.forecasts (critique F3)
    ...                                         # the eight existing fields are unchanged
    anchor: str | None = Optional_()            # brief 7: as ForecastWeather.anchor; set when the run is ready
```

```ts
export type EnsembleKind = 'gfs025' | 'ecmwf_ifs025' | 'ecmwf_aifs025' | 'perturbed' | 'none'
// ForecastManifest.weather gains: drivers?: ForecastDriver[]; anchor?: string | null; anchor_label?: string | null
// ForecastManifest.layers gains: burned_count_24h?: LayerInfo; burned_count_48h?: LayerInfo
// ForecastSummary gains: anchor?: string | null
```

`test_model_contracts.py` checks these three changed fire types too (F3). It checks the inline `weather` of
`ForecastManifest`, `ForecastLayers` and `ForecastSummary` in `types.ts` against `contracts.py`, field by field, with
optionality. Until now no parity test read `types.ts` for the fire types.

### 4.2 Weather models, comparison, outlook (`modelTypes.ts` and `contracts.py`)

```ts
export type WeatherModelFamily = 'physics' | 'ai'
export type WeatherModelRole = 'anchor' | 'fill' | 'ensemble'
export type ModelStatus = 'shadow' | 'shown' | 'default'

export interface ForecastDriver {
  id: string; label: string; family: WeatherModelFamily; issuer: string; members: number; grid_km: number
  step_h: number; status: ModelStatus; credit: string; credit_url: string; init_ms: number | null
}

/** GET /api/weather-models (one row per allowed registry model; a not-allowed model is never served: D1). */
export interface WeatherModelInfo {
  id: string
  label: string          // "ECMWF AIFS 51 (AI)"
  short_label: string    // "AIFS"
  long_label: string     // "ECMWF AIFS ensemble, 51 runs (AI model)"
  issuer: string
  family: WeatherModelFamily
  role: WeatherModelRole
  members: number
  grid_km: number
  step_h: number         // the model's own time step; the provider may fill the hours between
  reach_h: number
  provider: string       // "open-meteo"
  credit: string
  credit_url: string
  terms_url: string
  terms_checked: string  // "2026-12-10"
  status: ModelStatus
  selectable: boolean    // may be chosen as a fire-forecast ensemble (role 'ensemble')
  note: string | null
  has_gusts: boolean
  history_days: number | null   // what the provider keeps (ensembles about 90); null = an archive exists
}
export interface WeatherModelsResponse {
  models: WeatherModelInfo[]
  anchor_order: string[]  // ["hrrr", "rrfs_conus", "gfs_seamless"]
  served_ms: number
}

export interface CompareBand { p10: (number | null)[]; p50: (number | null)[]; p90: (number | null)[] }
export type CompareModelState = 'ok' | 'unavailable'
export interface CompareModel {
  id: string; label: string; family: WeatherModelFamily; role: WeatherModelRole; status: ModelStatus
  members: number; grid_km: number; step_h: number
  state: CompareModelState
  reason: string | null          // a section 6.1 sentence when unavailable
  fetched_ms: number | null
  wind_ms: CompareBand | null    // each array has t_ms.length values; null outside the model's reach
  rh_pct: CompareBand | null
  temp_c: CompareBand | null
  precip_mm: CompareBand | null
}
export type CompareVariable = 'wind' | 'rh' | 'temp'
export interface CompareFamilyDay {
  family: WeatherModelFamily
  models: string[]               // registry ids pooled in this family that day
  wind_p50_max_ms: number | null
  rh_p50_min_pct: number | null
  temp_p50_max_c: number | null
}
export interface CompareDay {
  date: string                   // "2026-12-11", local date in the fire's time zone
  start_ms: number
  end_ms: number
  families: CompareFamilyDay[]
  disagree: CompareVariable[]    // [] when middles are within the thresholds or a family is missing
  complete: boolean              // both families have data for every hour of the day
}
export interface CompareThresholds {
  wind_ms: number; rh_pct: number; temp_c: number   // 3.0, 10.0, 3.0
  sample_hours_utc: number[]                        // [0, 6, 12, 18]: the hours days are compared at (D5, F7)
}
export type CompareState = 'ok' | 'live_only' | 'unavailable'
export interface ModelCompareResponse {
  incident_id: string
  state: CompareState
  reason: string | null
  lat: number
  lon: number
  time_zone: string
  t_ms: number[]                 // hourly, from the current whole hour to +240 h
  models: CompareModel[]
  days: CompareDay[]
  thresholds: CompareThresholds
  source: string                 // "open-meteo" | "fixture:synthetic"
  fetched_ms: number | null
  expires_ms: number | null
}

export interface OutlookThresholds { rh_max_pct: number; wind_min_ms: number }   // 15.0, 6.7056 (15 mph exactly: N6)
export interface OutlookModelDay {
  model_id: string
  members: number
  members_dry_windy: number | null   // runs with >= 1 dry-and-windy hour that day; null = no data that day
  ffwi_p50_max: number | null
  wind_p90_max_ms: number | null
  rh_p10_min_pct: number | null
}
export interface OutlookDay { date: string; start_ms: number; end_ms: number; models: OutlookModelDay[] }
export interface OutlookModel { id: string; label: string; family: WeatherModelFamily; status: ModelStatus; members: number }
export interface FireWeatherOutlookResponse {
  incident_id: string
  state: CompareState
  reason: string | null
  time_zone: string
  thresholds: OutlookThresholds
  models: OutlookModel[]
  days: OutlookDay[]             // 10 local days starting today
  source: string
  fetched_ms: number | null
}
```

### 4.3 Ledger and scorecard (`modelTypes.ts` and `contracts.py`)

```ts
export type LedgerHazard = 'fire' | 'flood' | 'weather'
export type LedgerProduct = 'spread_ensemble' | 'gauge_forecast' | 'nwm_series' | 'weather_at_fire'
export type LedgerKind = 'model' | 'official'
export type LedgerRecordStatus = 'recorded' | 'thinned' | 'removed'
export type LedgerMode = 'live' | 'historical'   // D15: made before the period happened, or a back-test made afterwards
export interface LedgerFile { name: string; bytes: number; sha256: string }
export interface LedgerRecord {
  id: string                 // "fire/<incident>/<run_id>", "flood/<flood>/<NWSLI>/<issued_ms>", "nwm/<flood>/<reach>/<range>/<ref_ms>", "weather/<incident>/<model>/<init_or_fetch_ms>"
  hazard: LedgerHazard
  product: LedgerProduct
  kind: LedgerKind
  mode: LedgerMode
  where_id: string           // incident or flood id
  where_name: string | null
  region: string | null      // accuracy region id for fires (regional_accuracy assignment), else null
  issuer: string             // "Disaster Mapping (pyretechnics 2026.8.10)" | "NWS West Gulf River Forecast Center" | ...
  source: string             // verbatim source string of the forecast
  models: string[]           // registry ids (drivers and anchor); [] for official products
  providers: string[]        // "open-meteo", "nws", "noaa-nwm": what removal by provider matches
  model_status: ModelStatus | null   // the lowest status among `models` (D2); null for official products
  shown: boolean             // true for every record in this pass (background shadow runs, the false case, are not built)
  issued_ms: number
  start_ms: number | null
  end_ms: number | null
  recorded_ms: number
  app_version: string
  app_commit: string | null
  settings_hash: string | null
  link: string | null        // official products: the issuer's page
  files: LedgerFile[]
  status: LedgerRecordStatus
  metrics_version: number    // 1
}
export interface LedgerListResponse { records: LedgerRecord[]; total: number; next_cursor: string | null; served_ms: number }

export type ScoreState = 'not_yet_tested' | 'too_few' | 'truth_not_in' | 'scored'
export interface ScorecardBacktestRow {
  region_id: string; region_name: string; status: AccuracyStatus; in_sample: boolean | null
  n_fires: number; n_leads: number | null; growth_sorensen: number | null; growth_ratio_median: number | null
}
export interface ScorecardBacktest {
  model: string; metric: string; leads_h: number[]; weather: string
  min_fires: number; min_leads: number; generated_ms: number
  regions: ScorecardBacktestRow[]
}
export interface ScorecardCount {
  hazard: LedgerHazard; product: LedgerProduct; kind: LedgerKind
  model_id: string | null; label: string; issuer: string; model_status: ModelStatus | null
  forecasts: number; events: number; scored: number
  first_ms: number | null; last_ms: number | null
  state: ScoreState
}
export interface PromotionEntry {
  at_ms: number; model_id: string; from_status: ModelStatus | null; to_status: ModelStatus; app_version: string; reason: string
}
export type ModelCardKind = 'fire_model' | 'weather_model'
export interface ModelCard {
  id: string; title: string; kind: ModelCardKind; maker: string; status: ModelStatus
  what: string; inputs: string[]; tested_on: string; known_limits: string[]
  licence: string; credit: string; terms_url: string; last_tested: string | null
  history: PromotionEntry[]
}
export interface LedgerTotals { records: number; bytes: number; cap_bytes: number; oldest_ms: number | null; newest_ms: number | null; warn: boolean }
export interface Scorecard {
  generated_ms: number
  metrics_version: number
  enabled: boolean           // FIRE3D_LEDGER
  min_events: number         // 2
  min_forecasts: number      // 16
  backtest: ScorecardBacktest
  live: ScorecardCount[]     // model output, mode "live" records only (D15)
  official: ScorecardCount[] // official products, mode "live" only; a separate block, never averaged with model output
  historical_runs: number    // records of mode "historical" (back-tests made in the app), counted apart (D15)
  models: ModelCard[]        // allowed models only (D1)
  ledger: LedgerTotals
}
```

`LedgerTotals.warn` is true when `bytes` is at 80 % of `cap_bytes` or more (D7).

`AccuracyStatus` is the existing brief-3 literal. Python mirrors use the same class and field names (`Scorecard`,
`ScorecardCount`, … `LedgerRecord`), `Literal` aliases of the same names, and `dict` nowhere a model exists.

### 4.4 Routes (SPEC §6)

| Method | Path | Answer | Notes (role) |
|---|---|---|---|
| GET | `/api/weather-models` | `WeatherModelsResponse` | from the registry, allowed rows only; `Cache-Control: public, max-age=3600` (BAI) |
| GET | `/api/incidents/{id}/model-compare` | `ModelCompareResponse` | 404 as `/api/incidents/{id}` for an unknown id or no bundle; historical: 200 `state "live_only"`; cached 6 h per incident; 4 Open-Meteo requests per live fire per 6 h, plus RRFS only when HRRR has no forecast hours; `no-cache` (BAI) |
| GET | `/api/incidents/{id}/fire-weather-outlook` | `FireWeatherOutlookResponse` | the same fetch; same rules (BAI) |
| GET | `/api/scorecard` | `Scorecard` | `no-cache`; works with an empty or missing ledger (BL) |
| GET | `/api/ledger` | `LedgerListResponse` | query `hazard`, `where`, `product`, `model`, `kind`, `mode` (each optional, exact match), `limit` 1-200 (default 50), `cursor` (opaque); newest `issued_ms` first; removed records hidden; 422 on a bad value (BL) |
| GET | `/api/ledger/{record_id:path}` | `LedgerRecord` | 404 for an unknown or removed id (BL) |
| POST | `/api/incidents/{id}/forecast` | unchanged | `ensemble` accepts `"ecmwf_aifs025"`; `"weathernext"` and `"weathernext3"` stay 422 (BF) |

`api/weather_models.py` and `api/ledger.py` exist from backend-foundations M1 as empty routers (`router = APIRouter()`)
mounted in `api/app.py` after the flood router; later roles add routes to them and never edit `app.py`.

### 4.5 Config and flags (backend-foundations writes all of them at M1)

| Name | Env | Default | Meaning |
|---|---|---|---|
| `SECRETS` | — | two rows | section 3.3 |
| `HTTP_CACHE_MAX_BYTES` | `FIRE3D_CACHE_MAX_MB` | 1024 MB | cache cap, over all of `CACHE_TRIM_DIRS` |
| `CACHE_TRIM_DIRS` | — | `("http", "opera", "sentinel", "extras/sentinel2")` | folders under `CACHE_DIR` the cap trims (F13) |
| `LEDGER_DIR` | — | `DATA_DIR / "ledger"` | follows `FIRE3D_DATA_DIR`; read by the ledger at call time; patched by `tmp_data_dir` and an autouse test fixture (F6) |
| `LEDGER_ENABLED` | `FIRE3D_LEDGER` | "1" | hooks write; `GET /api/scorecard` reports `enabled` |
| `LEDGER_MAX_BYTES` | `FIRE3D_LEDGER_MAX_MB` | 1024 MB | ledger cap; warning at 80 % |
| `MODEL_COMPARE_TTL_S` | — | 21600 | comparison cache |

(`SHADOW_RUNS` / `FIRE3D_SHADOW_RUNS` of the first plan is dropped with the background shadow runs: F15.)

### 4.6 Ledger storage layout (`data/ledger/`, inside the gitignored `data/`)

```
data/ledger/
  index.sqlite                     table records(id TEXT PRIMARY KEY, hazard, product, kind, mode, where_id, region,
                                   issuer, models TEXT /* JSON */, providers TEXT, model_status, shown INT,
                                   issued_ms INT, start_ms INT, recorded_ms INT, status, bytes INT, path TEXT);
                                   indexes on (hazard, where_id, issued_ms), (product, issued_ms) and (mode, hazard);
                                   journal_mode=WAL, busy timeout 5 s (D8)
  records/<hazard>/<yyyy>/<mm>/<safe id>/
      record.json                  the LedgerRecord (the index can be rebuilt from these: `ledger status --reindex`)
      forecast.json                fire runs: the run's forecast.json verbatim
      burn_count.u8.npz            fire runs: round(burn_probability x members), uint8, numpy savez_compressed
      arrival_p10.u16.npz, arrival_p50.u16.npz, arrival_p90.u16.npz
                                   tenths of an hour after start_ms; 0 = at or before the start; 65535 = never
      flame_length_p50.f16.npz     float16
      burned_count_24h.u8.npz, burned_count_48h.u8.npz   when the run has them
      members.f16.npz              per member, start to end: wind m/s, wind from deg, temp C, RH % on the 4 x 4 grid
                                   (shape members x hours x 16), plus `labels` and `drivers`
      gauge.json                   gauge forecasts: the NWS forecast rows of that issue, verbatim, with issuer and link
      series.json                  NWM series: the file as kept in the bundle
      weather.json                 weather_at_fire: one model's p10/p50/p90 series at the point, as served
  promotions.jsonl                 {"at_ms", "model_id", "from_status", "to_status", "app_version", "reason"}
  removed.jsonl                    {"at_ms", "provider", "records", "bytes"}
```

`<safe id>` is the id with `/` replaced by `__` and every character outside `[A-Za-z0-9._-]` replaced by `-`. Writes are
atomic (temp + `os.replace`); `sha256` is over each payload file. No user location, search, address or browser detail
is ever written (privacy rule of `benchmark-validation.md` §6.3).

## 5. Web design

### 5.1 Hazard table, open event, map modules (web-foundations)

- `web/src/hazards/table.ts` (pure data, no store imports): `HazardDef { id: Hazard; label: string; switchTip: string;
  glyph: 'fire-dot' | 'water-drop'; eventParam: 'incident' | 'flood'; hazardParam: string | null; mapLabel: string;
  chromes: { public: MapChrome; command: MapChrome }; timeWord: 'fire' | 'place' }`, `HAZARDS: readonly HazardDef[]`
  (fire, flood, in switch order), `DEFAULT_HAZARD = 'fire'`, `hazardDef(id)`. The `Hazard` types in
  `state/workspace.ts` and `api/floodTypes.ts` stay `'fire' | 'flood'`.
- `web/src/hazards/openEvent.ts`: `type OpenEvent = { hazard: Hazard; id: string } | null`; `eventOf(ids: Partial<Record<Hazard,
  string | null>>): OpenEvent` (pure; a fire wins when both are set, as today), `openEvent()`, `useOpenEvent()`,
  `closeOthers(keep: Hazard)` (one rule for N hazards: opening one closes every other, through `floodNav.crossingHazard`
  so no history entry is written). `state/selectors.ts` `eventKindOf` and `openEventKind` become thin wrappers.
- `web/src/map/mapModules.ts`: `MAP_CLICK_ORDER: readonly ('flood' | 'fire')[] = ['flood', 'fire']` and
  `routeClick(handlers)`: the map controller asks each module in that order and stops at the first that handles it.
- Every hazard check reads the table or the open-event module instead of comparing to a literal:
  - `views.ts` `mapChromeOf(event: Hazard | null, …)` from `chromes`;
  - `HazardSwitch` from `HAZARDS`;
  - `App.tsx` labels from `mapLabel`;
  - `extras/client.ts` and `state/workspace.ts` from `hazardParam`.

  Behaviour, strings and tests stay the same.
- **The exact acceptance grep (F14).** Run from `web/`:

  ```
  grep -rnE "(===|!==)\s*'(fire|flood)'|'(fire|flood)'\s*(===|!==)|\?\s*'(fire|flood)'\s*:" src \
    --include=*.ts --include=*.tsx | grep -vE "\.test\.tsx?:|^src/hazards/"
  ```

  At 4093fc9 it prints 42 lines. After web-foundations M1, only these 9 may remain (match by content; line numbers
  can move):
  - **the 8 lines that are not hazard checks:**
    - `src/ui/AnalysisTab.tsx` 122: a job's colour tone `'fire'`;
    - `src/location/describe.ts` 236: a tone;
    - `src/location/describe.ts` 396, 403 and 534: `w.where`, the wind's place;
    - `src/lib/time.ts` 123: `whose`, the zone's owner;
    - `src/state/timeZone.ts` 60 and 65: the zone's source.
  - **one line in a file web-foundations does not own:** `src/scene/overlays/SceneOverlays.tsx` 187
    (`const what = floodId != null ? 'flood' : 'fire'`). web-odds-links owns that file and converts it to
    `useOpenEvent()` at its M1. After that the grep prints exactly the 8 lines above.

  `scene/terrain/Terrain.tsx` (a shader variant chosen by the loaded assets) does not match the grep and stays as it
  is.

### 5.1b The default run and model status on the web (web-foundations, M1; critique F1 and F8b)

- **`web/src/models/status.ts`** (pure, no fetch, no store imports). It is built from the contract and the run
  summaries:
  - `SHADOW_ENSEMBLES = ['ecmwf_aifs025']`, `SHADOW_ANCHORS = ['rrfs_conus']` (D2);
  - `isShadowEnsemble(kind: string)` and `isShadowAnchor(anchor: string | null | undefined)`;
  - `isShadowRun(summary: { ensemble: string; anchor?: string | null })`: a shadow ensemble or a shadow anchor;
  - `TAG_TEXT = 'In testing: not yet scored'`, `TAG_TIP` and `RRFS_RUN_TIP` (section 6.2's texts, moved here so every
    role uses one copy);
  - `defaultRunOf(forecasts)`: the newest ready summary whose ensemble is not a shadow ensemble, else `null` (D16).
    It takes a structural type, so it works before and after backend-foundations' M1 grows `EnsembleKind`.
- **`web/src/state/store.ts`**, one change: the default run uses `defaultRunOf(m.forecasts)` instead of "the first
  ready summary" at the three places of section 1.3 (lines 450, 590-592 and 933-937). The run kept by `keepRun`, a run
  picked by `selectForecast` and the run of `selectFinishedForecast` (a job's own result) are unchanged.
- **Tests:** `status.test.ts` covers the shadow ids, `isShadowRun` with an RRFS anchor, and `defaultRunOf` with an
  AIFS run newest, with only AIFS runs (null), and with no ready run. A store test loads a manifest whose newest
  ready run is AIFS and checks that the GFS run opens, while a job's AIFS result still opens.
- **Who uses it:**
  - web-odds-links: the tag on Command's readout "More" run line;
  - web-model-compare: the run lists, and its drift test against the registry example;
  - web-data-health: the receipt.

  web-model-compare may change the two id lists only if its drift test shows a difference. The function signatures
  are fixed.

### 5.2 The full-page mechanism `?page=` (web-foundations)

- `web/src/state/page.ts`: `type PageId = 'scorecard' | 'glossary'`; `PAGE_PARAMS = ['page', 'term', 'model']` (no
  `tab`: the Scorecard has no tabs, N9); `parsePageParams(search) → { page: PageId | null; params: { term?: string;
  model?: string } }`;
  `usePage` (zustand: `page`, `params`, `pushed`); `openPage(id, params?)` (pushState with `?page=` and its params,
  every other parameter kept); `closePage()` (history.back() when this page pushed the entry, else replaceState without
  the page parameters); popstate applies the entry. `HistoryEntryState` gains `page?: PageId | null`.
- `web/src/ui/page/PageHost.tsx`, mounted once in `App.tsx` above both workspaces: renders the active page from
  `ui/page/pages.ts` (`{ scorecard: lazy(() => import('../scorecard/ScorecardPage')), glossary: lazy(() =>
  import('../glossary/GlossaryPage')) }`) inside `PageFrame`.
- **The page renders through a portal on `document.body`** (`createPortal`), beside the app root and never inside it
  (F19). While a page is open, the app root (`div.mw`) gets `inert` and `aria-hidden="true"`, and the map stays
  mounted (camera, event and time kept).
  - Tooltips already render through their own portal on `document.body` (`TooltipLayer`), so they work on the page.
  - Toasts stay inside the root: they are still visible and still close themselves, but a toast's close button
    cannot be pressed while a page is open. That is accepted.
  - Tests: focus lands on the page's `h1`; Tab stays inside the page; Esc closes the page and returns focus to the
    control that opened it; a `Term` tooltip on the page shows.
- Unknown `?page=` values are ignored.
- `web/src/ui/page/PageFrame.tsx`: `PageFrame({ title, subtitle?, children })`: a fixed full-viewport layer with a sticky
  header (back button "Back to the map" or "Back to 3D" in Forensic, the title as `h1`, focused on open), a scrolling
  body (max-width 880 px, 16 px side gutter on phones), and the footer with the two fixed lines. Esc and the back
  button call `closePage()`. Styles `web/src/styles/page.css`.

### 5.3 AppMenu and slot files (web-foundations creates; later roles fill)

`web/src/ui/menu/AppMenu.tsx`: one `IconPill` (lucide `Info`, label "More: words, records, sources and links", tip
"Words explained, how forecasts did, data sources and freshness, and a link to this view") opening the existing
`Popover` with four items, each from its own file. `web/src/ui/menu/appMenuState.ts`: `useAppMenu` (zustand: `panel:
'data-health' | null`, `openPanel`, `closePanel`). Slot files are created by web-foundations as stubs that return
`null` and are then owned by the role named:

| Slot file (stub by WF) | Export and props | Filled by |
|---|---|---|
| `ui/menu/ShareItem.tsx` | `ShareItem({ onDone }: { onDone: () => void })` | web-odds-links |
| `ui/menu/GlossaryItem.tsx` | `GlossaryItem({ onDone })` | web-glossary-cards |
| `ui/menu/ScorecardItem.tsx` | `ScorecardItem({ onDone })` (renders nothing in Public) | web-scorecard |
| `ui/menu/DataHealthItem.tsx` | `DataHealthItem({ onDone })` | web-data-health |
| `ui/share/SharedViewBanner.tsx` | `SharedViewBanner({ where }: { where: 'map' \| 'forensic' })` | web-odds-links |
| `ui/share/ExactViewSync.tsx` | `ExactViewSync()` (renders nothing; applies a shared link's parameters once on start-up: F8d) | web-odds-links |
| `ui/health/DataHealthPanel.tsx` | `DataHealthPanel()` (reads `useAppMenu`) | web-data-health |
| `ui/scorecard/ScorecardPage.tsx` | default export `ScorecardPage()` | web-scorecard |
| `ui/glossary/GlossaryPage.tsx` | default export `GlossaryPage()` | web-glossary-cards |

Mount points (web-foundations): `AppMenu` in the top bar's right group of `OverviewChrome`, `PublicFireChrome`,
`CommandFireChrome`, `PublicFloodChrome`, `CommandFloodChrome`, Forensic `ui/Header.tsx` and
`ui/forensic-flood/FloodHeader.tsx` (and in the Forensic "open an event first" page); `SharedViewBanner where="map"` in
`App.tsx`'s `top-center` stack (first child); `SharedViewBanner where="forensic"` in `ForensicWorkspace.tsx`;
`DataHealthPanel`, `PageHost` and `ExactViewSync` once each in `App.tsx` (`ExactViewSync` next to `ExtrasSync`, above
both workspaces, so it runs in the map and in Forensic). An item that renders `null` leaves no gap.

### 5.4 Exact-view links (web-odds-links)

`web/src/share/exactView.ts`: `buildExactViewUrl(state) → string` and `parseExactView(search) → ExactView | null`,
`applyExactView(v)`. Parameters (all existing ones keep their meaning; the new ones are read once and then dropped from
the address bar, as `view` and `sel` are):

| Param | Written in a shared link | Meaning |
|---|---|---|
| `ws`, `preset`, `persp`, `basemap`, `units`, `hazard`, `incident`, `flood`, `mode` | as today | |
| `view=lon,lat,zoom,bearing,pitch` | always | the shared geographic view (Forensic: the view its camera hands back, `handoff.ts`) |
| `t=<ms>` | always for a fire (even when it equals the default) | timeline time, minute-rounded |
| `sel=lat,lon` | only for a point from a map click, coordinates, an event or the fire (D11) | selected point |
| **`lyr=`** | when layers differ from the view's defaults | comma list of `key` (on) and `-key` (off): `MapLayerKey` for fires, `FloodLayerKey` for floods; unknown keys ignored |
| **`run=<run_id>`** | fire with a selected run, **Command and Forensic only (never Public: D17)** | selects that run once the bundle is ready (an explicit pick, so D16 keeps it); a run no longer kept → banner line `RUN_GONE` and the default run (D16) |
| **`fstep=<cursor ms>`** | flood with a chosen time step | the flood timeline cursor (`state/flood.ts` 217 is in ms), rounded to the minute like `t` (N2); a cursor that matches no listed step → `STEP_GONE` and the newest step |
| **`shared=<ms>`** | always | when the link was made; shows the banner |

Copying: `ShareItem` ("Copy link to this view") in every view; Forensic's existing Share pill (`ui/Menus.tsx`
`ShareButton`) and the flood header's `copyLink` call `buildExactViewUrl` too. `state/runtime.ts` `shareUrl()` becomes
a wrapper. Clipboard failure falls back to `window.prompt` as today. `buildExactViewUrl` with `preset=public` never
writes `run=`. A test copies a link in Public with an AIFS run selected and checks that the link has no `run=` and no
text "aifs" (F4). **Applying:** `ExactViewSync` (section 5.3) calls `applyExactView` once, when the app starts with
`shared=` in the address. Each part waits for what it needs: the bundle for `run=` and `t`, the flood for `fstep`,
the map for `view`.

### 5.5 Where each new piece mounts (AIFS and model output never in Public)

| Piece | Public | Command | Forensic |
|---|---|---|---|
| AppMenu | Copy link, Words explained, Data sources and freshness | + How forecasts did (Scorecard) | + Scorecard (fire and flood headers) |
| AIFS choice | — | — (Command lists runs, it does not start them) | Analysis tab ensemble select: "ECMWF AIFS 51 (AI)" with the tag |
| Default run (D16) | no model output | never a shadow run | never a shadow run (a job's own result is still opened) |
| "In testing: not yet scored" tag on AIFS / RRFS runs | — | Layers panel run list (web-model-compare); readout "More" run line (web-odds-links, from `models/status.ts`) | Analysis tab run list and run details (web-model-compare) |
| Do the weather models agree? | — | Analysis drawer, fire, below the regional accuracy line; **closed disclosure with the tag line (D14)** | Analysis tab, below the run controls; **closed disclosure with the tag line (D14)** |
| Official fire weather block + model outlook strip | — | Analysis drawer, under the comparison; AIFS row behind the switch, off (D14) | Analysis tab, under the comparison; AIFS row behind the switch, off (D14) |
| Odds dots | — | readout `ModelLine` (end of run) and `More` (stops +24 / +48 h when exact) | hover probe (end of run) |
| Shared-view banner | top centre | top centre | top of the workspace |
| Glossary page, dotted terms | yes, without the model-only terms (D17) | yes | yes |
| Layer "i" card (Is / Is not / How old + Source tab) | `FireKey`, `FloodKey` rows | `MapLegend`, `FloodLegend`, `LayersPanel`, `FloodLayersPanel` rows | `LayersTab`, `FloodLayersTab` rows |
| Data health panel | yes, rows of kind Model hidden | yes | yes |
| Scorecard page | not linked; `preset=public` hides shadow rows | AppMenu + `RegionAccuracy` link | AppMenu + `RegionAccuracy` link |

**Public guard tests.** Each role tests its own part, so no test depends on a role it does not follow:
- **web-model-compare:** renders the Public fire and flood chromes with an AIFS run selected, and asserts that no text
  contains "AIFS", "(AI)", "In testing" or the comparison headings. A manifest whose newest ready run is AIFS opens
  the GFS run by default (F1).
- **web-glossary-cards:** the glossary page, its search and `withTerms` under `preset=public` show none of the
  model-only terms. `?page=glossary&term=aifs` in Public opens the page at the top with no match (F4).
- **web-odds-links:** a link copied in Public has no `run=` (F4).
- **web-data-health:** Public hides Model rows.
- **web-scorecard:** `preset=public` hides shadow rows and cards.

### 5.6 Phones (below 640 px; the app's narrow query) and reduced motion

- **AppMenu:** icon-only 40 × 40 px pill; the popover is at most `100vw − 32 px` wide.
- **Pages:** full screen, sticky 52 px header with a 44 px back button ("Back" on phones), body with 16 px gutters and no
  horizontal page scroll; the scorecard table turns into one card per row below 640 px; long tables scroll inside their
  own box only.
- **Comparison:** inside the Analysis bottom sheet; one variable at a time chosen by a segmented control (Wind ·
  Humidity · Temperature · Rain), chart full width, 180 px tall; day sentences listed under it; "Show as table" opens a
  plain table.
- **Outlook:** a vertical list of 10 days (one row per day, models as lines inside) below 640 px; a 10-column strip
  above.
- **Odds dots:** 6 px dots, 2 px gaps; 31 in one row; 51 wrap into two rows on phones. Hover readout is desktop only;
  on touch, Forensic's tap readout shows the same strip.
- **Banner:** full width minus 32 px, wraps to two lines; buttons 44 px tall.
- **Layer card and data health:** bottom sheets on phones (close button and Esc), popover / right sheet (400 px) on
  desktop.
- **Reduced motion** (`prefers-reduced-motion: reduce`, `ui/hooks.ts` `prefersReducedMotion`, `map/mapStore.ts`
  `motionMs`): dots appear filled without animation; sheets, popovers, the banner and pages appear without slide or
  fade; charts draw without transition; no spinner pulses in the data-health panel (a static "Checking…" word instead).
  Nothing plays by itself anywhere.

## 6. New user-facing strings (verbatim)

Rules for every string: plain English; experimental model output named as such; no "safe" or "low risk"; no
"better", "smarter", "advanced" or "more accurate" about a model; official text inside `data-verbatim` with issuer,
times and link; zero is never an all-clear. Placeholders in `{braces}`. Backend strings cross HTTP; web strings live in
the copy file named.

### 6.1 Backend (registry, run warnings, comparison; `weather/registry.py`, `weather/copy.py`)

Long labels and notes (`WeatherModelInfo.long_label` / `note`):

| id | long_label | note |
|---|---|---|
| `hrrr` | NOAA HRRR, 3 km, hourly (physics-based model) | NOAA's 3 km weather model, about 48 hours ahead. The fire forecast uses it for its first hours. Open-Meteo says this feed will end when NOAA releases RRFS version 2 (checked Dec 10, 2026). |
| `rrfs_conus` | NOAA RRFS, 3 km, hourly (physics-based model) | NOAA's newer 3 km weather model, in service since Nov 3, 2026, 84 hours ahead. Used only when HRRR has no data. Not yet tested with this fire model. |
| `gfs_seamless` | NOAA GFS, about 13 km (physics-based model) | Fills the hours after the 3 km forecast ends. |
| `gfs025` | NOAA GFS ensemble, 31 runs (physics-based model) | Boxes of about 25 km, 3-hourly steps filled in to hourly by Open-Meteo. Weather services keep it for about 90 days. |
| `ecmwf_ifs025` | ECMWF IFS ensemble, 51 runs (physics-based model) | Boxes of about 25 km, 3-hourly steps filled in to hourly by Open-Meteo. Weather services keep it for about 90 days. |
| `ecmwf_aifs025` | ECMWF AIFS ensemble, 51 runs (AI model) | Another model, experimental: ECMWF's AI weather model. Boxes of about 25 km. It computes every 6 hours; Open-Meteo fills in the hours between. No gusts. |

Credits (`credit`, `credit_url`, `terms_url`):

- NOAA rows: `NOAA NCEP {HRRR | RRFS | GFS | GFS ensemble}, via Open-Meteo.com (CC BY 4.0)`;
  `https://open-meteo.com/`; terms `https://open-meteo.com/en/licence`.
- ECMWF rows (both; `{year}` filled in as section 3.1 says, N4): `© {year} European Centre for Medium-Range Weather
  Forecasts (ECMWF). Source: www.ecmwf.int. This data is published under a Creative Commons Attribution 4.0 International (CC BY 4.0).
  https://creativecommons.org/licenses/by/4.0/. ECMWF does not accept any liability whatsoever for any error or
  omission in the data, their availability, or for any loss or damage arising from their use. Modified: filled in to
  hourly by Open-Meteo.com and cut to the fire area by Disaster Mapping. Weather data by Open-Meteo.com.`;
  `https://www.ecmwf.int/`; terms `https://www.ecmwf.int/en/forecasts/datasets/open-data` (backend-ai-weather confirms
  the wording on ECMWF's licence page and records any difference in its note; the user-facing credit follows ECMWF's
  page).

Run warnings (`ForecastManifest.warnings`, `weather/copy.py`):

- `ANCHOR_RRFS_USED` = "NOAA HRRR returned no forecast hours, so NOAA RRFS (3 km) was used in its place for the first
  hours. RRFS has not been tested with this fire model yet."
- `ANCHOR_GFS_ONLY` = "Neither NOAA HRRR nor NOAA RRFS returned forecast hours, so NOAA GFS (about 13 km) was used. The
  model's tests used HRRR; expect a coarser picture."
- `AIFS_NOTE` = "Weather from ECMWF AIFS, another model, experimental: an AI weather model with about 25 km boxes and
  6-hourly steps filled in to hourly. In testing: not yet scored."
- `ANCHOR_RRFS_AFTER_ERROR` = "Open-Meteo refused the request for NOAA HRRR, so NOAA RRFS (3 km) was used in its
  place for the first hours. RRFS has not been tested with this fire model yet." (the 4xx case of section 3.2; the
  log line keeps the error's first 160 characters, masked, as today)
- `ENSEMBLE_PAST_HELD` = "{label} has no values before {time}. For the {n} hours before that, its runs repeat their
  first hour, shifted onto NOAA's 3 km weather." (only when a fire run's window starts before the ensemble's first
  value: F18)

Comparison and outlook reasons (`CompareModel.reason`, `ModelCompareResponse.reason`):

- `COMPARE_LIVE_ONLY` = "Model comparison is for live fires only: weather services keep these forecasts for about 90
  days."
- `COMPARE_MODEL_UNAVAILABLE` = "{label}: no data could be fetched just now."
- `COMPARE_QUOTA` = the existing `QUOTA_DAILY_MESSAGE` / `quota_message(...)` text (CONTRACT 14.12.2).
- `COMPARE_OUT_OF_REACH` = "{label} reaches {reach_h} hours ahead; later hours are empty."

### 6.2 Web: model choice, comparison, outlook (`web/src/ui/models/modelCopy.ts`, web-model-compare)

- Tag (exact, BRIEF-7): **"In testing: not yet scored"**; its tip: "A new model's forecasts are saved and will be
  checked against what happened before it is used normally. Until then there is no score for it." (`TAG_TEXT` and
  `TAG_TIP` live in `web/src/models/status.ts`, section 5.1b.)
- **One web model table (F9, F10): `web/src/models/labels.ts`.** One row per registry model, with these fields:
  - `id`, `label` (the registry label), `short`, `members`, `family`;
  - `optionLabel` (the Forensic select), `optionTip`, `ensembleLabel` (the old `ENSEMBLE_LABEL`), `phrase(n)` (the
    `ensemblePhrase` text);
  - `tokens` (Open-Meteo `models=` tokens), `sourceName` (the name `weatherSourceName` prints).

  `options.ts` (`ENSEMBLE_LABEL`, `ENSEMBLE_SHORT` for the registry ids), the AnalysisTab select (options and member
  counts: no chain of ternaries) and `plainLanguage.ts` (`ensemblePhrase`, `weatherSourceName`) all read it.
  `perturbed` and `none` stay where they are, because they are not weather models. Source names:
  - `gfs_hrrr` → "NOAA HRRR";
  - `ncep_rrfs_conus` → "NOAA RRFS";
  - `gfs_seamless` and `gfs025` → "NOAA GFS";
  - `ecmwf_ifs025` → "ECMWF IFS";
  - `ecmwf_aifs025` → "ECMWF AIFS (AI model)".

  Test cases: `open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless` → "NOAA HRRR + NOAA RRFS + NOAA GFS weather model
  (via Open-Meteo)"; `open-meteo:ncep_rrfs_conus+gfs_seamless` → "NOAA RRFS + NOAA GFS weather model (via
  Open-Meteo)"; `open-meteo:ensemble:ecmwf_aifs025` → "ECMWF AIFS (AI model) weather model (via Open-Meteo)". Every
  existing expectation of `plainLanguage.test.ts` stays (none names ECMWF today). Tokens outside the table keep
  today's rules (`gfs*` "NOAA GFS", `ecmwf*` "ECMWF", `era5*`, `icon*`). A web test (`labels.test.ts`) compares `id`, `label`, `short`, `members`, `family` and `status` with
  `web/src/api/__fixtures__/models/weather-models.json`. It also checks `status.ts`'s shadow lists against the same
  file's statuses.
- Selector option label: "ECMWF AIFS 51 (AI)"; option tip: "Another model, experimental. ECMWF's AI weather model:
  51 runs, boxes of about 25 km, 6-hourly steps filled in to hourly. In testing: not yet scored." Disabled tip for past
  fires: the existing "Open-Meteo ensembles cover only the last ~90 days".
- `ensemblePhrase('ecmwf_aifs025', n)` (plainLanguage): "{n} model runs, each driven by a different member of ECMWF's
  AI weather ensemble (AIFS, another model, experimental)".
- `ENSEMBLE_LABEL.ecmwf_aifs025` = "ECMWF AIFS 0.25° ensemble (AI)"; `ENSEMBLE_SHORT.ecmwf_aifs025` = "AIFS" (written
  by backend-foundations at M1 so the typecheck stays green).
- Panel title: "Do the weather models agree?"; subtitle: "Experimental model output at the fire from several weather
  models. Not an official forecast."
- **Disclosure (D14):** the button shows the title and, under it, the tag line "Includes ECMWF AIFS, in testing: not
  yet scored". The panel starts closed (`aria-expanded="false"`). Opening it shows the subtitle and the chart. The AI
  group's header reads "AI model · In testing: not yet scored".
- **Outlook switch (D14):** "Show ECMWF AIFS (In testing: not yet scored)", a switch, off by default. Its tip: "Adds
  the AI weather model's row. Another model, experimental."
- Group labels: "Physics-based models" and "AI model". Legend: "Band: the middle 80 % of a model's runs (10th to 90th
  percentile). Line: the middle run." "Thin line: NOAA's 3 km model for the hours it covers."
- Caption: "These models see the land in boxes of 3 to 25 km, so canyon and ridge winds are not in them. The fire
  forecast shifts its runs onto NOAA's 3 km model for the first hours; this chart shows each model's own values before
  that shift."
- Thresholds line: "Models are said to disagree on a day when their middle values differ by at least 3 m/s (7 mph) of
  wind, 10 points of humidity or 3 °C (5 °F). They are compared at the four times of day that every model computes
  ({times})." `{times}` is `sample_hours_utc` in the fire's zone, e.g. "4 AM, 10 AM, 4 PM and 10 PM PST" (D5, F7).
- Variable switch: "Wind", "Humidity", "Temperature", "Rain".
- Day sentence, disagree: "{Weekday, Mon D}: the models disagree on {wind | humidity | temperature, joined with
  "and"}. Middle wind: AI model {a}, physics-based models {b}. Treat this day as uncertain." (the "Middle …" part names
  the first disagreeing variable with its unit).
- Day sentence, close: "{Weekday, Mon D}: the models' middle values are close. Models can agree and still be wrong."
- Day sentence, incomplete: "{Weekday, Mon D}: not every model covers this day, so they cannot be compared."
- Model unavailable row: "{label}: no data could be fetched just now." Quota: the backend reason verbatim.
- Live-only: the backend reason verbatim. Loading: "Loading the weather models…". Error: "The weather models could not
  be loaded. Try again later." Button: "Try again". Table toggle: "Show as table" / "Show as chart".
- Credits under the panel: each shown model's `credit` (with its link) and "Weather data by Open-Meteo.com".
- Official block title: "Official fire weather (National Weather Service)". Each alert: its headline verbatim, issuer,
  its own times and link (existing `official/fireWeather.ts` helpers, `data-verbatim`). None: "No NWS fire weather
  alert is listed for this area right now. That is not an all-clear: check your local NWS office." with the link
  `https://www.weather.gov/` ("weather.gov"). Could not load: "NWS fire weather alerts could not be loaded just now."
- Outlook title: "Model fire-weather outlook (experimental)"; subtitle: "Next 10 days in the wider area around the fire
  (25 km boxes). Model output, not an NWS forecast."
- Outlook cell: "{k} of {n} runs" (dots per D12 are not used here: a compact count and bar). Row label per model: the
  registry `label`, AIFS with the tag. FFWI line: "Highest fire weather severity (middle run): {v} of 100".
- Outlook legend: "A run counts on a day when it has at least one hour with humidity at or below 15 % and wind at or
  above 15 mph (24 km/h) at the same time." Second line, shown with the AIFS row: "ECMWF AIFS computes every 6 hours,
  so it can miss a short dry, windy spell between its steps." (F7)
- Outlook zero: "0 of {n} runs. Not an all-clear: these models smooth out local winds and dryness."
- Outlook no data: "No data for this day."
- Run list tag tip for RRFS-anchored runs: "This run's first hours used NOAA RRFS because HRRR had no data. In testing:
  not yet scored."

### 6.3 Web: odds dots and exact-view links (`web/src/ui/odds/oddsCopy.ts`, `web/src/share/shareCopy.ts`, web-odds-links)

- Dots `aria-label` / visible line: "{k} of {n} model runs reached this spot by {time}".
- Command readout sentence stays (existing): "{k} of {n} model runs burned this spot by {time} ({h} h). Not a safety
  guarantee."; the dots sit under it.
- Stops label: "+24 h", "+48 h", "End ({h} h)"; stop tip: "Runs that had reached this spot 24 hours after the run
  started".
- Zero: "0 of {n} model runs reached this spot by {time}. Not an all-clear: the model does not simulate firefighting
  or embers, and outside the modeled area nothing is known."
- Forensic hover: "{k} of {n} runs by {time}".
- No exact count (older run without count layers): the +24 / +48 h stops are simply not shown; tip on the end stop:
  "Counts before the end of the run need a newer run."
- Menu item: "Copy link to this view"; its sub-line: "Opens this event, place, time and layers".
- Toast on copy: "Link copied: this view at {time}. It does not include your location or a searched address."
- Toast when the point was left out: "Link copied without the selected point (your location and searched addresses are
  never put in links)."
- Banner (live event): "Shared view: {time, zone}. Data may have changed since." Buttons: "Go to now", "Close".
- Banner (past event): "Shared view of a past event at {time, zone}." Button: "Close".
- `RUN_GONE`: "The forecast run in this link is no longer kept here; the newest run is shown."
- `STEP_GONE`: "The time step in this link is no longer listed; the newest step is shown."
- Event gone: the existing not-found notices apply.

### 6.4 Web: Scorecard and model cards (`web/src/ui/scorecard/scorecardCopy.ts`, web-scorecard; card text from the backend `ledger/cards.py`, backend-ledger)

- Page title: "Scorecard"; subtitle: "Tests of past forecasts. Not a statement about any place today."
- Menu item: "How forecasts did (scorecard)"; sub-line: "Tests on past fires and the forecasts recorded so far".
- RegionAccuracy link (Command, Forensic): "See the scorecard ›".
- **No tabs (N9).** One page, in this order:
  1. the back-test table (the one table);
  2. the live block (model output);
  3. the "also saved" back-test line (D15);
  4. the official block, a separate box with its own heading;
  5. the weather line;
  6. the rules line, the ledger line;
  7. the model cards.

  Model output and official forecasts stay in separate boxes with separate headings.
- Back-test block title: "Fire spread model (experimental): tests on {n} past fires"; sub: "Each forecast was made
  afterwards from a past moment and compared with the mapped growth. Weather: archived NOAA HRRR."
- Columns: "Region", "Overlap of new growth", "Area error", "Forecasts", "Fires", "Kind". Kind values: "back-test",
  "back-test, tuned here". Area error words from `r = growth_ratio_median` (the forecast new growth over the mapped new growth), rounded
  to one decimal (N3): "{r}× too large" when r ≥ 1.05; "{1/r}× too small" when r ≤ 0.95 (Northwest's 0.26 reads
  "3.8× too small"); "About the right size (middle case)" in between; "—" when null. Untested region: "Not yet
  tested".
- Live block title: "Forecasts recorded by this app (model output)"; row: "{label}: {n} forecasts on {m} fires
  recorded since {date}." (live forecasts only: D15) then the state: `too_few` "Too few to say: none scored yet.";
  `not_yet_tested` "Not yet tested: nothing recorded yet."; `truth_not_in` "Truth not in yet."; shadow rows add the
  tag.
- Official block title: "Official forecasts recorded (National Weather Service river forecasts)"; row: "NWS river
  forecasts: {n} forecasts at {g} gauges recorded since {date}. Too few to say: none scored yet."; note: "When they
  are scored, this will be Disaster Mapping's own comparison with the gauges' readings, not an NWS statistic."
- Back-tests line (D15), shown when `historical_runs` > 0: "Also saved: {n} back-tests made in the app on past
  moments. They are not counted above, because they were made after the outcome was known."
- Weather line: "Weather at the fire, saved from each model: {n} forecasts from {k} models since {date}. Not scored yet:
  checks against weather stations come in a later step."
- Rules line: "A number is shown only when at least {min_events} events and {min_forecasts} checked forecasts are behind
  it. Every number has its count beside it. Model output and official forecasts are never averaged together."
- Ledger line: "Forecast record: {n} forecasts saved, {size} of {cap} used." When `ledger.warn`: "The forecast record
  is {p} % full. The oldest saved maps will be thinned first; the small records are kept." Disabled: "The forecast
  record is switched off on this computer." Empty: "No forecasts recorded yet."
- Footer: "Updated {time}. Metrics version {v}." plus the two fixed lines.
- Model cards heading: "Model cards"; field labels: "Made by", "What it does", "What goes in", "Tested on", "Known
  limits", "Licence and credit", "Last tested", "History". Status words: shadow → "In testing: not yet scored", shown →
  "Available to choose", default → "Used by default". Promotion rule line (every weather card): "A model in testing
  moves on only after at least 30 checked forecasts on at least 5 fires, if it does at least as well as the model in use
  on the same cases, and with the project owner's approval."
- Fire model card (`cards.py`): title "Fire spread model (pyretechnics)"; maker "Spatial Informatics Group's
  open-source pyretechnics library (Eclipse Public License 2.0), run by Disaster Mapping"; what "Simulates how a fire
  grows with wind, slope and fuels, 31 to 51 times with slightly different weather, and counts how many runs reach each
  spot."; inputs ["Terrain (USGS 3DEP)", "Fuels and canopy (LANDFIRE)", "Weather (NOAA HRRR, then an ensemble)", "The
  fire's mapped area and satellite heat detections at the start"]; tested_on "15 past fires in 2025 in seven of ten
  regions, with archived HRRR weather (docs/validation.md)"; known_limits ["Firefighting is not simulated.", "Embers
  (spotting) are off.", "Fire spreading through neighbourhoods is not simulated.", "Only two or three fires were tested
  per region.", "Weather boxes of 3 to 25 km smooth out ridge and valley winds."]; last_tested from
  `regional_accuracy.json` `generated_ms`.
- Weather model cards, one per **allowed** registry row (D1): title = `long_label`; maker = `issuer`; what = `note`;
  inputs ["Global weather observations (ECMWF's or NOAA's own data assimilation)"]; tested_on = the row's
  `tested_note` ("The 15 past-fire tests used archived HRRR." for `hrrr`), else "Not yet tested with this fire model.";
  known_limits: the row's note sentences about grid and steps plus, for a row of family `ai`, "AI models trained on
  past weather may smooth out the strongest winds; not yet checked here." (keyed on the family, so `cards.py` names no
  model); licence and credit = `credit`; last_tested null → "Not yet".

### 6.5 Web: glossary and layer cards (`web/src/ui/glossary/glossaryTerms.ts`, `web/src/ui/layerinfo/howToRead.ts`, web-glossary-cards)

- Page title: "Words explained"; subtitle: "Plain meanings of the words this map uses. Official terms link to the agency
  that defines them."; search label "Find a word"; no match "No word matches “{q}”."; link text "Official definition:
  {issuer}"; menu item "Words explained (glossary)", sub-line "About 60 words, from perimeter to ensemble".
- Dotted term: the word keeps its text; tip = the first sentence of the definition; click / Enter opens the glossary at
  that term (`?page=glossary&term=<id>`). Never inside `data-verbatim` text.
- **Views (F4, D17).** Each term has `views: readonly ('public' | 'command' | 'forensic')[]`, all three by default.
  These six are `['command', 'forensic']`: 33 `physics-model`, 34 `ai-weather-model`, 40 `ecmwf`, 41 `aifs`,
  44 `model-disagreement` and 45 `in-testing`. Under `preset=public`:
  - the page, its search and its count leave them out;
  - `withTerms` and `<Term>` do not underline them;
  - `?page=glossary&term=<hidden id>` opens the page at the top.
- **Where dotted terms go (F14).** Dotted terms are limited to the brief-7 panels and pages and to the legends and
  layer panels. Existing sentences elsewhere (the readout, the updates feed, `describe.ts`) are not wrapped in this
  pass. Per owning role:
  - **web-glossary-cards:** the legend and layer-row labels of `MapLegend`, `FloodLegend`, `FireKey`, `FloodKey`,
    `LayersPanel`, `FloodLayersPanel`, `LayersTab` and `FloodLayersTab`; the layer cards' Is / Is not / How old lines;
    cross-links between glossary definitions;
  - **web-odds-links:** the odds line ("model runs" → `runs-reached`) and the stop tip;
  - **web-model-compare:** the comparison subtitle, caption, legend and thresholds line, the outlook subtitle and
    legend, and the AIFS option tip. Never the official block's alert text, which is verbatim;
  - **web-data-health:** the panel subtitle and the Source tab's Kind words (official, measured, estimate, model
    output);
  - **web-scorecard:** the back-test sub-line, column heads and state words (`back-test`, `tuned-here`,
    `growth-overlap`, `too-few`, `forecast-record`, `model-card`).
- **Terms (id: name: definition).** The 17 README rows are reused verbatim as definitions (marked R). Official links:
  NWS glossary `https://forecast.weather.gov/glossary.php`, NWCG glossary `https://www.nwcg.gov/publications/pms205`
  (web-glossary-cards opens each once to confirm it resolves; a link that fails is dropped, not guessed).
  1. `perimeter`: Perimeter: R. (NWCG)
  2. `heat-detection`: Satellite heat detection: R.
  3. `fuels`: Fuels: R. (NWCG)
  4. `spread-model`: Spread model: A computer simulation of how a fire grows with the wind, slope and fuels. Its output
     is experimental, not an observation and not an evacuation order.
  5. `ensemble`: Ensemble: R ("Spread model, ensemble" row).
  6. `model-run`: Model run (member): One of the many simulations in an ensemble, each with slightly different weather.
  7. `runs-reached`: Runs that reached a spot: How many of the model runs had the fire reach a spot by a given time, for
     example 9 of 31. It describes the model, not a certainty, and 0 is not an all-clear.
  8. `arrival-time`: Arrival time (P10, P50, P90): When 1 in 10, half, or 9 in 10 of the model runs had reached a spot.
  9. `hindcast`: Hindcast: R.
  10. `observed-fire`: Observed fire: The area the app estimates had burned by the chosen time, rebuilt from satellite
      heat detections and mapped perimeters. An estimate, not a survey.
  11. `modeled-area`: Modeled area: The square around the fire where the app has terrain and fuels and runs the model.
      Outside it nothing is known: unknown, not low.
  12. `rate-of-spread`: Rate of spread: How fast the fire's edge moves, in chains per hour (1 chain is 66 ft, about
      20 m). (NWCG)
  13. `flame-length`: Flame length: How long the flames at the fire's edge are in the model, a sign of how intense the
      fire is. (NWCG)
  14. `crown-fire`: Crown fire: Fire that spreads through the tops of trees rather than along the ground. (NWCG)
  15. `spotting`: Spotting (embers): Burning pieces carried ahead of the fire by the wind. The app's model does not
      simulate them. (NWCG)
  16. `containment`: Containment: The share of a fire's edge that crews have secured, as the agency reports it. It does
      not say where the fire may still spread. (NWCG)
  17. `ignition`: Ignition: Where and when a fire started, as the agency record or the earliest detections show it.
  18. `isochrone`: Isochrones: Lines joining places the fire reached at the same time.
  19. `burn-scar`: Burn scar (dNBR): How much the ground changed after the fire, from Sentinel-2 satellite images
      before and after.
  20. `dead-fuel-moisture`: Dead fuel moisture: How much water dead grass, twigs and logs hold, worked out from the
      weather. Drier fuel burns more easily. (NWCG)
  21. `live-fuel-moisture`: Live fuel moisture: How much water living plants hold. The app uses one value per run.
      (NWCG)
  22. `ffwi`: Fire weather severity (FFWI): The Fosberg Fire Weather Index, 0 to 100, from wind, humidity and
      temperature. It describes the weather only, not fuels or the fire.
  23. `red-flag-warning`: Red Flag Warning: **the NWS glossary's own definition, in quotation marks, with the link
      (F17)**, then the plain line "In plain words: weather that lets fires spread fast is happening or about to
      happen. Issued by your local NWS office." (NWS)
  24. `fire-weather-watch`: Fire Weather Watch: **the NWS glossary's own definition, quoted, with the link**, then "In
      plain words: such weather may happen in the next days." (NWS)

      web-glossary-cards opens `https://forecast.weather.gov/glossary.php` once and copies both definitions verbatim,
      recording the date. If the page cannot be read, it keeps only the plain line and the link "Official definition:
      NWS", and says so in its report. A quote is never written from memory.
  25. `evacuation-order`: Evacuation order: An official instruction from local officials to leave now. Terms differ by
      state: Oregon uses Levels 1 to 3, and Level 3 is "Go Now". The app shows each zone's own words with its issuer.
  26. `evacuation-warning`: Evacuation warning: An official message from local officials to get ready to leave. Terms
      differ by state: Oregon uses Levels 1 to 3 ("Be Ready", "Be Set", "Go Now"). The app shows each zone's own words.

      web-glossary-cards checks the Oregon level names once on the Oregon State Fire Marshal's or Oregon Department of
      Emergency Management's page. If it cannot confirm them, it keeps only "Terms differ by state; the app shows each
      zone's own words." (F17)
  27. `official`: Official: Information from an agency (NWS, CAL FIRE, local officials), shown word for word with its
      issuer, its own times and a link.
  28. `measured`: Measured: A reading from an instrument, such as a satellite or a river gauge, with the time it was
      taken.
  29. `estimate`: Estimate: Something the app works out from measurements, such as the observed fire area.
  30. `model-output`: Model output: Something a computer model calculated. Experimental here, never advice on when to
      leave.
  31. `data-age`: How old: The time data was measured or issued. It can be hours or days before now.
  32. `weather-model`: Weather model: A computer program that forecasts the weather.
  33. `physics-model`: Physics-based weather model: A weather model that computes the weather from the equations of air
      and water.
  34. `ai-weather-model`: AI weather model: A weather model trained on decades of past weather instead of solving the
      equations step by step. Another model, experimental here.
  35. `grid-box`: Grid box: The square a weather model treats as one place, 3 to 25 km wide in this app. A canyon wind is
      smaller than a box.
  36. `anchoring`: Anchoring: Shifting each weather run onto NOAA's 3 km forecast for the first hours, so all runs start
      from the sharper picture.
  37. `hrrr`: HRRR: NOAA's High-Resolution Rapid Refresh, a 3 km weather model updated every hour.
  38. `rrfs`: RRFS: NOAA's Rapid Refresh Forecast System, a newer 3 km weather model in service since November 2026.
  39. `gfs`: GFS: NOAA's Global Forecast System. Its ensemble has 31 runs.
  40. `ecmwf`: ECMWF: The European Centre for Medium-Range Weather Forecasts. It runs the IFS (physics-based) and AIFS
      (AI) weather models.
  41. `aifs`: AIFS: ECMWF's AI weather model. Its ensemble has 51 runs in boxes of about 25 km.
  42. `relative-humidity`: Relative humidity: How close the air is to holding all the water it can, in percent. Low
      humidity dries fuels. (NWS)
  43. `gust`: Gust: A short burst of wind stronger than the average wind. (NWS)
  44. `model-disagreement`: Model disagreement: When weather models forecast different values for the same day. It
      means the day is uncertain.
  45. `in-testing`: In testing (not yet scored): A new model's forecasts are saved and checked before it is used
      normally. "Not yet scored" means there are not enough checked forecasts yet.
  46. `forecast-record`: Forecast record (ledger): The app's saved copy of each forecast as it was shown, kept so it can
      be checked later.
  47. `scorecard`: Scorecard: The page that shows how past forecasts compared with what happened.
  48. `back-test`: Back-test: A test of the model on past events, made afterwards.
  49. `tuned-here`: Tuned here: The model's settings were adjusted on this region's fires, so its score there is a best
      case.
  50. `growth-overlap`: Overlap of new growth: The score the fire tests use: 0 means the forecast and the real new
      burned area do not overlap, 1 means they match exactly.
  51. `too-few`: Too few to say: Not enough checked forecasts for a fair number.
  52. `model-card`: Model card: A short sheet about a model: who makes it, what goes in, what it was tested on, and where
      it is known to fail.
  53. `nws-product`: NWS flood product: the README row, with its first words changed from "A message from the
      National Weather Service:" to "A flood message from the National Weather Service:", because the row is about
      floods only (F17). Fire-weather products are terms 23 and 24. (NWS)
  54. `river-gauge`: River gauge, stage, flood stage: R. (NWS)
  55. `river-forecast`: River forecast, crest: R. (NWS)
  56. `hydrograph`: Hydrograph: R.
  57. `satellite-water`: Water seen by satellite: R.
  58. `satellite-pass`: Satellite pass: R.
  59. `national-water-model`: National Water Model: NOAA's computer model of the flow in every river reach. Model
      output, not an official forecast.
  60. `floodplain`: Floodplain: R.
  61. `estimated-depth`: Estimated depth: R.
  62. `height-above-river`: Height above the river: R.
  63. `height-boost`: Height boost: R.
  64. `terrain-3d`: Terrain, 3D: R.
  65. `basemap`: Basemap: R.
- **Layer cards (Is · Is not · How old).** Three fixed lines per layer key, reviewed before release. Every "How old"
  line ends with the layer's own time when the app has it ("Shown: {time}").

| Key(s) | Is | Is not | How old |
|---|---|---|---|
| `observed`, `observedFire` | The area the app estimates had burned by the timeline time, rebuilt from satellite heat detections and mapped perimeters. | A survey of the burned ground, or the fire's exact edge. | As new as the latest detection or perimeter in it; satellites pass a few times a day. |
| `perimeters` | Fire outlines that agencies mapped, each with its own time. | The fire now: a perimeter shows the fire when it was mapped. | Hours to days old; each outline carries its time. |
| `detections` | Places where satellites saw unusual heat, each a square of 375 m to 2 km. | The exact fire edge, or every fire: clouds, smoke and timing hide some. | NASA lists most detections within about 3 hours of the satellite pass. |
| `forecast` | Experimental model output: where the model's runs put the fire, as the share of runs that reached each spot. | An observation, an official forecast, or advice on when to leave. Outside the modeled area nothing is known. | Made at the run's issue time, from the weather and fire data of that moment. |
| `events` | Places named in the updates feed. | Every event, or an exact location when it says "approximate". | Each update carries its own time. |
| `evacuation` | Official evacuation orders and warnings from local officials, word for word, with the issuing authority. | Available everywhere: only some states publish them in a form the app can read. No zone shown is not an all-clear. | As new as the issuer's last update, shown with each zone. |
| `cameras` | Public wildfire and traffic cameras near the fire; an image loads when you ask. | A live view of the fire everywhere: cameras point where their operators turn them. | Each image carries the time it was taken. |
| `recentImagery` | Recent satellite images of the area, with their time, cloud and detail. | Live imagery. | Days old as a rule; each image carries its time. |
| `nws-fire-weather` (legend row) | Official NWS Red Flag Warnings and Fire Weather Watches in effect, outline only. | Every fire-weather danger, or the model's view. No outline is not an all-clear. | As issued by NWS; each alert carries its own times. |
| `terrain` | The shape of the ground from USGS elevation data. | Buildings or trees. | Elevation data are years old; the ground changes little. |
| `imagery`, `naip` | Aerial photos (USGS / USDA NAIP). | A live or recent view: they were taken before this event. | Usually one to three years old. |
| `trees` | Trees drawn from LANDFIRE's canopy cover and height. | Each real tree. | LANDFIRE maps are updated every few years. |
| `fuels` | The vegetation that can burn, by LANDFIRE fuel type. | What burned, or today's dryness. | LANDFIRE maps are updated every few years. |
| `burnScar` | How much the ground changed, from Sentinel-2 images before and after. | Damage to buildings, or how hot the fire was. | As new as the latest clear Sentinel-2 image. |
| `isochrones` | Lines joining places the observed fire reached at the same time. | Exact times: they come from the reconstruction. | Built from the detections and perimeters in the bundle. |
| `ignition` | Where and when the fire started, as the record or the earliest detections show. | A confirmed cause or exact spot. | From the fire's record. |
| `smoke` | A picture of smoke drifting with the model's wind, for orientation. | Measured smoke or air quality. | Follows the timeline time. |
| `wind` | Wind streaks from the weather model at the timeline time. | Measured wind, or canyon winds smaller than the model's boxes. | The weather model's run time; a forecast after the latest hour. |
| `aircraft` | Firefighting aircraft from open ADS-B data. | Every aircraft, or their mission. | Refreshed about every 10 seconds when available. |
| `lattice`, `contours`, `telemetry`, `profilePath` | Drawing aids: a dot lattice, elevation lines, readouts and the profile line. | Data of their own. | Follow the terrain and the timeline. |
| `gauges` | River gauges and their latest readings and NWS forecasts. | Every river: many streams have no gauge. | Each reading carries its time; NWS forecasts their issue time. |
| `warnings` | NWS flood warnings, watches and advisories, word for word. | A map of where water is. No product is not an all-clear. | As issued by NWS, with their own times. |
| `forecastArea` | NOAA's forecast of the flooded area along forecast rivers. | Water seen now. | The forecast's reference time. |
| `satellite` | Water mapped from one satellite pass (NASA OPERA), including the river's normal water. | All flood water: clouds and trees hide some. | NASA lists a pass 2 to 4 days after it was taken. |
| `channel` | The river channels from the national river map. | Where water is today. | A reference map, rarely updated. |
| `floodplain` | FEMA's planning map of land with a 1 % chance of flooding in any year. | Today's flood. | The map's effective date. |
| `model`, `modelHighFlow` | Experimental model output from NOAA's National Water Model. | An official forecast or an observation. | The model run's time. |
| `catfim` | NWS maps of what flooding at each flood category would cover. | Today's flood. | Reference maps, updated rarely. |
| `depth` | An estimate of water depth inside the mapped water, from the ground's height at its edge. | Measured depth; often off by a metre or more. | From the pass it was built from. |
| `hand` | How high the ground is above the nearest channel. | A flood map. | From the elevation data. |

### 6.6 Web: data health and Source tab (`web/src/ui/health/healthCopy.ts`, web-data-health)

- Menu item: "Data sources and freshness"; sub-line: "When each source was last checked, and how old its data is".
- Panel title: "Data sources and freshness"; subtitle: "Each source, its last check and the age of its newest data.
  Official, measured, estimate or model, each with its time."
- Columns: "Source", "Last checked", "Newest data", "Next check", "State", "Link".
- State words (never green; amber for Stale and Could not be reached): "Updated", "Stale", "Could not be reached",
  "Not checked yet", "Not used here".
- Unreachable line: "{source} could not be reached at {time}. Still shown: its data from {time}."
- Public footnote: "Model sources are listed in Command and Forensic."
- Source tab label: "Source"; first tab "How to read". Field labels: "Issuer and product", "Kind", "Measured or issued",
  "Fetched", "Detail", "Known limits", "Licence and credit", "Record". Kind words: "Official", "Measured", "Estimate",
  "Model". Model receipt line: "Run {run_id}, issued {time}: {members} runs, weather {driver label}, first hours
  {anchor label}."; with the tag for shadow drivers. Receipt link text: "Forecast record ›" (Command / Forensic only,
  to `GET /api/ledger/fire/<incident>/<run_id>` through backend-ledger's `web/src/api/ledger.ts` `getLedgerRecord`,
  shown as a small dialog: F8a). For a run made before brief 7 (no `anchor`), the receipt ends "first hours: not
  recorded for runs made before Dec 2026".
- **Rows and the field behind each column (F14).** No new route: the rows come from data the web already loads. "—"
  means the app does not know that time. "Next check" is filled only where a loop schedules one.

| Row (when shown) | Kind | Last checked | Newest data | Next check | State from |
|---|---|---|---|---|---|
| Fire lists and satellite detections (live loop; always) | Measured | `LiveStatus.last_refresh_ms` | — | `LiveStatus.next_refresh_ms` | "Could not be reached" when `active_incidents` is null; "Not checked yet" when `last_refresh_ms` is null; else "Updated" |
| River gauges and NWS flood products (flood loop; always) | Official | `FloodLiveStatus.last_refresh_ms` | — | `FloodLiveStatus.next_refresh_ms` | the same, with `active_floods` |
| Each row of `ui/shell/dataStatus.ts` `buildDataStatus` (a fire is open): observations, perimeter, detection, bundle | detection, observations: Measured; perimeter: Official; bundle: Estimate | live: `LiveStatus.last_refresh_ms`; past: the bundle's `built_ms` | the row's `tMs` | live: `LiveStatus.next_refresh_ms`; past: — | `stale` → "Stale"; `tMs` null → "Not checked yet"; else "Updated" |
| The forecast and weather rows of `buildDataStatus` (a fire is open; **not in Public**) | Model | the run's `issued_ms` | the row's `tMs` | live: `LiveStatus.next_refresh_ms`; past: — | as above |
| Each row of `officialRows` (a fire is open): evacuation zones, NWS fire weather, the agency record | Official | `checkedMs` when given, else — | `sourceUpdatedMs` / the newest alert's time / `updatedMs`, else — | — | the source's `state`: an error state → "Could not be reached"; "not covered" → "Not used here"; else "Updated" |
| Each layer of the open flood's `layer_status` | gauges, warnings, floodplain: Official; water_satellite, terrain, naip: Measured; water_model, water_forecast: Model (**not in Public**) | the flood manifest's `built_ms` | `time_ms`, else — | live flood: `FloodLiveStatus.next_refresh_ms`; past: — | `ok` → "Updated"; `unavailable` → "Could not be reached"; `not_configured`, `not_covered`, `not_available_for_past_dates` → "Not used here" |
| Each optional source of `GET /api/extras/sources` whose layer is on (evacuation feeds, cameras, imagery) | Official (evacuations) or Measured | the extras client's last fetch time for that layer when it keeps one, else — | — | the source's `cadence` words | the layer's last fetch: failed → "Could not be reached"; else "Updated" |

  Every row links to its source's page (the row's credit link, `ExtrasSource.url` or `terms_url`). Public hides the
  Model rows and shows the footnote.

## 7. Roles

Nine build roles. "Depends on" = built, reviewed and fixed. Hours are agent build hours (a review ≈ 0.5 h and a fix
≈ 0.75 h come on top); they were re-estimated in the revision (F15). A path owned by two roles is handed over in
`depends_on` order; any two roles with no dependency path between them have disjoint `owns` (Appendix A, checked by a
script over `plan7-roles.json`). New tests go next to the code they test; a role owns the tests of its files. Every
role also owns its contract7 note, report, progress note and shots folder (section 0).

| # | Role | Package | Hours | Depends on | Ports API / Vite |
|---|---|---|---|---|---|
| 1 | `backend-foundations` | P0 backend | 7.5 | — | 8722 / 5202 |
| 2 | `web-foundations` | P0 web | 4 | — | 8723 / 5203 |
| 3 | `backend-ai-weather` | P1 backend | 5.5 | backend-foundations | 8724 / 5204 |
| 4 | `web-glossary-cards` | P4 G2 | 5 | web-foundations | 8729 / 5209 |
| 5 | `web-odds-links` | P4 A1 + E2 link | 4.5 | web-foundations | 8728 / 5208 |
| 6 | `backend-ledger` | small P2 backend | 7 | backend-ai-weather | 8726 / 5206 |
| 7 | `web-model-compare` | P1 web | 5.5 | web-foundations, backend-ai-weather, web-glossary-cards | 8725 / 5205 |
| 8 | `web-data-health` | P4 I1 | 4.5 | web-glossary-cards, backend-ledger | 8730 / 5210 |
| 9 | `web-scorecard` | small P2 web | 2.5 | web-foundations, backend-ledger | 8727 / 5207 |

Changes from the first plan:
- `web-data-health` now depends on `backend-ledger`, whose `web/src/api/ledger.ts` it uses for the record link (F8a).
- Hours: backend-foundations 4.5 → 7.5 and backend-ledger 5 → 7, the research's own figures (F15). The others grow
  by 0.5 h for their critique items, except web-data-health and web-scorecard.

### 7.1 `backend-foundations` (P0 backend, 7.5 h)

- **Owns:**
  - backend code: `backend/fire3d/weather/__init__.py`, `weather/registry.py`, `weather/copy.py`,
    `backend/fire3d/sources/weather.py`, `build/weather_bundle.py`, `spread/ensemble.py`, `spread/validate.py`,
    `types.py`, `cli.py`, `config.py`, `http.py`, `contracts.py`, `api/app.py`, `api/weather_models.py` (empty router),
    `api/ledger.py` (empty router);
  - docs: `SPEC.md`, `docs/validation.md`;
  - web: `web/src/api/types.ts`, `web/src/api/modelTypes.ts`, `web/src/ui/options.ts` (the two AIFS entries only);
  - tests: `backend/tests/test_weather_registry.py`, `test_model_contracts.py`, `test_secrets_table.py`,
    `test_cache_cap.py`, `test_weather_source.py`, `test_weather_bundle.py`, `test_spread_ensemble.py`,
    `test_config.py`, `test_http.py`, `test_contracts.py`, `test_endpoint_contracts.py` (only if a new optional field
    needs it; it reads the real bundles and starts no job), `test_api.py`, `test_spread_validate.py`,
    `backend/tests/data/weather7/**`.
- **Does not own:** `README.md`, `CLAUDE.md`, `backend/fire3d/floods/**`, `api/live.py`, `api/jobs.py`,
  `api/floods.py`, `backend/scripts/**`, `backend/tests/conftest.py`, any other web file.
- **M1 contracts (≤ 1.5 h, first commit):**
  - the whole of section 4 in `contracts.py`, including `ForecastSummary.anchor` (F3), `LedgerMode`, `mode`,
    `historical_runs`, `LedgerTotals.warn` and `CompareThresholds.sample_hours_utc`;
  - `modelTypes.ts`, plus the `types.ts` changes and re-export;
  - `SPEC.md` §5.5 and §6 rows. **`SPEC.md` 34-35** becomes: "WeatherNext and any other Google data are not used
    (BRIEF-7 decision 1a). Weather models are rows of `backend/fire3d/weather/registry.py`." (N1);
  - `options.ts` entries (section 6.2);
  - `test_model_contracts.py`: parity of names, optionality and literals, as `test_flood_contracts.py`, plus the three
    changed fire types of section 4.1;
  - all section 4.5 config names;
  - `api/weather_models.py` and `api/ledger.py` as empty routers mounted in `app.py`.

  Acceptance: both gates green; `npm run typecheck` green with the grown literal.
- **M2 registry:**
  - `weather/registry.py` (section 3.1); every list of section 1.2 reads it;
  - `ForecastWeather.drivers`, `anchor`, `anchor_label` and `ForecastSummary.anchor` filled by `run_forecast`;
  - `MemberWeather.driver` (registry id, default `""`).

  Acceptance:
  - **the exact grep (F14)**, run from `backend/`:

    ```
    grep -rnE --include=*.py "[\"'](gfs025|ecmwf_ifs025|ecmwf_aifs025|gfs_hrrr|gfs_seamless|ncep_rrfs_conus|rrfs_conus)[\"']" fire3d
    ```

    It prints 20 lines at 4093fc9. Afterwards it prints lines only in `fire3d/weather/registry.py` and the two
    `Literal` lines of `fire3d/contracts.py` (`EnsembleKind`, `EnsembleRequest`). Docstrings say "a registry ensemble
    id" instead of naming one. The bare `"hrrr"` mask key of the weather dicts and `sim/weather.npz` is not a model
    name and is not in the grep;
  - the literal-equals-registry test;
  - the fake not-allowed row test (section 3.1);
  - `POST …/forecast {"ensemble": "weathernext"}` and `"weathernext3"` still 422.
- **M3 anchor:** section 3.2 with the recorded samples and fake transports, for these cases:
  - HRRR present;
  - HRRR empty → one RRFS request and `ANCHOR_RRFS_USED`;
  - **an HTTP 400 error body naming the model** → one `gfs_seamless` retry, then RRFS and `ANCHOR_RRFS_AFTER_ERROR`
    (F11);
  - both empty → `ANCHOR_GFS_ONLY` and `anchor "gfs_seamless"`;
  - past windows never ask for RRFS;
  - a 429 is never retried.

  Request counts are asserted. `docs/validation.md` gets a dated paragraph "Weather anchor, Dec 2026" with section
  1.1's finding and the one-point differences, saying plainly it is not a skill test. **One live check (F11), only if
  the daily allowance allows:** one Open-Meteo forecast request for one point with
  `models=ncep_nam_conus,gfs_seamless`. NAM is marked "Discontinued 2026-11-01", so its answer shows how a retired
  model answers. Record the HTTP status and the first 300 characters of the body in the report and the validation
  note. If the request is refused, say so.
- **M4 secrets and cache:** section 3.3 with tests:
  - refusal before any request for a header to a host outside its list;
  - every value masked in logs, errors and cache keys;
  - a fake third row in memory;
  - trim order, the 10-minute rule, pairs removed together, count-only logging;
  - **the four trimmed folders, and `firms/`, `floods/` and `open_meteo_usage.json` untouched**;
  - `cache status` listing every subfolder (F13).
- **Tests to add:** `test_weather_registry.py`, `test_model_contracts.py`, `test_secrets_table.py`,
  `test_cache_cap.py`; extended `test_weather_source.py` (anchor fallback, error answer), `test_spread_ensemble.py`
  (drivers / anchor in `forecast.json` and in the run summary).
- **Hand-offs:** the M1 commit message `brief 7 backend-foundations: M1 contracts` is the signal for every web role
  that imports the new types.

### 7.2 `web-foundations` (P0 web, 4 h)

- **Owns:**
  - new files: `web/src/hazards/**`, `web/src/map/mapModules.ts` (+ test), `web/src/state/page.ts` (+ test),
    `web/src/ui/page/**`, `web/src/ui/menu/AppMenu.tsx`, `web/src/ui/menu/appMenuState.ts` (+ tests),
    **`web/src/models/status.ts` (+ test)**, `web/src/styles/page.css`, `web/src/styles/appmenu.css`;
  - the slot stubs of section 5.3, including `ui/share/ExactViewSync.tsx`, until their owners start;
  - **`web/src/state/store.ts`, one change: the default run (section 5.1b, F1)**;
  - edits in: `web/src/App.tsx`, `web/src/extras/client.ts`, `web/src/location/CoordinateStrip.tsx`,
    `web/src/location/LocationCard.tsx`, `web/src/location/SearchBox.tsx`, `web/src/map/LeaderLabels.tsx`,
    `web/src/map/MapAttribution.tsx`, `web/src/map/MapControls.tsx`, `web/src/map/floodController.ts`,
    `web/src/map/mapController.ts`, `web/src/official/runtime.ts`, `web/src/state/flood.ts`,
    `web/src/state/floodNav.ts`, `web/src/state/history.ts`, `web/src/state/runtime.ts`, `web/src/state/selectors.ts`,
    `web/src/state/workspace.ts`, `web/src/ui/public/HazardSwitch.tsx`, `web/src/ui/shell/ForensicWorkspace.tsx`,
    `web/src/ui/shell/LayersPanel.tsx`, `web/src/ui/shell/OverviewChrome.tsx`, `web/src/ui/shell/handoff.ts`,
    `web/src/ui/shell/views.ts`, `web/src/ui/shell/PublicFireChrome.tsx`, `web/src/ui/shell/CommandFireChrome.tsx`,
    `web/src/ui/shell/PublicFloodChrome.tsx`, `web/src/ui/shell/CommandFloodChrome.tsx`, `web/src/ui/Header.tsx`,
    `web/src/ui/forensic-flood/FloodHeader.tsx`;
  - the existing tests of these files (including `state/store.test.ts`).
- **Does not own:** `web/src/api/**`, `web/src/ui/options.ts`, `web/src/scene/**`, anything backend.
- **M1 hazard table and default run:**
  - section 5.1. Acceptance: **the grep of section 5.1 prints only the 9 allowed lines**;
  - a test builds a fake third hazard row in memory and checks `mapChromeOf`, `eventOf`, `closeOthers` and the switch
    options;
  - every existing test green without changing its expectations (a test that named a literal may be changed to read
    the table, never to expect a different result);
  - section 5.1b: `models/status.ts` and the `store.ts` change, with the tests named there.
- **M2 `?page=`:** section 5.2. Acceptance:
  - `?page=glossary` opens the stub page over the map, **through a portal on `document.body`**;
  - Back and Esc close it, and focus returns to the opener;
  - focus lands on the `h1`, and Tab stays inside the page;
  - the app beneath is `inert`, while a tooltip on the page works;
  - the map is not remounted (a render-count test);
  - a reload with `?page=` opens it;
  - a history entry from before brief 7 still parses.
- **M3 menu and slots:** section 5.3 mounts, including `ExactViewSync` in `App.tsx`. Screenshots:
  `appmenu-command-desktop.png`, `appmenu-public-phone.png`, `page-stub-phone.png`.

### 7.3 `backend-ai-weather` (P1 backend, 5.5 h; after backend-foundations)

- **Owns:**
  - backend code: `backend/fire3d/weather/**` (handover; new `compare.py`, `outlook.py`, `synthetic.py`; `copy.py`
    additions), `backend/fire3d/api/weather_models.py`, `backend/fire3d/sources/weather.py`,
    `backend/fire3d/build/weather_bundle.py`, `backend/fire3d/spread/ensemble.py`, `backend/fire3d/types.py`,
    `backend/fire3d/config.py`, `backend/fire3d/contracts.py`;
  - the triple, additive only: `SPEC.md`, `web/src/api/types.ts`, `web/src/api/modelTypes.ts`;
  - **`web/src/api/__fixtures__/models/**`** (N12);
  - `backend/scripts/make_fixture.py`;
  - tests: `backend/tests/test_weather_compare.py`, `test_weather_outlook.py`, `test_weather_models_api.py`,
    `test_aifs_ensemble.py`, **`test_model_fixtures.py`**, `test_spread_ensemble.py`, `backend/tests/data/weather7/**`;
    `test_floods_fixture.py` and `test_serve_fixture.py` only if the fixture change needs them.
- **Does not own:** `api/app.py` (the router is already mounted), `cli.py`, `http.py`, `floods/**`, `api/live.py`,
  `ledger/**`, `backend/tests/conftest.py`, any web file other than the triple and its fixtures folder.
- **M1 AIFS end to end:**
  - recorded-sample tests through `OpenMeteoSource.ensemble("ecmwf_aifs025")`: 51 members, gusts absent, member keys;
  - **the "no past hours" test and `ENSEMBLE_PAST_HELD` (F18)**;
  - a timed 51-member run on `fixture-live` against the 240-second budget (reported; perturbed members allowed for the
    timing if the fixture has no live ensemble);
  - `AIFS_NOTE` in run warnings;
  - the ECMWF credit confirmed on ECMWF's page (one read), `{year}` filling (N4), `terms_checked` set.
- **M2 routes:**
  - `GET /api/weather-models` (allowed rows only);
  - `weather/compare.py` + `GET /api/incidents/{id}/model-compare` (section 3.4), **with day values at
    `sample_hours_utc` and the 3-hour against 6-hour test (F7)**;
  - fixture synthetic answers;
  - request count (4, plus RRFS only when HRRR is empty) and budget tests with a fake transport;
  - quota and one-model-failing tests; historical → `live_only`;
  - the example answers of section 3.4 and `test_model_fixtures.py` (N12).
- **M3 outlook:** `weather/outlook.py` + route. Tests:
  - thresholds at the boundary (15 % and exactly 6.7056 m/s count; N6);
  - local days across a DST change;
  - zero days, missing model days.
- **M4 count layers (cut line):** section 3.4. `make_fixture.py` adds them to `fx-001`; `test_spread_ensemble.py`
  checks that counts equal the members' arrivals; old runs without them still load.
- **Live check:** at most three Open-Meteo requests in all:
  - one AIFS ensemble request for one point with `past_days=3&forecast_days=10`, to see whether AIFS has past hours
    (F18);
  - one `model-compare` on a real live fire if one is built, else none.

  The report says plainly what could not be checked.

### 7.4 `web-glossary-cards` (P4 G2, 5 h; after web-foundations)

- **Owns:**
  - `web/src/ui/glossary/**` (incl. `GlossaryPage.tsx` from the stub, `glossaryTerms.ts`, `Term.tsx`, `withTerms.tsx`,
    tests);
  - `web/src/ui/layerinfo/**` (`LayerInfoButton.tsx`, `LayerInfoCard.tsx`, `howToRead.ts`, `layerInfoKeys.ts`, tests);
  - `web/src/ui/menu/GlossaryItem.tsx`;
  - legends and layer rows: `web/src/map/MapLegend.tsx`, `web/src/map/FloodLegend.tsx`,
    `web/src/ui/shell/LayersPanel.tsx`, `web/src/ui/shell/FloodLayersPanel.tsx`, `web/src/ui/LayersTab.tsx`,
    `web/src/ui/forensic-flood/FloodLayersTab.tsx`, `web/src/ui/public/FireKey.tsx`, `web/src/ui/public/FloodKey.tsx`;
  - `web/src/styles/glossary.css`, `web/src/styles/layerinfo.css`;
  - the existing tests of the files it edits.
- **Does not own:** `web/src/location/**`, `web/src/ui/shell/AnalysisDrawer.tsx`, `web/src/ui/AnalysisTab.tsx`, any
  state file, `web/src/api/**`, `web/src/models/**`.
- **API for later roles (CONTRACT §18.4):**
  - `<Term id>children</Term>`;
  - `withTerms(text: string): ReactNode`: wraps the first occurrence of each known term name; never inside
    `data-verbatim`; skips terms hidden in the current preset;
  - `<LayerInfoButton layer={LayerInfoKey} label />`;
  - `LayerInfoCard` renders tabs from `layerInfoTabs(layer)`, with only "How to read" now (web-data-health adds
    "Source").
- **M1 glossary:**
  - the 65 terms of section 6.5, with **the `views` field and the six model-only terms (F4)**;
  - **the NWS quotes for terms 23 and 24, the state note on 25 and 26, and term 53 (F17)**;
  - the page with search and `term=` scrolling, and the menu item;
  - official links checked once (dropped if they fail);
  - the Public test of section 5.5.
- **M2 layer cards** on every legend and layer row of section 5.5, texts of section 6.5, dotted terms in the places
  section 6.5 gives this role.
- **M3:**
  - phones (bottom sheet), reduced motion, keyboard (Enter / Esc / focus return);
  - wording-guard tests: banned phrases, neutral AI wording, every card has three lines, every `LayerInfoKey` used in
    a panel has a card.
- **Screenshots:** `glossary-desktop.png`, `glossary-phone.png`, `glossary-public-desktop.png` (no AI terms),
  `layer-card-command.png`, `layer-card-public-flood-phone.png`, `layer-card-forensic.png`.

### 7.5 `web-odds-links` (P4 A1 + E2 link, 4.5 h; after web-foundations)

- **Owns:**
  - `web/src/ui/odds/**`, `web/src/share/**`, `web/src/ui/share/**` (incl. `SharedViewBanner.tsx` and
    `ExactViewSync.tsx` from the stubs), `web/src/ui/menu/ShareItem.tsx`;
  - location files: `web/src/location/CommandReadout.tsx`, `web/src/location/describe.ts`,
    `web/src/location/locationCheck.ts`, `web/src/location/types.ts`, `web/src/location/useLocationCheck.ts`;
  - scene files: `web/src/scene/overlays/SceneOverlays.tsx`, `web/src/scene/probe/ProbeDriver.tsx`,
    `web/src/scene/sceneStore.ts` (probe fields, additive);
  - state files: `web/src/state/runtime.ts`, `web/src/state/workspace.ts`, `web/src/state/history.ts`;
  - `web/src/ui/Menus.tsx`, `web/src/ui/forensic-flood/FloodHeader.tsx`;
  - `web/src/styles/odds.css`, `web/src/styles/share.css`;
  - the existing tests of these files.
- **Does not own:** `web/src/state/store.ts` (uses `selectForecast` and `setTimeMs` as they are),
  `web/src/state/flood.ts` (uses its setters), `web/src/models/**` (imports `status.ts`), `web/src/lib/plainLanguage.ts`,
  any chrome file.
- **M1 odds dots:**
  - `OddsDots({ k, n, stops?, size? })` in `ModelLine` and `More`, and in the Forensic hover;
  - counts from `burn_probability × members` (exact) and the count layers when present (D12); zero wording;
  - **the "In testing: not yet scored" tag on the readout's "More" run line, from `models/status.ts` `isShadowRun`
    (F8b)**;
  - **`SceneOverlays.tsx` 187 switched to `useOpenEvent()` (section 5.1)**.

  Tests:
  - rounding (a fraction that is not a whole count shows no dots);
  - 31 and 51 layouts;
  - the zero sentence;
  - stops only with layers, from **synthetic count layers** in unit tests;
  - the tag for an AIFS run and an RRFS-anchored run;
  - no Public mount.
- **M2 exact-view link:** section 5.4:
  - build, parse and apply for fire, flood, overview and Forensic, applied through `ExactViewSync` (F8d);
  - the privacy rule, the banner, `RUN_GONE` / `STEP_GONE`;
  - **`fstep` in cursor ms (N2)**, and **no `run=` from Public (F4)**.

  Tests: round trips for every parameter; a device or address selection never reaches the link; the Public link test
  of section 5.4.
- **M3:** phones, reduced motion, lint unchanged at 55 (the scene files).
- **Screenshots:** `odds-command-desktop.png`, `odds-command-phone.png`, `odds-forensic-hover.png`,
  `shared-banner-command.png`, `shared-banner-flood-phone.png`. The +24 / +48 h stops show in a screenshot only when
  `fixture-live` has the count layers. These come from backend-ai-weather's M4, a cut line, and this role does not
  depend on that role. If its M4 commit is in `git log`, remake the fixtures (`make_fixture.py`) before the shots.
  Otherwise the shots show the end stop only, and the final check takes the stops screenshot (F8c).

### 7.6 `backend-ledger` (small P2 backend, 7 h; after backend-ai-weather)

- **Owns:**
  - `backend/fire3d/ledger/**`, `backend/fire3d/api/ledger.py`, `backend/fire3d/api/live.py`;
  - `backend/fire3d/floods/live.py`, `backend/fire3d/floods/build.py`;
  - `backend/fire3d/spread/ensemble.py` (the hook and the `ledger` parameter);
  - `backend/fire3d/weather/compare.py` (one hook line);
  - `backend/fire3d/cli.py`, `backend/fire3d/config.py`;
  - the triple, additive only: `backend/fire3d/contracts.py`, `SPEC.md`, `web/src/api/types.ts`,
    `web/src/api/modelTypes.ts`;
  - **`web/src/api/ledger.ts`** (moved from web-scorecard: F8a) and **`web/src/api/__fixtures__/ledger/**`** (N12);
  - `backend/scripts/validate_us_fires.py` and `backend/fire3d/spread/validate.py` (pass `ledger=False`);
  - **`backend/tests/conftest.py`** (the two additive changes of section 3.5: F6);
  - tests: `backend/tests/test_ledger_*.py` (incl. `test_ledger_isolation.py` and `test_ledger_fixtures.py`),
    `test_scorecard.py`, `test_live_housekeeping.py`, `test_floods_live.py`, `test_floods_build.py`.

  `README.md` is **not** owned: the orchestrator adds the backup advice.
- **Does not own:** `api/app.py`, `http.py`, `weather/registry.py`, `build/pipeline.py`, any web file other than the
  triple, `api/ledger.ts` and its fixtures folder.
- **M1 store and fire hook:**
  - sections 3.5 and 4.6, **with `mode` (D15), WAL and the busy timeout (D8), `model_status` as the lowest status
    (D2), and config read at call time**;
  - **the conftest changes and `test_ledger_isolation.py` (F6), in the same commit as the hook**;
  - a frozen-record test: a recorded run gives the same record and checksums for ever;
  - a failing ledger does not fail `run_forecast` (monkeypatched to raise);
  - **a hindcast (`start_ms` given) is recorded as `historical`**;
  - **the size measurement (section 3.5)**.
- **M2 live loop, flood and weather hooks:**
  - **`api/live.py`: `_newest_forecast`, `needs_forecast` and `prune_live_forecasts` per section 3.5 (F1), with
    tests**;
  - `prune_live_forecasts` records before deleting;
  - gauge forecasts per new issue, NWM series deduplicated, `weather_at_fire` per model run, with `mode` from the
    bundle;
  - tests with the `fixture-flood` gauges and a fake comparison fetch.
- **M3 cap, thinning, removal:**
  - tests for each rule, including the 80 % warning in `ledger status` and `LedgerTotals.warn`;
  - `ledger remove --provider open-meteo` removes their payloads and hides their records.
- **M4 shadow first, scorecard and web client:**
  - `promotions.jsonl` (initial lines for allowed models; a status change in code appends one);
  - model cards (section 6.4; allowed rows only);
  - `GET /api/scorecard` (live counts `mode = live` only; `historical_runs`), `GET /api/ledger` (with the `mode`
    filter), `GET /api/ledger/{id}`;
  - an endpoint contract test;
  - the scorecard with an empty ledger, a missing ledger folder and `FIRE3D_LEDGER=0`;
  - **`web/src/api/ledger.ts` and the example answers with `test_ledger_fixtures.py` (F8a, N12)**.
- **Cut line:** `ledger remove --provider` (M3) may move to the orchestrator if time runs short (F15). Everything else
  is in.
- **CLI check:** `ledger backfill` on the fixtures records `fixture-live`'s `fx-001` and `fixture-flood`'s gauge
  forecasts, so the Scorecard has rows for the screenshots.

### 7.7 `web-model-compare` (P1 web, 5.5 h; after web-foundations, backend-ai-weather, web-glossary-cards)

- **Owns:**
  - `web/src/models/**`:
    - `registry.ts`: `useWeatherModels()`, `modelStatusTag(id)`;
    - **`labels.ts`, the one web model table (F9)**;
    - `status.ts` by handover from web-foundations: the two id lists only, if the drift test needs it;
  - `web/src/api/models.ts`: `getWeatherModels`, `getModelCompare`, `getFireWeatherOutlook`, built on `api/client.ts`
    `fetchJson` like `api/floods.ts`;
  - `web/src/state/modelCompare.ts`;
  - `web/src/ui/models/**`: `ModelCompare.tsx`, `ModelCompareChart.tsx`, `OutlookStrip.tsx`,
    `OfficialFireWeatherBlock.tsx`, `modelCopy.ts`, tests;
  - `web/src/ui/AnalysisTab.tsx`, `web/src/ui/options.ts`, `web/src/lib/plainLanguage.ts`,
    `web/src/lib/dataCredits.ts`, `web/src/ui/DataCredits.tsx`;
  - `web/src/ui/Charts.tsx` (credit under the chart for ECMWF drivers only);
  - `web/src/ui/shell/AnalysisDrawer.tsx`;
  - `web/src/ui/shell/LayersPanel.tsx` (the run-row tag only, after web-glossary-cards);
  - `web/src/styles/models.css`;
  - the existing tests of these files.
- **Does not own:** `web/src/state/store.ts` (web-foundations made the default-run change), `web/src/official/**`
  (uses its helpers), location files, scene files, `web/src/api/__fixtures__/**` (reads them).
- **M1 choice and labels:**
  - **`models/labels.ts` (section 6.2), with `options.ts`, the AnalysisTab select and `plainLanguage.ts` reading it**;
  - **`weatherSourceName` with the RRFS and AIFS tokens and the three test cases (F10)**;
  - **`labels.test.ts` against `__fixtures__/models/weather-models.json`, including `status.ts`'s lists (F9)**;
  - the AIFS option with the tag in the Forensic selector (member count 51);
  - the tag on AIFS runs and RRFS-anchored runs (`isShadowRun`, from the summary's `ensemble` and `anchor`: F3) in
    `LayersPanel`'s run list and `AnalysisTab`'s run list;
  - `ensemblePhrase`;
  - credits from `forecast.weather.drivers`: ECMWF's line when an ECMWF driver is in the run; the Open-Meteo link stays.
- **M2 comparison panel:**
  - in the Command drawer (fire, live; Command preset only) and the Forensic Analysis tab, **as the closed disclosure
    of D14**;
  - the chart in SVG: bands per model, the AI band hatched with a dashed middle line, physics bands solid, HRRR / RRFS
    thin neutral lines; no new colours (`--chart-forecast` and greys);
  - day sentences; the thresholds line with the sample hours; the table alternative; all states of section 6.2.

  Tests: from the example answers in `__fixtures__/models/`.
- **M3 official block + outlook strip:**
  - the official block first (`official/fireWeather.ts` `listedAlerts`, verbatim), the model outlook second, in
    separate boxes with separate headings;
  - **the AIFS row behind the switch, off by default (D14), and the 6-hour legend line (F7)**;
  - zero wording; the legend with thresholds.
- **M4:**
  - phones, reduced motion;
  - the Public guard test of section 5.5, **including the AIFS-newest manifest (F1)**;
  - the credits test (ECMWF line present whenever an ECMWF model is drawn).
- **Screenshots:** `compare-command-closed.png` (the closed disclosure), `compare-command-desktop.png`,
  `compare-command-phone.png`, `compare-forensic.png`, `outlook-command-desktop.png` (switch off),
  `outlook-aifs-on.png`, `aifs-selector-forensic.png`, `public-fire-no-ai.png`.

### 7.8 `web-data-health` (P4 I1, 4.5 h; after web-glossary-cards and backend-ledger)

- **Owns:**
  - `web/src/ui/health/**`: `DataHealthPanel.tsx` from the stub, `healthModel.ts`, `healthCopy.ts`, tests;
  - `web/src/ui/menu/DataHealthItem.tsx`;
  - `web/src/ui/layerinfo/**`, by handover from web-glossary-cards: new `SourceTab.tsx`, `layerSources.ts`, and the
    tab hook in `LayerInfoCard.tsx`;
  - `web/src/styles/health.css`.
- **Does not own:**
  - `web/src/api/**`: it uses `getLiveStatus`, `getFloodStatus`, the extras sources client, `getAccuracyRegions` and
    backend-ledger's `getLedgerRecord`;
  - `web/src/ui/shell/dataStatus.ts`: it uses `buildDataStatus` and `officialRows`;
  - any chrome, legend or panel file: web-glossary-cards already mounted the "i".
- **M1 health model:**
  - **the rows of the section 6.6 table, with the field behind each column**;
  - state words of section 6.6; Public hides Model rows;
  - pure tests for every state and every row kind, built from the example answers (`__fixtures__/floods/`,
    `__fixtures__/ledger/`) and literal `LiveStatus` objects.
- **M2 panel:** right sheet on desktop, bottom sheet on phones.
- **M3 Source tab** on every layer card:
  - issuer, kind, times, detail, limits, licence and credit, from `lib/dataCredits.ts` and the `extras` sources;
  - model layers show the receipt from `forecast.weather.drivers` and `anchor`, with the tag from `status.ts`;
  - the ledger record link in Command / Forensic only, through `getLedgerRecord` (F8a).
- **Screenshots:** `health-command-desktop.png`, `health-public-phone.png`, `source-tab-forecast-command.png`,
  `source-tab-satellite-flood.png`.

### 7.9 `web-scorecard` (small P2 web, 2.5 h; after web-foundations, backend-ledger)

- **Owns:**
  - `web/src/ui/scorecard/**`: `ScorecardPage.tsx` from the stub, `ScorecardTable.tsx`, `ModelCards.tsx`,
    `scorecardCopy.ts`, tests;
  - `web/src/state/scorecard.ts`, `web/src/ui/menu/ScorecardItem.tsx`;
  - `web/src/ui/RegionAccuracy.tsx` (+ its test);
  - `web/src/styles/scorecard.css`.

  `web/src/api/ledger.ts` is no longer owned here: backend-ledger writes it (F8a).
- **Does not own:** `web/src/api/**` (uses `getScorecard`, `getLedger`).
- **M1 page:**
  - **one page with no tabs, in the order of section 6.4 (N9)**;
  - the back-test table from `Scorecard.backtest`: bars in one neutral colour, counts beside every number, kinds, area
    error words per N3;
  - the live block (mode live only) and the official block, kept apart; **the back-tests line (D15)**;
  - states of section 6.4, the ledger line **with the 80 % warning**, the rules line;
  - `preset=public` hides shadow rows.
- **M2 model cards:** they open from a row or `?page=scorecard&model=<id>`, with history.
- **M3:**
  - phones (one card per row), reduced motion;
  - links from the menu and `RegionAccuracy` (not in Public);
  - tests for the three empty states, from `__fixtures__/ledger/`.
- **Screenshots:** `scorecard-desktop.png`, `scorecard-phone.png`, `model-card-aifs.png`.

## 8. Schedule

### 8.1 Scheduling rule (at most two agents at once)

A free slot goes, in order, to (1) a pending fix, (2) a pending review, (3) the next role whose `depends_on` roles are
built, reviewed and fixed, ties broken by the order of the table in section 7. Two roles may overlap only when no
dependency path joins them (their `owns` are then disjoint: Appendix A). Web roles that need backend data before their
backend role is fixed build against the contract types and fixture answers, and switch to the real route when that
role's milestone commit is in `git log` (`backend-ai-weather: M2 routes`, `backend-ledger: M4 shadow first`). In
the schedule below every web role starts after the backend role whose routes it reads has been fixed, so this is only
needed if the order changes. The example answers in `web/src/api/__fixtures__/` are the fixture answers (N12).

### 8.2 Simulated schedule (plan hours; a review 0.5 h and a fix 0.75 h after each role)

Re-simulated after the revision with the rule of section 8.1 (a script over `plan7-roles.json`):

| Slot A | Slot B |
|---|---|
| 0:00 `backend-foundations` → 7:30; review, fix → 8:45 | 0:00 `web-foundations` → 4:00; review, fix → 5:15 |
| 8:45 `backend-ai-weather` → 14:15; review, fix → 15:30 | 5:15 `web-glossary-cards` → 10:15; review, fix → 11:30 |
| 15:30 `backend-ledger` → 22:30; review, fix → 23:45 | 11:30 `web-odds-links` → 16:00; review, fix → 17:15 |
| 23:45 `web-data-health` → 28:15; review, fix → 29:30 | 17:15 `web-model-compare` → 22:45; review, fix → 24:00 |
| | 24:00 `web-scorecard` → 26:30; review, fix → 27:45 |

Then the orchestrator's integration and final check (about 2.5 h): **about 32 plan hours** after the start (27.75 in
the first plan). The total work is about 57 agent hours, so two slots cannot finish much before 28.6 hours; the
backend chain (backend-foundations → backend-ai-weather → backend-ledger) is the critical path.

### 8.3 Finish estimate

Calibration: in briefs 5 and 6 a role planned at 4-5 h took about 1-1.2 h of wall clock from its first commit to its
report, and its review and fix about as long again (`code-integration.md` "Words used here"); brief 6's four roles took
4.7 h. With that factor (about 0.5) and the same order: **most likely about 16 hours after the build starts**. If the
build starts at about **18:00 UTC Dec 10** (after the critique and revision), that is **about 10:00 UTC Friday Dec 11
(2 AM PST)**. The range is about 07:00 UTC to 21:00 UTC Dec 11 (11 PM Dec 10 to 1 PM Dec 11 PST), for −20 % / +35 % on
every step plus up to 5 hours of usage-limit pauses. Milestones to report: contracts in (backend-foundations M1, about
1 h in), P0 done (both foundations fixed), AIFS and the comparison routes (backend-ai-weather M2), glossary and cards,
odds and links, the ledger, the comparison panel, data health, the scorecard, finished.

## 9. Risks and fallbacks

| # | Risk | Mitigation / fallback |
|---|---|---|
| R1 | HRRR stops on Open-Meteo during or soon after the build | D3 fallback to RRFS with `ANCHOR_RRFS_USED`; GFS after that; tests with recorded empty-HRRR answers; the ledger records the anchor per run; README and validation note say it |
| R2 | RRFS humidity differs a lot from HRRR (14 points wetter at today's point) | RRFS only when HRRR is empty, labelled "In testing"; never silent; later scoring decides |
| R3 | Open-Meteo refuses the shared cloud address | recorded samples for every test; fixture synthetic answers for the web; at most three live requests per role; reports say what could not be checked |
| R4 | More models, more Open-Meteo calls on the user's Mac | comparison: 4 requests per live fire per 6 h (a fifth, RRFS, only when HRRR is empty), only when someone opens the Analysis drawer or tab, counted on the existing soft cap, refusing politely; AIFS fire runs only on request; no background shadow runs |
| R5 | 51 AIFS members exceed the 240-second budget and fall to half resolution | timed in backend-ai-weather M1; the existing fallback and its warning stay; the report gives the numbers |
| R6 | "AI" read as "better", or agreement read as reassurance | neutral strings of section 6 only; wording-guard tests ban "better", "smarter", "advanced", "more accurate" near model names and the two banned phrases; "Models can agree and still be wrong." |
| R7 | AIFS leaks into Public, or becomes a default | registry status + the Public guard tests of section 5.5 (chromes, glossary, share link, data health, scorecard); Public shows no model output already; the default run is never a shadow run (D16) and the live loop ignores shadow runs (section 3.5) |
| R8 | Official and model fire weather merged | separate boxes, headings and copy files; official text in `data-verbatim`; a test asserts the two blocks are separate elements and the model block never contains an NWS product name as its own claim |
| R9 | The ledger fills the disk (only ~28 GB free on the Mac), or the cap drops payloads nobody scored | 1 GB cap, thinning, payloads compact, small records kept; the measured days to the cap in backend-ledger's report; the 80 % warning in `ledger status` and on the Scorecard; the cap can be raised (`FIRE3D_LEDGER_MAX_MB`); README backup advice (orchestrator) |
| R10 | A ledger failure breaks forecasts or flood refreshes | every hook in `try`, logged, never raised; tests with a raising ledger |
| R11 | Hot shared files collide (chromes, `App.tsx`, `LayersPanel.tsx`, the triple) | web-foundations mounts slots up front; one owner per file per wave; `depends_on` orders every shared file (Appendix A); the triple has one backend owner at a time |
| R12 | The 34-line hazard refactor changes behaviour | no expectation changes allowed in existing tests; the fake-third-hazard test; fire and flood screenshots in the final check compared with brief 6's |
| R13 | Dots look exact where counts are not | D12: dots only for exact counts; stops only with count layers |
| R14 | Links leak a home address or device location | D11 privacy rule with tests; the toast says what was left out |
| R15 | Glossary or card text says something untrue | fixed text written once, reviewed by the role's reviewer against README and the sources; official links checked once and dropped if they fail |
| R16 | ECMWF's credit wording differs from the research quote | backend-ai-weather reads ECMWF's page and the registry follows it; the change is noted |
| R17 | Lint baseline grows in `src/scene` (web-odds-links edits three scene files) | the role runs lint before and after; any new warning is fixed in its own code |
| R18 | Usage-limit pauses stop a role mid-way | milestones committed and pushed; progress notes; the next agent resumes from `git log` |
| R19 | Two agents commit at once | explicit paths only, `git pull --no-rebase` on rejection, `index.lock` wait |
| R20 | Tests write into the real `data/ledger/` | the autouse fixture and `tmp_data_dir` patch `LEDGER_DIR`; the ledger reads config at call time; `test_ledger_isolation.py` (F6) |
| R21 | The models look as if they disagree only because AIFS steps every 6 hours | days compared at 00/06/12/18 UTC only; the 3-hour against 6-hour test; the outlook legend line (F7) |
| R22 | Open-Meteo answers a retired model with an error that also loses GFS | one `gfs_seamless` retry on a 4xx, then RRFS; tests for both answer shapes; one NAM request shows the real shape (F11) |

## 10. Screenshot list for the final check (orchestrator; desktop 1440 × 1000 and phone 390 × 844, SwiftShader)

1. Command fire (`fixture-live`, remade with the count layers if backend-ai-weather's M4 is in), readout with a
   selected point: odds dots, end stop and +24 / +48 h stops (F8c). The readout's run line carries the tag when an
   AIFS run is picked.
2. The same on a phone (bottom sheet).
3. Forensic fire hover with the dots strip.
4. Command Analysis drawer: "Do the weather models agree?" closed (with the tag line), then open (fixture synthetic
   answer), day sentences, the thresholds line with the sample hours, credits.
5. Command Analysis drawer: official fire-weather block above the model outlook strip, with the AIFS switch off and
   then on.
6. Forensic Analysis tab: the ensemble select open with "ECMWF AIFS 51 (AI)" and the tag; the run list with an AIFS run.
7. Public fire (`fixture-live`) with an AIFS run selected: no AI, AIFS or "In testing" text anywhere (desktop and
   phone), and the Public glossary page with no model-only terms. Command fire with an AIFS run newest in the manifest
   opens the GFS run by default.
8. Scorecard page (desktop, one page, no tabs) with back-tests and the ledger rows after `ledger backfill`; model
   card for AIFS.
9. Scorecard on a phone.
10. Glossary page (desktop) and on a phone at `?page=glossary&term=ensemble`.
11. Layer "i" card in Command (forecast layer: How to read and Source tabs with the receipt).
12. Layer "i" card in Public flood on a phone (satellite water).
13. Data health panel in Command (desktop) and in Public on a phone (no model rows).
14. Shared-view banner after opening a copied link (Command fire; flood on a phone).
15. AppMenu open in Command (four items) and in Public (three items).
16. Reduced motion (`--reduced-motion`): Command readout with dots, a page opening, the data-health sheet.
17. Regression set of brief 6: Public fire, Command fire, Public flood, Command flood, Forensic fire, Forensic flood
    (unchanged apart from the AppMenu pill).

The final check's summary also tells the user four things:
- `web/index.html` loads two fonts from Google Fonts. That is not Google data, and nothing in brief 7 adds it (N8;
  `code-integration.md` §10 item 2);
- the reading of "behind a choice or a switch" (D14);
- the measured ledger days to its cap (D7);
- the results of the two single live checks (NAM, AIFS past hours), or that they could not be made.

## 11. Tests at risk (update deliberately, in the same commit as the change)

- `backend/tests/test_contracts.py`, `test_endpoint_contracts.py` (EnsembleKind grows; new optional fields; new routes).
- `backend/tests/test_weather_source.py` (anchor fallback adds a request only when HRRR is empty; request counts).
- `backend/tests/test_spread_ensemble.py` (`forecast.json` gains `weather.drivers` / `anchor`, optional count layers).
- `backend/tests/test_live_housekeeping.py` (prune records before deleting; shadow runs kept apart and ignored by
  `needs_forecast`).
- `backend/tests/conftest.py` (the ledger's autouse fixture; `tmp_data_dir` patches `LEDGER_DIR`).
- `backend/tests/test_api.py` line 322 (`weathernext` still 422; keep).
- `backend/tests/test_config.py`, `test_http.py` (secrets table; masking).
- `web/src/ui/shell/views.test.ts`, `state/workspace.test.ts`, `state/history.test.ts`, `state/flood.test.ts`
  (hazard table; page entries) — results must not change.
- `web/src/state/store.test.ts` (the default run skips shadow runs; a job's result still opens).
- `web/src/location/CommandReadout.test.ts`, `describe.test.ts` (dots under the sentence; wording kept).
- `web/src/lib/plainLanguage.test.ts`, `lib/dataCredits.test.ts`, `ui/AnalysisTab.test.ts` (AIFS label, credits;
  `weatherSourceName` gains RRFS and AIFS; the labels come from `models/labels.ts`).
- `web/src/ui/RegionAccuracy.test.ts` (the scorecard link, not in Public).
- `web/src/lib/fileNames.test.ts` (new files; no case-only duplicates).

## Appendix A. Ownership check

Checked by a script over `docs/redesign/plan7-roles.json` after the revision. It checks three things:
- every `depends_on` id exists;
- there is no cycle;
- for every pair of roles with no dependency path between them, no `owns` entry of one can name a file of the other.
  Folders (`/**`) and patterns (`test_ledger_*.py`) are matched as such.

A negative test, with an overlap, an unknown id and a cycle added, made it fail as it should.

**Dependency edges:**
- BF → BAI → BL;
- BL → WS and BL → WDH (new: F8a);
- BAI → WMC;
- WF → WGC → WMC;
- WGC → WDH;
- WF → WOL;
- WF → WS.

**Pairs with no path between them (they may overlap; 18 pairs) and why their files are disjoint:**

| Pair | Why disjoint |
|---|---|
| BF ∥ WF | BF: backend + `web/src/api/types.ts`, `api/modelTypes.ts`, `ui/options.ts`; WF: hazards, page, menu, `models/status.ts`, `state/store.ts`, chromes and the hazard-check files; WF owns nothing under `web/src/api/**` |
| BF ∥ WGC, BF ∥ WOL | neither touches `api/**`, `ui/options.ts` or backend |
| BAI ∥ WF, BAI ∥ WGC, BAI ∥ WOL | BAI is backend + the two triple files + `web/src/api/__fixtures__/models/**` + `backend/scripts/make_fixture.py`; no web role here touches them |
| BL ∥ WF, BL ∥ WGC, BL ∥ WOL, BL ∥ WMC | BL is backend + `conftest.py` + the two triple files + `web/src/api/ledger.ts` + `__fixtures__/ledger/**`; WMC owns `api/models.ts` only, and reads the fixtures |
| WGC ∥ WOL | WGC: glossary, layerinfo, legends, layer panels, FireKey / FloodKey; WOL: odds, share, location files, three scene files, `state/runtime|workspace|history.ts`, `Menus.tsx`, `FloodHeader.tsx` |
| WGC ∥ WS | WS: scorecard, `state/scorecard.ts`, `ScorecardItem`, `RegionAccuracy.tsx` |
| WOL ∥ WMC | WMC: `models/**`, `api/models.ts`, `state/modelCompare.ts`, `ui/models/**`, `AnalysisTab.tsx`, `options.ts`, `plainLanguage.ts`, `dataCredits.ts`, `DataCredits.tsx`, `Charts.tsx`, `AnalysisDrawer.tsx`, `LayersPanel.tsx`; WOL imports `models/status.ts` but does not edit it |
| WOL ∥ WS, WOL ∥ WDH | WDH: health, `DataHealthItem`, layerinfo |
| WMC ∥ WDH | `LayersPanel.tsx` (WMC) and `layerinfo/**` (WDH): the panel imports `LayerInfoButton`, but neither edits the other's file |
| WMC ∥ WS, WDH ∥ WS | see the lists above |

**Handed-over files** (ordered roles):
- the triple: BF → BAI → BL;
- `weather/**`, `sources/weather.py`, `spread/ensemble.py`, `config.py`, `contracts.py`, `SPEC.md`: BF → BAI → BL;
- `cli.py`, `spread/validate.py`: BF → BL;
- `ui/options.ts`: BF → WMC;
- `LayersPanel.tsx`: WF → WGC → WMC;
- `models/status.ts`: WF → WMC (its two id lists only);
- `state/runtime.ts`, `state/workspace.ts`, `state/history.ts`, `FloodHeader.tsx`: WF → WOL;
- `layerinfo/**`: WGC → WDH;
- the stubs of 5.3: WF → their owners.

**Owned by one role only** (were unowned or frozen in the first plan):
- `web/src/state/store.ts`: WF, one change (F1);
- `backend/tests/conftest.py`: BL, additive (F6);
- `web/src/api/ledger.ts`: BL (F8a);
- `backend/tests/test_endpoint_contracts.py`: BF, only if needed.

**Frozen for every role:**
- `CLAUDE.md`, `README.md` (orchestrator only);
- `docs/redesign/BRIEF-7.md`, `PLAN-7.md`, `plan7-roles.json`, `ROADMAP-7.md`, `audit-7/**`;
- `web/package.json`, `web/package-lock.json`, `backend/pyproject.toml`, `backend/uv.lock`, `web/index.html`;
- `web/src/api/client.ts`;
- `backend/fire3d/build/pipeline.py` (no role needs it now that background shadow runs are dropped);
- `web/src/ui/shell/dataStatus.ts` (WDH reads it).

## Appendix B. Live check log (2026-12-10)

- 16:0x UTC: read `https://open-meteo.com/en/docs/gfs-api` (one GET of the page and one WebFetch of the same page) and
  `https://open-meteo.com/en/docs/historical-forecast-api` (one GET): quotes in section 1.1.
- 16:08:19 UTC: Open-Meteo forecast request, connection reset by the proxy (no answer received).
- 16:08:49 UTC: the same request, HTTP 200 (saved as `audit-7/samples/open-meteo-hrrr-rrfs-2026-12-10.json`).
- 16:09:32 UTC: Open-Meteo ensemble request for `ecmwf_aifs025`, HTTP 200 (saved as
  `audit-7/samples/open-meteo-aifs-ensemble-2026-12-10.json`).
- User-Agent `Disaster Mapping research prototype`; no key; nothing else requested.

## Appendix C. Critique log (plan reviser, 2026-12-10)

The critique (`docs/redesign/plan7-critique.md`, commit 4093fc9) has one blocker, ten major findings, nine minor
findings and twelve nits. Before deciding, the reviser re-checked the code evidence for each (section 1.3).

**The outcome:**
- **Applied as proposed:** the blocker, every major finding and every minor finding, with three small differences
  below (F1, F9, F12).
- **Applied in part:** F16 (the ledger cap stays at 1 GB) and F20 (said plainly; no loop fetch).
- **Not applied:** one nit (N10), because the element it names is not mounted anywhere.

CONTRACT §18 was updated to match. The role list is in `plan7-roles.json`, and Appendix A's ownership check was
re-run over it.

| # | Severity | Outcome | Where in this plan |
|---|---|---|---|
| F1 | blocker | Applied. The backend part is as proposed. The web part goes to **web-foundations** instead of web-model-compare (reason 1). | D4, D16, §1.3, §3.5 "The live loop and shadow runs", §5.1b, §5.5, §7.2 M1, §7.6 M2, §7.7 M4 |
| F2 | major | Applied: the row is dropped. The guard is tested with a fake row in memory. The API, the model cards and `promotions.jsonl` use allowed rows only. `allowed` and `not_allowed_reason` leave `WeatherModelInfo`, because a served row is always allowed; they stay on the backend dataclass. | D1, §3.1, §4.2, §6.1, §6.4, §7.1 M2 |
| F3 | major | Applied. `ForecastSummary.anchor` is added; the anchor is never None (`gfs_seamless`); the three fire types get a parity test. | §3.2, §4.1, §7.1 |
| F4 | major | Applied. Each Public test is owned by the role that owns the code, rather than all of them by web-model-compare (reason 2). | D17, §5.4, §5.5, §6.5, §7.4, §7.5 |
| F5 | major | Applied. Back-tests are **recorded with `mode: "historical"` and counted apart**, never in the live counts (reason 3). | D15, §3.5, §4.3, §4.4, §4.6, §6.4, §7.6 |
| F6 | major | Applied. The autouse fixture points `LEDGER_DIR` at a temporary folder and leaves the ledger on, so every forecast test also exercises the guarded hook. | §3.5, §4.5, §7.6 M1, R20 |
| F7 | major | Applied. The outlook still counts each model on its own hourly values, since models are not compared there. It gets the legend line the critique asked for. | D5, D6, §3.4, §4.2, §6.2, §7.3 M2, R21 |
| F8 | major | Applied, all four parts. (a) `api/ledger.ts` moves to backend-ledger, and web-data-health depends on it. (b) `models/status.ts` comes from web-foundations, and web-odds-links tags the readout. (c) Unit tests use synthetic count layers, and the stops screenshot follows the count layers or moves to the final check. No dependency is added, because M4 is a cut line. (d) There is an `ExactViewSync` slot. | §5.1b, §5.3, §5.4, §7.5, §7.6, §7.8, §10 item 1 |
| F9 | major | Applied. The drift test is a chain instead of a Python parse of TypeScript (reason 4). | §3.4, §6.2, §7.3, §7.7 M1 |
| F10 | major | Applied, with the three test cases. | §6.2, §7.7 M1 |
| F11 | major | Applied, and made wider: the `gfs_seamless` retry covers both segments, a 429 is never retried, and a new warning `ANCHOR_RRFS_AFTER_ERROR`. The single NAM request is backend-foundations' (M3). | D3, §1.1, §3.2, §6.1, §7.1 M3, R22 |
| F12 | minor | Applied. The comparison panel is a closed disclosure (the critique's option a), and the outlook's AIFS row sits behind a switch that is off (option b, for the outlook only) (reason 5). | D14, §5.5, §6.2, §7.7 |
| F13 | minor | Applied. `floods/` is not trimmed: those files are inputs of flood bundles. The trade-off is documented, and no last-read file is built. | D7, §1.3, §3.3, §4.5, §7.1 M4 |
| F14 | minor | Applied. Both greps are exact and their allowed lines are named (counts checked: 42 and 20 lines today). The table of data-health rows and columns is in the plan, and the places for dotted terms are listed per role. | §1.3, §5.1, §6.5, §6.6, §7.1 M2, §7.2 M1 |
| F15 | minor | Applied. backend-foundations 7.5 h and backend-ledger 7 h; the others +0.5 h for their new items. M5 is dropped and `ledger remove --provider` is a cut line. The schedule was re-simulated: about 32 plan hours, so about 16 h of wall clock. | §0, §3.5, §7, §8.2, §8.3 |
| F16 | minor | Applied in part. The measurement, the 80 % warning, the lowest status, and WAL with a timeout are in. **The cap stays at 1 GB** (reason 6). | D2, D7, D8, §3.5, §4.3, §6.4 |
| F17 | minor | Applied. The NWS text is quoted only when the page is fetched once, never from memory. | §6.5 terms 23-26 and 53, §7.4 M1 |
| F18 | minor | Applied, both: the test with `ENSEMBLE_PAST_HELD`, and `past_days=3` on backend-ai-weather's one live AIFS request. | §1.1, §3.4, §6.1, §7.3 |
| F19 | minor | Applied: the page renders through a portal, with focus, Tab and Esc tests. Toasts stay inside the inert root; they are still visible and close themselves. | §5.2, §7.2 M2 |
| F20 | minor | Applied in part: the plan says that the AIFS weather record grows only for fires someone opens. No loop fetch (reason 7). | D4, §3.4 |
| N1 | nit | Applied. The SPEC section is §5.5, and SPEC 34-35 is reworded at backend-foundations M1. | §4, §7.1 M1 |
| N2 | nit | Applied: `fstep=<cursor ms>`, minute-rounded. | §5.4, §7.5 M2 |
| N3 | nit | Applied. A middle band, "About the right size (middle case)", covers 0.95 < r < 1.05. | §6.4 |
| N4 | nit | Applied: the credit holds `{year}`, filled in from the run's or the answer's time. | §3.1, §6.1, §7.3 M1 |
| N5 | nit | Applied: 4 requests, plus RRFS only when HRRR is empty. | §3.4, §4.4, R4, CONTRACT §18.2 |
| N6 | nit | Applied: 15 mph = 6.7056 m/s is the constant. | D6, §4.2, §7.3 M3 |
| N7 | nit | Applied: `docs/redesign/plan7-roles.json`. | Appendix A |
| N8 | nit | Applied: the final summary tells the user about the Google Fonts in `web/index.html`. | §1.3, §10 |
| N9 | nit | Applied: the Scorecard has no tabs, and the `tab` page parameter is removed. | §5.2, §6.4, §7.9 |
| N10 | nit | **Not applied** (reason 8). | — |
| N11 | nit | Applied, by dropping M5 (F15). | §3.5 |
| N12 | nit | Applied: example answers from backend-ai-weather and backend-ledger, each checked by a backend test. | §3.4, §3.5, §7.3, §7.6 |

**Reasons for the differences:**
1. **F1, web part.** web-foundations, not web-model-compare, writes `models/status.ts` and the one `store.ts` change.
   - It runs first, so the rule exists before backend-foundations' M2 makes an AIFS run possible.
   - `store.ts` then has a single owner.
   - The critique's F8(b) already gives `status.ts` to web-foundations.
2. **F4 tests.** Each Public test sits with the role that owns the code it tests. web-model-compare has no dependency
   path to web-odds-links, so its test should not import code that role may still be changing.
3. **F5.** The critique left open whether back-tests are kept apart or not recorded. They are recorded, because
   BRIEF-7 says every AIFS forecast goes into the ledger. They are counted apart, so the live counts mean what
   `benchmark-validation.md` §2.1 needs: forecasts fixed before the truth existed.
4. **F9 drift test.**
   - The registry is checked against the example answer `weather-models.json` by a backend test (backend-ai-weather).
   - `labels.ts` and `status.ts` are checked against that same file by a web test (web-model-compare).
   - This gives the same guarantee as a backend test that parses TypeScript. Each test is also owned by a role that
     comes after the files it reads.
5. **F12.** The panel compares physics-based models with the AI model. A switch that hides only the AI band would leave
   nothing to compare, so the whole panel is the choice. The outlook's GFS and ECMWF rows are default or shown models
   and stay visible, so only its AIFS row needs a switch. The final summary names this reading so the user can
   change it.
6. **F16 cap.** The ledger cap stays at 1 GB rather than the research's 10 GB, because of SPEC's guidance to keep
   `data/` under 3 GB (the Mac has about 28 GB free). The cap is a setting (`FIRE3D_LEDGER_MAX_MB`). The measured
   days to the cap and the 80 % warning tell the user when to raise it, and thinning keeps every small record.
7. **F20.** A loop fetch would spend 4 Open-Meteo requests per live fire every 6 hours from the user's shared daily
   allowance, for fires nobody opened. It stays a later choice. D4 now says plainly what is recorded.
8. **N10.** `TopBarStatus` (`ui/shell/TopBar.tsx` 155) is mounted in no chrome at 4093fc9; only its test uses it. So
   there is no top-bar status text to make clickable. The AppMenu item stays the one way in. A later brief can add the
   click when a status line is shown.
