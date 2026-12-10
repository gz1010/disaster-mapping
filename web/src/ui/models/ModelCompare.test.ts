// "Do the weather models agree?" rendered on the server (no DOM), from the example answers in api/__fixtures__/models/:
// the closed disclosure with its tag line (D14), the open view (groups, AI header with the tag, day sentences, the
// thresholds line, credits), a model with no data, a past fire's reason verbatim, the table, and the wording rules.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelCompareResponse, WeatherModelsResponse } from '../../api/types'
import live from '../../api/__fixtures__/models/model-compare-fixture-live.json'
import oneDown from '../../api/__fixtures__/models/model-compare-one-unavailable.json'
import liveOnly from '../../api/__fixtures__/models/model-compare-live-only.json'
import registry from '../../api/__fixtures__/models/weather-models.json'
import { resetModelCompareUi, useModelCompareUi } from '../../state/modelCompare'
import { useWorkspace } from '../../state/workspace'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { CompareReason, CompareView, ModelCompare } from './ModelCompare'
import { AI_GROUP_HEADER, COMPARE_SUBTITLE, COMPARE_TAG_LINE, COMPARE_TITLE, PHYSICS_GROUP_HEADER, SHOW_CHART } from './modelCopy'

// The query hooks read the shared fetch cache (no server snapshot): the open panel's answer comes from here instead.
const q = vi.hoisted(() => ({ data: null as unknown, calls: [] as [string | null, boolean][] }))
vi.mock('../../state/modelCompare', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../state/modelCompare')>()
  return {
    ...mod,
    useModelCompare: (id: string | null, enabled: boolean) => {
      q.calls.push([id, enabled])
      return { data: q.data, loading: false, error: null, refresh: () => {} }
    },
  }
})
vi.mock('../../models/registry', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../models/registry')>()
  const reg = (await import('../../api/__fixtures__/models/weather-models.json')).default as unknown as WeatherModelsResponse
  return { ...mod, useWeatherModels: () => ({ models: reg.models, loading: false, error: null }) }
})

const LIVE = live as unknown as ModelCompareResponse
const ONE_DOWN = oneDown as unknown as ModelCompareResponse
const LIVE_ONLY = liveOnly as unknown as ModelCompareResponse
const REG = (registry as unknown as WeatherModelsResponse).models

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

afterEach(() => {
  restoreSsrState()
  resetModelCompareUi()
  q.data = null
  q.calls.length = 0
})

describe('the disclosure (D14)', () => {
  it('starts closed, with the title and the tag line, and shows nothing of the models', () => {
    const html = renderToStaticMarkup(createElement(ModelCompare, { incidentId: 'fixture-live' }))
    expect(html).toContain('aria-expanded="false"')
    const t = text(html)
    expect(t).toContain(COMPARE_TITLE)
    expect(t).toContain(COMPARE_TAG_LINE)
    expect(t).not.toContain(COMPARE_SUBTITLE)
    expect(t).not.toContain(PHYSICS_GROUP_HEADER)
    // the panel body is hidden and empty: the comparison is fetched only once it is opened
    expect(html).toMatch(/<div id="[^"]+" class="mdl-compare-body" hidden="">\s*<\/div>/)
    expect(q.calls).toEqual([])
  })
  it('stays closed for a fire it was not opened on', () => {
    ssrState(useModelCompareUi, { openFor: 'another-fire' })
    expect(renderToStaticMarkup(createElement(ModelCompare, { incidentId: 'fixture-live' }))).toContain('aria-expanded="false"')
  })
  it('is open for the fire it was opened on (the title stays a heading with the button inside)', () => {
    ssrState(useModelCompareUi, { openFor: 'fixture-live' })
    q.data = LIVE
    const html = renderToStaticMarkup(createElement(ModelCompare, { incidentId: 'fixture-live' }))
    expect(html).toContain('aria-expanded="true"')
    expect(html).toMatch(/<h3 class="mdl-disclosure-h"><button/)
    expect(q.calls).toEqual([['fixture-live', true]])
    const t = text(html)
    expect(t).toContain(COMPARE_SUBTITLE)
    expect(t).toContain(AI_GROUP_HEADER)
  })
  it("shows a past fire's reason verbatim once opened", () => {
    ssrState(useModelCompareUi, { openFor: 'fixture-past' })
    q.data = { ...LIVE_ONLY, incident_id: 'fixture-past' }
    const t = text(renderToStaticMarkup(createElement(ModelCompare, { incidentId: 'fixture-past' })))
    expect(t).toContain(COMPARE_TAG_LINE)
    expect(t).toContain('Model comparison is for live fires only: weather services keep these forecasts for about 90 days.')
    expect(t).not.toContain(PHYSICS_GROUP_HEADER)
  })
  it("never shows another fire's answer", () => {
    ssrState(useModelCompareUi, { openFor: 'fixture-live' })
    q.data = { ...LIVE, incident_id: 'another-fire' }
    const t = text(renderToStaticMarkup(createElement(ModelCompare, { incidentId: 'fixture-live' })))
    expect(t).not.toContain(PHYSICS_GROUP_HEADER)
    expect(t).toContain('Loading the weather models…')
  })
})

