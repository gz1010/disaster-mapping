// Brief 7 (PLAN-7 D12, F8b, F8c): the location check reads a run's count layers (synthetic uint8 layers here) and its
// anchor; Command's card turns them into the odds dots (exact counts only, +24 / +48 h stops only with the layers) and
// tags a run made with a model in testing. Public gets neither.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import type { ForecastManifest, LayerInfo } from '../api/types'
import { timeFmt } from '../lib/time'
import { RRFS_RUN_TIP, TAG_TEXT, TAG_TIP } from '../models/status'
import { ODDS } from '../ui/odds/oddsCopy'
import { useWorkspace } from '../state/workspace'
import { restoreSsrState, ssrState } from '../ui/ssr.testutil'
import { ModelLine } from './CommandReadout'
import { describeLocation, testingTag, type DescribeOptions } from './describe'
import { HOUR, LOADING, ORIGIN, ZONE11, input, localLatLon, makeForecast, makeLayer, makeManifest, makeRasters, ready } from './fixtures.testutil'
import { checkLocation, countLayersOf } from './locationCheck'
import type { LocationCheckInput, LocationReport } from './types'

const m = makeManifest(ZONE11)
const n = ZONE11.n
const TF = timeFmt('America/Los_Angeles', '24h') // tz-ok: test
const CMD: DescribeOptions = { units: 'us', preset: 'command', mode: 'historical', nowMs: ORIGIN + 400 * HOUR, tf: TF }
const PUB: DescribeOptions = { ...CMD, preset: 'public' }
const pt = { ...localLatLon(m, 0, 0), source: 'click' as const }

const u8 = (file: string): LayerInfo => ({ file, grid: 'fire', dtype: 'uint8', width: n, height: n, description: file, units: 'members' } as LayerInfo)
/** A run with the brief-7 count layers (the backend writes them when the horizon is longer than the lead). */
function withCounts(f: ForecastManifest, leads: (24 | 48)[] = [24, 48]): ForecastManifest {
  const layers = { ...f.layers }
  for (const l of leads) layers[`burned_count_${l}h`] = u8(`burned_count_${l}h.bin`)
  return { ...f, layers }
}

function rasters(bp: number, counts: { h24?: number | 'loading'; h48?: number | 'loading' } = {}) {
  const slot = (name: string, v: number | 'loading' | undefined) => (v === 'loading' ? LOADING : v == null ? undefined : ready(makeLayer(name, n, v, { dtype: 'uint8' })))
  return makeRasters({
    burnProbability: ready(makeLayer('burn_probability', n, Math.fround(bp))),
    arrivalP10: ready(makeLayer('arrival_p10', n, 30)),
    arrivalP50: ready(makeLayer('arrival_p50', n, 40)),
    arrivalP90: ready(makeLayer('arrival_p90', n, 90)),
    ...(counts.h24 !== undefined ? { burnedCount24h: slot('burned_count_24h', counts.h24) } : {}),
    ...(counts.h48 !== undefined ? { burnedCount48h: slot('burned_count_48h', counts.h48) } : {}),
  })
}

const check = (over: Partial<LocationCheckInput>): LocationReport => checkLocation(input(m, pt, { timeMs: ORIGIN + 30 * HOUR, ...over }))
type Ok = Extract<LocationReport['forecast'], { state: 'ok' }>
const ok = (r: LocationReport): Ok => {
  expect(r.forecast.state).toBe('ok')
  return r.forecast as Ok
}

describe('the location check reads the run count layers (D12)', () => {
  it('lists the layers the run has, by lead', () => {
    const f = makeForecast(m)
    expect(countLayersOf(f)).toEqual([])
    expect(countLayersOf(withCounts(f)).map((c) => c.leadH)).toEqual([24, 48])
    expect(countLayersOf(withCounts(f, [24])).map((c) => c.name)).toEqual(['burned_count_24h'])
  })

  it('gives the exact count at the point for each layer, and says the run has them', () => {
    const r = ok(check({ forecast: withCounts(makeForecast(m)), rasters: rasters(9 / 31, { h24: 2, h48: 6 }) }))
    expect(r.burnedMembers).toBe(9)
    expect(r.countLayers).toBe(true)
    expect(r.leadCounts).toEqual([
      { leadH: 24, count: 2 },
      { leadH: 48, count: 6 },
    ])
  })

  it('a layer still loading has no count yet, and never holds up the rest of the check', () => {
    const r = ok(check({ forecast: withCounts(makeForecast(m)), rasters: rasters(9 / 31, { h24: 'loading', h48: 6 }) }))
    expect(r.leadCounts).toEqual([
      { leadH: 24, count: null },
      { leadH: 48, count: 6 },
    ])
  })

  it('a run made before brief 7 has no count layers', () => {
    const r = ok(check({ forecast: makeForecast(m), rasters: rasters(9 / 31) }))
    expect(r.leadCounts).toEqual([])
    expect(r.countLayers).toBe(false)
    expect(r.anchor).toBeNull()
  })

  it("reads the run's anchor", () => {
    const f = makeForecast(m)
    const r = ok(check({ forecast: { ...f, weather: { ...f.weather, anchor: 'rrfs_conus' } }, rasters: rasters(9 / 31) }))
    expect(r.anchor).toBe('rrfs_conus')
  })
})

