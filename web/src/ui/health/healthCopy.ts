// The data-health panel's and the Source tab's words (brief 7, PLAN-7 §6.6; CONTRACT §18.6). Word for word from the plan
// where it gives them (menu item, panel title and subtitle, columns, state words, the unreachable line, the Public
// footnote, the Source tab's label, field labels, kind words, the model receipt and its link). The rest (source names,
// group headings, the record box) is written here in the same plain style. Pure data: ui/health/DataHealthPanel.tsx,
// ui/menu/DataHealthItem.tsx and ui/layerinfo/SourceTab.tsx show them, and health.test.ts runs the wording guard over
// every string (never "safe" or "low risk", no all-clear, neutral about AI).

// ------------------------------------------------------------------------------------------------ menu and panel
/** The "More" menu item (PLAN-7 §6.6). */
export const MENU_LABEL = 'Data sources and freshness'
export const MENU_SUB = 'When each source was last checked, and how old its data is'

export const PANEL_TITLE = 'Data sources and freshness'
export const PANEL_SUBTITLE = 'Each source, its last check and the age of its newest data. Official, measured, estimate or model, each with its time.'

/** The six columns, in order (PLAN-7 §6.6). */
export const COLUMNS = {
  source: 'Source',
  checked: 'Last checked',
  newest: 'Newest data',
  next: 'Next check',
  state: 'State',
  link: 'Link',
} as const

/** The close button (its tip adds "(Esc)"). */
export const CLOSE_PANEL = 'Close'

/** Public hides the rows of kind Model (PLAN-7 §5.5, D17). */
export const PUBLIC_FOOTNOTE = 'Model sources are listed in Command and Forensic.'

/** A static word while the panel's own status requests are in flight (no spinner: PLAN-7 §5.6). */
export const CHECKING = 'Checking…'

/** A time the app does not know (PLAN-7 §6.6: "—" means the app does not know that time). */
export const UNKNOWN = '—'

// ------------------------------------------------------------------------------------------------ state words
export type HealthState = 'updated' | 'stale' | 'unreachable' | 'not-checked' | 'not-used'

/** Never green; amber (--warn) for Stale and Could not be reached (PLAN-7 §6.6, CONTRACT §18.0). */
export const STATE_WORDS: Readonly<Record<HealthState, string>> = {
  updated: 'Updated',
  stale: 'Stale',
  unreachable: 'Could not be reached',
  'not-checked': 'Not checked yet',
  'not-used': 'Not used here',
}

/** The two states drawn in amber. */
export const WARN_STATES: readonly HealthState[] = ['stale', 'unreachable']

/** "{source} could not be reached at {time}. Still shown: its data from {time}." (PLAN-7 §6.6). When the app does not
 *  know one of the two times, that part is left out rather than guessed. */
export function unreachableLine(source: string, at: string | null, dataFrom: string | null): string {
  const first = at ? `${source} could not be reached at ${at}.` : `${source} could not be reached.`
  return dataFrom ? `${first} Still shown: its data from ${dataFrom}.` : first
}

// ------------------------------------------------------------------------------------------------ kinds
export type HealthKind = 'official' | 'measured' | 'estimate' | 'model'

export const KIND_WORDS: Readonly<Record<HealthKind, string>> = {
  official: 'Official',
  measured: 'Measured',
  estimate: 'Estimate',
  model: 'Model',
}

// ------------------------------------------------------------------------------------------------ rows
/** Group headings of the panel (rows keep the plan's columns; the groups only order them). */
export const GROUPS = {
  loops: 'Lists the app keeps checking',
  fire: 'This fire',
  flood: 'This flood',
  extras: 'Optional layers that are on',
} as const

/** Source names of the rows (PLAN-7 §6.6 table: the first two are the plan's own). */
export const SOURCE_NAMES = {
  fireLoop: 'Fire lists and satellite detections',
  floodLoop: 'River gauges and NWS flood products',
  observations: 'Satellite observations',
  detection: 'Heat detections',
  perimeter: 'Mapped perimeter',
  forecast: 'Fire spread forecast',
  weather: 'Weather for the forecast',
  bundle: "This fire's data, built by the app",
  evacuation: 'Evacuation zones',
  fireWeather: 'NWS fire weather alerts',
  record: 'Agency record',
} as const

/** The flood layers' names (`layer_status` keys, FloodLayerId). */
export const FLOOD_SOURCE_NAMES = {
  warnings: 'NWS flood warnings, watches and advisories',
  gauges: 'River gauges and NWS river forecasts',
  water_forecast: 'NWS forecast flooded area',
  water_satellite: 'Water seen by satellite (NASA OPERA)',
  water_model: 'National Water Model (NOAA)',
  floodplain: 'FEMA floodplain',
  terrain: 'Ground elevation (USGS 3DEP)',
  naip: 'Aerial photos (NAIP)',
} as const

