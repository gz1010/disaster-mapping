// Exact-view links at run time (brief 7, PLAN-7 §5.4): the snapshot a link is made from (the map camera, or Forensic's
// as it hands back), copying (privacy toast, D11; Public without the run, D17), the flood step a link's `fstep` lands
// on (STEP_GONE), and applying a link once: layers, the run (RUN_GONE when it is no longer kept), the time, the Forensic
// camera, the one-shot parameters dropped from the address, and the banner closing when another event opens.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ForecastSummary } from '../api/types'
import { makeForecast, makeManifest, ZONE11 } from '../location/fixtures.testutil'
import { useMapRuntime } from '../map/mapStore'
import { useSceneStore } from '../scene/sceneStore'
import { DEFAULT_FLOOD_LAYERS, useFlood } from '../state/flood'
import type { FloodKeyframe } from '../state/floodTimeline'
import { useStore } from '../state/store'
import { DEFAULT_MAP_LAYERS, useWorkspace } from '../state/workspace'
import { useToasts } from '../ui/toast'
import { parseExactView, toMinute } from './exactView'
import { DEFAULT_LAYERS } from '../state/store'
import { FLOOD_FORENSIC_DEFAULTS, useForensicFlood } from '../ui/forensic-flood/forensicFloodState'
import { applyExactView as applyOnce, copyExactView, forgetPrivatePoints, goToNow, shareStateNow, startupView, stepFor, useSharedView, viewTimeOf } from './sharedView'
import { SHARE } from './shareCopy'

const MIN = 60_000
const HOUR = 60 * MIN
const NOW = Date.UTC(2026, 11, 4, 15, 0)
const frame = (t: number): FloodKeyframe => ({ t, kind: 'pass', pass: null, changes: [] })

describe('stepFor: where a link’s flood step lands', () => {
  const frames = [frame(NOW - 72 * HOUR), frame(NOW - 30 * HOUR), frame(NOW - 4 * HOUR)]

  it('snaps to the listed step within a minute (and half a minute of rounding)', () => {
    expect(stepFor(frames, NOW - 30 * HOUR + 40_000, NOW)).toEqual({ cursorMs: NOW - 30 * HOUR, gone: false })
    expect(stepFor(frames, NOW - 4 * HOUR - 50_000, NOW)).toEqual({ cursorMs: NOW - 4 * HOUR, gone: false })
  })

  it('keeps a handle moved by hand between two steps (the step in effect shows)', () => {
    expect(stepFor(frames, NOW - 20 * HOUR, NOW)).toEqual({ cursorMs: NOW - 20 * HOUR, gone: false })
  })

  it('keeps a time after now (a forecast time on the hydrograph)', () => {
    expect(stepFor(frames, NOW + 6 * HOUR, NOW)).toEqual({ cursorMs: NOW + 6 * HOUR, gone: false })
  })

  it('a step no longer listed (before every listed step, or none listed): STEP_GONE and the newest step (now)', () => {
    expect(stepFor(frames, NOW - 30 * 24 * HOUR, NOW)).toEqual({ cursorMs: null, gone: true })
    expect(stepFor([], NOW - 5 * HOUR, NOW)).toEqual({ cursorMs: null, gone: true })
  })
})

describe('the page has no shared link in tests', () => {
  it('startupView is null without ?shared=', () => {
    expect(startupView).toBeNull()
  })
})

// ------------------------------------------------------------------------------------------------ with a page
const M = makeManifest(ZONE11, { mode: 'live' })
const FIRE = M.id
const summary = (run_id: string, ensemble: ForecastSummary['ensemble'] = 'gfs025'): ForecastSummary => ({ run_id, status: 'ready', issued_ms: NOW, start_ms: NOW, horizon_h: 72, ensemble, members: 31, file: `forecasts/${run_id}/forecast.json` })
const [W, S, E, N] = M.grid.bbox_lonlat
const CENTER = { lon: (W + E) / 2, lat: (S + N) / 2 }

let replaceState: ReturnType<typeof vi.fn>
let writeText: ReturnType<typeof vi.fn>
let prompt: ReturnType<typeof vi.fn>

