# Brief 7 build plan: fix first, free AI weather, a forecast record and a UI that explains itself (PLAN-7)

Planner, 2026-12-10 (15:55-17:40 UTC), on branch `claude/cool-mayer-ki7to6` at b9001f2. Authority, in order:
`BRIEF-7.md` (the user's Dec 10 decisions), this plan and CONTRACT §18, `ROADMAP-7.md`, and the research in `audit-7/`
(`code-integration.md` §0, 1, 2.3, 4.2, 5.3, 7 A B D, 8, 9; `ai-weather.md` §3.1, 4 a b e, 6; `benchmark-validation.md`
§2.0, 2.1, 5.1, 5.6, 5.7, 6, 8.4, 9; `ui-ideas.md` §2, 3 A1 E2 G2 I1, 7). Every path, count and claim below was checked
against the code at b9001f2 today (section 1). Interfaces: **section 4 (data) and CONTRACT §18 (UI)**.

**In plain words.** This pass does four things. (1) **Fix first:** the app's main 3 km weather feed still works today,
but its provider says it will end "with the future release of RRFSv2", so the app gets a weather-model table (one row per
model instead of about 17 hand-written lists), an honest fallback to NOAA's newer 3 km model (RRFS) when the old one
returns nothing, a table of secrets, a size limit on the download cache, a hazard table on the web (ready for a third
kind of event) and a simple full-page mechanism. (2) **Free AI weather:** ECMWF's AI weather model (AIFS, 51 runs,
free, CC BY 4.0) becomes a third weather choice for fire forecasts in Forensic, labelled "In testing: not yet scored",
plus a "Do the weather models agree?" panel and a 10-day model fire-weather outlook in Command and Forensic, always
next to (never merged with) the official NWS alerts. Nothing about it appears in Public. (3) **A forecast record:** every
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
  `ANTHROPIC_API_KEY`), WeatherNext or any Google data (decision 1a), automatic scoring (a later slice), mixed
  ensembles and per-driver map outlines (B2), the printable briefing (E2 part b), a direct ECMWF GRIB reader.
- **Keep everything that works working.** Fire and flood contracts change only additively (one literal gains
  `"ecmwf_aifs025"`; optional fields elsewhere). The default live ensemble stays `gfs025`; the anchor stays HRRR while
  it answers. Public shows no model output (PLAN-4 decision a) and nothing about AIFS.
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
  lint baseline 55 warnings, all in `src/scene`, add none (WOL edits two `src/scene` files: section 7.6). Keep `SPEC.md`,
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
- **Two-way hazard checks on the web:** re-counted today, **31 lines in 22 files** test the hazard or the open event as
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

## 2. Goals per package, and decisions taken in this plan

### 2.1 Goals

| Package | Goal (what is true when it is done) |
|---|---|
| **P0 backend** | One registry row per weather model; nothing else names a model; the literal and the registry cannot drift (test). Live forecasts keep HRRR as anchor while it answers; when HRRR returns no forecast hours, RRFS 3 km is used and the run says so; when both fail, GFS with the existing warning, reworded. A secrets table drives masking and the host check; a third secret would be one row (tested with a fake row, none added). The HTTP cache trims itself to a cap. The contract triple holds every brief-7 shape; the two new routers are mounted empty. |
| **P0 web** | One hazard table and one "open event" module replace the 31 two-way checks; the map's click order is a list; `?page=` opens a full page over the app with Back / Esc / focus handled; one "More" menu (AppMenu) and slot files are mounted in every chrome so later roles never touch the chromes. |
| **P1** | "ECMWF AIFS 51 (AI)" is a third ensemble choice in Forensic, labelled "In testing: not yet scored" wherever its runs appear, credited with ECMWF's line; Command and Forensic get a "Do the weather models agree?" panel at the fire (physics-based against AI, raw model values, per-day sentences) and a 10-day model fire-weather outlook below the official NWS fire-weather block. Never in Public. |
| **small P2** | Every fire run (every driver, AIFS included), every NWS gauge forecast and every NWM series the app keeps, and each model-comparison fetch, is saved compactly in `data/ledger/` with an index; live runs are recorded before pruning; a cap and thinning bound it; records can be removed by provider. Each model has a status (shadow / shown / default), a promotion log and a model card. `GET /api/scorecard` and a one-table Scorecard page show the 15-fire back-tests and the ledger counts with "Too few to say". |
| **P4** | A1: exact counts as dots in Command's readout and Forensic's hover (stops at +24 / +48 h only when the run has count layers). E2: "Copy link to this view" everywhere, reopening hazard, event, view, camera, basemap, layers, selected point (privacy rule), time, flood step and run, with a "Shared view" banner. G2: glossary page (about 64 terms), dotted-underline terms, an "i" card on every legend and layer row with Is / Is not / How old. I1: data-health panel (one row per source, state in words) and a Source tab on every layer card. |

### 2.2 Decisions (the build follows these; each can be revisited by the user)

- **D1 Registry ids.** Ensemble ids stay the Open-Meteo-shaped ids already stored in bundles (`gfs025`,
  `ecmwf_ifs025`) and AIFS is `ecmwf_aifs025`; anchors are `hrrr`, `rrfs_conus`, `gfs_seamless`. A not-allowed row
  `weathernext3` (allowed false, reason the Google rule) exists only so the guard has a case; the web never renders a
  not-allowed row.
- **D2 Statuses now:** `hrrr` default, `gfs_seamless` default (fill), `gfs025` default, `ecmwf_ifs025` shown,
  `rrfs_conus` shadow, `ecmwf_aifs025` shadow. "shadow" shows the words "In testing: not yet scored".
- **D3 Anchor.** HRRR stays the anchor while it answers (the 15-fire scores were measured with it). RRFS is fetched
  **only** when HRRR returned no forecast hours for the window (no extra request otherwise), and then fills HRRR's place
  with a run warning. No hindcast re-check is possible (no RRFS archive); instead the ledger records the anchor of every
  run, and docs/validation.md gets a dated note with today's one-point comparison. If HRRR stops during the build,
  nothing else changes: the fallback is the plan.
- **D4 AIFS runs only on request.** AIFS fire runs are started by a person in Forensic. Background shadow runs are a
  cut-line milestone of backend-ledger, **off by default** (`FIRE3D_SHADOW_RUNS=0`), and when on they are written to the
  ledger only, never to the bundle's run list, so no view can pick one up. The AIFS weather itself is recorded from day
  one through the comparison fetch (no fire-model cost).
- **D5 Disagreement thresholds** (backend constants, shown in the panel's caption): wind middle values 3 m/s (about
  7 mph) apart, humidity 10 percentage points, temperature 3 °C. Families: physics-based = GFS 31 + ECMWF 51 pooled;
  AI = AIFS 51. HRRR / RRFS are drawn as thin lines for their reach and are not in the day comparison.
- **D6 Outlook measure:** "dry and windy hours": an hour with humidity at or below **15 %** and wind at or above
  **6.7 m/s (15 mph)** at the fire point; per day and model, the count of runs with at least one such hour, plus the day's
  highest middle-run FFWI. Never called "Red Flag" anything; thresholds printed under the strip.
- **D7 Caps:** HTTP cache 1,024 MB (`FIRE3D_CACHE_MAX_MB`), ledger 1,024 MB (`FIRE3D_LEDGER_MAX_MB`), keeping `data/`
  near the 3 GB guidance with today's bundles.
- **D8 Ledger index:** SQLite (`index.sqlite`) plus one `record.json` per record; payloads compact (section 4.6).
- **D9 Scorecard reach:** Command and Forensic (AppMenu item, a link under the regional accuracy line). Not linked from
  Public; a `?page=scorecard` opened with `preset=public` hides shadow rows and cards (defensive).
- **D10 Data health** is a panel, not a page; the glossary and the scorecard are pages (`?page=`).
- **D11 Exact-view privacy:** the link includes the selected point only when it was picked by a map click, typed
  coordinates, an event or the fire itself; never "my location" and never a searched address (their point is left out
  and the toast says so). Saved places do not exist yet.
- **D12 Odds dots are exact or absent:** dots only for exact member counts (end of run from `burn_probability`, +24 /
  +48 h from the new count layers); no "about" dots.
- **D13 No `score` job kind** this pass (automatic scoring is a later slice); the contract leaves room additively.

## 3. Backend design

### 3.1 The weather-model registry (`backend/fire3d/weather/registry.py`, backend-foundations)

