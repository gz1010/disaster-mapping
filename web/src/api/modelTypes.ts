// Brief 7 contract types: docs/redesign/PLAN-7.md section 4.2-4.3 (CONTRACT section 18.1), field for field.
// Re-exported by web/src/api/types.ts. Python mirror: backend/fire3d/contracts.py ("Brief 7" section);
// backend/tests/test_model_contracts.py checks field names, optionality and every string-literal union.
// JSON field names are snake_case; times are epoch ms UTC. A served weather model is always an allowed registry row
// (backend/fire3d/weather/registry.py); `allowed` / `not_allowed_reason` stay on the backend (PLAN-7 D1).
import type { AccuracyStatus } from './types' // type-only: types.ts re-exports this file

// ---------------------------------------------------------------------------------------------------------------
// 4.1 / 4.2 Weather models
// ---------------------------------------------------------------------------------------------------------------
export type WeatherModelFamily = 'physics' | 'ai'
export type WeatherModelRole = 'anchor' | 'fill' | 'ensemble'
/** Ordered shadow < shown < default. A run or record with several models takes the lowest (PLAN-7 D2). */
export type ModelStatus = 'shadow' | 'shown' | 'default'

/** One weather model behind a fire run (ForecastManifest.weather.drivers), from the registry row at run time. */
export interface ForecastDriver {
  id: string // registry id
  label: string // "ECMWF AIFS 51 (AI)"
  family: WeatherModelFamily
  issuer: string // "ECMWF"
  members: number
  grid_km: number
  step_h: number
  status: ModelStatus // registry status when the run was made
  credit: string
  credit_url: string
  init_ms: number | null // model run time when the provider states it (Open-Meteo: null)
}

/** GET /api/weather-models (one row per allowed registry model; a not-allowed model is never served: D1). */
export interface WeatherModelInfo {
  id: string
  label: string // "ECMWF AIFS 51 (AI)"
  short_label: string // "AIFS"
  long_label: string // "ECMWF AIFS ensemble, 51 runs (AI model)"
  issuer: string
  family: WeatherModelFamily
  role: WeatherModelRole
  members: number
  grid_km: number
  step_h: number // the model's own time step; the provider may fill the hours between
  reach_h: number
  provider: string // "open-meteo"
  credit: string
  credit_url: string
  terms_url: string
  terms_checked: string // "2026-12-10"
  status: ModelStatus
  selectable: boolean // may be chosen as a fire-forecast ensemble (role 'ensemble')
  note: string | null
  has_gusts: boolean
  history_days: number | null // what the provider keeps (ensembles about 90); null = an archive exists
}

export interface WeatherModelsResponse {
  models: WeatherModelInfo[]
  anchor_order: string[] // ["hrrr", "rrfs_conus", "gfs_seamless"]
  served_ms: number
}

// ---------------------------------------------------------------------------------------------------------------
// 4.2 Model comparison ("Do the weather models agree?") and the 10-day model fire-weather outlook
// ---------------------------------------------------------------------------------------------------------------
export interface CompareBand {
  p10: (number | null)[]
  p50: (number | null)[]
  p90: (number | null)[]
}
export type CompareModelState = 'ok' | 'unavailable'
export interface CompareModel {
  id: string
  label: string
  family: WeatherModelFamily
  role: WeatherModelRole
  status: ModelStatus
  members: number
  grid_km: number
  step_h: number
  state: CompareModelState
  reason: string | null // a PLAN-7 section 6.1 sentence when unavailable
  fetched_ms: number | null
  wind_ms: CompareBand | null // each array has t_ms.length values; null outside the model's reach
  rh_pct: CompareBand | null
  temp_c: CompareBand | null
  precip_mm: CompareBand | null
}
export type CompareVariable = 'wind' | 'rh' | 'temp'
export interface CompareFamilyDay {
  family: WeatherModelFamily
  models: string[] // registry ids pooled in this family that day
  wind_p50_max_ms: number | null
  rh_p50_min_pct: number | null
  temp_p50_max_c: number | null
}
export interface CompareDay {
  date: string // "2026-12-11", local date in the fire's time zone
  start_ms: number
  end_ms: number
  families: CompareFamilyDay[]
  disagree: CompareVariable[] // [] when middles are within the thresholds or a family is missing
  complete: boolean // both families have data at every sample hour of the day
}
export interface CompareThresholds {
  wind_ms: number // 3.0
  rh_pct: number // 10.0
  temp_c: number // 3.0
  sample_hours_utc: number[] // [0, 6, 12, 18]: the hours days are compared at (D5, F7)
}
export type CompareState = 'ok' | 'live_only' | 'unavailable'
export interface ModelCompareResponse {
  incident_id: string
  state: CompareState
  reason: string | null
  lat: number
  lon: number
  time_zone: string
  t_ms: number[] // hourly, from the current whole hour to +240 h
  models: CompareModel[]
  days: CompareDay[]
  thresholds: CompareThresholds
  source: string // "open-meteo" | "fixture:synthetic"
  fetched_ms: number | null
  expires_ms: number | null
}

