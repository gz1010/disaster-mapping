# Brief 7 · backend-foundations · as built

Contract triple: `backend/fire3d/contracts.py` (section "Brief 7"), `web/src/api/modelTypes.ts` (re-exported by
`types.ts`), SPEC.md §5.5 (registry, anchor, new answers, ledger, cache cap, secrets table), §6 "Brief 7 routes",
§8.4 (anchor fallback, ensembles). `backend/tests/test_model_contracts.py` checks the names, optionality and literal
unions of the 24 new interfaces and of the three changed fire types (`ForecastSummary`, `ForecastLayers`, the inline
`ForecastManifest.weather`). This note lists what was built and where it differs from PLAN-7 (nothing of the contract
shapes differs).

## M1 · contracts (a44d8d7)

As PLAN-7 §4, in full: `EnsembleKind` / `EnsembleRequest` gain `"ecmwf_aifs025"`; `ForecastSummary.anchor?`;
`ForecastDriver`; `ForecastWeather.drivers?`, `anchor?`, `anchor_label?`; `ForecastLayers.burned_count_24h?` /
`burned_count_48h?`; `WeatherModelInfo`, `WeatherModelsResponse`; the comparison types with
`CompareThresholds.sample_hours_utc`; the outlook types; the ledger types with `LedgerMode`, `LedgerRecord.mode`,
`Scorecard.historical_runs`, `LedgerTotals.warn`. `options.ts`: `ECMWF AIFS 0.25° ensemble (AI)` / `AIFS`.
Config names (§4.5): `config.Secret`, `SECRETS`, `SECRET_HEADERS`, `secret_value`, `secret_values`,
`HTTP_CACHE_MAX_BYTES` (`FIRE3D_CACHE_MAX_MB`, 1024), `CACHE_TRIM_DIRS`, `LEDGER_DIR`, `LEDGER_ENABLED`
(`FIRE3D_LEDGER`), `LEDGER_MAX_BYTES` (`FIRE3D_LEDGER_MAX_MB`), `MODEL_COMPARE_TTL_S` (21600). `api/weather_models.py`
and `api/ledger.py` are empty routers mounted in `app.py` (after the flood router).

## M2 · the registry (093fdde)

- `backend/fire3d/weather/registry.py`: `WeatherModel` (frozen) rows in order `hrrr`, `rrfs_conus`, `gfs_seamless`,
  `gfs025`, `ecmwf_ifs025`, `ecmwf_aifs025`; no not-allowed row. Functions read `ROWS` at call time (tests swap it):
  `models`, `find`, `get` (`UnknownModel` for unknown or not-allowed ids), `ids`, `ensemble_ids`, `ensemble_kinds`
  (= `EnsembleKind`), `is_ensemble`, `anchor_ids`, `fill_id`, `anchor_order`, `members`, `provider_model`,
  `token_of`, `anchor_from_source` (provenance string → anchor id: the last 3 km anchor token present, else the fill,
  else `hrrr`), `default_ensemble(mode)` (`gfs025` live, `perturbed` historical), `label`, `status_rank`,
  `lowest_status` (an AIFS driver with the HRRR anchor → `shadow`), `is_shadow`, `credit(id, at_ms)` (fills
  `{year}`), `info(id, now)` → `WeatherModelInfo` dict, `driver(id, issued_ms, init_ms=None)` → `ForecastDriver` dict.
  `has_gusts` means "the series the app fetches include gusts": true for the three deterministic rows, false for the
  three ensembles (the app asks no gusts from ensembles). `history_days`: RRFS 92 (forecast host past days, no
  archive), ensembles 90, HRRR / GFS None (archive). Terms checked 2026-12-10 (Open-Meteo licence page and ensemble
  docs page, one read each).
- `backend/fire3d/weather/copy.py`: PLAN-7 §6.1 strings verbatim (`ANCHOR_RRFS_USED`, `ANCHOR_RRFS_AFTER_ERROR`,
  `ANCHOR_GFS_ONLY`, `ANCHOR_WARNINGS`, `AIFS_NOTE`, `ENSEMBLE_PAST_HELD` + `ensemble_past_held()`,
  `COMPARE_LIVE_ONLY`, `COMPARE_MODEL_UNAVAILABLE` + `compare_model_unavailable()`, `COMPARE_OUT_OF_REACH` +
  `compare_out_of_reach()`). backend-ai-weather owns the use of the AIFS / compare strings.
- Every model list reads the registry: `sources/weather.py` (`deterministic_models()`, `ensemble()` validates against
  `registry.ensemble_ids()` before any request, `models=` the row's token, member count the row's, source
  `open-meteo:ensemble:<token>`), `build/weather_bundle.py` (`ensemble_kinds()`, `default_members(kind)`,
  `resolve_ensemble`), `spread/ensemble.py` (`resolve_ensemble`, `_infer_ensemble`, sources), `cli.py` and
  `spread/validate.py` (`--ensemble` choices). The exact grep (PLAN-7 7.1 M2) prints only `weather/registry.py` and the
  two `Literal` lines of `contracts.py`; `tests/test_weather_registry.py::test_exact_grep_names_models_only_in_the_registry`
  keeps it so. Removed names: `sources.weather.ENSEMBLE_SIZES` / `DETERMINISTIC_MODELS`,
  `weather_bundle.ENSEMBLE_KINDS` / `DEFAULT_MEMBERS`, `spread.ensemble.ENSEMBLES` (no other module used them).
