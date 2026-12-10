// Exact-view links at run time (brief 7, PLAN-7 §5.4; CONTRACT §18.3): the snapshot a link is built from, the copy
// action (clipboard, else the browser's copy box; a toast says what the link holds), and applyExactView, which applies a
// shared link once on start-up (ui/share/ExactViewSync.tsx) and keeps the banner's state (ui/share/SharedViewBanner.tsx).
// Pure parts and the parameter list: share/exactView.ts.
//   - Layers (`lyr`) apply at once to the linked hazard's layer switches; unknown keys are ignored.
//   - `run` waits for the fire's bundle and its default run (state/store.ts), then selects the linked run: an explicit
//     pick, so the store keeps it (D16). A run no longer kept leaves the default run and adds RUN_GONE to the banner.
//     A link to the Public view never applies a run (D17).
//   - `t` is applied by App.tsx's start-up as before, and once more after the run is in place.
//   - `fstep` waits for the flood's time steps (state/floodTimelineData.ts, asked by the views that show the handle):
//     the step within a minute of it, else the time itself when it lies after a listed step (a handle moved by hand
//     between two steps shows the step in effect), else STEP_GONE and the newest step (now).
//   - A Forensic link flies the 3D camera to `view` once the event's grid is known, and again when its scene assets
//     arrive (the camera frames the event on its first load), as ui/shell/handoff.ts does for the map's hand-off.
// The banner closes with its Close button, "Go to now", or when another event is opened.
// Privacy (D11, review R1): the device locations and searched addresses of this visit are kept in memory here (never
// stored, never in the address), so a link copied later leaves out a camera that frames one of them (exactView.ts).
import { create } from 'zustand'
import type { FloodTimelineResponse } from '../api/types'
import { openEvent, sameEvent } from '../hazards/openEvent'
import { byHazard, type Hazard, type OpenEvent } from '../hazards/table'
import { fmtAt } from '../lib/time'
import { localToLonLat, lonLatToLocal } from '../lib/reproject'
import { useMapRuntime } from '../map/mapStore'
import { useSceneStore } from '../scene/sceneStore'
import { DEFAULT_FLOOD_LAYERS, openFloodSummary, useFlood } from '../state/flood'
import { floodKeyframes, STEP_EPS_MS, type FloodKeyframe } from '../state/floodTimeline'
import { timelineFor, useFloodTimeline } from '../state/floodTimelineData'
import { DEFAULT_LAYERS, defaultTimeFor, useStore } from '../state/store'
import { getTimeFormat } from '../state/timeZone'
import { DEFAULT_MAP_LAYERS, useWorkspace, type GeoView } from '../state/workspace'
import { FLOOD_FORENSIC_DEFAULTS, useForensicFlood } from '../ui/forensic-flood/forensicFloodState'
import { fillCopy } from '../ui/shell/floodCopy'
import { forensicDistance, metersPerPixel, openEventGrid, zoomForMetersPerPixel } from '../ui/shell/handoff'
import { moveHandle } from '../ui/timeline/floodPlayback'
import { toast } from '../ui/toast'
import { buildExactView, isPublicView, knownLayers, MINUTE_MS, parseExactView, SCENE_LAYER_PREFIX, SHAREABLE_SOURCES, toMinute, withoutOneShot, type ExactView, type ShareState } from './exactView'
import { SHARE, type SharedNote } from './shareCopy'

// ------------------------------------------------------------------------------------------------ the banner's state
export interface SharedViewState {
  /** The shared link this page opened with (null: none). */
  view: ExactView | null
  /** RUN_GONE / STEP_GONE, once each. */
  notes: SharedNote[]
  /** The banner shows. */
  open: boolean
  close(): void
}

export const useSharedView = create<SharedViewState>()((set) => ({
  view: null,
  notes: [],
  open: false,
  close: () => set((s) => (s.open ? { open: false } : {})),
}))

function addNote(n: SharedNote): void {
  useSharedView.setState((s) => (s.notes.includes(n) ? {} : { notes: [...s.notes, n] }))
}

