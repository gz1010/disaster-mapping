// The data-health model (brief 7, PLAN-7 §6.6 "Rows and the field behind each column", §7.8 M1; CONTRACT §18.4). One
// row per source the open view uses, each with its kind (Official, Measured, Estimate or Model), when the app last
// checked it, how old its newest data is, when the next check is due, its state in words and a link to the source's
// page. No new route: the rows come from answers the web already has (GET /api/live/status, GET /api/floods/status,
// the open fire's data-status rows of ui/shell/dataStatus.ts with its official rows, the open flood's `layer_status`,
// and the optional sources' answers of the layers that are on). Pure: DataHealthPanel.tsx gathers the inputs, and
// health.test.ts checks every state and row kind from literal answers and the example answers in api/__fixtures__.
//
// Rules (PLAN-7 §6.6, §5.5; CONTRACT §18.0):
//   - state words are never green; Stale and Could not be reached are amber; "—" is a time the app does not know;
//   - "Next check" is filled only where a loop schedules one (the fire and flood loops, and the flood's gauges and
//     warnings, which the flood loop appends to); an optional source shows its own cadence in words;
//   - Public hides the rows of kind Model and shows the footnote "Model sources are listed in Command and Forensic.";
//   - an unreachable source says what is still shown and from when, and never guesses a time it does not know.
import type { FloodLayerId, FloodLayerStatus, FloodLiveStatus, FloodManifest, LiveStatus } from '../../api/types'
import type { ExtrasEnvelope, ExtrasSource } from '../../extras/types'
import { bundleCredits, NWPS_CREDIT, NWS_FLOOD_CREDIT, type DataCredit } from '../../lib/dataCredits'
import { fmtRelative, type TimeFmt } from '../../lib/time'
import { NFHL_CREDIT, NWC_CREDIT, NWM_CREDIT, OPERA_CREDIT } from '../../map/floodLayerCredits'
import type { GlossaryView } from '../glossary/glossaryTerms'
import { buildDataStatus, fmtAge, fmtStatusTimeAt, type DataStatusInput, type StatusRow } from '../shell/dataStatus'
import {
  FLOOD_SOURCE_NAMES,
  FORECAST_HOUR,
  fireLoopDetail,
  floodLoopDetail,
  KIND_WORDS,
  NONE_IN_BUNDLE,
  OFFICIAL_MAP_ONLY,
  oldText,
  SOURCE_NAMES,
  STATE_WORDS,
  UNKNOWN,
  unreachableLine,
  WARN_STATES,
  type HealthKind,
  type HealthState,
} from './healthCopy'

export type { HealthKind, HealthState } from './healthCopy'

export type HealthGroup = 'loops' | 'fire' | 'flood' | 'extras'

export interface HealthLink {
  href: string
  /** The link's words (the issuer's short name). */
  label: string
}

export interface HealthRow {
  id: string
  group: HealthGroup
  /** The source's name (the "Source" column). */
  source: string
  /** What the row's data are, or why the state is what it is (the source's own reason, verbatim). */
  detail: string | null
  kind: HealthKind
  /** "Last checked": when the app last checked the source (epoch ms), null = not known. */
  checkedMs: number | null
  /** "Newest data": the time of the newest data the app has from it, null = not known. */
  newestMs: number | null
  /** "Next check": when a loop checks it next, null = no loop schedules one. */
  nextMs: number | null
  /** Words in place of a next-check time (an optional source's own cadence). */
  nextText: string | null
  state: HealthState
  link: HealthLink | null
  /** Ages are shown next to the times (live sources); a past event's rows show their times only. */
  live: boolean
  /** Could not be reached: when the failed check was (null = not known) and from when the data still shown are. */
  failedAtMs?: number | null
  shownFromMs?: number | null
}

/** A status answer as the panel holds it: the newest answer, and whether the latest request failed. */
export interface StatusAnswer<T> {
  data: T | null
  error: boolean
}

/** The official sources of the open fire (official/hooks.ts useOfficialNow): the fields ui/shell/dataStatus.ts reads,
 *  plus the source pages and the reason codes the rows use. Structural, so the rows build without the hook. */