function page(search: string) {
  replaceState = vi.fn()
  prompt = vi.fn()
  vi.stubGlobal('window', {
    location: { href: `https://maps.example.org/${search}`, search },
    history: { state: null, replaceState },
    innerHeight: 900,
    setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id: number) => globalThis.clearTimeout(id),
    prompt,
  })
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => globalThis.setTimeout(fn, 0))
  writeText = vi.fn(async () => undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
}

const flush = () => new Promise((r) => globalThis.setTimeout(r, 0))
const initial = { store: useStore.getInitialState(), ws: useWorkspace.getInitialState(), flood: useFlood.getInitialState(), shared: useSharedView.getInitialState(), fflood: useForensicFlood.getInitialState() }

beforeEach(() => {
  useStore.setState(initial.store, true)
  useWorkspace.setState(initial.ws, true)
  useFlood.setState(initial.flood, true)
  useSharedView.setState(initial.shared, true)
  useForensicFlood.setState(initial.fflood, true)
  forgetPrivatePoints()
  useToasts.setState({ toasts: [] })
  useMapRuntime.setState({ camera: { lon: CENTER.lon, lat: CENTER.lat, zoom: 12.5, bearing: 15, pitch: 40 } })
  useSceneStore.setState({ camera: null })
})

/** Each apply is cancelled after its test (the app applies one link per page). */
const cancels: (() => void)[] = []
const applyExactView = (v: Parameters<typeof applyOnce>[0]) => void cancels.push(applyOnce(v))

afterEach(() => {
  while (cancels.length) cancels.pop()!()
  vi.unstubAllGlobals()
})

/** An open, ready fire with a selected run. */
function openFire(runId: string, forecasts: ForecastSummary[] = [summary(runId)]) {
  useStore.setState({ incidentId: FIRE, manifest: { ...M, forecasts }, incidentLoading: false, mode: 'live', timeMs: NOW - 90 * MIN + 17_000, forecastRunId: runId, forecast: makeForecast(M, { run_id: runId }) })
}

