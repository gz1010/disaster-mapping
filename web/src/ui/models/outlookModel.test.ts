// The model outlook as data, from the example answer (api/__fixtures__/models/fire-weather-outlook-fixture-live.json).
import { describe, expect, it } from 'vitest'
import type { FireWeatherOutlookResponse } from '../../api/types'
import outlook from '../../api/__fixtures__/models/fire-weather-outlook-fixture-live.json'
import { anyZero, hasAiRow, outlookCellOf, outlookModels, outlookRows } from './outlookModel'

const D = outlook as unknown as FireWeatherOutlookResponse

describe('outlookModels (D14)', () => {
  it('shows the physics-based models; the AI model only with the switch on', () => {
    expect(outlookModels(D, false).map((m) => m.id)).toEqual(['gfs025', 'ecmwf_ifs025'])
    expect(outlookModels(D, true).map((m) => m.id)).toEqual(['gfs025', 'ecmwf_ifs025', 'ecmwf_aifs025'])
    expect(hasAiRow(D)).toBe(true)
    expect(hasAiRow({ models: D.models.filter((m) => m.family !== 'ai') })).toBe(false)
  })
})

describe('outlook cells', () => {
  const rows = outlookRows(D, outlookModels(D, true))
  it('has 10 local days with a weekday label in the fire zone', () => {
    expect(rows).toHaveLength(10)
    expect(rows[0].label).toBe('Thu Dec 10')
    expect(rows[1].label).toBe('Fri Dec 11')
  })
  it('counts the runs with a dry and windy hour, with the severity line', () => {
    const c = rows[0].cells[0]
    expect(c.text).toBe('11 of 31 runs')
    expect(c.frac).toBeCloseTo(11 / 31, 9)
    expect(c.ffwi).toBe('Highest fire weather severity (middle run): 40 of 100')
    expect(c.long).toBe('11 of 31 runs. Highest fire weather severity (middle run): 40 of 100.')
  })
  it('never makes zero an all-clear', () => {
    const z = rows[0].cells[1]
    expect(z.zero).toBe(true)
    expect(z.text).toBe('0 of 51 runs')
    expect(z.long).toMatch(/^0 of 51 runs\. Not an all-clear: these models smooth out local winds and dryness\./)
    expect(anyZero(rows)).toBe(true)
  })
  it('says when a day has no data (never zero)', () => {
    const c = outlookCellOf({ models: [{ model_id: 'gfs025', members: 31, members_dry_windy: null, ffwi_p50_max: null, wind_p90_max_ms: null, rh_p10_min_pct: null }] }, { id: 'gfs025', members: 31 })
    expect(c.noData).toBe(true)
    expect(c.zero).toBe(false)
    expect(c.text).toBe('No data for this day.')
    expect(outlookCellOf({ models: [] }, { id: 'gfs025', members: 31 }).text).toBe('No data for this day.')
  })
})
