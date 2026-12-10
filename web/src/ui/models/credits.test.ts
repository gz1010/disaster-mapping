// The credits rule of the weather-model section (PLAN-7 §6.2, §7.7 M4): ECMWF's own licence line (CC BY 4.0, with its
// link) is present whenever an ECMWF model is drawn (IFS or AIFS, in the comparison or the outlook, or as a fire run's
// driver), once, and never when none is; "Weather data by Open-Meteo.com" is always there.
import { describe, expect, it } from 'vitest'
import type { CompareModel, ModelCompareResponse, WeatherModelsResponse } from '../../api/types'
import live from '../../api/__fixtures__/models/model-compare-fixture-live.json'
import registry from '../../api/__fixtures__/models/weather-models.json'
import { driverCredits } from '../../lib/dataCredits'
import { compareCredits } from './compareModel'

const MODELS = (live as unknown as ModelCompareResponse).models
const REG = (registry as unknown as WeatherModelsResponse).models
const ECMWF = /European Centre for Medium-Range Weather Forecasts \(ECMWF\)/

function subsets<T>(xs: readonly T[]): T[][] {
  return xs.reduce<T[][]>((acc, x) => [...acc, ...acc.map((s) => [...s, x])], [[]])
}

describe('ECMWF credit whenever an ECMWF model is drawn', () => {
  it('holds for every set of models the panels can draw', () => {
    for (const shown of subsets<CompareModel>(MODELS)) {
      const c = compareCredits(shown, REG)
      const hasEcmwf = shown.some((m) => m.id.startsWith('ecmwf'))
      const lines = c.filter((x) => ECMWF.test(x.text))
      expect(lines.length, shown.map((m) => m.id).join('+') || 'none').toBe(hasEcmwf ? 1 : 0)
      if (hasEcmwf) expect(lines[0].href).toBe('https://www.ecmwf.int/')
      expect(c[c.length - 1]).toMatchObject({ text: 'Weather data by Open-Meteo.com', href: 'https://open-meteo.com/' })
    }
  })
  it('holds for a fire run driven by an ECMWF model (the run credits under the charts and in Data sources)', () => {
    const row = (id: string) => REG.find((m) => m.id === id)!
    expect(driverCredits([row('ecmwf_aifs025')]).some((c) => ECMWF.test(c.text))).toBe(true)
    expect(driverCredits([row('hrrr'), row('ecmwf_ifs025')]).some((c) => ECMWF.test(c.text))).toBe(true)
    expect(driverCredits([row('hrrr'), row('gfs025')])).toEqual([])
  })
})