type OfficialBase = NonNullable<DataStatusInput['official']>
export interface OfficialHealthInput {
  evacuation?: (NonNullable<OfficialBase['evacuation']> & { sourceUrl?: string | null }) | null
  fireWeather?:
    | (Omit<NonNullable<OfficialBase['fireWeather']>, 'alerts'> & {
        sourceUrl?: string | null
        reasonCode?: string | null
        alerts?: readonly { archived?: boolean; sentMs?: number; onsetMs?: number }[]
      })
    | null
  calfire?: (NonNullable<OfficialBase['calfire']> & { url?: string; checkedMs?: number; unreachable?: boolean }) | null
}

/** The open fire: what ui/shell/dataStatus.ts buildDataStatus reads, with the official sources above. */
export type FireHealthInput = Omit<DataStatusInput, 'official'> & {
  official?: OfficialHealthInput | null
  /** The official answers are not fetched in this workspace (Forensic: ExtrasSync runs only in the map). */
  officialIdle?: boolean
}

/** The open flood. */
export interface FloodHealthInput {
  manifest: Pick<FloodManifest, 'mode' | 'layer_status' | 'built_ms'> & { refreshed_ms?: number | null }
}

/** An optional source's answer (extras/runtime.ts useExtrasRuntime), for a layer that is on. */
export interface ExtrasLayerAnswer {
  data: (Pick<ExtrasEnvelope, 'status' | 'reason' | 'retrieved_ms' | 'source_updated_ms'> & { reason_code?: ExtrasEnvelope['reason_code']; sources: readonly ExtrasSource[] }) | null
  error: string | null
}

/** The optional map layers that have rows here. Official evacuation zones are not among them: the app checks them for
 *  the open fire whatever the toggle says, and they have their own row (officialRows), so they are listed once. */
export type ExtrasHealthKey = 'cameras' | 'recentImagery'

export interface HealthInput {
  view: GlossaryView
  live: StatusAnswer<LiveStatus>
  flood: StatusAnswer<FloodLiveStatus>
  /** The open fire (its bundle ready), else null. */
  fire?: FireHealthInput | null
  /** The open flood (its bundle ready), else null. */
  floodEvent?: FloodHealthInput | null
  /** Optional layers that are on (map views only), each with its answer. */
  extras?: Partial<Record<ExtrasHealthKey, ExtrasLayerAnswer>> | null
  nowMs: number
  tf: TimeFmt
}

// ------------------------------------------------------------------------------------------------ links
const FIRMS_LINK: HealthLink = { href: 'https://www.earthdata.nasa.gov/data/tools/firms', label: 'NASA FIRMS' }
const NWPS_LINK: HealthLink = { href: NWPS_CREDIT.href as string, label: 'NOAA NWPS' }
const USGS_3DEP: DataCredit = { id: '3dep', text: 'U.S. Geological Survey (3DEP elevation)', href: 'https://www.usgs.gov/3d-elevation-program' }
const NAIP: DataCredit = { id: 'naip', text: 'USGS, USDA, The National Map: Orthoimagery (NAIP)', href: 'https://naip-usdaonline.hub.arcgis.com/' }

const https = (u: string | null | undefined): string | null => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null)
const link = (href: string | null | undefined, label: string): HealthLink | null => {
  const h = https(href)
  return h ? { href: h, label } : null
}
const creditLink = (c: DataCredit | undefined, label: string) => (c ? link(c.href, label) : null)

// ------------------------------------------------------------------------------------------------ loops
/** The fire and flood loops' rows (always shown; PLAN-7 §6.6): "Could not be reached" when the lists could not be read
 *  (the count is null, never 0 for unknown) or the status itself could not be fetched; "Not checked yet" before the
 *  first check; else "Updated". */
function loopRow(
  id: string,
  source: string,
  kind: HealthKind,
  ans: StatusAnswer<Pick<LiveStatus, 'last_refresh_ms' | 'next_refresh_ms'>>,
  count: number | null | undefined,
  detail: string | null,
  lnk: HealthLink | null,
): HealthRow {
  const d = ans.data
  const last = d?.last_refresh_ms ?? null
  const state: HealthState = !d ? (ans.error ? 'unreachable' : 'not-checked') : count == null ? 'unreachable' : last == null ? 'not-checked' : 'updated'
  return {
    id,
    group: 'loops',
    source,
    detail,
    kind,
    checkedMs: last,
    newestMs: null,
    nextMs: d?.next_refresh_ms ?? null,
    nextText: null,
    state,
    link: lnk,
    live: true,
    failedAtMs: state === 'unreachable' ? last : null,
    shownFromMs: null,
  }
}