- Anchor plumbing: `GridWeather.anchor` (from the result's `anchor`, else `anchor_from_source(source)`),
  `GridWeather.run_anchor()` (the fill when a real bundle's window has no anchor hour), `sim/weather.npz` gains an
  `anchor` string (older files read as `hrrr`), `MemberList.anchor`, `MemberWeather.driver` (registry id; `""` for
  perturbed / none; pickles with the list).
- `spread/ensemble.py`: `load_member_weathers` keeps its 4-tuple; new `load_member_weathers_anchored` returns the
  anchor too; `ForecastSetup.anchor`; `weather_entry(setup, members, issued)` writes `forecast.json` `weather`:
  `drivers` (`[registry.driver(kind, issued)]` for a registry ensemble only; absent for perturbed / none),
  `anchor` (never null) and `anchor_label`; `_summary_entry` writes `anchor` only when `status == "ready"`.
- `POST /api/incidents/{id}/forecast`: the request literal still refuses `weathernext` / `weathernext3` (422); a
  literal id whose registry row is not allowed is refused too (422 "ensemble '…' is not available"), before any job.

## M3 · the anchor fallback (90430ff)

`OpenMeteoSource.deterministic` as PLAN-7 §3.2, with these as-built details:
- **Trigger:** RRFS is asked when the window has a forecast hour, the forecast host *answered* (or refused with a 4xx),
  and HRRR has no value at or after `forecast_from_ms` (any point), or the combined forecast request got a 4xx. A 5xx /
  network failure is not an empty answer (no RRFS request; the chunk is skipped as before).
- **RRFS request:** `models=ncep_rrfs_conus` on the forecast host from the date of `forecast_from_ms` to the window end
  (one request for a live window). Its values fill the anchor slot wherever HRRR has none (per value), so in the
  error case today's earlier hours get RRFS too; GFS fills after RRFS, blended over `BLEND_H`.
- **Anchor:** `hrrr` if HRRR has a value at or after the first forecast hour (and no 4xx); else `rrfs_conus` if RRFS
  filled a forecast hour; else `gfs_seamless`. A window without forecast hours: `hrrr` if HRRR had any hour, else
  `gfs_seamless`. Never None.
- **Warnings:** `ANCHOR_RRFS_USED` / `ANCHOR_RRFS_AFTER_ERROR` / `ANCHOR_GFS_ONLY` (the last only when GFS has forecast
  hours). The 4xx retry adds a technical line (`open-meteo forecast d0..d1: the combined request failed (…); asked for
  NOAA GFS (13 km) alone`). In a forecast run they appear prefixed `weather: ` (as every member-list warning); in a
  build they appear prefixed `Weather: ` in the manifest. Match them by substring.
- **Keys:** single-model answers carry bare variable keys, multi-model answers suffixed keys; both are read.
- **Live check (F11, one request, 2026-12-10 17:43 UTC):** `models=ncep_nam_conus,gfs_seamless` → HTTP 200, NAM 0 of
  24 values, GFS 24 of 24. A retired model answers with empty values, not an error. Recorded in
  `docs/validation.md` §11 with the first 300 characters.
- Samples copied to `backend/tests/data/weather7/` (both; the AIFS one is for backend-ai-weather).

## M4 · secrets table and cache cap (befcc40)

- `http.check_auth_headers(url, headers, params=None)` (now also given the params by `request` and
  `stream_download`): headers of `config.SECRET_HEADERS` holding a configured secret → that secret's hosts; other
  secret-carrying headers → the hosts of header secrets; **additionally** a `url` secret may appear in an address or
  its params only for its own hosts, and a `header` secret never in an address. https only. `ValueError` before any
  request; messages hold no values. (The address check is an addition to PLAN-7 §3.3, in the same spirit.)
- `http.trim_cache(max_bytes=None, keep_newer_s=600) -> (files removed, bytes freed)`; `max_bytes <= 0` (or
  `FIRE3D_CACHE_MAX_MB=0`) means no cap. A pair's age is the newer of its two files. `http.maybe_trim_cache()` runs
  after every HTTP cache write, gated to once per 10 minutes per process (`time.monotonic`), never raises;
  `http.reset_trim_gate()` for tests. `http.cache_status()` → `{"cache_dir", "folders": {name: {files, bytes,
  trimmed}}, "cap_bytes", "trimmed_bytes", "trimmed_dirs"}` (loose files under `"."`; `extras/sentinel2` is listed
  apart from the rest of `extras`).
- CLI: `python -m fire3d.cli cache status`, `python -m fire3d.cli cache trim [--max-mb N]`.

## Hand-offs

- backend-ai-weather: `GET /api/weather-models` should list `registry.models()` (allowed rows only) with
  `registry.info(id, now)`; its route test should include the fake not-allowed row (pattern:
  `tests/test_weather_registry.py::blocked`). AIFS runs already work through `ensemble()` (51 members, `models=
  ecmwf_aifs025`); add `AIFS_NOTE` / `ENSEMBLE_PAST_HELD` from `weather/copy.py`. The comparison's RRFS request can
  reuse `OpenMeteoSource._chunk` semantics (bare keys for a single model).
- backend-ledger: `forecast.json` `weather.drivers` / `weather.anchor` and the summary's `anchor` give the record's
  `models` (drivers + anchor); `registry.lowest_status(models)` gives its status. `config.LEDGER_DIR` is under
  `DATA_DIR`; the conftest patch of `LEDGER_DIR` is theirs to add (conftest is not mine).
- Web roles: an RRFS-anchored run has `anchor: "rrfs_conus"` in its summary; runs before brief 7 have no `anchor`.
