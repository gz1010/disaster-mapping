// Odds you can count (brief 7, PLAN-7 D12, §5.6 and §6.3; ui-ideas A1): exact or absent, the 31 and 51 layouts, the
// zero sentence, and the +24 / +48 h stops only from a run's count layers (synthetic layers here, critique F8c).
import { describe, expect, it } from 'vitest'
import { sampleBilinear, sampleNearest } from '../../lib/geo'
import { columnsFor, countValue, dotStates, exactCount, hoverBurn, hoverLine, MAX_PER_ROW, oddsLine, oddsModel, rowsFor, type OddsInput } from './odds'
import { ODDS } from './oddsCopy'

const HOUR = 3_600_000
const START = Date.UTC(2026, 9, 20, 12)
const fmt = (ms: number) => `T+${(ms - START) / HOUR}h`
const base: OddsInput = { k: 9, n: 31, startMs: START, horizonH: 72, leads: [], countLayers: false, fmt }

describe('exact counts only (D12)', () => {
  it('turns a fraction into a count only when it is a whole number of runs', () => {
    expect(exactCount(9 / 31, 31)).toBe(9)
    expect(exactCount(Math.fround(9 / 31), 31)).toBe(9) // float32 layers
    expect(exactCount(Math.fround(17 / 51), 51)).toBe(17)
    expect(exactCount(0, 31)).toBe(0)
    expect(exactCount(1, 51)).toBe(51)
    // a value between counts (a bilinear sample, a perturbed fraction): no dots, never "about"
    expect(exactCount(0.3, 31)).toBeNull()
    expect(exactCount(9.5 / 31, 31)).toBeNull()
    expect(exactCount(Number.NaN, 31)).toBeNull()
    expect(exactCount(0.5, 0)).toBeNull()
    expect(exactCount(1.2, 31)).toBeNull()
  })

  it('reads a count layer value as a count only when it is a whole number within the run size', () => {
    expect(countValue(12, 31)).toBe(12)
    expect(countValue(0, 31)).toBe(0)
    expect(countValue(31, 31)).toBe(31)
    expect(countValue(32, 31)).toBeNull()
    expect(countValue(2.5, 31)).toBeNull()
    expect(countValue(null, 31)).toBeNull()
    expect(countValue(undefined, 31)).toBeNull()
  })

  it('draws no model at all when the end count is not exact', () => {
    expect(oddsModel({ ...base, k: null })).toBeNull()
    expect(oddsModel({ ...base, n: 0 })).toBeNull()
  })
})

describe('layouts: 31 and 51 runs', () => {
  it('fills the first k dots', () => {
    const d = dotStates(9, 31)
    expect(d).toHaveLength(31)
    expect(d.filter(Boolean)).toHaveLength(9)
    expect(d.slice(0, 9).every(Boolean)).toBe(true)
    expect(d.slice(9).some(Boolean)).toBe(false)
    expect(dotStates(0, 51).some(Boolean)).toBe(false)
    expect(dotStates(51, 51).every(Boolean)).toBe(true)
  })

  it('keeps 31 in one row everywhere, and 51 in one row on desktop or two rows of 26 on phones and in the hover', () => {
    expect(columnsFor(31, MAX_PER_ROW.narrow)).toBe(31)
    expect(rowsFor(31, MAX_PER_ROW.narrow)).toBe(1)
    expect(columnsFor(31, MAX_PER_ROW.wide)).toBe(31)
    expect(columnsFor(51, MAX_PER_ROW.wide)).toBe(51)
    expect(rowsFor(51, MAX_PER_ROW.wide)).toBe(1)
    expect(columnsFor(51, MAX_PER_ROW.narrow)).toBe(26)
    expect(rowsFor(51, MAX_PER_ROW.narrow)).toBe(2)
    // 51 dots of 6 px with 2 px gaps fit the 420 px readout in one row
    expect(51 * 6 + 50 * 2).toBeLessThanOrEqual(420)
  })
})

describe('words (PLAN-7 §6.3)', () => {
  it('says the count with its time', () => {
    expect(oddsLine(9, 31, 'Oct 23, 12:00 PDT')).toBe('9 of 31 model runs reached this spot by Oct 23, 12:00 PDT')
    expect(hoverLine(9, 51, 'Oct 23, 12:00 PDT')).toBe('9 of 51 runs by Oct 23, 12:00 PDT')
  })

  it('says zero in full: not an all-clear, no firefighting or embers, unknown outside the modeled area', () => {
    const z = oddsLine(0, 31, 'Oct 23, 12:00 PDT')
    expect(z).toBe('0 of 31 model runs reached this spot by Oct 23, 12:00 PDT. Not an all-clear: the model does not simulate firefighting or embers, and outside the modeled area nothing is known.')
    expect(hoverLine(0, 31, 'x')).toMatch(/Not an all-clear\.$/)
    expect(ODDS.zeroNote).toBe('Not an all-clear: the model does not simulate firefighting or embers, and outside the modeled area nothing is known.')
  })

  it('never uses risk words, a percentage or green', () => {
    const all = Object.values(ODDS).join(' ')
    expect(all).not.toMatch(/\bsafe\b|low risk|%|green/i)
  })
})