/** 3517 -> "3,517" (US grouping, as elsewhere in the app). */
const count = (n: number): string => n.toLocaleString('en-US')

/** "7 fires listed · 3,517 heat detections in 24 hours" (counts the app knows; an unknown count is left out, never 0). */
export function fireLoopDetail(fires: number | null, detections: number | null): string | null {
  const parts = [fires != null ? `${count(fires)} ${fires === 1 ? 'fire' : 'fires'} listed` : null, detections != null ? `${count(detections)} heat detections in 24 hours` : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** "3 floods listed · 4 gauges in flood". */
export function floodLoopDetail(floods: number | null, gauges: number | null): string | null {
  const parts = [floods != null ? `${count(floods)} ${floods === 1 ? 'flood' : 'floods'} listed` : null, gauges != null ? `${count(gauges)} ${gauges === 1 ? 'gauge' : 'gauges'} in flood` : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/** Forensic: the official answers (evacuation zones, NWS alerts) are fetched only in the map workspace. */
export const OFFICIAL_MAP_ONLY = 'Checked in the map workspace (Public or Command), not in Forensic'
/** "Newest data" that lies ahead of now (the last hour of a weather forecast): no age, this word instead. */
export const FORECAST_HOUR = 'a forecast hour'

/** The perimeter or detection row of a bundle that has none: the build checked, and found none. */
export const NONE_IN_BUNDLE = 'None in this bundle'

/** Ages next to times: "12 min ago" (a check), "3 h old" (data), "in 9 min" (a next check). */
export const oldText = (age: string) => `${age} old`

/** The link cell's accessible name: "{source}: source page (opens in a new tab)". */
export const linkName = (source: string, label: string) => `${source}: ${label} (opens in a new tab)`

// ------------------------------------------------------------------------------------------------ Source tab
/** The card's second tab (PLAN-7 §6.6). The first is "How to read" (ui/layerinfo/howToRead.ts HOW_TO_READ_TAB). */
export const SOURCE_TAB = 'Source'

/** Field labels, in order (PLAN-7 §6.6). */
export const FIELD_LABELS = {
  issuer: 'Issuer and product',
  kind: 'Kind',
  time: 'Measured or issued',
  fetched: 'Fetched',
  detail: 'Detail',
  limits: 'Known limits',
  licence: 'Licence and credit',
  record: 'Record',
} as const

/** The model receipt (PLAN-7 §6.6): "Run {run_id}, issued {time}: {members} runs, weather {driver label}, first hours
 *  {anchor label}." A run made before brief 7 has no `anchor`: "first hours: not recorded for runs made before Dec
 *  2026". */
export function receiptLine(r: { runId: string; issued: string; members: number; weather: string; anchor: string | null }): string {
  const first = r.anchor ? `first hours ${r.anchor}` : RECEIPT_NO_ANCHOR
  return `Run ${r.runId}, issued ${r.issued}: ${r.members} ${r.members === 1 ? 'run' : 'runs'}, weather ${r.weather}, ${first}.`
}

export const RECEIPT_NO_ANCHOR = 'first hours: not recorded for runs made before Dec 2026'

/** The receipt's link to the forecast record (Command and Forensic only; PLAN-7 §6.6, F8a). */
export const RECORD_LINK = 'Forecast record ›'

/** The record box under the receipt (GET /api/ledger/fire/<incident>/<run_id>). */
export const RECORD = {
  title: 'Forecast record',
  close: 'Hide the record',
  loading: 'Looking up the record…',
  notFound: 'This run is not in the forecast record. A run is saved when it is ready, so a run still being made, or one the record no longer keeps, is not listed.',
  error: 'The forecast record could not be reached.',
  saved: 'Saved',
  covers: 'Covers',
  madeBy: 'Made by',
  models: 'Weather models',
  mode: 'Kind of forecast',
  files: 'Saved files',
  id: 'Record id',
  live: 'Live forecast: made before the hours it covers',
  historical: 'Back-test: made afterwards, for a past moment',
  recorded: 'Kept in full',
  thinned: 'Maps thinned to save space; this record is kept',
  removed: 'Removed',
  note: 'Saved exactly as shown, so it can be checked against what happened. Nothing is scored yet.',
} as const

/** "8 files, 0.6 MB". */
export function filesLine(n: number, bytes: number): string {
  const mb = bytes / 1_000_000
  const size = mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`
  return `${n} ${n === 1 ? 'file' : 'files'}, ${size}`
}

/** A layer whose card has no source of its own (drawing aids). */
export const NO_SOURCE = 'Drawn by the app; no data of its own.'
