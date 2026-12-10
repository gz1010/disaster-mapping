// Exact-view links (brief 7, PLAN-7 §5.4, D11, D17): every parameter round-trips through build -> parse, the selected
// point is kept only from a map click, coordinates, an event or the fire (never a device location or a searched
// address), a link copied in Public never names a run (no `run=`, no text "aifs": F4), layers are written as a diff
// from the defaults, times are minute-rounded, and the one-shot parameters are dropped from the address afterwards.
import { describe, expect, it } from 'vitest'
import { floodNavigationUrl, navigationUrl } from '../state/history'
import { DEFAULT_FLOOD_LAYERS } from '../state/flood'
import { DEFAULT_MAP_LAYERS, parseWorkspaceParams, writeWorkspaceParams, type SelectionSource } from '../state/workspace'
import { buildExactView, buildExactViewUrl, isPublicView, knownLayers, layersParam, ONE_SHOT_PARAMS, parseExactView, parseLayers, PRIVATE_NEAR_PX, SCENE_LAYER_PREFIX, toMinute, viewNear, viewParam, withoutOneShot, type ShareState } from './exactView'

const T = Date.UTC(2026, 11, 3, 18, 41, 29) // not on a minute
const SHARED = Date.UTC(2026, 11, 4, 9, 0, 12)

function state(over: Partial<ShareState> = {}): ShareState {
  return {
    href: 'https://maps.example.org/app/?incident=old&t=1&page=glossary&run=stale&shared=1#frag',
    workspace: 'map',
    preset: 'command',
    perspective: '2d',
    basemapPick: null,
    units: 'us',
    hazard: 'fire',
    event: { hazard: 'fire', id: '2026-ridge' },
    mode: 'live',
    view: { centerLon: -121.419352, centerLat: 36.194951, zoom: 11.237, bearing: -30, pitch: 0 },
    timeMs: T,
    selection: { lat: 36.19495, lon: -121.41935, source: 'click' },
    mapLayers: { ...DEFAULT_MAP_LAYERS },
    floodLayers: { ...DEFAULT_FLOOD_LAYERS },
    sceneLayers: null,
    deviceShown: false,
    privatePoints: [],
    runId: 'fx-001',
    floodCursorMs: null,
    sharedMs: SHARED,
    ...over,
  }
}

const search = (url: string) => new URL(url).search
const params = (url: string) => new URL(url).searchParams

describe('building a link', () => {
  it('keeps the address and path, and rebuilds every parameter from the view (no stale ?t=, ?page=, ?run=, hash)', () => {
    const url = buildExactViewUrl(state())
    const u = new URL(url)
    expect(`${u.origin}${u.pathname}`).toBe('https://maps.example.org/app/')
    expect(u.hash).toBe('')
    expect(u.searchParams.get('page')).toBeNull()
    expect(u.searchParams.get('incident')).toBe('2026-ridge')
    expect(u.searchParams.get('run')).toBe('fx-001')
    expect(u.searchParams.get('shared')).toBe(String(SHARED))
    // commas stay readable, and parse the same
    expect(url).toContain('view=-121.41935,36.19495,11.24,330,0')
    expect(url).toContain('sel=36.19495,-121.41935')
  })

  it('writes the time minute-rounded, always for a fire (even when it is the default)', () => {
    expect(params(buildExactViewUrl(state())).get('t')).toBe(String(toMinute(T)))
    expect(toMinute(T) % 60_000).toBe(0)
    expect(Math.abs(toMinute(T) - T)).toBeLessThanOrEqual(30_000)
    expect(params(buildExactViewUrl(state({ timeMs: null }))).get('t')).toBeNull()
  })

  it('writes the camera as lon,lat,zoom,bearing,pitch (bearing 0-360)', () => {
    expect(viewParam({ centerLon: -121.419352, centerLat: 36.194951, zoom: 11.237, bearing: -30, pitch: 47.25 })).toBe('-121.41935,36.19495,11.24,330,47.3')
    expect(params(buildExactViewUrl(state({ view: null }))).get('view')).toBeNull()
  })

  it('writes only the layers that differ from the defaults ("key" on, "-key" off)', () => {
    expect(layersParam(DEFAULT_MAP_LAYERS, DEFAULT_MAP_LAYERS)).toBeNull()
    expect(layersParam({ ...DEFAULT_MAP_LAYERS, cameras: true, detections: false }, DEFAULT_MAP_LAYERS)).toBe('-detections,cameras')
    const fire = buildExactViewUrl(state({ mapLayers: { ...DEFAULT_MAP_LAYERS, cameras: true, detections: false }, floodLayers: { ...DEFAULT_FLOOD_LAYERS, model: true } }))
    expect(params(fire).get('lyr')).toBe('-detections,cameras')
    const flood = buildExactViewUrl(
      state({ event: { hazard: 'flood', id: 'fixture-flood' }, hazard: 'flood', mode: null, timeMs: null, runId: null, floodLayers: { ...DEFAULT_FLOOD_LAYERS, model: true, satellite: false }, mapLayers: { ...DEFAULT_MAP_LAYERS, cameras: true } }),
    )
    expect(params(flood).get('lyr')).toBe('-satellite,model')
  })
})