describe('stops: +24 / +48 h only from the run count layers', () => {
  it('a run without count layers keeps the end stop alone, whose tip says why', () => {
    const m = oddsModel(base)!
    expect(m.stops.map((s) => s.id)).toEqual(['end'])
    expect(m.stops[0]).toMatchObject({ label: 'End (72 h)', k: 9, byMs: START + 72 * HOUR, by: 'T+72h', tip: 'Counts before the end of the run need a newer run.' })
  })

  it('synthetic count layers give the +24 h and +48 h stops before the end', () => {
    const m = oddsModel({ ...base, countLayers: true, leads: [{ leadH: 24, count: 2 }, { leadH: 48, count: 6 }] })!
    expect(m.n).toBe(31)
    expect(m.stops.map((s) => [s.id, s.label, s.k, s.by])).toEqual([
      ['h24', '+24 h', 2, 'T+24h'],
      ['h48', '+48 h', 6, 'T+48h'],
      ['end', 'End (72 h)', 9, 'T+72h'],
    ])
    expect(m.stops[0].tip).toBe('Runs that had reached this spot 24 hours after the run started')
    expect(m.stops[2].tip).not.toBe(ODDS.stopEndOlder)
  })

  it('leaves out a stop whose count is not exact, not loaded, or not possible', () => {
    // not exact / still loading
    expect(oddsModel({ ...base, countLayers: true, leads: [{ leadH: 24, count: null }, { leadH: 48, count: 6 }] })!.stops.map((s) => s.id)).toEqual(['h48', 'end'])
    // a count above the end count, or falling between the stops, cannot be a count of the same runs
    expect(oddsModel({ ...base, countLayers: true, leads: [{ leadH: 24, count: 12 }] })!.stops.map((s) => s.id)).toEqual(['end'])
    expect(oddsModel({ ...base, countLayers: true, leads: [{ leadH: 24, count: 5 }, { leadH: 48, count: 3 }] })!.stops.map((s) => s.id)).toEqual(['h24', 'end'])
    // a lead at or past the horizon is the end itself
    expect(oddsModel({ ...base, horizonH: 48, countLayers: true, leads: [{ leadH: 24, count: 2 }, { leadH: 48, count: 9 }] })!.stops.map((s) => s.id)).toEqual(['h24', 'end'])
  })

  it('a short run (24 h or less) has nothing before its end, and its tip does not ask for a newer run', () => {
    const m = oddsModel({ ...base, horizonH: 24 })!
    expect(m.stops.map((s) => s.id)).toEqual(['end'])
    expect(m.stops[0].tip).not.toBe(ODDS.stopEndOlder)
  })

  it('zero at the end gives zero stops too', () => {
    const m = oddsModel({ ...base, k: 0, countLayers: true, leads: [{ leadH: 24, count: 0 }, { leadH: 48, count: 0 }] })!
    expect(m.stops.map((s) => s.k)).toEqual([0, 0, 0])
  })
})

describe("Forensic's hover: P(BURN) and the count agree (review R2)", () => {
  // a 2 × 2 burn probability raster (float32, as the bundle's): 0 of 31 runs on the west column, 22 of 31 on the east
  const W = 2
  const EXTENT = 100
  const data = Float32Array.from([0, 22 / 31, 0, 22 / 31])
  const at = (x: number, z: number) => hoverBurn(sampleNearest(data, W, W, x, z, EXTENT), sampleBilinear(data, W, W, x, z, EXTENT), 31)

  it('next to a pixel boundary the figure is the pixel under the cursor, as the count is', () => {
    // just west of the boundary: the smooth value is about 34 %, the pixel itself 0 of 31
    expect(sampleBilinear(data, W, W, -1, 0, EXTENT)).toBeGreaterThan(0.3)
    expect(at(-1, 0)).toEqual({ pBurn: 0, burnedRuns: 0 })
    // just east of it: 22 of 31 and 22 / 31, although the smooth value is lower
    const east = at(1, 0)
    expect(east.burnedRuns).toBe(22)
    expect(east.pBurn).toBeCloseTo(22 / 31, 12)
    expect(Math.round(east.pBurn * 100)).toBe(71)
  })

  it('everywhere on the raster the percentage is k / n while the count is exact', () => {
    for (let x = -50; x <= 50; x += 3.7) {
      for (let z = -50; z <= 50; z += 4.1) {
        const r = at(x, z)
        expect(r.burnedRuns).not.toBeNull()
        expect(r.pBurn).toBeCloseTo(r.burnedRuns! / 31, 12)
      }
    }
  })

  it('without an exact count (not a whole number of runs) the smooth value stays, clamped, and no count is given', () => {
    expect(hoverBurn(0.4, 0.37, 31)).toEqual({ pBurn: 0.37, burnedRuns: null })
    expect(hoverBurn(0.4, 1.2, 31)).toEqual({ pBurn: 1, burnedRuns: null })
    expect(hoverBurn(Number.NaN, Number.NaN, 31)).toEqual({ pBurn: 0, burnedRuns: null })
  })
})