export function loopRows(i: Pick<HealthInput, 'live' | 'flood'>): HealthRow[] {
  const l = i.live.data
  const f = i.flood.data
  return [
    loopRow('loop-fire', SOURCE_NAMES.fireLoop, 'measured', i.live, l?.active_incidents, l ? fireLoopDetail(l.active_incidents, l.detections_24h ?? null) : null, FIRMS_LINK),
    loopRow('loop-flood', SOURCE_NAMES.floodLoop, 'official', i.flood, f?.active_floods, f ? floodLoopDetail(f.active_floods, f.gauges_in_flood) : null, NWPS_LINK),
  ]
}

// ------------------------------------------------------------------------------------------------ the open fire
const FIRE_KIND: Record<'observations' | 'perimeter' | 'detection' | 'forecast' | 'weather' | 'bundle', HealthKind> = {
  observations: 'measured',
  detection: 'measured',
  perimeter: 'official',
  forecast: 'model',
  weather: 'model',
  bundle: 'estimate',
}

const FIRE_NAME: Record<keyof typeof FIRE_KIND, string> = {
  observations: SOURCE_NAMES.observations,
  detection: SOURCE_NAMES.detection,
  perimeter: SOURCE_NAMES.perimeter,
  forecast: SOURCE_NAMES.forecast,
  weather: SOURCE_NAMES.weather,
  bundle: SOURCE_NAMES.bundle,
}

/** An evacuation answer's state as a health state: an error is "Could not be reached", a state without a feed or a past
 *  time "Not used here", a request still out "Not checked yet". */
export function evacuationHealth(state: string): HealthState {
  if (state === 'listed' || state === 'none-listed') return 'updated'
  if (state === 'unavailable') return 'unreachable'
  if (state === 'not-available' || state === 'past-date') return 'not-used'
  return 'not-checked'
}

/** NWS fire weather: the archive or NWS not answering is "Could not be reached"; demo data, a place outside the area
 *  checked and past dates without the archive are "Not used here". */
export function fireWeatherHealth(state: string, reasonCode?: string | null): HealthState {
  if (state === 'active' || state === 'none') return 'updated'
  if (state === 'past-date') return reasonCode === 'upstream_error' ? 'unreachable' : 'not-used'
  if (state === 'unavailable') return reasonCode === 'demo' || reasonCode === 'not_checked' ? 'not-used' : 'unreachable'
  return 'not-checked'
}

/** The agency record: unreachable only when CAL FIRE or the server could not be reached, not when no record exists. */
export function recordHealth(state: string | undefined, unreachable?: boolean): HealthState {
  if (state == null || state === 'available') return 'updated'
  if (state === 'unavailable') return unreachable ? 'unreachable' : 'not-used'
  return 'not-checked'
}

const newestAlertMs = (alerts: readonly { sentMs?: number; onsetMs?: number }[] | undefined): number | null => {
  let best: number | null = null
  for (const a of alerts ?? []) {
    const t = a.sentMs ?? a.onsetMs
    if (t != null && Number.isFinite(t) && (best == null || t > best)) best = t
  }
  return best
}