describe('round trip: every parameter comes back', () => {
  it('a fire in Command (ws, preset, persp, basemap, units, incident, mode, t, view, sel, lyr, run, shared)', () => {
    const s = state({ perspective: '3d', basemapPick: 'aerial', units: 'metric', mode: 'historical', mapLayers: { ...DEFAULT_MAP_LAYERS, recentImagery: true, evacuation: false } })
    const url = buildExactViewUrl(s)
    const v = parseExactView(search(url))!
    expect(v).not.toBeNull()
    expect(v.sharedMs).toBe(SHARED)
    expect(v.workspace).toBe('map')
    expect(v.preset).toBe('command')
    expect(v.event).toEqual({ hazard: 'fire', id: '2026-ridge' })
    expect(v.hazard).toBe('fire')
    expect(v.t).toBe(toMinute(T))
    expect(v.run).toBe('fx-001')
    expect(v.fstep).toBeNull()
    expect(v.view).toEqual({ centerLon: -121.41935, centerLat: 36.19495, zoom: 11.24, bearing: 330, pitch: 0 })
    expect(knownLayers(v.layers, DEFAULT_MAP_LAYERS)).toEqual([
      ['evacuation', false],
      ['recentImagery', true],
    ])
    const ws = parseWorkspaceParams(search(url))
    expect(ws.perspective).toBe('3d')
    expect(ws.basemap).toBe('aerial')
    expect(ws.units).toBe('metric')
    expect(ws.selection).toEqual({ lat: 36.19495, lon: -121.41935 })
    expect(params(url).get('mode')).toBe('historical')
  })

  it('a flood in Forensic (hazard, flood, fstep minute-rounded, lyr; no t, mode or run)', () => {
    const cursor = Date.UTC(2026, 11, 2, 6, 15, 44)
    const url = buildExactViewUrl(
      state({ workspace: 'forensic', hazard: 'flood', event: { hazard: 'flood', id: 'fixture-flood' }, mode: null, timeMs: null, runId: null, floodCursorMs: cursor, floodLayers: { ...DEFAULT_FLOOD_LAYERS, floodplain: true } }),
    )
    const p = params(url)
    expect(p.get('ws')).toBe('forensic')
    expect(p.get('hazard')).toBe('flood')
    expect(p.get('flood')).toBe('fixture-flood')
    expect(p.get('incident')).toBeNull()
    expect(p.get('t')).toBeNull()
    expect(p.get('mode')).toBeNull()
    expect(p.get('run')).toBeNull()
    const v = parseExactView(search(url))!
    expect(v.event).toEqual({ hazard: 'flood', id: 'fixture-flood' })
    expect(v.hazard).toBe('flood')
    expect(v.fstep).toBe(toMinute(cursor))
    expect(v.fstep! % 60_000).toBe(0)
    expect(knownLayers(v.layers, DEFAULT_FLOOD_LAYERS)).toEqual([['floodplain', true]])
  })

  it('a flood at now writes no fstep; the overview writes no event, no time and no run', () => {
    const now = buildExactViewUrl(state({ hazard: 'flood', event: { hazard: 'flood', id: 'f1' }, mode: null, timeMs: null, runId: null, floodCursorMs: null }))
    expect(params(now).get('fstep')).toBeNull()
    const overview = buildExactViewUrl(state({ event: null, mode: null, timeMs: null, runId: 'fx-001', selection: null }))
    const p = params(overview)
    expect(['incident', 'flood', 't', 'mode', 'run', 'fstep', 'sel'].map((k) => p.get(k))).toEqual([null, null, null, null, null, null, null])
    expect(p.get('view')).not.toBeNull()
    const v = parseExactView(search(overview))!
    expect(v.event).toBeNull()
    expect(v.hazard).toBe('fire')
  })
})