/** The shared link in the address when the app loaded, read before any address-bar sync drops its parameters. */
export const startupView: ExactView | null = typeof window !== 'undefined' ? parseStartup() : null

function parseStartup(): ExactView | null {
  try {
    return parseExactView(window.location.search)
  } catch {
    return null
  }
}

// ------------------------------------------------------------------------------------------------ private points (D11)
type Point = { lat: number; lon: number }
/** At most this many private points are remembered (the newest; a dragged address pin adds one per move). */
const PRIVATE_MAX = 32
let privateSeen: readonly Point[] = []

function remember(p: Point): void {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || privateSeen.some((q) => q.lat === p.lat && q.lon === p.lon)) return
  privateSeen = [...privateSeen, { lat: p.lat, lon: p.lon }].slice(-PRIVATE_MAX)
}

/** A selected point a link never carries: the device location or a searched address. */
const isPrivate = (sel: { source: string } | null): boolean => sel != null && !(SHAREABLE_SOURCES as readonly string[]).includes(sel.source)

// every device location shown and every searched address selected in this visit (memory only)
useWorkspace.subscribe((s, prev) => {
  if (s.device && s.device !== prev.device) remember(s.device)
  if (s.selection && s.selection !== prev.selection && isPrivate(s.selection)) remember(s.selection)
})

/** The private points of this visit, with the ones shown now. */
export function privatePoints(): readonly Point[] {
  const ws = useWorkspace.getState()
  const now = [ws.device, isPrivate(ws.selection) ? ws.selection : null].filter((p): p is NonNullable<typeof p> => p != null)
  for (const p of now) remember(p)
  return privateSeen
}

/** Forget the private points (tests; a new page starts empty anyway). */
export function forgetPrivatePoints(): void {
  privateSeen = []
}

// ------------------------------------------------------------------------------------------------ the snapshot
/** Visibility of a layer table ({ key: { visible } } -> { key: visible }). */
const visibility = (t: Readonly<Record<string, { visible: boolean }>>): Record<string, boolean> => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.visible]))

/** Forensic's own 3D layers of a hazard and their defaults (review R4). */
function sceneLayersOf(hazard: Hazard): NonNullable<ShareState['sceneLayers']> {
  return byHazard(hazard, {
    fire: () => ({ current: visibility(useStore.getState().layers), defaults: visibility(DEFAULT_LAYERS) }),
    flood: () => ({ current: visibility(useForensicFlood.getState().layers), defaults: visibility(FLOOD_FORENSIC_DEFAULTS) }),
  })()
}

/** The camera a link carries: the map's live camera (else its last settled view), or in Forensic the 3D camera as it
 *  would hand back to the map (ui/shell/handoff.ts). */
export function currentView(): GeoView | null {
  const ws = useWorkspace.getState()
  if (ws.workspace === 'forensic') {
    const cam = useSceneStore.getState().camera
    const m = openEventGrid()
    if (cam && m) {
      const [lon, lat] = localToLonLat(cam.target[0], cam.target[2], m.grid)
      return { centerLon: lon, centerLat: lat, zoom: zoomForMetersPerPixel(cam.metersPerPixel, lat), bearing: cam.bearingDeg, pitch: ws.perspective === '3d' ? Math.min(cam.polarDeg, 60) : 0 }
    }
    return ws.view
  }
  const c = useMapRuntime.getState().camera
  return c ? { centerLon: c.lon, centerLat: c.lat, zoom: c.zoom, bearing: c.bearing, pitch: c.pitch } : ws.view
}

