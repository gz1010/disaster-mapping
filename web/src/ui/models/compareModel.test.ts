// compareModel.ts from the example answers (api/__fixtures__/models/, made by the backend's examples module).
import { describe, expect, it } from 'vitest'
import type { CompareDay, ModelCompareResponse, WeatherModelsResponse } from '../../api/types'
import live from '../../api/__fixtures__/models/model-compare-fixture-live.json'
import oneDown from '../../api/__fixtures__/models/model-compare-one-unavailable.json'
import liveOnly from '../../api/__fixtures__/models/model-compare-live-only.json'
import registry from '../../api/__fixtures__/models/weather-models.json'
import {
  chartSeries,
  compareCredits,
  dayKind,
  dayLabel,
  daySentence,
  hasValues,
  modelGroups,
  sampleTimesText,
  tableRows,
  unavailableLine,
  variableUnit,
  yDomain,
} from './compareModel'
import { OPEN_METEO_LINE } from './modelCopy'

const LIVE = live as unknown as ModelCompareResponse
const ONE_DOWN = oneDown as unknown as ModelCompareResponse
const LIVE_ONLY = liveOnly as unknown as ModelCompareResponse
const REG = (registry as unknown as WeatherModelsResponse).models
const TZ = LIVE.time_zone
const day = (d: string): CompareDay => LIVE.days.find((x) => x.date === d)!

describe('modelGroups', () => {
  it('splits the answer into physics bands, the AI band, thin lines and unavailable models', () => {
    const g = modelGroups(LIVE.models)
    expect(g.physics.map((m) => m.id)).toEqual(['gfs025', 'ecmwf_ifs025'])
    expect(g.ai.map((m) => m.id)).toEqual(['ecmwf_aifs025'])
    expect(g.thin.map((m) => m.id)).toEqual(['hrrr'])
    expect(g.unavailable).toEqual([])
  })
  it('lists a model with no data only as unavailable, with the backend sentence verbatim', () => {
    const g = modelGroups(ONE_DOWN.models)
    expect(g.ai).toEqual([])
    expect(g.unavailable.map((m) => m.id)).toEqual(['ecmwf_aifs025'])
    expect(unavailableLine(g.unavailable[0])).toBe('ECMWF AIFS 51 (AI): no data could be fetched just now.')
    expect(unavailableLine({ label: 'NOAA RRFS (3 km)', reason: null })).toBe('NOAA RRFS (3 km): no data could be fetched just now.')
  })
})

describe('series and units', () => {
  it('converts wind to mph or km/h and keeps the hours outside a model empty', () => {
    const us = chartSeries(LIVE.models, 'wind', 'us')
    const metric = chartSeries(LIVE.models, 'wind', 'metric')
    expect(us.map((s) => [s.id, s.kind])).toEqual([
      ['gfs025', 'band'],
      ['ecmwf_ifs025', 'band'],
      ['ecmwf_aifs025', 'band'],
      ['hrrr', 'thin'],
    ])
    const raw = LIVE.models.find((m) => m.id === 'gfs025')!.wind_ms!.p50[0]!
    expect(us[0].p50[0]).toBeCloseTo(raw * 2.2369362920544, 6)
    expect(metric[0].p50[0]).toBeCloseTo(raw * 3.6, 6)
    // HRRR reaches 48 hours: its later hours are empty, never zero
    const hrrr = us.find((s) => s.id === 'hrrr')!
    expect(hrrr.p50[200]).toBeNull()
    expect(hrrr.p50[0]).not.toBeNull()
  })
  it('names the units of each variable', () => {
    expect(variableUnit('wind', 'us').unit).toBe('mph')
    expect(variableUnit('temp', 'us').convert(0)).toBe(32)
    expect(variableUnit('temp', 'metric').unit).toBe('°C')
    expect(variableUnit('rh', 'us').unit).toBe('%')
    expect(variableUnit('rain', 'us').convert(25.4)).toBeCloseTo(1, 9)
    expect(variableUnit('rain', 'metric').unit).toBe('mm/h')
  })
  it('starts wind and rain at zero and keeps humidity within 0-100', () => {
    expect(yDomain(chartSeries(LIVE.models, 'wind', 'us'), 'wind')[0]).toBe(0)
    const [lo, hi] = yDomain(chartSeries(LIVE.models, 'rh', 'us'), 'rh')
    expect(lo).toBeGreaterThanOrEqual(0)
    expect(hi).toBeLessThanOrEqual(100)
    expect(yDomain([], 'rh')).toEqual([0, 100])
  })
})