describe("Command's odds dots (exact or absent)", () => {
  const card = (f: ForecastManifest, r: ReturnType<typeof rasters>, o = CMD) => describeLocation(check({ forecast: f, rasters: r }), o)

  it('the end of the run plus +24 / +48 h from the count layers', () => {
    const odds = card(withCounts(makeForecast(m)), rasters(9 / 31, { h24: 2, h48: 6 })).summary.model!.odds!
    expect(odds.n).toBe(31)
    expect(odds.stops.map((s) => [s.label, s.k])).toEqual([
      ['+24 h', 2],
      ['+48 h', 6],
      ['End (72 h)', 9],
    ])
  })

  it('a run without count layers: the end stop alone, tipped "need a newer run"', () => {
    const odds = card(makeForecast(m), rasters(9 / 31)).summary.model!.odds!
    expect(odds.stops.map((s) => s.id)).toEqual(['end'])
    expect(odds.stops[0].tip).toBe(ODDS.stopEndOlder)
  })

  it('no dots when the share is not a whole number of runs (the sentence then says "about")', () => {
    const model = card(makeForecast(m), rasters(0.3)).summary.model!
    expect(model.text).toMatch(/^about 30% of the 31 model runs/)
    expect(model.odds ?? null).toBeNull()
  })

  it('no dots for a spot already burned when the run started, or for a gap', () => {
    const f = makeForecast(m)
    const burned = makeRasters({
      burnProbability: ready(makeLayer('burn_probability', n, 1)),
      arrivalP10: ready(makeLayer('arrival_p10', n, 24)),
      arrivalP50: ready(makeLayer('arrival_p50', n, 24)),
      arrivalP90: ready(makeLayer('arrival_p90', n, 24)),
    })
    expect(card(f, burned).summary.model!.odds ?? null).toBeNull()
    expect(describeLocation(check({}), CMD).summary.model!.odds ?? null).toBeNull()
  })

  it('Public gets no dots and no run line', () => {
    const c = card(withCounts(makeForecast(m)), rasters(9 / 31, { h24: 2, h48: 6 }), PUB)
    expect(c.summary.model?.odds ?? null).toBeNull()
    expect(c.summary.run).toBeNull()
  })
})

describe('the "In testing: not yet scored" tag on the run line (F8b)', () => {
  const f = makeForecast(m)
  const run = (weather: Partial<ForecastManifest['weather']>) => describeLocation(check({ forecast: { ...f, weather: { ...f.weather, ...weather } }, rasters: rasters(9 / 31) }), CMD).summary.run!

  it('an AIFS run carries the tag with its tip', () => {
    expect(run({ ensemble: 'ecmwf_aifs025', members: 31 }).testing).toEqual({ text: TAG_TEXT, tip: TAG_TIP })
  })

  it('an RRFS-anchored run carries the tag with the RRFS tip', () => {
    expect(run({ ensemble: 'gfs025', anchor: 'rrfs_conus' }).testing).toEqual({ text: TAG_TEXT, tip: RRFS_RUN_TIP })
  })

  it('any other run has none', () => {
    expect(run({ ensemble: 'gfs025', anchor: 'hrrr' }).testing).toBeNull()
    expect(run({ ensemble: 'ecmwf_ifs025', anchor: 'gfs_seamless' }).testing).toBeNull()
    expect(run({}).testing).toBeNull()
    expect(testingTag({ ensemble: 'perturbed', anchor: null })).toBeNull()
  })
})

describe('the tag also shows on the model line, outside the closed "More" (review R3)', () => {
  afterEach(() => restoreSsrState())
  const f = makeForecast(m)
  const cardFor = (weather: Partial<ForecastManifest['weather']>) => describeLocation(check({ forecast: { ...f, weather: { ...f.weather, ...weather } }, rasters: rasters(9 / 31) }), CMD)
  const html = (weather: Partial<ForecastManifest['weather']>) => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    return renderToStaticMarkup(createElement(ModelLine, { card: cardFor(weather), sel: pt }))
  }

  it('a run made with a model in testing (a shared link can open one) is tagged next to its sentence and dots', () => {
    const h = html({ ensemble: 'ecmwf_aifs025', members: 31 })
    expect(h).toContain(`>${TAG_TEXT}</span>`)
    const decoded = h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    expect(decoded).toContain(`data-tip="${TAG_TIP}"`)
    // before the model's sentence, after the "Model" tag
    expect(h.indexOf(TAG_TEXT)).toBeGreaterThan(h.indexOf('is-model'))
    expect(h.indexOf(TAG_TEXT)).toBeLessThan(h.indexOf('model runs'))
    expect(html({ ensemble: 'gfs025', anchor: 'rrfs_conus' })).toContain(`>${TAG_TEXT}</span>`)
  })

  it('any other run has no tag', () => {
    expect(html({ ensemble: 'gfs025', anchor: 'hrrr' })).not.toContain(TAG_TEXT)
    expect(html({})).not.toContain(TAG_TEXT)
  })
})