describe('the open view', () => {
  it('draws the two groups, the AI header with the tag, the day sentences and the thresholds line', () => {
    ssrState(useWorkspace, { units: 'us' })
    const t = text(renderToStaticMarkup(createElement(CompareView, { d: LIVE, registry: REG })))
    expect(t).toContain(PHYSICS_GROUP_HEADER)
    expect(t).toContain(AI_GROUP_HEADER)
    expect(t).toContain('GFS 31')
    expect(t).toContain('ECMWF 51')
    expect(t).toContain('ECMWF AIFS 51 (AI)')
    expect(t).toContain('NOAA HRRR (3 km) reaches 48 hours ahead; later hours are empty.')
    expect(t).toContain('Friday, Dec 11: the models disagree on humidity. Middle humidity: AI model 25%, physics-based models 10%. Treat this day as uncertain.')
    expect(t).toContain("Sunday, Dec 13: the models' middle values are close. Models can agree and still be wrong.")
    expect(t).toMatch(/compared at the four times of day that every model computes \((4 AM, 10 AM, 4 PM and 10 PM|04:00, 10:00, 16:00 and 22:00) PST\)/)
    expect(t).toContain('Wind')
    expect(t).toContain('Humidity')
    expect(t).toContain('Temperature')
    expect(t).toContain('Rain')
  })
  it('credits every shown model, ECMWF once with its link, and Open-Meteo', () => {
    const html = renderToStaticMarkup(createElement(CompareView, { d: LIVE, registry: REG }))
    expect(html.match(/European Centre for Medium-Range Weather Forecasts \(ECMWF\)\. Source/g)).toHaveLength(1)
    expect(html).toContain('href="https://www.ecmwf.int/"')
    expect(html).toContain('NOAA NCEP GFS ensemble, via Open-Meteo.com (CC BY 4.0)')
    expect(html).toContain('>Weather data by Open-Meteo.com</a>')
  })
  it('lists a model with no data in its group with the backend sentence, and never calls a partial day close', () => {
    const t = text(renderToStaticMarkup(createElement(CompareView, { d: ONE_DOWN, registry: REG })))
    expect(t).toContain('ECMWF AIFS 51 (AI): no data could be fetched just now.')
    expect(t).not.toContain('middle values are close')
    expect(t).toContain('Friday, Dec 11: not every model covers this day, so they cannot be compared.')
  })
  it('shows the table instead of the chart, with a row every 6 hours', () => {
    ssrState(useModelCompareUi, { table: true })
    const html = renderToStaticMarkup(createElement(CompareView, { d: LIVE, registry: REG }))
    expect(html).toContain('<table class="mdl-table">')
    expect(text(html)).toContain(SHOW_CHART)
    const rows = html.match(/<tr>/g)?.length ?? 0
    expect(rows).toBeGreaterThanOrEqual(40) // 1 header row + about 40 rows of 6 hours over 10 days
  })
  it("gives a past fire's reason verbatim", () => {
    const t = text(renderToStaticMarkup(createElement(CompareReason, { d: LIVE_ONLY, onRetry: () => {}, loading: false })))
    expect(t).toBe('Model comparison is for live fires only: weather services keep these forecasts for about 90 days.')
  })
})

describe('wording', () => {
  it('never uses the words the rules forbid', () => {
    ssrState(useModelCompareUi, { openFor: 'fixture-live' })
    q.data = LIVE
    const all = [
      renderToStaticMarkup(createElement(ModelCompare, { incidentId: 'fixture-live' })),
      renderToStaticMarkup(createElement(CompareView, { d: LIVE, registry: REG })),
      renderToStaticMarkup(createElement(CompareView, { d: ONE_DOWN, registry: REG })),
    ]
      .map(text)
      .join(' ')
    for (const bad of [/\bsafe\b/i, /low risk/i, /\bbetter\b/i, /smarter/i, /advanced/i, /cutting-edge/i, /more accurate/i, /FireTrace/i, /Google/i])
      expect(all).not.toMatch(bad)
  })
})