describe('privacy (D11): the selected point', () => {
  const kept: SelectionSource[] = ['click', 'coords', 'event', 'incident']
  const never: SelectionSource[] = ['device', 'address']

  it.each(kept)('a point from %s goes into the link', (source) => {
    const r = buildExactView(state({ selection: { lat: 36.1, lon: -121.4, source } }))
    expect(params(r.url).get('sel')).toBe('36.1,-121.4')
    expect(r.pointLeftOut).toBe(false)
  })

  it.each(never)('a point from %s never reaches the link, in any form', (source) => {
    // a device location or a searched address at an unusual spot: neither its lat nor its lon appears anywhere
    const r = buildExactView(state({ selection: { lat: 37.77777, lon: -122.33333, source }, view: { centerLon: -121.4, centerLat: 36.2, zoom: 10, bearing: 0, pitch: 0 } }))
    expect(params(r.url).get('sel')).toBeNull()
    expect(r.url).not.toContain('37.77')
    expect(r.url).not.toContain('122.33')
    expect(r.pointLeftOut).toBe(true)
  })

  it('no selection: nothing left out', () => {
    const r = buildExactView(state({ selection: null }))
    expect(r.pointLeftOut).toBe(false)
    expect(r.viewLeftOut).toBe(false)
    expect(params(r.url).get('view')).not.toBeNull()
  })

  // review R1: the app flies the camera to the device location and to a searched address, so the camera centre is that
  // point to the metre; the realistic case is a camera centred on it
  const P = { lat: 37.77777, lon: -122.33333 }
  const onP = (zoom: number) => ({ centerLon: P.lon, centerLat: P.lat, zoom, bearing: 0, pitch: 0 })
  const leaks = (url: string) => url.includes('37.77') || url.includes('122.33')

  it.each(never)('a %s point with the camera centred on it: no view= and neither coordinate anywhere in the link', (source) => {
    for (const zoom of [8, 11, 14, 15, 17]) {
      const r = buildExactView(state({ selection: { ...P, source }, view: onP(zoom) }))
      expect(params(r.url).get('view')).toBeNull()
      expect(params(r.url).get('sel')).toBeNull()
      expect(leaks(r.url)).toBe(false)
      expect(r.pointLeftOut).toBe(true)
      expect(r.viewLeftOut).toBe(true)
    }
  })

  it('the device location shown (no point selected, as after "Use my location" in the overview): no view=', () => {
    const r = buildExactView(state({ event: null, mode: null, timeMs: null, selection: null, deviceShown: true, privatePoints: [P], view: onP(14) }))
    expect(params(r.url).get('view')).toBeNull()
    expect(leaks(r.url)).toBe(false)
    expect(r.pointLeftOut).toBe(false)
    expect(r.viewLeftOut).toBe(true)
  })

  it('the device location shown beside a clicked point: the click is kept, the camera is not', () => {
    const r = buildExactView(state({ selection: { lat: 36.1, lon: -121.4, source: 'click' }, deviceShown: true, privatePoints: [P], view: onP(15) }))
    expect(params(r.url).get('sel')).toBe('36.1,-121.4')
    expect(params(r.url).get('view')).toBeNull()
    expect(leaks(r.url)).toBe(false)
    expect(r).toMatchObject({ pointLeftOut: false, viewLeftOut: true })
  })

  it('a searched address no longer selected (its card closed): a camera still near it is left out, a camera far away is kept', () => {
    const near = buildExactView(state({ selection: null, privatePoints: [P], view: { ...onP(15), centerLon: P.lon + 0.002 } }))
    expect(params(near.url).get('view')).toBeNull()
    expect(leaks(near.url)).toBe(false)
    expect(near.viewLeftOut).toBe(true)
    // the fire about 190 km away at zoom 11.24: the view is kept
    const far = buildExactView(state({ selection: null, privatePoints: [P] }))
    expect(params(far.url).get('view')).toBe('-121.41935,36.19495,11.24,330,0')
    expect(far.viewLeftOut).toBe(false)
  })

  it('viewNear: within PRIVATE_NEAR_PX screen pixels of the centre at the camera\'s zoom', () => {
    // zoom 15 at 37.8°: about 1.89 m per pixel, so PRIVATE_NEAR_PX is about 2.8 km
    const mpp = (78271.51696402048 * Math.cos((P.lat * Math.PI) / 180)) / 2 ** 15
    const dLon = (m: number) => m / (111_320 * Math.cos((P.lat * Math.PI) / 180))
    expect(viewNear({ ...onP(15), centerLon: P.lon + dLon(mpp * PRIVATE_NEAR_PX * 0.95) }, P)).toBe(true)
    expect(viewNear({ ...onP(15), centerLon: P.lon + dLon(mpp * PRIVATE_NEAR_PX * 1.05) }, P)).toBe(false)
    expect(viewNear(onP(3), P)).toBe(true)
  })
})