export function fireRows(f: FireHealthInput, i: Pick<HealthInput, 'live' | 'nowMs' | 'tf'>): HealthRow[] {
  const rows: StatusRow[] = buildDataStatus({ ...f, tf: i.tf }, i.nowMs)
  const live = (f.manifest?.mode ?? f.summary?.mode) === 'live'
  const ls = i.live.data
  const credits = bundleCredits(f.manifest?.data_sources ?? [], {
    forecastWeatherSource: f.forecast?.weather.source ?? null,
    forecastModel: f.forecast ? { engine: 'pyretechnics' } : null,
  })
  const credit = (...ids: string[]) => ids.map((id) => credits.find((c) => c.id === id)).find(Boolean)
  const builtMs = f.manifest?.built_ms ?? null
  const o = f.official ?? null
  const out: HealthRow[] = []
  for (const r of rows) {
    if (r.key === 'evacuation') {
      const ev = o?.evacuation
      const multi = (ev?.sources ?? []).filter((s) => s.answered).length > 1
      const state = ev ? evacuationHealth(ev.state) : 'not-checked'
      const idle = f.officialIdle && (ev == null || ev.state === 'loading')
      out.push({
        id: 'fire-evacuation',
        group: 'fire',
        source: SOURCE_NAMES.evacuation,
        // several sources (a border fire): each with its own time, in the detail, never one time for both
        detail: idle ? OFFICIAL_MAP_ONLY : [r.detail, multi ? r.value : null].filter(Boolean).join(' · ') || null,
        kind: 'official',
        checkedMs: ev?.checkedMs ?? null,
        newestMs: r.tMs,
        nextMs: null,
        nextText: null,
        state,
        link: link(ev?.sourceUrl ?? ev?.sources?.find((s) => https(s.url))?.url, ev?.checkedBy ?? 'Source page'),
        live,
        failedAtMs: ev?.checkedMs ?? null,
        shownFromMs: null,
      })
      continue
    }
    if (r.key === 'fire-weather') {
      const fw = o?.fireWeather
      const state = fw ? fireWeatherHealth(fw.state, fw.reasonCode) : 'not-checked'
      const idle = f.officialIdle && (fw == null || fw.state === 'loading')
      out.push({
        id: 'fire-nws-fire-weather',
        group: 'fire',
        source: SOURCE_NAMES.fireWeather,
        // "Not used here" says why (demo data, no fire picked), never "did not answer"
        detail: idle ? OFFICIAL_MAP_ONLY : state === 'not-used' && fw?.reason ? fw.reason : r.detail,
        kind: 'official',
        checkedMs: fw?.checkedMs ?? null,
        newestMs: newestAlertMs(fw?.alerts),
        nextMs: null,
        nextText: null,
        state,
        link: link(fw?.sourceUrl, 'NWS'),
        live,
        failedAtMs: fw?.checkedMs ?? null,
        shownFromMs: null,
      })
      continue
    }
    if (r.key === 'record') {
      const cf = o?.calfire
      out.push({
        id: 'fire-record',
        group: 'fire',
        source: r.label,
        detail: r.detail,
        kind: 'official',
        checkedMs: cf?.checkedMs ?? null,
        newestMs: r.tMs,
        nextMs: null,
        nextText: null,
        state: recordHealth(cf?.state, cf?.unreachable),
        link: link(cf?.url, cf?.linkLabel ?? cf?.issuer ?? SOURCE_NAMES.record),
        live,
        failedAtMs: cf?.checkedMs ?? null,
        shownFromMs: r.tMs,
      })
      continue
    }
    const key = r.key as keyof typeof FIRE_KIND
    if (!(key in FIRE_KIND)) continue
    const model = FIRE_KIND[key] === 'model'
    // a bundle that holds no perimeter or detection: the build checked, and found none
    const none = r.tMs == null && r.value === NONE_IN_BUNDLE && f.manifest != null
    const state: HealthState = r.stale ? 'stale' : r.tMs == null ? (none ? 'updated' : 'not-checked') : 'updated'
    const issuedMs = f.forecast?.issued_ms ?? null
    out.push({
      id: `fire-${key}`,
      group: 'fire',
      source: FIRE_NAME[key],
      detail: none ? NONE_IN_BUNDLE : r.detail,
      kind: FIRE_KIND[key],
      checkedMs: model ? issuedMs : live ? (ls?.last_refresh_ms ?? null) : builtMs,
      newestMs: r.tMs,
      nextMs: live ? (ls?.next_refresh_ms ?? null) : null,
      nextText: null,
      state,
      link:
        key === 'observations' || key === 'detection'
          ? creditLink(credit('firms'), 'NASA FIRMS')
          : key === 'perimeter'
            ? creditLink(credit('wfigs', 'calfire'), credit('wfigs') ? 'NIFC WFIGS' : 'CAL FIRE')
            : key === 'forecast'
              ? creditLink(credit('pyretechnics'), 'pyretechnics')
              : key === 'weather'
                ? creditLink(credit('open-meteo'), 'Open-Meteo')
                : null,
      live,
    })
  }
  return out
}

// ------------------------------------------------------------------------------------------------ the open flood
/** The flood layers in the panel's order. */
export const FLOOD_ORDER: readonly FloodLayerId[] = ['warnings', 'gauges', 'water_forecast', 'water_satellite', 'water_model', 'floodplain', 'terrain', 'naip']