describe('the snapshot and copying', () => {
  it('reads the map camera, the fire, its time and run, the layers and the point', () => {
    page('?ws=map&preset=command')
    openFire('fx-001')
    useWorkspace.setState({ preset: 'command', selection: { lat: CENTER.lat, lon: CENTER.lon, source: 'click' }, mapLayers: { ...DEFAULT_MAP_LAYERS, cameras: true } })
    const s = shareStateNow(NOW)
    expect(s.event).toEqual({ hazard: 'fire', id: FIRE })
    expect(s.view).toEqual({ centerLon: CENTER.lon, centerLat: CENTER.lat, zoom: 12.5, bearing: 15, pitch: 40 })
    expect(s.runId).toBe('fx-001')
    expect(s.timeMs).toBe(NOW - 90 * MIN + 17_000)
    expect(viewTimeOf(s)).toBe(s.timeMs)
    expect(s.sharedMs).toBe(NOW)
  })

  it('in Forensic the camera is the one it hands back to the map (handoff.ts)', () => {
    page('?ws=forensic')
    openFire('fx-001')
    useWorkspace.setState({ workspace: 'forensic', perspective: '3d' })
    useSceneStore.setState({ camera: { bearingDeg: 200, polarDeg: 75, distance: 3000, metersPerPixel: 8, target: [0, 0, 0] } })
    const v = shareStateNow(NOW).view!
    expect(v.centerLon).toBeCloseTo(ZONE11.lon, 3)
    expect(v.centerLat).toBeCloseTo(ZONE11.lat, 3)
    expect(v.bearing).toBe(200)
    expect(v.pitch).toBe(60)
  })

  it('copies the link with the toast "this view at {time}" when the point is shareable', async () => {
    page('?ws=map&preset=command')
    openFire('fx-001')
    useWorkspace.setState({ preset: 'command', selection: { lat: 34.21, lon: -118.06, source: 'coords' } })
    const url = await copyExactView()
    expect(writeText).toHaveBeenCalledWith(url)
    expect(new URL(url).searchParams.get('sel')).toBe('34.21,-118.06')
    const t = useToasts.getState().toasts.at(-1)!.text
    expect(t.startsWith('Link copied: this view at ')).toBe(true)
    expect(t.endsWith('. It does not include your location or a searched address.')).toBe(true)
  })

  it.each(['device', 'address'] as const)('a %s point never reaches the copied link; the toast says it was left out', async (source) => {
    page('?ws=map&preset=command')
    openFire('fx-001')
    useWorkspace.setState({ preset: 'command', selection: { lat: 34.23456, lon: -118.04321, source } })
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('sel')).toBeNull()
    expect(url).not.toContain('34.234')
    expect(url).not.toContain('118.043')
    expect(useToasts.getState().toasts.at(-1)!.text).toBe(SHARE.copiedNoPoint)
  })

  // review R1: "Use my location" and an address search fly the camera to that point, so the camera centre is the point
  const HOME = { lat: 36.15123, lon: -121.38765 }
  const atHome = (zoom: number) => useMapRuntime.setState({ camera: { lon: HOME.lon, lat: HOME.lat, zoom, bearing: 0, pitch: 0 } })
  const leaks = (url: string) => url.includes('36.151') || url.includes('121.387')

  it('a searched address with the camera on it (Command): no view=, no coordinate, the "without the selected point" toast', async () => {
    page('?ws=map&preset=command')
    openFire('fx-001')
    useWorkspace.setState({ preset: 'command' })
    useWorkspace.getState().selectLocation({ ...HOME, source: 'address', label: '1 Main St' }, { fly: true, zoom: 15 })
    atHome(15)
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('view')).toBeNull()
    expect(leaks(url)).toBe(false)
    expect(new URL(url).searchParams.get('run')).toBe('fx-001')
    expect(useToasts.getState().toasts.at(-1)!.text).toBe(SHARE.copiedNoPoint)
  })

  it('the device location shown in the overview (not selected): no view=, and the toast does not claim the link leaves it out of the view', async () => {
    page('?ws=map&preset=command')
    useWorkspace.setState({ preset: 'command' })
    useWorkspace.getState().setDevice({ ...HOME, accuracyM: 30, tMs: NOW })
    atHome(14)
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('view')).toBeNull()
    expect(leaks(url)).toBe(false)
    const t = useToasts.getState().toasts.at(-1)!.text
    expect(t).toBe(SHARE.copiedNoView)
    expect(t).not.toContain('It does not include your location')
  })

  it('after the address card is closed or the location hidden, a camera still on the point is left out; far away it is kept', async () => {
    page('?ws=map&preset=command')
    openFire('fx-001')
    useWorkspace.setState({ preset: 'command' })
    useWorkspace.getState().selectLocation({ ...HOME, source: 'address', label: '1 Main St' }, { fly: true, zoom: 15 })
    useWorkspace.getState().clearSelection()
    atHome(15)
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('view')).toBeNull()
    expect(leaks(url)).toBe(false)
    expect(useToasts.getState().toasts.at(-1)!.text).toBe(SHARE.copiedNoView)
    // the same for a device location shown, then hidden
    forgetPrivatePoints()
    useWorkspace.getState().setDevice({ ...HOME, accuracyM: 30, tMs: NOW })
    useWorkspace.getState().setDevice(null)
    expect(leaks(await copyExactView())).toBe(false)
    // the camera moved back to the fire, about 350 km away at zoom 12.5: the view is kept with the usual toast
    useMapRuntime.setState({ camera: { lon: CENTER.lon, lat: CENTER.lat, zoom: 12.5, bearing: 15, pitch: 40 } })
    const back = await copyExactView()
    expect(new URL(back).searchParams.get('view')).not.toBeNull()
    expect(useToasts.getState().toasts.at(-1)!.text.startsWith('Link copied: this view at ')).toBe(true)
  })

  it('Forensic: the 3D camera targeting a searched address is left out too', async () => {
    page('?ws=forensic')
    openFire('fx-001')
    useWorkspace.setState({ workspace: 'forensic', perspective: '3d', selection: { lat: ZONE11.lat, lon: ZONE11.lon, source: 'address' } })
    useSceneStore.setState({ camera: { bearingDeg: 200, polarDeg: 75, distance: 3000, metersPerPixel: 2, target: [0, 0, 0] } })
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('view')).toBeNull()
    expect(url).not.toContain(String(ZONE11.lat.toFixed(3)))
  })

  it('a link copied in Public with an AIFS run selected has no run= and no text "aifs" (F4)', async () => {
    page('?ws=map')
    openFire('fx-aifs-001', [summary('fx-aifs-001', 'ecmwf_aifs025'), summary('fx-001')])
    useWorkspace.setState({ preset: 'public' })
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('run')).toBeNull()
    expect(url.toLowerCase()).not.toContain('aifs')
    // the same view in Command names its run
    useWorkspace.setState({ preset: 'command' })
    expect(new URL(await copyExactView()).searchParams.get('run')).toBe('fx-aifs-001')
  })

  it('falls back to the browser’s copy box when the clipboard refuses', async () => {
    page('?ws=map')
    writeText.mockRejectedValueOnce(new Error('denied'))
    const url = await copyExactView()
    expect(prompt).toHaveBeenCalledWith(SHARE.prompt, url)
  })
})