describe('Public never names a run (D17, F4)', () => {
  const aifs = 'fx-aifs-20261203t12'

  it('a link copied in Public with an AIFS run selected has no run= and no text "aifs"', () => {
    const url = buildExactViewUrl(state({ preset: 'public', runId: aifs }))
    expect(params(url).get('run')).toBeNull()
    expect(url.toLowerCase()).not.toContain('aifs')
    expect(isPublicView({ workspace: 'map', preset: 'public' })).toBe(true)
  })

  it('Command and Forensic links carry the run (Forensic is not the Public view, whatever preset the map had)', () => {
    expect(params(buildExactViewUrl(state({ preset: 'command', runId: aifs }))).get('run')).toBe(aifs)
    expect(params(buildExactViewUrl(state({ workspace: 'forensic', preset: 'command', runId: aifs }))).get('run')).toBe(aifs)
    expect(params(buildExactViewUrl(state({ workspace: 'forensic', preset: 'public', runId: aifs }))).get('run')).toBe(aifs)
    expect(isPublicView({ workspace: 'forensic', preset: 'public' })).toBe(false)
  })

  it('a flood link copied in Public carries no time step (Public always shows now: review R5)', () => {
    const cursor = Date.UTC(2026, 10, 20, 12)
    const flood = { hazard: 'flood' as const, event: { hazard: 'flood' as const, id: 'fixture-flood' }, mode: null, timeMs: null, runId: null, floodCursorMs: cursor }
    expect(params(buildExactViewUrl(state({ ...flood, preset: 'public' }))).get('fstep')).toBeNull()
    expect(params(buildExactViewUrl(state({ ...flood, preset: 'command' }))).get('fstep')).toBe(String(cursor))
    expect(params(buildExactViewUrl(state({ ...flood, workspace: 'forensic', preset: 'public' }))).get('fstep')).toBe(String(cursor))
  })

  it('a flood never carries a run', () => {
    expect(params(buildExactViewUrl(state({ hazard: 'flood', event: { hazard: 'flood', id: 'f1' }, runId: 'fx-001' }))).get('run')).toBeNull()
  })
})

describe('Forensic links carry Forensic\'s own 3D layers (review R4)', () => {
  const sceneDefaults = { terrain: true, trees: true, detections: true, fuels: false }
  const scene = { current: { ...sceneDefaults, trees: false, fuels: true }, defaults: sceneDefaults }

  it('writes them after the map\'s layers with the "3d." prefix, only from Forensic', () => {
    const forensic = buildExactViewUrl(state({ workspace: 'forensic', mapLayers: { ...DEFAULT_MAP_LAYERS, cameras: true }, sceneLayers: scene }))
    expect(params(forensic).get('lyr')).toBe('cameras,-3d.trees,3d.fuels')
    expect(params(buildExactViewUrl(state({ workspace: 'forensic', sceneLayers: scene }))).get('lyr')).toBe('-3d.trees,3d.fuels')
    expect(params(buildExactViewUrl(state({ workspace: 'forensic', sceneLayers: { current: sceneDefaults, defaults: sceneDefaults } }))).get('lyr')).toBeNull()
    // the map never writes them (they are not on screen there)
    expect(params(buildExactViewUrl(state({ workspace: 'map', sceneLayers: scene }))).get('lyr')).toBeNull()
  })

  it('round trip: the prefixed entries go to the 3D layers only, the plain ones to the map only', () => {
    const v = parseExactView(search(buildExactViewUrl(state({ workspace: 'forensic', mapLayers: { ...DEFAULT_MAP_LAYERS, detections: false }, sceneLayers: scene }))))!
    expect(knownLayers(v.layers, sceneDefaults, SCENE_LAYER_PREFIX)).toEqual([
      ['trees', false],
      ['fuels', true],
    ])
    expect(knownLayers(v.layers, DEFAULT_MAP_LAYERS)).toEqual([['detections', false]])
    // a "3d." key never switches a map layer of the same name, and an unknown 3D key is ignored
    expect(knownLayers(parseLayers('-3d.detections,3d.bogus'), DEFAULT_MAP_LAYERS)).toEqual([])
    expect(knownLayers(parseLayers('-3d.detections,3d.bogus,3d.toString'), sceneDefaults, SCENE_LAYER_PREFIX)).toEqual([['detections', false]])
  })
})