export interface OutlookThresholds {
  rh_max_pct: number // 15.0
  wind_min_ms: number // 6.7056 (15 mph exactly: N6)
}
export interface OutlookModelDay {
  model_id: string
  members: number
  members_dry_windy: number | null // runs with >= 1 dry-and-windy hour that day; null = no data that day
  ffwi_p50_max: number | null
  wind_p90_max_ms: number | null
  rh_p10_min_pct: number | null
}
export interface OutlookDay {
  date: string
  start_ms: number
  end_ms: number
  models: OutlookModelDay[]
}
export interface OutlookModel {
  id: string
  label: string
  family: WeatherModelFamily
  status: ModelStatus
  members: number
}
export interface FireWeatherOutlookResponse {
  incident_id: string
  state: CompareState
  reason: string | null
  time_zone: string
  thresholds: OutlookThresholds
  models: OutlookModel[]
  days: OutlookDay[] // 10 local days starting today
  source: string
  fetched_ms: number | null
}

// ---------------------------------------------------------------------------------------------------------------
// 4.3 Forecast ledger and scorecard
// ---------------------------------------------------------------------------------------------------------------
export type LedgerHazard = 'fire' | 'flood' | 'weather'
export type LedgerProduct = 'spread_ensemble' | 'gauge_forecast' | 'nwm_series' | 'weather_at_fire'
export type LedgerKind = 'model' | 'official'
export type LedgerRecordStatus = 'recorded' | 'thinned' | 'removed'
/** D15: made before the period it covers had happened ('live'), or a back-test made afterwards ('historical'). */
export type LedgerMode = 'live' | 'historical'
export interface LedgerFile {
  name: string
  bytes: number
  sha256: string
}
export interface LedgerRecord {
  id: string // "fire/<incident>/<run_id>", "flood/<flood>/<NWSLI>/<issued_ms>", "nwm/<flood>/<reach>/<range>/<ref_ms>", "weather/<incident>/<model>/<init_or_fetch_ms>"
  hazard: LedgerHazard
  product: LedgerProduct
  kind: LedgerKind
  mode: LedgerMode
  where_id: string // incident or flood id
  where_name: string | null
  region: string | null // accuracy region id for fires (regional_accuracy assignment), else null
  issuer: string // "Disaster Mapping (pyretechnics 2026.8.10)" | "NWS West Gulf River Forecast Center" | ...
  source: string // verbatim source string of the forecast
  models: string[] // registry ids (drivers and anchor); [] for official products
  providers: string[] // "open-meteo", "nws", "noaa-nwm": what removal by provider matches
  model_status: ModelStatus | null // the lowest status among `models` (D2); null for official products
  shown: boolean // true for every record in this pass (background shadow runs, the false case, are not built)
  issued_ms: number
  start_ms: number | null
  end_ms: number | null
  recorded_ms: number
  app_version: string
  app_commit: string | null
  settings_hash: string | null
  link: string | null // official products: the issuer's page
  files: LedgerFile[]
  status: LedgerRecordStatus
  metrics_version: number // 1
}
export interface LedgerListResponse {
  records: LedgerRecord[]
  total: number
  next_cursor: string | null
  served_ms: number
}

export type ScoreState = 'not_yet_tested' | 'too_few' | 'truth_not_in' | 'scored'
export interface ScorecardBacktestRow {
  region_id: string
  region_name: string
  status: AccuracyStatus
  in_sample: boolean | null
  n_fires: number
  n_leads: number | null
  growth_sorensen: number | null
  growth_ratio_median: number | null
}
export interface ScorecardBacktest {
  model: string
  metric: string
  leads_h: number[]
  weather: string
  min_fires: number
  min_leads: number
  generated_ms: number
  regions: ScorecardBacktestRow[]
}
export interface ScorecardCount {
  hazard: LedgerHazard
  product: LedgerProduct
  kind: LedgerKind
  model_id: string | null // not unique: a fire row's runs in testing (RRFS anchor) have their own row
  label: string // unique within a block
  issuer: string
  model_status: ModelStatus | null
  forecasts: number
  events: number
  scored: number
  first_ms: number | null
  last_ms: number | null
  state: ScoreState
}
export interface PromotionEntry {
  at_ms: number
  model_id: string
  from_status: ModelStatus | null
  to_status: ModelStatus
  app_version: string
  reason: string
}
export type ModelCardKind = 'fire_model' | 'weather_model'
export interface ModelCard {
  id: string
  title: string
  kind: ModelCardKind
  maker: string
  status: ModelStatus
  what: string
  inputs: string[]
  tested_on: string
  known_limits: string[]
  licence: string
  credit: string
  terms_url: string
  last_tested: string | null
  history: PromotionEntry[]
}
/** `warn` is true when `bytes` is at 80 % of `cap_bytes` or more (D7). */
export interface LedgerTotals {
  records: number
  bytes: number
  cap_bytes: number
  oldest_ms: number | null
  newest_ms: number | null
  warn: boolean
}
export interface Scorecard {
  generated_ms: number
  metrics_version: number
  enabled: boolean // FIRE3D_LEDGER
  min_events: number // 2
  min_forecasts: number // 16
  backtest: ScorecardBacktest
  live: ScorecardCount[] // model output, mode "live" records only (D15); synthetic test data never counted
  official: ScorecardCount[] // official products, mode "live" only; a separate block, never averaged with model output
  historical_runs: number // fire runs of mode "historical" (back-tests made in the app), counted apart (D15)
  models: ModelCard[] // allowed models only (D1)
  ledger: LedgerTotals
}
