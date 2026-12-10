# Brief 7 · backend-foundations · progress

Role: P0 backend (PLAN-7 §7.1): the weather-model registry, the HRRR → RRFS → GFS anchor fallback, the secrets table,
the download-cache cap and the brief-7 contract triple. Ports for this run: API 8731, web 5211 (not used: no UI).
Branch `claude/cool-mayer-ki7to6`.

## Log

- 2026-12-10 · **M1 contracts** (a44d8d7). The whole of PLAN-7 §4 in `contracts.py`, `modelTypes.ts` (new, re-exported
  by `types.ts`), `types.ts` changes, SPEC §5.5 / §6 rows / lines 35-36, `options.ts` AIFS labels, config names, two
  empty routers mounted, `test_model_contracts.py` (48 tests). Terms read once each: Open-Meteo licence page (CC BY
  4.0, "Weather data by Open-Meteo.com") and ensemble docs page (GFS 31 / IFS 51 / AIFS 51, 6-hourly AIFS).
- 2026-12-10 · **M2 registry** (093fdde). `weather/registry.py` (six allowed rows), `weather/copy.py`; every model list
  reads the registry; the exact grep prints only `registry.py` and the two `Literal` lines; `drivers` / `anchor` /
  `anchor_label` in `forecast.json`, `anchor` in the ready run summary; `MemberWeather.driver`; POST forecast refuses
  WeatherNext and not-allowed rows (422). Tests: `test_weather_registry.py` (13, with a fake not-allowed row in
  memory), drivers / anchor in `test_spread_ensemble.py`, anchor round trip in `test_weather_bundle.py`, the 422s in
  `test_api.py`.
- 2026-12-10 · **M3 anchor fallback** (90430ff). `OpenMeteoSource.deterministic`: RRFS when HRRR has no forecast hour,
  a GFS-alone retry after a 4xx then RRFS, GFS alone when both are empty; 429 never retried; 5xx not an empty answer;
  past windows never ask RRFS. 10 new tests with request counts (fake transport + the recorded 2026-12-10 answer).
  SPEC §8.4; `docs/validation.md` §11 "Weather anchor, Dec 2026" (not a skill test).
  **Live check (1 request of the allowed 3):** `models=ncep_nam_conus,gfs_seamless`, one point → HTTP 200, NAM values
  all empty (0 of 24), GFS 24 of 24. A retired model comes back empty, not as an error.
- 2026-12-10 · **M4 secrets and cache** (befcc40). `http.check_auth_headers` reads `config.SECRETS` (headers and,
  added, addresses); `http.trim_cache`, `maybe_trim_cache` (time-gated after cache writes), `cache_status`; CLI
  `cache status` / `cache trim`. Tests: `test_secrets_table.py` (25), `test_cache_cap.py` (8). SPEC §5.5.
- 2026-12-10 · **End checks.** Backend `uv run pytest -q`: 1537 passed, 9 skipped. Web: typecheck green; lint 55
  warnings, all in `src/scene` (the M1-time HazardSwitch warning was web-foundations' and is gone); `npm test` 158
  files, 1978 passed, 3 skipped; build green. API on 8731 against a scratch copy of the fixtures: `weathernext` and
  `weathernext3` → 422; an `ecmwf_aifs025` run on `fixture-live` finished (perturbed fallback: synthetic bundle) with
  `weather.anchor "hrrr"`, `anchor_label "NOAA HRRR (3 km)"` and the summary's `anchor`; server stopped by PID.
  Count-only leak scan: 0 occurrences of either secret in tracked files, in this role's commit diffs and in scratch
  files.

## Open-Meteo requests made by this role

| When (UTC) | Request | Answer |
|---|---|---|
| 2026-12-10 17:43:35 | `api.open-meteo.com/v1/forecast`, 34.2 N 118.1 W, `hourly=temperature_2m`, `models=ncep_nam_conus,gfs_seamless`, `forecast_days=1` | HTTP 200, 872 bytes, NAM empty |

Plus one read each of two Open-Meteo documentation pages (not the API). No request loops; every test is offline.