/** Everything a link describes, read from the stores now. */
export function shareStateNow(nowMs = Date.now()): ShareState {
  const ws = useWorkspace.getState()
  const st = useStore.getState()
  const fl = useFlood.getState()
  const event = openEvent()
  const fireReady = st.manifest?.status === 'ready' && st.manifest.id === st.incidentId
  return {
    href: window.location.href,
    workspace: ws.workspace,
    preset: ws.preset,
    perspective: ws.perspective,
    basemapPick: ws.basemapPick,
    units: ws.units,
    hazard: ws.hazard,
    event,
    mode: st.incidentId ? st.mode : null,
    view: currentView(),
    timeMs: fireReady ? st.timeMs : null,
    selection: ws.selection,
    mapLayers: ws.mapLayers,
    floodLayers: fl.layers,
    sceneLayers: ws.workspace === 'forensic' ? sceneLayersOf(event?.hazard ?? ws.hazard) : null,
    deviceShown: ws.device != null,
    privatePoints: privatePoints(),
    runId: fireReady && st.forecast?.incident_id === st.incidentId ? (st.forecastRunId ?? null) : null,
    floodCursorMs: fl.floodId != null ? fl.cursorMs : null,
    sharedMs: nowMs,
  }
}

/** The time a link shows: the fire's time, the flood handle (now when at now), else the moment it was made. */
export function viewTimeOf(s: Pick<ShareState, 'event' | 'timeMs' | 'floodCursorMs' | 'sharedMs'>): number {
  if (!s.event) return s.sharedMs
  return byHazard(s.event.hazard, { fire: s.timeMs ?? s.sharedMs, flood: s.floodCursorMs ?? s.sharedMs })
}

/** Copy the link to this view (the "More" menu, Forensic's Share pill, the flood header): the clipboard, else the
 *  browser's own copy box; a toast says what it holds, or what was left out (D11): the point, or the map position. */
export async function copyExactView(): Promise<string> {
  const state = shareStateNow()
  const { url, pointLeftOut, viewLeftOut } = buildExactView(state)
  const time = fmtAt(toMinute(viewTimeOf(state)), getTimeFormat(), { zone: true, year: 'auto' })
  try {
    await navigator.clipboard.writeText(url)
    toast(pointLeftOut ? SHARE.copiedNoPoint : viewLeftOut ? SHARE.copiedNoView : fillCopy(SHARE.copied, { time }), 'ok', 5200)
  } catch {
    window.prompt(SHARE.prompt, url)
  }
  return url
}

// ------------------------------------------------------------------------------------------------ applying
/** Where a flood handle from a link goes (pure): onto the step within a minute of it; the time itself when it lies after
 *  a listed step or after now (a handle moved by hand shows the step in effect); else gone (the newest step, now). */
export function stepFor(frames: readonly FloodKeyframe[], fstep: number, nowMs: number): { cursorMs: number | null; gone: boolean } {
  const near = frames.reduce<FloodKeyframe | null>((best, f) => (Math.abs(f.t - fstep) <= STEP_EPS_MS + MINUTE_MS / 2 && (!best || Math.abs(f.t - fstep) < Math.abs(best.t - fstep)) ? f : best), null)
  if (near) return { cursorMs: near.t, gone: false }
  if (fstep > nowMs + STEP_EPS_MS || frames.some((f) => f.t < fstep)) return { cursorMs: fstep, gone: false }
  return { cursorMs: null, gone: true }
}

/** Give up on a part that never became ready (an unprepared fire, a view without the flood's steps). */
const GIVE_UP_MS = 120_000

/** Run `fn` once the condition holds (checked on every change of the given stores); returns the cancel. */
function when(stores: readonly { subscribe(fn: () => void): () => void }[], ready: () => boolean | 'stop', fn: () => void): () => void {
  let done = false
  const unsubs: (() => void)[] = []
  const stop = () => {
    done = true
    unsubs.forEach((u) => u())
    window.clearTimeout(timer)
  }
  const check = () => {
    if (done) return
    const r = ready()
    if (r === 'stop') stop()
    else if (r) {
      stop()
      fn()
    }
  }
  const timer = window.setTimeout(stop, GIVE_UP_MS)
  for (const s of stores) unsubs.push(s.subscribe(check))
  queueMicrotask(check)
  return stop
}

/** The open event is the linked one (a flood link may name an alias: the store then holds the canonical id). */
export function isLinkedEvent(now: OpenEvent, ev: NonNullable<OpenEvent>): boolean {
  if (sameEvent(now, ev)) return true
  if (!now || now.hazard !== ev.hazard) return false
  return byHazard(now.hazard, { fire: false, flood: openFloodSummary(useFlood.getState())?.aliases.includes(ev.id) ?? false })
}