describe('parsing', () => {
  it('is not a shared link without a valid shared=', () => {
    expect(parseExactView('?incident=a&t=5')).toBeNull()
    expect(parseExactView('?incident=a&shared=')).toBeNull()
    expect(parseExactView('?incident=a&shared=abc')).toBeNull()
    expect(parseExactView('?incident=a&shared=-5')).toBeNull()
    expect(parseExactView('?shared=1700000000000')).not.toBeNull()
  })

  it('drops a malformed run id, time or step; minute-rounds t and fstep', () => {
    const v = parseExactView('?incident=a&shared=1&run=<script>&t=nope&fstep=-4')!
    expect(v.run).toBeNull()
    expect(v.t).toBeNull()
    expect(v.fstep).toBeNull()
    const w = parseExactView('?flood=f&shared=1&fstep=1700000029999&run=gfs025_2026-12-03T12:00Z.v2')!
    expect(w.fstep).toBe(1700000040000)
    expect(w.run).toBe('gfs025_2026-12-03T12:00Z.v2')
  })

  it('a link with both ?incident= and ?flood= is the fire (as everywhere)', () => {
    expect(parseExactView('?incident=a&flood=f&shared=1')!.event).toEqual({ hazard: 'fire', id: 'a' })
  })

  it('lyr: on/off entries, duplicates and malformed keys dropped; unknown keys ignored when applied', () => {
    expect(parseLayers('cameras,-detections,,cameras,-,9x,a b,bogusLayer')).toEqual([
      { key: 'cameras', on: true },
      { key: 'detections', on: false },
      { key: 'bogusLayer', on: true },
    ])
    expect(knownLayers(parseLayers('cameras,-detections,bogusLayer,-model'), DEFAULT_MAP_LAYERS)).toEqual([
      ['cameras', true],
      ['detections', false],
    ])
    expect(knownLayers(parseLayers('model,-gauges,cameras'), DEFAULT_FLOOD_LAYERS)).toEqual([
      ['model', true],
      ['gauges', false],
    ])
    // keys of Object.prototype are not layers
    expect(knownLayers(parseLayers('toString,constructor'), DEFAULT_MAP_LAYERS)).toEqual([])
  })
})

describe('the one-shot parameters are read once, then dropped from the address', () => {
  it('withoutOneShot keeps everything else (path, other parameters, hash)', () => {
    expect(withoutOneShot('https://x.org/app/?ws=map&incident=a&t=5&run=fx-001&fstep=9&lyr=cameras&shared=1&view=1,2,3#h')).toBe('/app/?ws=map&incident=a&t=5&view=1%2C2%2C3#h')
    expect(withoutOneShot('https://x.org/?ws=map&incident=a')).toBeNull()
    expect(ONE_SHOT_PARAMS).toEqual(['run', 'fstep', 'lyr', 'shared'])
  })

  it('the workspace address-bar writer and the navigation URLs drop them too', () => {
    const href = 'http://x/?ws=map&incident=a&run=fx-001&fstep=9&lyr=cameras&shared=1'
    const u = writeWorkspaceParams(new URL(href), { workspace: 'map', preset: 'command', perspective: '2d', units: 'us' })
    for (const k of ONE_SHOT_PARAMS) expect(u.searchParams.has(k)).toBe(false)
    expect(u.searchParams.get('incident')).toBe('a')
    expect(navigationUrl(href, 'b')).toBe('/?ws=map&incident=b')
    expect(floodNavigationUrl(href, 'f')).toBe('/?ws=map&flood=f')
  })
})
