// Exact-view links (brief 7, PLAN-7 §5.4, D11, D16, D17; CONTRACT §18.3; ui-ideas E2, the link part). A link that
// reopens this view: the hazard and event, the workspace, preset, perspective, basemap and units, the camera (`view`),
// the timeline time (`t`, always for a fire), the selected point (`sel`, only from a map click, typed coordinates, an
// event or the fire: D11), the layers that differ from the defaults (`lyr`), the forecast run (`run`, never from the
// Public view: D17), the flood time step (`fstep`, the flood handle in ms, minute-rounded like `t`: N2) and when the link
// was made (`shared`, which shows the banner).
//   buildExactViewUrl(state)  pure: the link of a snapshot of the stores (shareStateNow() takes the snapshot)
//   parseExactView(search)    pure: what a link asks for, or null when it is not a shared link (no `shared=`)
//   applyExactView(v)         once on start-up (ui/share/ExactViewSync.tsx): each part waits for what it needs (the
//                             bundle for `run` and `t`, the flood timeline for `fstep`, the event's grid for a Forensic
//                             camera) and the banner gets RUN_GONE / STEP_GONE when the run or step is gone
// `run`, `fstep`, `lyr` and `shared` are read once and then dropped from the address bar (as `view` and `sel` are:
// state/workspace.ts writeWorkspaceParams, state/history.ts navigation URLs). `ws`, `preset`, `persp`, `basemap`,
// `units`, `hazard`, `incident` / `flood`, `mode`, `view`, `sel` and `t` keep their meaning and are applied by the code
// that already reads them (state/workspace.ts, App.tsx's start-up).
import type { Mode } from '../api/types'
import { byHazard, eventOf, hazardDef, HAZARDS, parseHazard, type Hazard, type OpenEvent } from '../hazards/table'
import { DEFAULT_FLOOD_LAYERS, type FloodLayerKey } from '../state/flood'
import { DEFAULT_MAP_LAYERS, parseWorkspaceParams, SHARED_LINK_ONE_SHOT, writeWorkspaceParams, type Basemap, type GeoView, type MapLayerKey, type Perspective, type Preset, type SelectionSource, type Units, type Workspace } from '../state/workspace'

/** The parameters a shared link adds, read once on start-up and then dropped from the address bar. */
export const ONE_SHOT_PARAMS = SHARED_LINK_ONE_SHOT

/** Who may have placed a point that goes into a link (D11): a map click, typed coordinates, an event or the fire. Never
 *  the device's location, never a searched address. */
export const SHAREABLE_SOURCES: readonly SelectionSource[] = ['click', 'coords', 'event', 'incident']

export const MINUTE_MS = 60_000
/** Times in links are rounded to the minute (`t`, `fstep`: N2). */
export const toMinute = (ms: number): number => Math.round(ms / MINUTE_MS) * MINUTE_MS

/** The Public view: the map with the Public preset. It shows no model output, so its links never name a run (D17). */
export function isPublicView(s: { workspace: Workspace; preset: Preset }): boolean {
  return s.workspace === 'map' && s.preset === 'public'
}

// ------------------------------------------------------------------------------------------------ build
/** A snapshot of everything a link describes (shareStateNow() reads it from the stores). */
export interface ShareState {
  /** The current address: its origin and path are kept, its parameters are rebuilt from the state. */
  href: string
  workspace: Workspace
  preset: Preset
  perspective: Perspective
  basemapPick: Basemap | null
  units: Units
  /** The hazard the map lists (the Fires | Floods switch). */
  hazard: Hazard
  event: OpenEvent
  /** The open fire's data context (live / historical); null without a fire. */
  mode: Mode | null
  /** The camera: the map's, or the Forensic camera's as it hands back to the map. */
  view: GeoView | null
  /** The open fire's timeline time (null: no ready fire). */
  timeMs: number | null
  selection: { lat: number; lon: number; source: SelectionSource } | null
  mapLayers: Record<MapLayerKey, boolean>
  floodLayers: Record<FloodLayerKey, boolean>
  /** The open fire's selected run (null: none). */
  runId: string | null
  /** The open flood's handle (null: now). */
  floodCursorMs: number | null
  /** When the link is made. */
  sharedMs: number
}

const fixed = (v: number, d: number) => String(Number(v.toFixed(d)))

/** "lon,lat,zoom,bearing,pitch" (about 1 m, 0.01 zoom, 0.1°). */
export function viewParam(v: GeoView): string {
  return [fixed(v.centerLon, 5), fixed(v.centerLat, 5), fixed(v.zoom, 2), fixed(((v.bearing % 360) + 360) % 360, 1), fixed(v.pitch, 1)].join(',')
}

/** The layers that differ from the defaults: "cameras,-detections" (`key` on, `-key` off), in the defaults' order; null
 *  when none differs. */
export function layersParam<K extends string>(current: Record<K, boolean>, defaults: Record<K, boolean>): string | null {
  const out = (Object.keys(defaults) as K[]).filter((k) => current[k] !== undefined && Boolean(current[k]) !== defaults[k]).map((k) => (current[k] ? k : `-${k}`))
  return out.length ? out.join(',') : null
}