/** The linked event was reported missing (the existing not-found notices take over). */
function linkedMissing(ev: NonNullable<OpenEvent>): boolean {
  return byHazard(ev.hazard, { fire: useStore.getState().missingIncidentId === ev.id, flood: useFlood.getState().missingFloodId === ev.id })
}

/** Wait for the linked event: 'stop' when another event opened instead (or after it was open) or it is missing. */
function linkedWatcher(ev: NonNullable<OpenEvent>): () => boolean | 'stop' {
  let seen = false
  return () => {
    const now = openEvent()
    if (isLinkedEvent(now, ev)) {
      seen = true
      return true
    }
    return seen || now != null || linkedMissing(ev) ? 'stop' : false
  }
}

/** The fire's bundle is ready with its default run in place (the store has finished opening it). */
function fireReady(ev: NonNullable<OpenEvent>, linked: () => boolean | 'stop'): boolean | 'stop' {
  const l = linked()
  if (l !== true) return l
  const s = useStore.getState()
  return s.manifest?.status === 'ready' && s.manifest.id === ev.id && !s.incidentLoading
}

async function applyFire(v: ExactView, ev: NonNullable<OpenEvent>): Promise<void> {
  const st = useStore.getState()
  const m = st.manifest
  if (!m || m.status !== 'ready') return
  if (v.run && !linkIsPublic(v)) {
    const kept = m.forecasts.some((f) => f.run_id === v.run && f.status === 'ready')
    if (!kept) addNote('RUN_GONE')
    else if (st.forecastRunId !== v.run) await st.selectForecast(v.run)
  }
  if (v.t != null && isLinkedEvent(openEvent(), ev)) useStore.getState().setTimeMs(v.t)
}

/** A link to the Public view (it names no run and has no flood handle). Without ?ws= / ?preset= the app opens the map in
 *  Public. */
function linkIsPublic(v: ExactView): boolean {
  return isPublicView({ workspace: v.workspace ?? 'map', preset: v.preset ?? 'public' })
}

function applyFloodStep(v: ExactView, ev: NonNullable<OpenEvent>): () => void {
  const fstep = v.fstep
  if (fstep == null || linkIsPublic(v)) return () => undefined
  const linked = linkedWatcher(ev)
  return when(
    [useFlood, useFloodTimeline],
    () => {
      const l = linked()
      if (l !== true) return l
      return timelineFor(useFloodTimeline.getState(), useFlood.getState().floodId) != null
    },
    () => {
      const id = useFlood.getState().floodId
      const data: FloodTimelineResponse | null = timelineFor(useFloodTimeline.getState(), id)
      if (!id || !data) return
      const nowMs = Date.now()
      const r = stepFor(floodKeyframes(data, nowMs), fstep, nowMs)
      if (r.gone) addNote('STEP_GONE')
      moveHandle(id, r.cursorMs)
    },
  )
}

interface SceneAssetStore {
  getState(): { assets: { manifest: { id: string } } | null }
  subscribe(fn: (a: { assets: { manifest: { id: string } } | null }) => void): () => void
}
const SCENE_ASSETS: Record<Hazard, () => Promise<SceneAssetStore>> = {
  fire: () => import('../scene/assets').then((m) => m.assetStore as SceneAssetStore),
  flood: () => import('../scene/flood/floodAssets').then((m) => m.floodAssetStore as SceneAssetStore),
}

/** A Forensic link: fly the 3D camera to the link's view once the event's grid is known, and again after its scene
 *  assets arrive (the camera frames the event on its first load). Outside the event's area the event's own framing
 *  stays. */