A frozen dataclass `WeatherModel` with the fields of `WeatherModelInfo` (section 4.2) plus `provider_model` (the
Open-Meteo `models=` value) and `needs_secret: str | None` (None for all rows). Functions: `get(id)`, `models()`,
`ensemble_ids(allowed_only=True)`, `anchor_order()` → `["hrrr", "rrfs_conus", "gfs_seamless"]`, `members(id)`,
`provider_model(id)`, `default_ensemble(mode)` (`gfs025` live, `perturbed` historical), `info(id)` →
`WeatherModelInfo`. Nothing else in the backend names a model; `sources/weather.py`, `build/weather_bundle.py`,
`spread/ensemble.py`, `cli.py` and `spread/validate.py` read the registry. `contracts.EnsembleKind` stays a `Literal`
(pydantic needs it); `test_weather_registry.py` asserts `set(get_args(EnsembleKind)) == set(ensemble_ids()) |
{"perturbed", "none"}` and the same for the TypeScript literal.

| id | label | short | issuer | family | role | members | grid km | step h | reach h | provider model | status | allowed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `hrrr` | NOAA HRRR (3 km) | HRRR | NOAA / NWS (NCEP) | physics | anchor | 1 | 3 | 1 | 48 | `gfs_hrrr` | default | yes |
| `rrfs_conus` | NOAA RRFS (3 km) | RRFS | NOAA / NWS (NCEP) | physics | anchor | 1 | 3 | 1 | 84 | `ncep_rrfs_conus` | shadow | yes |
| `gfs_seamless` | NOAA GFS (13 km) | GFS | NOAA / NWS (NCEP) | physics | fill | 1 | 13 | 1 | 384 | `gfs_seamless` | default | yes |
| `gfs025` | GFS 31 | GFS | NOAA / NWS (NCEP) | physics | ensemble | 31 | 25 | 3 | 240 | `gfs025` | default | yes |
| `ecmwf_ifs025` | ECMWF 51 | ECMWF | ECMWF | physics | ensemble | 51 | 25 | 3 | 360 | `ecmwf_ifs025` | shown | yes |
| `ecmwf_aifs025` | ECMWF AIFS 51 (AI) | AIFS | ECMWF | ai | ensemble | 51 | 25 | 6 | 360 | `ecmwf_aifs025` | shadow | yes |
| `weathernext3` | Google WeatherNext 3 (AI) | WeatherNext | Google DeepMind | ai | ensemble | 64 | 10 | 1 | 360 | — | shadow | **no** |

Long labels, notes, credits and terms are in section 6.1 (verbatim). `terms_checked` is the date the role read the
terms page; backend-ai-weather re-reads ECMWF's open-data licence page once and records the date.

### 3.2 The anchor fallback (`sources/weather.py`, backend-foundations)