/** The link of a view, and whether the selected point was left out (a device location or a searched address: D11). */
export function buildExactView(s: ShareState): { url: string; pointLeftOut: boolean } {
  const u = new URL(s.href)
  u.search = '' // only this view's parameters: no stale ?t=, ?page= or one-shot parameters
  u.hash = ''
  writeWorkspaceParams(u, s)
  const p = u.searchParams
  const shown = s.event?.hazard ?? s.hazard
  if (s.event) p.set(hazardDef(s.event.hazard).eventParam, s.event.id)
  // the event's own parameters (an exhaustive lookup: a new hazard must say what its links carry)
  if (s.event) {
    byHazard(s.event.hazard, {
      fire: () => {
        if (s.timeMs != null && Number.isFinite(s.timeMs)) p.set('t', String(toMinute(s.timeMs)))
        if (s.mode) p.set('mode', s.mode)
      },
      flood: () => {
        if (s.floodCursorMs != null && Number.isFinite(s.floodCursorMs)) p.set('fstep', String(toMinute(s.floodCursorMs)))
      },
    })()
  }
  if (s.view) p.set('view', viewParam(s.view))
  const sel = s.selection
  const pointOk = sel != null && SHAREABLE_SOURCES.includes(sel.source)
  if (sel && pointOk) p.set('sel', `${fixed(sel.lat, 5)},${fixed(sel.lon, 5)}`)
  const lyr = byHazard(shown, { fire: () => layersParam(s.mapLayers, DEFAULT_MAP_LAYERS), flood: () => layersParam(s.floodLayers, DEFAULT_FLOOD_LAYERS) })()
  if (lyr) p.set('lyr', lyr)
  // the run: a fire with a selected run, never from the Public view (D17: a run id names its ensemble)
  if (s.event && s.runId && !isPublicView(s)) byHazard(s.event.hazard, { fire: () => p.set('run', s.runId!), flood: () => undefined })()
  p.set('shared', String(Math.round(s.sharedMs)))
  // commas stay readable ("view=-121.43,36.2,11.4,20,0"): a comma is not a separator in a query, so it parses the same
  u.search = p.toString().replace(/%2C/gi, ',')
  return { url: u.toString(), pointLeftOut: sel != null && !pointOk }
}

/** The link of a view (PLAN-7 §5.4). */
export function buildExactViewUrl(s: ShareState): string {
  return buildExactView(s).url
}

// ------------------------------------------------------------------------------------------------ parse
/** One `lyr` entry: a layer key and whether the link turns it on. Unknown keys are ignored when applied. */
export interface LayerSwitch {
  key: string
  on: boolean
}

/** What a shared link asks for (the parts this module applies, and the ones it reads for the banner). */
export interface ExactView {
  /** When the link was made. */
  sharedMs: number
  workspace: Workspace | null
  preset: Preset | null
  /** The linked event (a fire wins when both are given, as everywhere). */
  event: OpenEvent
  /** The hazard the link lists: its event's, else ?hazard=, else fires. */
  hazard: Hazard
  /** The fire's time (`t`), minute-rounded. */
  t: number | null
  view: GeoView | null
  run: string | null
  /** The flood handle (`fstep`), minute-rounded. */
  fstep: number | null
  layers: LayerSwitch[]
}

const RUN_ID = /^[A-Za-z0-9][\w.:-]{0,127}$/
const LAYER_KEY = /^[A-Za-z][A-Za-z0-9]{0,39}$/

const num = (v: string | null): number | null => {
  if (v == null || v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** The `lyr` list: "cameras,-detections" → [{cameras on}, {detections off}]; malformed entries are dropped. */
export function parseLayers(v: string | null): LayerSwitch[] {
  if (!v) return []
  const out: LayerSwitch[] = []
  for (const raw of v.split(',')) {
    const t = raw.trim()
    const off = t.startsWith('-')
    const key = off ? t.slice(1) : t
    if (LAYER_KEY.test(key) && !out.some((x) => x.key === key)) out.push({ key, on: !off })
  }
  return out
}

/** A shared link's parameters, or null when the address is not a shared link (no valid `shared=`). */
export function parseExactView(search: string): ExactView | null {
  const q = new URLSearchParams(search)
  const sharedMs = num(q.get('shared'))
  if (sharedMs == null || sharedMs <= 0) return null
  const ws = parseWorkspaceParams(search)
  const event = eventOf(Object.fromEntries(HAZARDS.map((h) => [h.id, q.get(h.eventParam)])))
  const run = q.get('run')?.trim() ?? null
  const t = num(q.get('t'))
  const fstep = num(q.get('fstep'))
  return {
    sharedMs,
    workspace: ws.workspace,
    preset: ws.preset,
    event,
    hazard: event?.hazard ?? parseHazard(q.get('hazard')) ?? ws.hazard ?? HAZARDS[0].id,
    t: t != null && t > 0 ? toMinute(t) : null,
    view: ws.view,
    run: run && RUN_ID.test(run) ? run : null,
    fstep: fstep != null && fstep > 0 ? toMinute(fstep) : null,
    layers: parseLayers(q.get('lyr')),
  }
}

/** The layer switches of a link that name a known key (unknown keys are ignored). */
export function knownLayers<K extends string>(list: readonly LayerSwitch[], defaults: Record<K, boolean>): [K, boolean][] {
  return list.filter((l) => Object.prototype.hasOwnProperty.call(defaults, l.key)).map((l) => [l.key as K, l.on])
}

/** The address without the one-shot parameters (path + query + hash), or null when it has none. */
export function withoutOneShot(href: string): string | null {
  const u = new URL(href)
  if (!ONE_SHOT_PARAMS.some((k) => u.searchParams.has(k))) return null
  for (const k of ONE_SHOT_PARAMS) u.searchParams.delete(k)
  return `${u.pathname}${u.search}${u.hash}`
}