function applyForensicView(ev: NonNullable<OpenEvent>, view: GeoView): () => void {
  let cancelled = false
  const linked = linkedWatcher(ev)
  const stop = when(
    [useStore, useFlood],
    () => {
      const l = linked()
      if (l !== true) return l
      const g = openEventGrid()
      return g != null && g.kind === ev.hazard
    },
    () => {
      const g = openEventGrid()
      if (!g) return
      const [x, z] = lonLatToLocal(view.centerLon, view.centerLat, g.grid)
      const half = g.grid.extent_m / 2
      if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > half || Math.abs(z) > half) return
      const distance = forensicDistance(metersPerPixel(view.zoom, view.centerLat), window.innerHeight)
      const fly = () => useStore.getState().flyToLocal(x, z, distance, view.bearing)
      const still = () => !cancelled && useWorkspace.getState().workspace === 'forensic' && sameEvent(openEvent(), { hazard: g.kind, id: g.id })
      fly()
      SCENE_ASSETS[g.kind]()
        .then((store) => {
          const again = () => requestAnimationFrame(() => requestAnimationFrame(() => (still() ? fly() : undefined)))
          if (store.getState().assets?.manifest.id === g.id) return again()
          const unsub = store.subscribe((a) => {
            if (a.assets?.manifest.id !== g.id) return
            unsub()
            if (!cancelled) again()
          })
        })
        .catch(() => undefined) // the scene's code did not load: the first request stands
    },
  )
  return () => {
    cancelled = true
    stop()
  }
}

/** Apply a shared link once (start-up): drop its one-shot parameters from the address, set its layers, then select its
 *  run and time, its flood step and its Forensic camera as each becomes possible. Returns the cancel. */
export function applyExactView(v: ExactView): () => void {
  useSharedView.setState({ view: v, notes: [], open: true })
  const clean = withoutOneShot(window.location.href)
  if (clean) window.history.replaceState(window.history.state, '', clean)
  const cancels: (() => void)[] = []
  byHazard(v.hazard, {
    fire: () => {
      for (const [k, on] of knownLayers(v.layers, DEFAULT_MAP_LAYERS)) useWorkspace.getState().setMapLayer(k, on)
      for (const [k, on] of knownLayers(v.layers, DEFAULT_LAYERS, SCENE_LAYER_PREFIX)) useStore.getState().setLayerVisible(k, on)
    },
    flood: () => {
      for (const [k, on] of knownLayers(v.layers, DEFAULT_FLOOD_LAYERS)) useFlood.getState().setFloodLayer(k, on)
      for (const [k, on] of knownLayers(v.layers, FLOOD_FORENSIC_DEFAULTS, SCENE_LAYER_PREFIX)) useForensicFlood.getState().setLayerVisible(k, on)
    },
  })()
  const ev = v.event
  if (ev) {
    byHazard(ev.hazard, {
      fire: () => {
        const linked = linkedWatcher(ev)
        cancels.push(when([useStore], () => fireReady(ev, linked), () => void applyFire(v, ev)))
      },
      flood: () => cancels.push(applyFloodStep(v, ev)),
    })()
    if (v.workspace === 'forensic' && v.view) cancels.push(applyForensicView(ev, v.view))
  }
  // the banner is about the linked view: it closes when another event (or, from an overview link, any event) opens, or
  // when the linked event is missing (its not-found notice takes over)
  const linked = ev ? linkedWatcher(ev) : null
  const watch = () => {
    if (!useSharedView.getState().open) return
    if (linked ? linked() === 'stop' : openEvent() != null) useSharedView.getState().close()
  }
  cancels.push(useStore.subscribe(watch), useFlood.subscribe(watch))
  return () => cancels.forEach((c) => c())
}

/** "Go to now" on the banner of a live event: the fire's latest observation, or the flood handle at now. */
export function goToNow(): void {
  const st = useStore.getState()
  const ev = openEvent()
  if (ev) {
    byHazard(ev.hazard, {
      fire: () => {
        if (st.manifest?.status !== 'ready') return
        st.setPlaying(false)
        st.setTimeMs(defaultTimeFor(st.manifest))
      },
      flood: () => {
        const id = useFlood.getState().floodId
        if (id) moveHandle(id, null)
      },
    })()
  }
  useSharedView.getState().close()
}