describe('applying a shared link once', () => {
  const link = (q: string) => {
    const v = parseExactView(q)!
    page(q)
    return v
  }

  it('drops the one-shot parameters from the address, sets the layers (unknown keys ignored) and shows the banner', () => {
    const v = link(`?ws=map&preset=command&lyr=cameras,-detections,bogus&shared=${NOW}`)
    applyExactView(v)
    expect(replaceState).toHaveBeenCalledWith(null, '', '/?ws=map&preset=command')
    expect(useWorkspace.getState().mapLayers).toEqual({ ...DEFAULT_MAP_LAYERS, cameras: true, detections: false })
    expect(useSharedView.getState()).toMatchObject({ open: true, notes: [], view: v })
  })

  it('a flood link sets the flood layers', () => {
    applyExactView(link(`?flood=fixture-flood&lyr=model,-gauges&shared=${NOW}`))
    expect(useFlood.getState().layers).toEqual({ ...DEFAULT_FLOOD_LAYERS, model: true, gauges: false })
  })

  it('a Forensic link sets Forensic\'s own 3D layers ("3d." entries) and leaves the map\'s alone (review R4)', () => {
    applyExactView(link(`?ws=forensic&incident=${FIRE}&lyr=-3d.detections,3d.fuels,3d.bogus&shared=${NOW}`))
    const L = useStore.getState().layers
    expect(L.detections.visible).toBe(false)
    expect(L.fuels.visible).toBe(true)
    expect(L.trees.visible).toBe(DEFAULT_LAYERS.trees.visible)
    expect(useWorkspace.getState().mapLayers).toEqual(DEFAULT_MAP_LAYERS)
    applyExactView(link(`?ws=forensic&flood=fixture-flood&lyr=3d.model,-3d.gauges&shared=${NOW}`))
    expect(useForensicFlood.getState().layers.model.visible).toBe(true)
    expect(useForensicFlood.getState().layers.gauges.visible).toBe(false)
    expect(useForensicFlood.getState().layers.depth.visible).toBe(FLOOD_FORENSIC_DEFAULTS.depth.visible)
    expect(useFlood.getState().layers).toEqual(DEFAULT_FLOOD_LAYERS)
  })

  it('a link copied in Forensic carries its 3D layers and opens with them (round trip)', async () => {
    page('?ws=forensic')
    openFire('fx-001')
    useWorkspace.setState({ workspace: 'forensic', perspective: '3d' })
    useStore.getState().setLayerVisible('trees', false)
    useStore.getState().setLayerVisible('wind', true)
    const url = await copyExactView()
    expect(new URL(url).searchParams.get('lyr')).toBe('-3d.trees,3d.wind')
    useStore.setState({ layers: structuredClone(DEFAULT_LAYERS) })
    applyExactView(link(new URL(url).search))
    expect(useStore.getState().layers.trees.visible).toBe(false)
    expect(useStore.getState().layers.wind.visible).toBe(true)
  })

  it('selects a kept run once the bundle is ready, then puts the time back', async () => {
    const t = toMinute(NOW - 5 * HOUR)
    const v = link(`?ws=map&preset=command&incident=${FIRE}&t=${t}&run=fx-002&shared=${NOW}`)
    const selectForecast = vi.fn(async (id: string | null) => void useStore.setState({ forecastRunId: id }))
    const setTimeMs = vi.fn()
    useStore.setState({ incidentId: FIRE, incidentLoading: true, selectForecast, setTimeMs })
    applyExactView(v)
    await flush()
    expect(selectForecast).not.toHaveBeenCalled() // still loading
    useStore.setState({ manifest: { ...M, forecasts: [summary('fx-001'), summary('fx-002')] }, forecastRunId: 'fx-001', incidentLoading: false })
    await flush()
    expect(selectForecast).toHaveBeenCalledWith('fx-002')
    expect(setTimeMs).toHaveBeenLastCalledWith(t)
    expect(useSharedView.getState().notes).toEqual([])
  })

  it('a run no longer kept: RUN_GONE on the banner and the default run stays', async () => {
    const v = link(`?ws=forensic&incident=${FIRE}&run=fx-gone&shared=${NOW}`)
    const selectForecast = vi.fn(async () => undefined)
    useStore.setState({ incidentId: FIRE, manifest: { ...M, forecasts: [summary('fx-001')] }, forecastRunId: 'fx-001', incidentLoading: false, selectForecast })
    applyExactView(v)
    await flush()
    expect(selectForecast).not.toHaveBeenCalled()
    expect(useSharedView.getState().notes).toEqual(['RUN_GONE'])
  })

  it('a link to the Public view never applies a run (even one typed into it)', async () => {
    const v = link(`?ws=map&incident=${FIRE}&run=fx-002&shared=${NOW}`)
    const selectForecast = vi.fn(async () => undefined)
    useStore.setState({ incidentId: FIRE, manifest: { ...M, forecasts: [summary('fx-001'), summary('fx-002')] }, forecastRunId: 'fx-001', incidentLoading: false, selectForecast })
    applyExactView(v)
    await flush()
    expect(selectForecast).not.toHaveBeenCalled()
    expect(useSharedView.getState().notes).toEqual([])
  })

  it('a Forensic link flies the 3D camera to its view once the grid is known', async () => {
    const v = link(`?ws=forensic&incident=${FIRE}&view=${CENTER.lon},${CENTER.lat},13,250,45&shared=${NOW}`)
    useWorkspace.setState({ workspace: 'forensic' })
    useStore.setState({ incidentId: FIRE, flyTo: null })
    applyExactView(v)
    await flush()
    expect(useStore.getState().flyTo).toBeNull()
    useStore.setState({ manifest: M })
    await flush()
    const fly = useStore.getState().flyTo!
    expect(fly).not.toBeNull()
    expect(Math.abs(fly.x)).toBeLessThan(50)
    expect(Math.abs(fly.z)).toBeLessThan(50)
    expect(fly.bearingDeg).toBe(250)
  })

  it('the banner closes when another event opens, or when the linked one is missing', async () => {
    applyExactView(link(`?ws=map&incident=${FIRE}&shared=${NOW}`))
    useStore.setState({ incidentId: FIRE })
    expect(useSharedView.getState().open).toBe(true)
    useStore.setState({ incidentId: 'another-fire' })
    expect(useSharedView.getState().open).toBe(false)

    while (cancels.length) cancels.pop()!()
    useStore.setState({ incidentId: null })
    applyExactView(link(`?ws=map&incident=${FIRE}&shared=${NOW}`))
    expect(useSharedView.getState().open).toBe(true)
    useStore.setState({ missingIncidentId: FIRE })
    expect(useSharedView.getState().open).toBe(false)
  })

  it('a link to the overview: the banner closes when an event opens', () => {
    applyExactView(link(`?ws=map&shared=${NOW}`))
    useStore.setState({ timeMs: 5 })
    expect(useSharedView.getState().open).toBe(true)
    useStore.setState({ incidentId: FIRE })
    expect(useSharedView.getState().open).toBe(false)
  })

  it('"Go to now" puts a live fire at its latest time and closes the banner', () => {
    page('?ws=map')
    openFire('fx-001')
    const setTimeMs = vi.fn()
    const setPlaying = vi.fn()
    useStore.setState({ setTimeMs, setPlaying })
    useSharedView.setState({ open: true })
    goToNow()
    expect(setPlaying).toHaveBeenCalledWith(false)
    expect(setTimeMs).toHaveBeenCalledTimes(1)
    expect(useSharedView.getState().open).toBe(false)
  })
})