`OpenMeteoSource.deterministic` asks `models=gfs_hrrr,gfs_seamless` exactly as today. If the answer has **no HRRR
value at or after the first forecast hour** (`forecast_from_ms`) while the window reaches the future, it makes one more
request for `ncep_rrfs_conus` over the forecast part only, and places RRFS values into the anchor slot for the hours
HRRR lacks (RRFS first, then GFS for hours past RRFS's 84 h, blended over `BLEND_H` as today). Results:

- `source` names what was used, e.g. `open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless`;
- the returned dict gains `anchor: "hrrr" | "rrfs_conus" | None` (the anchor of the first forecast hour) and keeps the
  `hrrr` mask key (now "the anchor had data this hour") so `sim/weather.npz` and `bias_corrected_members` keep working;
  `sim/weather.npz` gains an `anchor` string entry (older files without it are read as `"hrrr"`);
- warnings (verbatim, section 6.1): `ANCHOR_RRFS_USED`, `ANCHOR_GFS_ONLY`; the existing "HRRR missing for {n} h; filled
  with GFS" stays for past windows;
- `ForecastWeather.anchor` / `anchor_label` record it per run; `weather.json`'s `source` already does.
- Historical windows never use RRFS (no archive): unchanged.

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
- `config.HTTP_CACHE_MAX_BYTES` (`FIRE3D_CACHE_MAX_MB`, default 1024). `http.trim_cache(max_bytes=None,
  keep_newer_s=600) -> tuple[int, int]` (files removed, bytes freed): oldest modification time first, `.bin` and `.json`
  removed together, entries younger than 10 minutes kept, trims to 90 % of the cap. Called after a cache write at most
  once every 10 minutes (time-gated, in a `try`), and by `uv run python -m fire3d.cli cache trim`. Logs counts only.

### 3.4 AIFS, comparison and outlook (backend-ai-weather)

- **AIFS as a third choice** works through `OpenMeteoSource.ensemble` once the registry row exists (M2 of
  backend-foundations). backend-ai-weather proves it end to end with the recorded sample, checks the 240-second budget
  with 51 members on `fixture-live` (timed, reported), adds the run warning `AIFS_NOTE` and checks the credit against
  ECMWF's licence page (one polite read). The fire forecast anchors AIFS members to HRRR for the first hours as it does
  for GFS and ECMWF; the panel shows raw values.
- **One fetch per live fire, 6 hours** (`weather/compare.py`): at the fire point (the bundle's AOI centre, the
  manifest's `center`), the anchor (HRRR, else RRFS) for 4 days and the three ensembles for 10 days: 4 requests,
  counted against `OPEN_METEO_DAILY_SOFT_CAP` with `request_cost`; cached in memory per incident for 6 hours and in
  `fire3d.http`'s cache (`ttl` 6 h). A refused request gives `state "unavailable"` with the existing quota sentence;
  one model failing leaves the others (`CompareModel.state`).
- `GET /api/incidents/{id}/model-compare` → p10 / p50 / p90 per model per variable (wind speed, humidity, temperature,
  precipitation) hourly for 240 h, and per local day the family middles and the variables that disagree (D5).
- `GET /api/incidents/{id}/fire-weather-outlook` → per local day (10 days, the fire's time zone) and per ensemble model:
  members, members with a dry-and-windy hour (D6), the highest middle-run FFWI (`spread.moisture.ffwi` per member, then
  the hourly median), the highest 90th-percentile wind and the lowest 10th-percentile humidity.
- Historical bundles answer `state "live_only"` (200). Fixture bundles (`fixture-*`) answer from
  `weather/synthetic.py`: the bundle's own `weather.json` series plus deterministic spreads per model, `source
  "fixture:synthetic"`, no request.
- **Count layers (M4, cut line):** `run_forecast` writes `burned_count_24h` and `burned_count_48h` (uint8, members whose
  arrival is ≤ start + 24 h / 48 h; only when the horizon is longer than that) as optional `ForecastLayers` fields;
  `make_fixture.py` adds them to `fixture-live`'s `fx-001`.

### 3.5 The forecast ledger (backend-ledger)

- **Package** `backend/fire3d/ledger/`: `store.py` (index, write, read, list, remove, thin), `compact.py` (payload
  codecs), `hooks.py` (the guarded entry points), `promotions.py`, `cards.py` (fixed model-card text, section 6.4),
  `scorecard.py` (roll-up of counts + `regional_accuracy.json`).
- **Hooks (one guarded call each; a ledger failure is logged and never fails the caller):**
  - `spread/ensemble.py` `run_forecast`, right after the run is marked ready (line ~1176): `hooks.record_fire_run(bdir,
    run_id, setup, shown=not shadow)`. Covers the live build, the API, the live loop and the command line. Validation
    scripts pass `ledger=False`.
  - `api/live.py` `prune_live_forecasts`, before a run directory is deleted: `hooks.ensure_fire_run(bdir, run_id)`
    (records runs made before the ledger existed or whose hook failed).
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
- **Shadow first:** a record carries the registry status of its models at the time (`model_status`); `promotions.jsonl`
  gets one line per model when its registry status first appears or changes (reason "Added in brief 7" for AIFS and
  RRFS). Promotion beyond shadow needs, written down now: at least 30 scored forecasts on at least 5 fires, at least as
  good as the default on the same cases, and the user's approval (model-card text).
- **CLI:** `ledger backfill` (records ready runs, built gauge forecasts and NWM series already on disk), `ledger status`
  (counts and bytes), `ledger thin`, `ledger remove --provider <id>`.
- **Background shadow runs (M5, cut line, off by default):** with `FIRE3D_SHADOW_RUNS=1` the live loop starts, at most
  every 12 hours per live fire with a ready bundle and never ahead of a normal run, one `run_forecast(...,
  ensemble="ecmwf_aifs025", shadow=True)`: written to `forecasts/.shadow/{run_id}/`, never to `manifest.forecasts`,
  recorded with `shown: false`, then its folder is deleted (the ledger keeps the compact copy).

## 4. Data contract (exact)

Written in full by backend-foundations at M1 (Python in a new "Brief 7" section at the end of `contracts.py`, TypeScript
in the new `web/src/api/modelTypes.ts` re-exported by `types.ts`, prose in a new `SPEC.md` section 5.6 and route rows in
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
    anchor: str | None = Optional_()                     # brief 7: "hrrr" | "rrfs_conus" | None (no anchor hours)
    anchor_label: str | None = Optional_()               # "NOAA HRRR (3 km)"

class ForecastLayers(ContractModel):            # the five existing layers stay required
    ...
    burned_count_24h: LayerInfo | None = Optional_()     # brief 7: uint8 count of members burned by start + 24 h
    burned_count_48h: LayerInfo | None = Optional_()     # brief 7: same by start + 48 h
```

```ts
export type EnsembleKind = 'gfs025' | 'ecmwf_ifs025' | 'ecmwf_aifs025' | 'perturbed' | 'none'
// ForecastManifest.weather gains: drivers?: ForecastDriver[]; anchor?: string | null; anchor_label?: string | null
// ForecastManifest.layers gains: burned_count_24h?: LayerInfo; burned_count_48h?: LayerInfo
```

### 4.2 Weather models, comparison, outlook (`modelTypes.ts` and `contracts.py`)

```ts
export type WeatherModelFamily = 'physics' | 'ai'
export type WeatherModelRole = 'anchor' | 'fill' | 'ensemble'
export type ModelStatus = 'shadow' | 'shown' | 'default'

export interface ForecastDriver {
  id: string; label: string; family: WeatherModelFamily; issuer: string; members: number; grid_km: number
  step_h: number; status: ModelStatus; credit: string; credit_url: string; init_ms: number | null
}

/** GET /api/weather-models (one row per registry model; allowed and not allowed). */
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
  allowed: boolean
  not_allowed_reason: string | null
  selectable: boolean    // may be chosen as a fire-forecast ensemble (allowed, role 'ensemble')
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
export interface CompareThresholds { wind_ms: number; rh_pct: number; temp_c: number }   // 3.0, 10.0, 3.0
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

export interface OutlookThresholds { rh_max_pct: number; wind_min_ms: number }   // 15.0, 6.7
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
export interface LedgerFile { name: string; bytes: number; sha256: string }
export interface LedgerRecord {
  id: string                 // "fire/<incident>/<run_id>", "flood/<flood>/<NWSLI>/<issued_ms>", "nwm/<flood>/<reach>/<range>/<ref_ms>", "weather/<incident>/<model>/<init_or_fetch_ms>"
  hazard: LedgerHazard
  product: LedgerProduct
  kind: LedgerKind
  where_id: string           // incident or flood id
  where_name: string | null
  region: string | null      // accuracy region id for fires (regional_accuracy assignment), else null
  issuer: string             // "Disaster Mapping (pyretechnics 2026.8.10)" | "NWS West Gulf River Forecast Center" | ...
  source: string             // verbatim source string of the forecast
  models: string[]           // registry ids (drivers and anchor); [] for official products
  providers: string[]        // "open-meteo", "nws", "noaa-nwm": what removal by provider matches
  model_status: ModelStatus | null
  shown: boolean             // false only for background shadow runs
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
export interface LedgerTotals { records: number; bytes: number; cap_bytes: number; oldest_ms: number | null; newest_ms: number | null }
export interface Scorecard {
  generated_ms: number
  metrics_version: number
  enabled: boolean           // FIRE3D_LEDGER
  min_events: number         // 2
  min_forecasts: number      // 16
  backtest: ScorecardBacktest
  live: ScorecardCount[]     // model output
  official: ScorecardCount[] // official products, a separate block, never averaged with model output
  models: ModelCard[]
  ledger: LedgerTotals
}
```

`AccuracyStatus` is the existing brief-3 literal. Python mirrors use the same class and field names (`Scorecard`,
`ScorecardCount`, … `LedgerRecord`), `Literal` aliases of the same names, and `dict` nowhere a model exists.

### 4.4 Routes (SPEC §6)

| Method | Path | Answer | Notes (role) |
|---|---|---|---|
| GET | `/api/weather-models` | `WeatherModelsResponse` | from the registry; `Cache-Control: public, max-age=3600` (BAI) |
| GET | `/api/incidents/{id}/model-compare` | `ModelCompareResponse` | 404 as `/api/incidents/{id}` for an unknown id or no bundle; historical: 200 `state "live_only"`; cached 6 h per incident; `no-cache` (BAI) |
| GET | `/api/incidents/{id}/fire-weather-outlook` | `FireWeatherOutlookResponse` | the same fetch; same rules (BAI) |
| GET | `/api/scorecard` | `Scorecard` | `no-cache`; works with an empty or missing ledger (BL) |
| GET | `/api/ledger` | `LedgerListResponse` | query `hazard`, `where`, `product`, `model`, `kind` (each optional, exact match), `limit` 1-200 (default 50), `cursor` (opaque); newest `issued_ms` first; removed records hidden; 422 on a bad value (BL) |
| GET | `/api/ledger/{record_id:path}` | `LedgerRecord` | 404 for an unknown or removed id (BL) |
| POST | `/api/incidents/{id}/forecast` | unchanged | `ensemble` accepts `"ecmwf_aifs025"`; `"weathernext"` and `"weathernext3"` stay 422 (BF) |

`api/weather_models.py` and `api/ledger.py` exist from backend-foundations M1 as empty routers (`router = APIRouter()`)
mounted in `api/app.py` after the flood router; later roles add routes to them and never edit `app.py`.

### 4.5 Config and flags (backend-foundations writes all of them at M1)

| Name | Env | Default | Meaning |
|---|---|---|---|
| `SECRETS` | — | two rows | section 3.3 |
| `HTTP_CACHE_MAX_BYTES` | `FIRE3D_CACHE_MAX_MB` | 1024 MB | cache cap |
| `LEDGER_DIR` | — | `DATA_DIR / "ledger"` | follows `FIRE3D_DATA_DIR` |
| `LEDGER_ENABLED` | `FIRE3D_LEDGER` | "1" | hooks write; `GET /api/scorecard` reports `enabled` |
| `LEDGER_MAX_BYTES` | `FIRE3D_LEDGER_MAX_MB` | 1024 MB | ledger cap |
| `SHADOW_RUNS` | `FIRE3D_SHADOW_RUNS` | "0" | background AIFS runs (BL M5) |
| `MODEL_COMPARE_TTL_S` | — | 21600 | comparison cache |

### 4.6 Ledger storage layout (`data/ledger/`, inside the gitignored `data/`)

```
data/ledger/
  index.sqlite                     table records(id TEXT PRIMARY KEY, hazard, product, kind, where_id, region, issuer,
                                   models TEXT /* JSON */, providers TEXT, model_status, shown INT, issued_ms INT,
                                   start_ms INT, recorded_ms INT, status, bytes INT, path TEXT); indexes on
                                   (hazard, where_id, issued_ms) and (product, issued_ms)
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
- Every one of the 31 lines of section 1.2 reads the table or the open-event module instead of comparing to a literal
  (`views.ts` `mapChromeOf(event: Hazard | null, …)` from `chromes`, `HazardSwitch` from `HAZARDS`, `App.tsx` labels
  from `mapLabel`, `extras/client.ts` and `state/workspace.ts` from `hazardParam`). Behaviour, strings and tests stay
  the same. Allowed literals afterwards: inside `src/hazards/**`, tests, and the three non-hazard lines of 1.2.

### 5.2 The full-page mechanism `?page=` (web-foundations)

- `web/src/state/page.ts`: `type PageId = 'scorecard' | 'glossary'`; `PAGE_PARAMS = ['page', 'term', 'model', 'tab']`;
  `parsePageParams(search) → { page: PageId | null; params: { term?: string; model?: string; tab?: string } }`;
  `usePage` (zustand: `page`, `params`, `pushed`); `openPage(id, params?)` (pushState with `?page=` and its params,
  every other parameter kept); `closePage()` (history.back() when this page pushed the entry, else replaceState without
  the page parameters); popstate applies the entry. `HistoryEntryState` gains `page?: PageId | null`.
- `web/src/ui/page/PageHost.tsx`, mounted once in `App.tsx` above both workspaces: renders the active page from
  `ui/page/pages.ts` (`{ scorecard: lazy(() => import('../scorecard/ScorecardPage')), glossary: lazy(() =>
  import('../glossary/GlossaryPage')) }`) inside `PageFrame`; while a page is open the app root gets `inert` and
  `aria-hidden="true"`, and the map stays mounted (camera, event and time kept). Unknown `?page=` values are ignored.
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
| `ui/health/DataHealthPanel.tsx` | `DataHealthPanel()` (reads `useAppMenu`) | web-data-health |
| `ui/scorecard/ScorecardPage.tsx` | default export `ScorecardPage()` | web-scorecard |
| `ui/glossary/GlossaryPage.tsx` | default export `GlossaryPage()` | web-glossary-cards |

Mount points (web-foundations): `AppMenu` in the top bar's right group of `OverviewChrome`, `PublicFireChrome`,
`CommandFireChrome`, `PublicFloodChrome`, `CommandFloodChrome`, Forensic `ui/Header.tsx` and
`ui/forensic-flood/FloodHeader.tsx` (and in the Forensic "open an event first" page); `SharedViewBanner where="map"` in
`App.tsx`'s `top-center` stack (first child); `SharedViewBanner where="forensic"` in `ForensicWorkspace.tsx`;
`DataHealthPanel` and `PageHost` once in `App.tsx`. An item that renders `null` leaves no gap.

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
| **`run=<run_id>`** | fire with a selected run | selects that run once the bundle is ready; a run no longer kept → banner line `RUN_GONE` and the newest ready run |
| **`fstep=<pass key>`** | flood with a chosen time step | the flood timeline handle at that pass |
| **`shared=<ms>`** | always | when the link was made; shows the banner |

Copying: `ShareItem` ("Copy link to this view") in every view; Forensic's existing Share pill (`ui/Menus.tsx`
`ShareButton`) and the flood header's `copyLink` call `buildExactViewUrl` too. `state/runtime.ts` `shareUrl()` becomes
a wrapper. Clipboard failure falls back to `window.prompt` as today.

### 5.5 Where each new piece mounts (AIFS and model output never in Public)

| Piece | Public | Command | Forensic |
|---|---|---|---|
| AppMenu | Copy link, Words explained, Data sources and freshness | + How forecasts did (Scorecard) | + Scorecard (fire and flood headers) |
| AIFS choice | — | — (Command lists runs, it does not start them) | Analysis tab ensemble select: "ECMWF AIFS 51 (AI)" with the tag |
| "In testing: not yet scored" tag on AIFS / RRFS runs | — | Layers panel run list; readout "More" run line | Analysis tab run list and run details |
| Do the weather models agree? | — | Analysis drawer, fire, below the regional accuracy line | Analysis tab, below the run controls |
| Official fire weather block + model outlook strip | — | Analysis drawer, under the comparison | Analysis tab, under the comparison |
| Odds dots | — | readout `ModelLine` (end of run) and `More` (stops +24 / +48 h when exact) | hover probe (end of run) |
| Shared-view banner | top centre | top centre | top of the workspace |
| Glossary page, dotted terms | yes | yes | yes |
| Layer "i" card (Is / Is not / How old + Source tab) | `FireKey`, `FloodKey` rows | `MapLegend`, `FloodLegend`, `LayersPanel`, `FloodLayersPanel` rows | `LayersTab`, `FloodLayersTab` rows |
| Data health panel | yes, rows of kind Model hidden | yes | yes |
| Scorecard page | not linked; `preset=public` hides shadow rows | AppMenu + `RegionAccuracy` link | AppMenu + `RegionAccuracy` link |

A Public guard test (web-model-compare) renders the Public fire and flood chromes with an AIFS run selected and asserts
that no text contains "AIFS", "(AI)", "In testing" or the comparison headings.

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
| `weathernext3` | Google WeatherNext 3 (AI model) | — (`not_allowed_reason`: "Not used: this project does not use Google data (CLAUDE.md; BRIEF-7 decision 1).") |

Credits (`credit`, `credit_url`, `terms_url`):

- NOAA rows: `NOAA NCEP {HRRR | RRFS | GFS | GFS ensemble}, via Open-Meteo.com (CC BY 4.0)`;
  `https://open-meteo.com/`; terms `https://open-meteo.com/en/licence`.
- ECMWF rows (both): `© 2026 European Centre for Medium-Range Weather Forecasts (ECMWF). Source: www.ecmwf.int. This
  data is published under a Creative Commons Attribution 4.0 International (CC BY 4.0).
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

Comparison and outlook reasons (`CompareModel.reason`, `ModelCompareResponse.reason`):

- `COMPARE_LIVE_ONLY` = "Model comparison is for live fires only: weather services keep these forecasts for about 90
  days."
- `COMPARE_MODEL_UNAVAILABLE` = "{label}: no data could be fetched just now."
- `COMPARE_QUOTA` = the existing `QUOTA_DAILY_MESSAGE` / `quota_message(...)` text (CONTRACT 14.12.2).
- `COMPARE_OUT_OF_REACH` = "{label} reaches {reach_h} hours ahead; later hours are empty."

### 6.2 Web: model choice, comparison, outlook (`web/src/ui/models/modelCopy.ts`, web-model-compare)

- Tag (exact, BRIEF-7): **"In testing: not yet scored"**; its tip: "A new model's forecasts are saved and will be
  checked against what happened before it is used normally. Until then there is no score for it."
- Selector option label: "ECMWF AIFS 51 (AI)"; option tip: "Another model, experimental. ECMWF's AI weather model:
  51 runs, boxes of about 25 km, 6-hourly steps filled in to hourly. In testing: not yet scored." Disabled tip for past
  fires: the existing "Open-Meteo ensembles cover only the last ~90 days".
- `ensemblePhrase('ecmwf_aifs025', n)` (plainLanguage): "{n} model runs, each driven by a different member of ECMWF's
  AI weather ensemble (AIFS, another model, experimental)".
- `ENSEMBLE_LABEL.ecmwf_aifs025` = "ECMWF AIFS 0.25° ensemble (AI)"; `ENSEMBLE_SHORT.ecmwf_aifs025` = "AIFS" (written
  by backend-foundations at M1 so the typecheck stays green).
- Panel title: "Do the weather models agree?"; subtitle: "Experimental model output at the fire from several weather
  models. Not an official forecast."
- Group labels: "Physics-based models" and "AI model". Legend: "Band: the middle 80 % of a model's runs (10th to 90th
  percentile). Line: the middle run." "Thin line: NOAA's 3 km model for the hours it covers."
- Caption: "These models see the land in boxes of 3 to 25 km, so canyon and ridge winds are not in them. The fire
  forecast shifts its runs onto NOAA's 3 km model for the first hours; this chart shows each model's own values before
  that shift."
- Thresholds line: "Models are said to disagree on a day when their middle values differ by at least 3 m/s (7 mph) of
  wind, 10 points of humidity or 3 °C (5 °F)."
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
  above 15 mph (24 km/h) at the same time."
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
- Tabs: "Fires", "Floods", "Weather".
- Back-test block title: "Fire spread model (experimental): tests on {n} past fires"; sub: "Each forecast was made
  afterwards from a past moment and compared with the mapped growth. Weather: archived NOAA HRRR."
- Columns: "Region", "Overlap of new growth", "Area error", "Forecasts", "Fires", "Kind". Kind values: "back-test",
  "back-test, tuned here". Area error words: "{x}× too large" / "{x}× too small" from `growth_ratio_median`, "—" when
  null. Untested region: "Not yet tested".
- Live block title: "Forecasts recorded by this app (model output)"; row: "{label}: {n} forecasts on {m} fires
  recorded since {date}." then the state: `too_few` "Too few to say: none scored yet."; `not_yet_tested` "Not yet
  tested: nothing recorded yet."; `truth_not_in` "Truth not in yet."; shadow rows add the tag.
- Official block title: "Official forecasts recorded (National Weather Service river forecasts)"; row: "NWS river
  forecasts: {n} forecasts at {g} gauges recorded since {date}. Too few to say: none scored yet."; note: "When they
  are scored, this will be Disaster Mapping's own comparison with the gauges' readings, not an NWS statistic."
- Weather tab: "Weather at the fire, saved from each model: {n} forecasts from {k} models since {date}. Not scored yet:
  checks against weather stations come in a later step."
- Rules line: "A number is shown only when at least {min_events} events and {min_forecasts} checked forecasts are behind
  it. Every number has its count beside it. Model output and official forecasts are never averaged together."
- Ledger line: "Forecast record: {n} forecasts saved, {size} of {cap} used." Disabled: "The forecast record is switched
  off on this computer." Empty: "No forecasts recorded yet."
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
- Weather model cards: title = `long_label`; maker = `issuer`; what = `note`; inputs ["Global weather observations
  (ECMWF's or NOAA's own data assimilation)"]; tested_on: `hrrr` "The 15 past-fire tests used archived HRRR." ; every
  other row "Not yet tested with this fire model."; known_limits: the row's note sentences about grid and steps plus,
  for AIFS, "AI models trained on past weather may smooth out the strongest winds; not yet checked here."; licence and
  credit = `credit`; last_tested null → "Not yet".

### 6.5 Web: glossary and layer cards (`web/src/ui/glossary/glossaryTerms.ts`, `web/src/ui/layerinfo/howToRead.ts`, web-glossary-cards)

- Page title: "Words explained"; subtitle: "Plain meanings of the words this map uses. Official terms link to the agency
  that defines them."; search label "Find a word"; no match "No word matches “{q}”."; link text "Official definition:
  {issuer}"; menu item "Words explained (glossary)", sub-line "About 60 words, from perimeter to ensemble".
- Dotted term: the word keeps its text; tip = the first sentence of the definition; click / Enter opens the glossary at
  that term (`?page=glossary&term=<id>`). Never inside `data-verbatim` text.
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
  23. `red-flag-warning`: Red Flag Warning: An official NWS message that weather which lets fires spread fast is
      happening or about to happen. Issued by your local NWS office. (NWS)
  24. `fire-weather-watch`: Fire Weather Watch: An official NWS message that such weather may happen in the next days.
      (NWS)
  25. `evacuation-order`: Evacuation order: An official instruction from local officials to leave now. The app shows it
      word for word with its issuer.
  26. `evacuation-warning`: Evacuation warning: An official message from local officials to get ready to leave.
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
  53. `nws-product`: NWS product: R. (NWS)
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
  to `GET /api/ledger/fire/<incident>/<run_id>` shown as a small dialog).

## 7. Roles

Nine build roles. "Depends on" = built, reviewed and fixed. Hours are agent build hours (a review ≈ 0.5 h and a fix
≈ 0.75 h come on top). A path owned by two roles is handed over in `depends_on` order; any two roles with no dependency
path between them have disjoint `owns` (Appendix A). New tests go next to the code they test; a role owns the tests of
its files.

| # | Role | Package | Hours | Depends on | Ports API / Vite |
|---|---|---|---|---|---|
| 1 | `backend-foundations` | P0 backend | 4.5 | — | 8722 / 5202 |
| 2 | `web-foundations` | P0 web | 3.5 | — | 8723 / 5203 |
| 3 | `backend-ai-weather` | P1 backend | 5 | backend-foundations | 8724 / 5204 |
| 4 | `web-glossary-cards` | P4 G2 | 4.5 | web-foundations | 8729 / 5209 |
| 5 | `web-odds-links` | P4 A1 + E2 link | 4 | web-foundations | 8728 / 5208 |
| 6 | `backend-ledger` | small P2 backend | 5 | backend-ai-weather | 8726 / 5206 |
| 7 | `web-model-compare` | P1 web | 4.5 | web-foundations, backend-ai-weather, web-glossary-cards | 8725 / 5205 |
| 8 | `web-data-health` | P4 I1 | 4.5 | web-glossary-cards | 8730 / 5210 |
| 9 | `web-scorecard` | small P2 web | 2.5 | web-foundations, backend-ledger | 8727 / 5207 |

### 7.1 `backend-foundations` (P0 backend, 4.5 h)

- **Owns:** `backend/fire3d/weather/__init__.py`, `backend/fire3d/weather/registry.py`, `backend/fire3d/weather/copy.py`,
  `backend/fire3d/sources/weather.py`, `backend/fire3d/build/weather_bundle.py`, `backend/fire3d/spread/ensemble.py`,
  `backend/fire3d/spread/validate.py`, `backend/fire3d/types.py`, `backend/fire3d/cli.py`, `backend/fire3d/config.py`,
  `backend/fire3d/http.py`, `backend/fire3d/contracts.py`, `backend/fire3d/api/app.py`,
  `backend/fire3d/api/weather_models.py` (empty router), `backend/fire3d/api/ledger.py` (empty router), `SPEC.md`,
  `docs/validation.md`, `web/src/api/types.ts`, `web/src/api/modelTypes.ts`, `web/src/ui/options.ts` (the two AIFS
  entries only), `backend/tests/test_weather_registry.py`, `backend/tests/test_model_contracts.py`,
  `backend/tests/test_secrets_table.py`, `backend/tests/test_cache_cap.py`, `backend/tests/test_weather_source.py`,
  `backend/tests/test_weather_bundle.py`, `backend/tests/test_spread_ensemble.py`, `backend/tests/test_config.py`,
  `backend/tests/test_http.py`, `backend/tests/test_contracts.py`, `backend/tests/test_api.py`,
  `backend/tests/test_spread_validate.py`, `backend/tests/data/weather7/**`, its contract7 note, report, progress and
  shots.
- **Does not own:** `README.md`, `CLAUDE.md`, `backend/fire3d/floods/**`, `api/live.py`, `api/jobs.py`,
  `api/floods.py`, `backend/scripts/**`, any other web file.
- **M1 contracts (≤ 1.5 h, first commit):** the whole of section 4 in `contracts.py`, `modelTypes.ts` (+ the
  `types.ts` changes and re-export), `SPEC.md` §5.6 and §6 rows; `options.ts` entries (section 6.2);
  `test_model_contracts.py` (parity of names, optionality and literals, as `test_flood_contracts.py`); all section 4.5
  config names; `api/weather_models.py` and `api/ledger.py` as empty routers mounted in `app.py`. Acceptance: both gates
  green; `npm run typecheck` green with the grown literal.
- **M2 registry:** `weather/registry.py` (section 3.1), every list of 1.2 reads it; `ForecastWeather.drivers`, `anchor`,
  `anchor_label` filled by `run_forecast`; `MemberWeather.driver` (registry id, default `""`). Acceptance:
  `grep -rnE "\"(gfs025|ecmwf_ifs025)\"" backend/fire3d` finds them only in `weather/registry.py` and the `contracts.py`
  literals; the literal-equals-registry test; a fake transport proves a not-allowed row is never requested; `POST
  …/forecast {"ensemble": "weathernext"}` still 422.
- **M3 anchor:** section 3.2 with the recorded samples (HRRR present; HRRR empty → one RRFS request and
  `ANCHOR_RRFS_USED`; both empty → `ANCHOR_GFS_ONLY`; past windows never ask for RRFS; request count asserted);
  `docs/validation.md` gets a dated paragraph "Weather anchor, Dec 2026" with section 1.1's finding and the one-point
  differences, saying plainly it is not a skill test.
- **M4 secrets and cache:** section 3.3 with tests (refusal before any request for a header to a host outside its
  list; every value masked in logs, errors and cache keys; a fake third row in memory; trim order, the 10-minute rule,
  pairs removed together, count-only logging).
- **Tests to add:** `test_weather_registry.py`, `test_model_contracts.py`, `test_secrets_table.py`, `test_cache_cap.py`;
  extended `test_weather_source.py` (anchor fallback), `test_spread_ensemble.py` (drivers / anchor in `forecast.json`).
- **Hand-offs:** M1 commit message `brief 7 backend-foundations: M1 contracts` is the signal for every web role that
  imports the new types.

### 7.2 `web-foundations` (P0 web, 3.5 h)

- **Owns:** new `web/src/hazards/**`, `web/src/map/mapModules.ts` (+ test), `web/src/state/page.ts` (+ test),
  `web/src/ui/page/**`, `web/src/ui/menu/AppMenu.tsx`, `web/src/ui/menu/appMenuState.ts` (+ tests),
  `web/src/styles/page.css`, `web/src/styles/appmenu.css`; the slot stubs of section 5.3 until their owners start; edits
  in `web/src/App.tsx`, `web/src/extras/client.ts`, `web/src/location/CoordinateStrip.tsx`,
  `web/src/location/LocationCard.tsx`, `web/src/location/SearchBox.tsx`, `web/src/map/LeaderLabels.tsx`,
  `web/src/map/MapAttribution.tsx`, `web/src/map/MapControls.tsx`, `web/src/map/floodController.ts`,
  `web/src/map/mapController.ts`, `web/src/official/runtime.ts`, `web/src/state/flood.ts`, `web/src/state/floodNav.ts`,
  `web/src/state/history.ts`, `web/src/state/runtime.ts`, `web/src/state/selectors.ts`, `web/src/state/workspace.ts`,
  `web/src/ui/public/HazardSwitch.tsx`, `web/src/ui/shell/ForensicWorkspace.tsx`, `web/src/ui/shell/LayersPanel.tsx`,
  `web/src/ui/shell/OverviewChrome.tsx`, `web/src/ui/shell/handoff.ts`, `web/src/ui/shell/views.ts`,
  `web/src/ui/shell/PublicFireChrome.tsx`, `web/src/ui/shell/CommandFireChrome.tsx`,
  `web/src/ui/shell/PublicFloodChrome.tsx`, `web/src/ui/shell/CommandFloodChrome.tsx`, `web/src/ui/Header.tsx`,
  `web/src/ui/forensic-flood/FloodHeader.tsx`, and the existing tests of these files.
- **Does not own:** `web/src/api/**`, `web/src/ui/options.ts`, `web/src/state/store.ts`, `web/src/scene/**`, anything
  backend.
- **M1 hazard table:** section 5.1; acceptance: the grep of section 5.1 is clean; a test builds a fake third hazard
  row in memory and checks `mapChromeOf`, `eventOf`, `closeOthers` and the switch options; every existing test green
  without changing its expectations (a test that named a literal may be changed to read the table, never to expect a
  different result).
- **M2 `?page=`:** section 5.2; acceptance: `?page=glossary` opens the stub page over the map, Back and Esc close it,
  focus lands on the `h1`, the app beneath is `inert`, the map is not remounted (a render-count test), a reload with
  `?page=` opens it, a history entry from before brief 7 still parses.
- **M3 menu and slots:** section 5.3 mounts; screenshots `appmenu-command-desktop.png`, `appmenu-public-phone.png`,
  `page-stub-phone.png`.

### 7.3 `backend-ai-weather` (P1 backend, 5 h; after backend-foundations)

- **Owns:** `backend/fire3d/weather/**` (handover; new `compare.py`, `outlook.py`, `synthetic.py`; `copy.py` additions),
  `backend/fire3d/api/weather_models.py`, `backend/fire3d/sources/weather.py`, `backend/fire3d/build/weather_bundle.py`,
  `backend/fire3d/spread/ensemble.py`, `backend/fire3d/types.py`, `backend/fire3d/config.py`,
  `backend/fire3d/contracts.py`, `SPEC.md`, `web/src/api/types.ts`, `web/src/api/modelTypes.ts` (the triple, additive
  only), `backend/scripts/make_fixture.py`, `backend/tests/test_weather_compare.py`,
  `backend/tests/test_weather_outlook.py`, `backend/tests/test_weather_models_api.py`,
  `backend/tests/test_aifs_ensemble.py`, `backend/tests/test_spread_ensemble.py`, `backend/tests/test_floods_fixture.py`
  and `backend/tests/test_serve_fixture.py` (only if the fixture change needs them), `backend/tests/data/weather7/**`.
- **Does not own:** `api/app.py` (the router is already mounted), `cli.py`, `http.py`, `floods/**`, `api/live.py`,
  `ledger/**`, any web file other than the two triple files.
- **M1 AIFS end to end:** recorded-sample tests through `OpenMeteoSource.ensemble("ecmwf_aifs025")` (51 members, gusts
  absent, member keys); a timed 51-member run on `fixture-live` against the 240-second budget (reported; perturbed
  members allowed for the timing if the fixture has no live ensemble); `AIFS_NOTE` in run warnings; the ECMWF credit
  confirmed on ECMWF's page (one read) and `terms_checked` set.
- **M2 routes:** `GET /api/weather-models`; `weather/compare.py` + `GET /api/incidents/{id}/model-compare` (section
  3.4); fixture synthetic answers; request count and budget tests with a fake transport; quota and one-model-failing
  tests; historical → `live_only`.
- **M3 outlook:** `weather/outlook.py` + route; tests: thresholds at the boundary (15 % and 6.7 m/s count), local days
  across a DST change, zero days, missing model days.
- **M4 count layers (cut line):** section 3.4; `make_fixture.py` adds them to `fx-001`; `test_spread_ensemble.py`
  checks counts equal the members' arrivals; old runs without them still load.
- **Live check:** at most three Open-Meteo requests in all (one `model-compare` on a real live fire if one is built,
  else none); the report says plainly what could not be checked.

### 7.4 `web-glossary-cards` (P4 G2, 4.5 h; after web-foundations)

- **Owns:** `web/src/ui/glossary/**` (incl. `GlossaryPage.tsx` from the stub, `glossaryTerms.ts`, `Term.tsx`,
  `withTerms.tsx`, tests), `web/src/ui/layerinfo/**` (`LayerInfoButton.tsx`, `LayerInfoCard.tsx`, `howToRead.ts`,
  `layerInfoKeys.ts`, tests), `web/src/ui/menu/GlossaryItem.tsx`, `web/src/map/MapLegend.tsx`,
  `web/src/map/FloodLegend.tsx`, `web/src/ui/shell/LayersPanel.tsx`, `web/src/ui/shell/FloodLayersPanel.tsx`,
  `web/src/ui/LayersTab.tsx`, `web/src/ui/forensic-flood/FloodLayersTab.tsx`, `web/src/ui/public/FireKey.tsx`,
  `web/src/ui/public/FloodKey.tsx`, `web/src/styles/glossary.css`, `web/src/styles/layerinfo.css`, and the existing
  tests of the files it edits.
- **Does not own:** `web/src/location/**`, `web/src/ui/shell/AnalysisDrawer.tsx`, `web/src/ui/AnalysisTab.tsx`, any
  state file, `web/src/api/**`.
- **API for later roles (CONTRACT §18.4):** `<Term id>children</Term>`; `withTerms(text: string): ReactNode` (wraps the
  first occurrence of each known term name; never inside `data-verbatim`); `<LayerInfoButton layer={LayerInfoKey}
  label />`; `LayerInfoCard` renders tabs from `layerInfoTabs(layer)` with only "How to read" now (web-data-health adds
  "Source").
- **M1 glossary:** the 65 terms of section 6.5, page with search and `term=` scrolling, menu item, official
  links checked once (dropped if they fail). **M2 layer cards** on every legend and layer row of section 5.5, texts of
  section 6.5. **M3** phones (bottom sheet), reduced motion, keyboard (Enter / Esc / focus return), wording-guard tests
  (banned phrases, neutral AI wording, every card has three lines, every `LayerInfoKey` used in a panel has a card).
- **Screenshots:** `glossary-desktop.png`, `glossary-phone.png`, `layer-card-command.png`, `layer-card-public-flood-phone.png`,
  `layer-card-forensic.png`.

### 7.5 `web-odds-links` (P4 A1 + E2 link, 4 h; after web-foundations)

- **Owns:** `web/src/ui/odds/**`, `web/src/share/**`, `web/src/ui/share/**`, `web/src/ui/menu/ShareItem.tsx`,
  `web/src/location/CommandReadout.tsx`, `web/src/location/describe.ts`, `web/src/location/locationCheck.ts`,
  `web/src/location/types.ts`, `web/src/location/useLocationCheck.ts`, `web/src/scene/overlays/SceneOverlays.tsx`,
  `web/src/scene/probe/ProbeDriver.tsx`, `web/src/scene/sceneStore.ts` (probe fields, additive), `web/src/state/runtime.ts`,
  `web/src/state/workspace.ts`, `web/src/state/history.ts`, `web/src/ui/Menus.tsx`,
  `web/src/ui/forensic-flood/FloodHeader.tsx`, `web/src/styles/odds.css`, `web/src/styles/share.css`, and the existing
  tests of these files.
- **Does not own:** `web/src/state/store.ts` (uses `selectForecast` and `setTimeMs` as they are), `web/src/state/flood.ts`
  (uses its setters), `web/src/lib/plainLanguage.ts`, any chrome file.
- **M1 odds dots:** `OddsDots({ k, n, stops?, size? })` in `ModelLine` and `More`, and in the Forensic hover; counts from
  `burn_probability × members` (exact) and the count layers when present (D12); zero wording. Tests: rounding (a
  fraction that is not a whole count shows no dots), 31 and 51 layouts, zero sentence, stops only with layers, no
  Public mount. **M2 exact-view link:** section 5.4 (build, parse, apply for fire, flood, overview and Forensic;
  privacy rule; banner; `RUN_GONE` / `STEP_GONE`); round-trip tests for every parameter; a test that a device or
  address selection never reaches the link. **M3** phones, reduced motion, lint unchanged at 55 (the two scene files).
- **Screenshots:** `odds-command-desktop.png`, `odds-command-phone.png`, `odds-forensic-hover.png`,
  `shared-banner-command.png`, `shared-banner-flood-phone.png`.

### 7.6 `backend-ledger` (small P2 backend, 5 h; after backend-ai-weather)

- **Owns:** `backend/fire3d/ledger/**`, `backend/fire3d/api/ledger.py`, `backend/fire3d/api/live.py`,
  `backend/fire3d/floods/live.py`, `backend/fire3d/floods/build.py`, `backend/fire3d/spread/ensemble.py` (the hook and
  the `shadow` / `ledger` parameters), `backend/fire3d/weather/compare.py` (one hook line), `backend/fire3d/cli.py`,
  `backend/fire3d/config.py`, `backend/fire3d/contracts.py`, `SPEC.md`, `web/src/api/types.ts`,
  `web/src/api/modelTypes.ts` (triple, additive only), `backend/scripts/validate_us_fires.py` and
  `backend/fire3d/spread/validate.py` (pass `ledger=False`), `README.md` is **not** owned (the orchestrator adds the
  backup advice), tests `backend/tests/test_ledger_*.py`, `backend/tests/test_scorecard.py`,
  `backend/tests/test_live_housekeeping.py`, `backend/tests/test_floods_live.py`, `backend/tests/test_floods_build.py`.
- **Does not own:** `api/app.py`, `http.py`, `weather/registry.py`, any web file other than the triple.
- **M1 store and fire hook:** section 3.5 and 4.6; a frozen-record test (a recorded run gives the same record and
  checksums for ever); a failing ledger does not fail `run_forecast` (monkeypatched to raise); `prune_live_forecasts`
  records before deleting; tests write only under `tmp_path`.
- **M2 flood and weather hooks:** gauge forecasts per new issue, NWM series deduplicated, `weather_at_fire` per model run;
  tests with the `fixture-flood` gauges and a fake comparison fetch.
- **M3 cap, thinning, removal:** tests for each rule; `ledger remove --provider open-meteo` removes their payloads and
  hides their records.
- **M4 shadow first and scorecard:** `promotions.jsonl` (initial lines; a status change in code appends one), model
  cards (section 6.4), `GET /api/scorecard`, `GET /api/ledger`, `GET /api/ledger/{id}`; an endpoint contract test; the
  scorecard with an empty ledger, a missing ledger folder and `FIRE3D_LEDGER=0`.
- **M5 background shadow runs (cut line, off by default):** section 3.5; a test that a shadow run never enters
  `manifest.forecasts` and its folder is removed after recording.
- **CLI check:** `ledger backfill` on the fixtures records `fixture-live`'s `fx-001` and `fixture-flood`'s gauge
  forecasts, so the Scorecard has rows for the screenshots.

### 7.7 `web-model-compare` (P1 web, 4.5 h; after web-foundations, backend-ai-weather, web-glossary-cards)

- **Owns:** `web/src/models/**` (`registry.ts`: `useWeatherModels()`, `modelStatusTag(id)`; `labels.ts`),
  `web/src/api/models.ts` (`getWeatherModels`, `getModelCompare`, `getFireWeatherOutlook`, built on `api/client.ts`
  `fetchJson` like `api/floods.ts`), `web/src/state/modelCompare.ts`, `web/src/ui/models/**` (`ModelCompare.tsx`,
  `ModelCompareChart.tsx`, `OutlookStrip.tsx`, `OfficialFireWeatherBlock.tsx`, `modelCopy.ts`, tests),
  `web/src/ui/AnalysisTab.tsx`, `web/src/ui/options.ts`, `web/src/lib/plainLanguage.ts`, `web/src/lib/dataCredits.ts`,
  `web/src/ui/DataCredits.tsx`, `web/src/ui/Charts.tsx` (credit under the chart for ECMWF drivers only),
  `web/src/ui/shell/AnalysisDrawer.tsx`, `web/src/ui/shell/LayersPanel.tsx` (the run-row tag only, after
  web-glossary-cards), `web/src/styles/models.css`, and the existing tests of these files.
- **Does not own:** `web/src/state/store.ts`, `web/src/official/**` (uses its helpers), location files, scene files.
- **M1 choice and labels:** the AIFS option with the tag in the Forensic selector (member count 51); the tag on AIFS and
  RRFS-anchored runs in `LayersPanel`'s run list and `AnalysisTab`'s run list; `ensemblePhrase`; credits from
  `forecast.weather.drivers` (ECMWF's line when an ECMWF driver is in the run; the Open-Meteo link stays).
- **M2 comparison panel:** Command drawer (fire, live; Command preset only) and Forensic Analysis tab; chart in SVG with
  bands per model, AI band hatched with a dashed middle line, physics bands solid, HRRR / RRFS thin neutral lines; no
  new colours (`--chart-forecast` and greys); day sentences; table alternative; all states of section 6.2.
- **M3 official block + outlook strip:** the official block first (`official/fireWeather.ts` `listedAlerts`, verbatim),
  the model outlook second, in separate boxes with separate headings; zero wording; legend with thresholds.
- **M4** phones, reduced motion, the Public guard test (section 5.5), credits test (ECMWF line present whenever an ECMWF
  model is drawn).
- **Screenshots:** `compare-command-desktop.png`, `compare-command-phone.png`, `compare-forensic.png`,
  `outlook-command-desktop.png`, `aifs-selector-forensic.png`, `public-fire-no-ai.png`.

### 7.8 `web-data-health` (P4 I1, 4.5 h; after web-glossary-cards)

- **Owns:** `web/src/ui/health/**` (`DataHealthPanel.tsx` from the stub, `healthModel.ts`, `healthCopy.ts`, tests),
  `web/src/ui/menu/DataHealthItem.tsx`, `web/src/ui/layerinfo/**` (handover from web-glossary-cards: new `SourceTab.tsx`,
  `layerSources.ts`, and the tab hook in `LayerInfoCard.tsx`), `web/src/styles/health.css`.
- **Does not own:** `web/src/api/**` (uses `getLiveStatus`, `getFloodStatus`, the extras sources client,
  `getAccuracyRegions`), any chrome, legend or panel file (web-glossary-cards already mounted the "i").
- **M1 health model:** rows from `GET /api/live/status`, `GET /api/floods/status`, `GET /api/extras/sources`, the open
  fire's `data_sources` and `layer_status` (floods), the official hooks' fetched times, and the open forecast's issue
  time; state words of section 6.6; Public hides Model rows. Pure tests for every state.
- **M2 panel** (right sheet / bottom sheet), **M3 Source tab** on every layer card (issuer, kind, times, detail,
  limits, licence and credit from `lib/dataCredits.ts` and `extras` sources, record link; model layers show the
  receipt from `forecast.weather.drivers` and the ledger record link in Command / Forensic).
- **Screenshots:** `health-command-desktop.png`, `health-public-phone.png`, `source-tab-forecast-command.png`,
  `source-tab-satellite-flood.png`.

### 7.9 `web-scorecard` (small P2 web, 2.5 h; after web-foundations, backend-ledger)

- **Owns:** `web/src/ui/scorecard/**` (`ScorecardPage.tsx` from the stub, `ScorecardTable.tsx`, `ModelCards.tsx`,
  `scorecardCopy.ts`, tests), `web/src/api/ledger.ts` (`getScorecard`, `getLedger`, `getLedgerRecord`),
  `web/src/state/scorecard.ts`, `web/src/ui/menu/ScorecardItem.tsx`, `web/src/ui/RegionAccuracy.tsx` (+ its test),
  `web/src/styles/scorecard.css`.
- **M1 page:** tabs, back-test table from `Scorecard.backtest` (bars in one neutral colour, counts beside every number,
  kinds), live and official blocks separate, states of section 6.4, ledger line, rules line; `preset=public` hides
  shadow rows. **M2 model cards** (open from a row or `?page=scorecard&model=<id>`) with history. **M3** phones (one card
  per row), reduced motion, links from the menu and `RegionAccuracy` (not in Public), tests for the three empty states.
- **Screenshots:** `scorecard-desktop.png`, `scorecard-phone.png`, `model-card-aifs.png`.

## 8. Schedule

### 8.1 Scheduling rule (at most two agents at once)

A free slot goes, in order, to (1) a pending fix, (2) a pending review, (3) the next role whose `depends_on` roles are
built, reviewed and fixed, ties broken by the order of the table in section 7. Two roles may overlap only when no
dependency path joins them (their `owns` are then disjoint: Appendix A). Web roles that need backend data before their
backend role is fixed build against the contract types and fixture answers, and switch to the real route when that
role's milestone commit is in `git log` (`backend-ai-weather: M2 routes`, `backend-ledger: M4 shadow first`).

### 8.2 Simulated schedule (plan hours; a review 0.5 h and a fix 0.75 h after each role)

| Slot A | Slot B |
|---|---|
| 0:00 `backend-foundations` → 4:30; review, fix → 5:45 | 0:00 `web-foundations` → 3:30; review, fix → 4:45 |
| 5:45 `backend-ai-weather` → 10:45; review, fix → 12:00 | 4:45 `web-glossary-cards` → 9:15; review, fix → 10:30 |
| 12:00 `backend-ledger` → 17:00; review, fix → 18:15 | 10:30 `web-odds-links` → 14:30; review, fix → 15:45 |
| 18:15 `web-data-health` → 22:45; review, fix → 24:00 | 15:45 `web-model-compare` → 20:15; review, fix → 21:30 |
| | 21:30 `web-scorecard` → 24:00; review, fix → 25:15 |

Then the orchestrator's integration and final check (about 2.5 h): **about 27.75 plan hours** after the start.

### 8.3 Finish estimate

Calibration: in briefs 5 and 6 a role planned at 4-5 h took about 1-1.2 h of wall clock from its first commit to its
report, and its review and fix about as long again (`code-integration.md` "Words used here"); brief 6's four roles took
4.7 h. With that factor (about 0.5) and the same order: **most likely about 14-15 hours after the build starts**. If the
build starts at about **18:00 UTC Dec 10** (after the critique and revision), that is **about 08:00-09:00 UTC Friday
Dec 11 (00:00-01:00 PST)**; range 04:00 UTC to 22:00 UTC Dec 11 (8 PM Dec 10 to 2 PM Dec 11 PST) for −20 % / +35 % on
every step plus up to 5 hours of usage-limit pauses. Milestones to report: contracts in (backend-foundations M1, about
1 h in), P0 done (both foundations fixed), AIFS and the comparison routes (backend-ai-weather M2), glossary and cards,
odds and links, the ledger, the comparison panel, data health, the scorecard, finished.

## 9. Risks and fallbacks

| # | Risk | Mitigation / fallback |
|---|---|---|
| R1 | HRRR stops on Open-Meteo during or soon after the build | D3 fallback to RRFS with `ANCHOR_RRFS_USED`; GFS after that; tests with recorded empty-HRRR answers; the ledger records the anchor per run; README and validation note say it |
| R2 | RRFS humidity differs a lot from HRRR (14 points wetter at today's point) | RRFS only when HRRR is empty, labelled "In testing"; never silent; later scoring decides |
| R3 | Open-Meteo refuses the shared cloud address | recorded samples for every test; fixture synthetic answers for the web; at most three live requests per role; reports say what could not be checked |
| R4 | More models, more Open-Meteo calls on the user's Mac | comparison: 4 requests per live fire per 6 h, counted on the existing soft cap, refusing politely; AIFS fire runs only on request; background shadow runs off by default |
| R5 | 51 AIFS members exceed the 240-second budget and fall to half resolution | timed in backend-ai-weather M1; the existing fallback and its warning stay; the report gives the numbers |
| R6 | "AI" read as "better", or agreement read as reassurance | neutral strings of section 6 only; wording-guard tests ban "better", "smarter", "advanced", "more accurate" near model names and the two banned phrases; "Models can agree and still be wrong." |
| R7 | AIFS leaks into Public | registry status + Public guard test; Public shows no model output already; the scorecard hides shadow rows under `preset=public` |
| R8 | Official and model fire weather merged | separate boxes, headings and copy files; official text in `data-verbatim`; a test asserts the two blocks are separate elements and the model block never contains an NWS product name as its own claim |
| R9 | The ledger fills the disk (only ~28 GB free on the Mac) | 1 GB cap, thinning, payloads compact, small records kept; `ledger status`; README backup advice (orchestrator) |
| R10 | A ledger failure breaks forecasts or flood refreshes | every hook in `try`, logged, never raised; tests with a raising ledger |
| R11 | Hot shared files collide (chromes, `App.tsx`, `LayersPanel.tsx`, the triple) | web-foundations mounts slots up front; one owner per file per wave; `depends_on` orders every shared file (Appendix A); the triple has one backend owner at a time |
| R12 | The 31-line hazard refactor changes behaviour | no expectation changes allowed in existing tests; the fake-third-hazard test; fire and flood screenshots in the final check compared with brief 6's |
| R13 | Dots look exact where counts are not | D12: dots only for exact counts; stops only with count layers |
| R14 | Links leak a home address or device location | D11 privacy rule with tests; the toast says what was left out |
| R15 | Glossary or card text says something untrue | fixed text written once, reviewed by the role's reviewer against README and the sources; official links checked once and dropped if they fail |
| R16 | ECMWF's credit wording differs from the research quote | backend-ai-weather reads ECMWF's page and the registry follows it; the change is noted |
| R17 | Lint baseline grows in `src/scene` (web-odds-links edits two scene files) | the role runs lint before and after; any new warning is fixed in its own code |
| R18 | Usage-limit pauses stop a role mid-way | milestones committed and pushed; progress notes; the next agent resumes from `git log` |
| R19 | Two agents commit at once | explicit paths only, `git pull --no-rebase` on rejection, `index.lock` wait |

## 10. Screenshot list for the final check (orchestrator; desktop 1440 × 1000 and phone 390 × 844, SwiftShader)

1. Command fire (`fixture-live`), readout with a selected point: odds dots, end stop and (with count layers) +24 / +48 h.
2. The same on a phone (bottom sheet).
3. Forensic fire hover with the dots strip.
4. Command Analysis drawer: "Do the weather models agree?" (fixture synthetic answer), day sentences, credits.
5. Command Analysis drawer: official fire-weather block above the model outlook strip.
6. Forensic Analysis tab: the ensemble select open with "ECMWF AIFS 51 (AI)" and the tag; the run list with an AIFS run.
7. Public fire (`fixture-live`) with an AIFS run selected: no AI, AIFS or "In testing" text anywhere (desktop and phone).
8. Scorecard page (desktop) with back-tests and the ledger rows after `ledger backfill`; model card for AIFS.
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

## 11. Tests at risk (update deliberately, in the same commit as the change)

- `backend/tests/test_contracts.py`, `test_endpoint_contracts.py` (EnsembleKind grows; new optional fields; new routes).
- `backend/tests/test_weather_source.py` (anchor fallback adds a request only when HRRR is empty; request counts).
- `backend/tests/test_spread_ensemble.py` (`forecast.json` gains `weather.drivers` / `anchor`, optional count layers).
- `backend/tests/test_live_housekeeping.py` (prune records before deleting).
- `backend/tests/test_api.py` line 322 (`weathernext` still 422; keep).
- `backend/tests/test_config.py`, `test_http.py` (secrets table; masking).
- `web/src/ui/shell/views.test.ts`, `state/workspace.test.ts`, `state/history.test.ts`, `state/flood.test.ts`
  (hazard table; page entries) — results must not change.
- `web/src/location/CommandReadout.test.ts`, `describe.test.ts` (dots under the sentence; wording kept).
- `web/src/lib/plainLanguage.test.ts`, `lib/dataCredits.test.ts`, `ui/AnalysisTab.test.ts` (AIFS label, credits).
- `web/src/ui/RegionAccuracy.test.ts` (the scorecard link, not in Public).
- `web/src/lib/fileNames.test.ts` (new files; no case-only duplicates).

## Appendix A. Ownership check

Dependency paths: BF → BAI → BL → WS; WF → WGC → WMC; WF → WGC → WDH; WF → WOL; WF → WS; BAI → WMC. Pairs with **no**
path between them (they may overlap) and why their files are disjoint:

| Pair | Why disjoint |
|---|---|
| BF ∥ WF | BF: backend + `web/src/api/types.ts`, `api/modelTypes.ts`, `ui/options.ts`; WF touches none of these |
| BF ∥ WGC, BF ∥ WOL, BF ∥ WDH | none of the three touches `api/**`, `ui/options.ts` or backend |
| BAI ∥ WF, WGC, WOL, WDH | BAI is backend + the two triple files + `backend/scripts/make_fixture.py`; no web role touches them |
| BL ∥ WF, WGC, WOL, WMC, WDH | BL is backend + the two triple files; no web role touches them |
| WGC ∥ WOL | WGC: glossary, layerinfo, legends, layer panels, FireKey / FloodKey; WOL: odds, share, location files, two scene files, `state/runtime|workspace|history.ts`, `Menus.tsx`, `FloodHeader.tsx` |
| WGC ∥ WS | WS: scorecard, `api/ledger.ts`, `state/scorecard.ts`, `ScorecardItem`, `RegionAccuracy.tsx` |
| WOL ∥ WMC | WMC: models, `api/models.ts`, `state/modelCompare.ts`, `AnalysisTab.tsx`, `options.ts`, `plainLanguage.ts`, `dataCredits.ts`, `DataCredits.tsx`, `Charts.tsx`, `AnalysisDrawer.tsx`, `LayersPanel.tsx` |
| WOL ∥ WS, WOL ∥ WDH | WDH: health, `DataHealthItem`, layerinfo |
| WMC ∥ WDH | `LayersPanel.tsx` (WMC) vs `layerinfo/**` (WDH): the panel imports `LayerInfoButton` but neither edits the other's file |
| WMC ∥ WS, WS ∥ WDH | see the lists above |

Handed-over files (ordered roles): the triple BF → BAI → BL; `weather/**`, `sources/weather.py`, `spread/ensemble.py`,
`config.py`, `contracts.py`, `SPEC.md` BF → BAI → BL; `cli.py` BF → BL; `ui/options.ts` BF → WMC; `LayersPanel.tsx` WF →
WGC → WMC; `state/runtime.ts`, `state/workspace.ts`, `state/history.ts`, `FloodHeader.tsx` WF → WOL; `layerinfo/**`
WGC → WDH; stubs of 5.3 WF → their owners. Frozen for every role: `CLAUDE.md`, `README.md` (orchestrator only),
`docs/redesign/BRIEF-7.md`, `ROADMAP-7.md`, `audit-7/**`, `web/package.json`, `web/package-lock.json`,
`backend/pyproject.toml`, `backend/uv.lock`, `web/src/api/client.ts`, `web/src/state/store.ts`.

## Appendix B. Live check log (2026-12-10)

- 16:0x UTC: read `https://open-meteo.com/en/docs/gfs-api` (one GET of the page and one WebFetch of the same page) and
  `https://open-meteo.com/en/docs/historical-forecast-api` (one GET): quotes in section 1.1.
- 16:08:19 UTC: Open-Meteo forecast request, connection reset by the proxy (no answer received).
- 16:08:49 UTC: the same request, HTTP 200 (saved as `audit-7/samples/open-meteo-hrrr-rrfs-2026-12-10.json`).
- 16:09:32 UTC: Open-Meteo ensemble request for `ecmwf_aifs025`, HTTP 200 (saved as
  `audit-7/samples/open-meteo-aifs-ensemble-2026-12-10.json`).
- User-Agent `Disaster Mapping research prototype`; no key; nothing else requested.