/** PLAN-7 §6.6: gauges, warnings, floodplain Official; water_satellite, terrain, naip Measured; water_model and
 *  water_forecast Model (not in Public). */
export const FLOOD_KIND: Readonly<Record<FloodLayerId, HealthKind>> = {
  gauges: 'official',
  warnings: 'official',
  floodplain: 'official',
  water_satellite: 'measured',
  terrain: 'measured',
  naip: 'measured',
  water_model: 'model',
  water_forecast: 'model',
}

const FLOOD_LINK: Readonly<Record<FloodLayerId, HealthLink | null>> = {
  warnings: creditLink(NWS_FLOOD_CREDIT, 'NWS'),
  gauges: NWPS_LINK,
  water_forecast: creditLink(NWC_CREDIT, 'NOAA/NWS National Water Center'),
  water_satellite: creditLink(OPERA_CREDIT, 'NASA PO.DAAC'),
  water_model: creditLink(NWM_CREDIT, 'NOAA National Water Model'),
  floodplain: creditLink(NFHL_CREDIT, 'FEMA NFHL'),
  terrain: creditLink(USGS_3DEP, 'USGS 3DEP'),
  naip: creditLink(NAIP, 'NAIP'),
}

/** The flood loop appends new readings and product versions to these two (manifest.refreshed_ms). */
const LOOP_LAYERS: readonly FloodLayerId[] = ['warnings', 'gauges']

/** `ok` → Updated; `unavailable` → Could not be reached; not configured, not covered, not for past dates → Not used here. */
export function floodLayerHealth(status: FloodLayerStatus['status']): HealthState {
  if (status === 'ok') return 'updated'
  if (status === 'unavailable') return 'unreachable'
  return 'not-used'
}

export function floodRows(fl: FloodHealthInput, i: Pick<HealthInput, 'flood'>): HealthRow[] {
  const m = fl.manifest
  const live = m.mode === 'live'
  const out: HealthRow[] = []
  for (const id of FLOOD_ORDER) {
    const s = m.layer_status?.[id]
    if (!s) continue
    const loop = LOOP_LAYERS.includes(id)
    const checked = loop && m.refreshed_ms != null && Number.isFinite(m.refreshed_ms) ? Math.max(m.built_ms, m.refreshed_ms) : m.built_ms
    const state = floodLayerHealth(s.status)
    out.push({
      id: `flood-${id}`,
      group: 'flood',
      source: FLOOD_SOURCE_NAMES[id],
      // the backend's reason (verbatim) when it gives one, else the layer's credit line
      detail: s.reason?.trim() || s.source?.trim() || null,
      kind: FLOOD_KIND[id],
      checkedMs: Number.isFinite(checked) ? checked : null,
      newestMs: s.time_ms ?? null,
      nextMs: live && loop ? (i.flood.data?.next_refresh_ms ?? null) : null,
      nextText: null,
      state,
      link: FLOOD_LINK[id],
      live,
      failedAtMs: m.built_ms,
      shownFromMs: s.time_ms ?? null,
    })
  }
  return out
}

// ------------------------------------------------------------------------------------------------ optional sources
const EXTRAS_NAME: Readonly<Record<ExtrasHealthKey, string>> = {
  cameras: 'Public cameras',
  recentImagery: 'Recent satellite imagery',
}

/** An optional source's answer as a health state: the request failing, or the source failing upstream, is "Could not
 *  be reached"; not available for past dates, outside the covered states or not covered is "Not used here". */
export function extrasHealth(a: ExtrasLayerAnswer): HealthState {
  const d = a.data
  if (a.error) return 'unreachable'
  if (!d) return 'not-checked'
  if (d.status === 'available') return 'updated'
  // not available for past dates, or unavailable: the source failing upstream is unreachable, anything else not used
  return d.reason_code === 'upstream_error' ? 'unreachable' : 'not-used'
}