describe('days', () => {
  it('labels a day with its weekday in the fire zone', () => {
    expect(dayLabel(day('2026-12-11'), TZ)).toBe('Friday, Dec 11')
  })
  it('reads a day as disagree, close or incomplete (never close on partial data)', () => {
    expect(dayKind(day('2026-12-11'))).toBe('disagree')
    expect(dayKind(day('2026-12-13'))).toBe('close')
    expect(dayKind(day('2026-12-10'))).toBe('incomplete') // today: the first compared hours are already past
    for (const d of ONE_DOWN.days) expect(dayKind(d)).toBe('incomplete') // no AI family: nothing to compare
  })
  it('writes the plan sentences with values in the view units', () => {
    expect(daySentence(day('2026-12-11'), TZ, 'us')).toBe(
      'Friday, Dec 11: the models disagree on humidity. Middle humidity: AI model 25%, physics-based models 10%. Treat this day as uncertain.',
    )
    expect(daySentence(day('2026-12-12'), TZ, 'us')).toBe(
      'Saturday, Dec 12: the models disagree on wind. Middle wind: AI model 21 mph, physics-based models 14 mph. Treat this day as uncertain.',
    )
    expect(daySentence(day('2026-12-12'), TZ, 'metric')).toContain('AI model 34 km/h, physics-based models 22 km/h')
    expect(daySentence(day('2026-12-13'), TZ, 'us')).toBe("Sunday, Dec 13: the models' middle values are close. Models can agree and still be wrong.")
    expect(daySentence(day('2026-12-10'), TZ, 'us')).toBe('Thursday, Dec 10: not every model covers this day, so they cannot be compared.')
  })
})

describe('sampleTimesText', () => {
  const winter = Date.UTC(2026, 11, 10, 12)
  const summer = Date.UTC(2026, 6, 10, 12)
  it('gives the compared UTC hours as local times, earliest first, with the zone', () => {
    expect(sampleTimesText([0, 6, 12, 18], 'America/Los_Angeles', '12h', winter)).toBe('4 AM, 10 AM, 4 PM and 10 PM PST')
    expect(sampleTimesText([0, 6, 12, 18], 'America/Los_Angeles', '24h', winter)).toBe('04:00, 10:00, 16:00 and 22:00 PST')
    expect(sampleTimesText([0, 6, 12, 18], 'America/Los_Angeles', '12h', summer)).toBe('5 AM, 11 AM, 5 PM and 11 PM PDT')
    expect(sampleTimesText([0, 6, 12, 18], 'America/Denver', '12h', winter)).toBe('5 AM, 11 AM, 5 PM and 11 PM MST')
  })
})

describe('tableRows', () => {
  it('has one row every 6 hours at the compared hours, with the middle and the range', () => {
    const s = chartSeries(LIVE.models, 'wind', 'us')
    const rows = tableRows(LIVE.t_ms, s, LIVE.thresholds.sample_hours_utc, 0)
    for (const r of rows) expect([0, 6, 12, 18]).toContain(new Date(r.tMs).getUTCHours())
    expect(rows.length).toBeGreaterThanOrEqual(39)
    expect(rows.length).toBeLessThanOrEqual(41)
    expect(rows[0].cells).toHaveLength(s.length)
    expect(rows[0].cells[0]).toMatch(/^\d+( \(\d+–\d+\))?$/)
    // past HRRR's reach its column is a dash
    expect(rows[rows.length - 1].cells[s.findIndex((x) => x.id === 'hrrr')]).toBe('—')
  })
})

describe('compareCredits', () => {
  it('lists each shown model credit once (one ECMWF line for both ECMWF models), then Open-Meteo', () => {
    const c = compareCredits(LIVE.models, REG)
    const ecmwf = c.filter((x) => /ECMWF/.test(x.text))
    expect(ecmwf).toHaveLength(1)
    expect(ecmwf[0].href).toBe('https://www.ecmwf.int/')
    expect(c.some((x) => /GFS ensemble/.test(x.text))).toBe(true)
    expect(c.some((x) => /HRRR/.test(x.text))).toBe(true)
    expect(c[c.length - 1].text).toBe(OPEN_METEO_LINE)
  })
  it('credits ECMWF whenever an ECMWF model is drawn, even alone', () => {
    const onlyAifs = LIVE.models.filter((m) => m.id === 'ecmwf_aifs025')
    expect(compareCredits(onlyAifs, REG).some((x) => /European Centre for Medium-Range Weather Forecasts/.test(x.text))).toBe(true)
  })
})

describe('hasValues', () => {
  it('is false for a past fire answer (live only) and true for a live answer', () => {
    expect(hasValues(LIVE)).toBe(true)
    expect(hasValues(LIVE_ONLY)).toBe(false)
    expect(hasValues(null)).toBe(false)
  })
})