export function extrasRows(extras: NonNullable<HealthInput['extras']>, live: boolean): HealthRow[] {
  const out: HealthRow[] = []
  for (const key of ['cameras', 'recentImagery'] as const) {
    const a = extras[key]
    if (!a) continue
    const d = a.data
    const state = extrasHealth(a)
    const sources = d?.sources ?? []
    const base = {
      group: 'extras' as const,
      kind: 'measured' as const,
      checkedMs: d?.retrieved_ms ?? null,
      newestMs: d?.source_updated_ms ?? null,
      nextMs: null,
      state,
      live,
      // a failed refresh keeps the last answer on the map (extras/hooks.ts): say so, from when
      failedAtMs: null,
      shownFromMs: a.error && d ? (d.source_updated_ms ?? d.retrieved_ms ?? null) : null,
    }
    if (!sources.length) {
      out.push({ ...base, id: `extras-${key}`, source: EXTRAS_NAME[key], detail: d?.reason ?? a.error ?? null, nextText: null, link: null })
      continue
    }
    for (const s of sources)
      out.push({
        ...base,
        id: `extras-${key}-${s.id}`,
        source: s.name,
        detail: state === 'updated' ? s.publisher : (d?.reason ?? a.error ?? s.publisher),
        nextText: s.cadence || null,
        link: link(https(s.url) ?? s.terms_url, s.publisher.length > 28 ? 'Source page' : s.publisher),
      })
  }
  return out
}

// ------------------------------------------------------------------------------------------------ all rows
/** Every row of the panel, in order: the loops, the open fire or flood, the optional layers that are on. Public hides
 *  the rows of kind Model (D17). */
export function healthRows(i: HealthInput): HealthRow[] {
  const rows = [...loopRows(i)]
  if (i.fire) rows.push(...fireRows(i.fire, i))
  if (i.floodEvent) rows.push(...floodRows(i.floodEvent, i))
  if (i.extras) rows.push(...extrasRows(i.extras, (i.fire?.manifest?.mode ?? i.fire?.summary?.mode) === 'live'))
  return i.view === 'public' ? rows.filter((r) => r.kind !== 'model') : rows
}

// ------------------------------------------------------------------------------------------------ cells
export interface HealthCell {
  /** A time in the view's zone and clock, a cadence in words, or "—". */
  text: string
  /** Its age ("12 min ago", "3 h old", "in 9 min"); live rows only. */
  sub: string | null
}

export interface HealthCells {
  checked: HealthCell
  newest: HealthCell
  next: HealthCell
  kindWord: string
  stateWord: string
  /** Stale and Could not be reached are amber. */
  warn: boolean
  /** The unreachable line (PLAN-7 §6.6), else null. */
  note: string | null
}

const known = (ms: number | null | undefined): ms is number => ms != null && Number.isFinite(ms)

/** The row's cells, in `tf`'s zone and clock. */
export function healthCells(r: HealthRow, nowMs: number, tf: TimeFmt): HealthCells {
  const at = (ms: number) => fmtStatusTimeAt(ms, nowMs, tf)
  const none: HealthCell = { text: UNKNOWN, sub: null }
  const checked = known(r.checkedMs) ? { text: at(r.checkedMs), sub: r.live ? fmtRelative(r.checkedMs, nowMs) : null } : none
  // a newest time ahead of now (the last hour of a weather forecast) has no age
  const newest = known(r.newestMs) ? { text: at(r.newestMs), sub: r.newestMs > nowMs ? FORECAST_HOUR : r.live ? oldText(fmtAge(nowMs - r.newestMs)) : null } : none
  const next = known(r.nextMs) ? { text: at(r.nextMs), sub: r.nextMs > nowMs ? fmtRelative(r.nextMs, nowMs) : 'due now' } : r.nextText ? { text: r.nextText, sub: null } : none
  const note = r.state === 'unreachable' ? unreachableLine(r.source, known(r.failedAtMs) ? at(r.failedAtMs) : null, known(r.shownFromMs) ? at(r.shownFromMs) : null) : null
  return { checked, newest, next, kindWord: KIND_WORDS[r.kind], stateWord: STATE_WORDS[r.state], warn: WARN_STATES.includes(r.state), note }
}

/** The rows grouped for the panel, in order, each group with its rows (empty groups left out). */
export function groupRows(rows: readonly HealthRow[]): { group: HealthGroup; rows: HealthRow[] }[] {
  const order: HealthGroup[] = ['loops', 'fire', 'flood', 'extras']
  return order.map((group) => ({ group, rows: rows.filter((r) => r.group === group) })).filter((g) => g.rows.length > 0)
}
