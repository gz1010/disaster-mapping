// The model fire-weather outlook rendered on the server from the example answer: the AIFS row behind the switch, off
// by default (D14), the 6-hour legend line with it (F7), zero never an all-clear, credits, a past fire's reason
// verbatim, and never an NWS product.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FireWeatherOutlookResponse, WeatherModelsResponse } from '../../api/types'
import outlook from '../../api/__fixtures__/models/fire-weather-outlook-fixture-live.json'
import registry from '../../api/__fixtures__/models/weather-models.json'
import { OUTLOOK_LEGEND, OUTLOOK_LEGEND_AIFS, OUTLOOK_SWITCH, OUTLOOK_TITLE, OUTLOOK_ZERO_NOTE } from './modelCopy'
import { OutlookView } from './OutlookStrip'

const D = outlook as unknown as FireWeatherOutlookResponse
const REG = (registry as unknown as WeatherModelsResponse).models
const OUTLOOK_LIVE_ONLY = 'The model fire-weather outlook is for live fires only: weather services keep these forecasts for about 90 days.'
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const render = (d: FireWeatherOutlookResponse | null, aiOn = false, extra: { loading?: boolean; error?: string | null } = {}) =>
  renderToStaticMarkup(
    createElement(OutlookView, { d, loading: extra.loading ?? false, error: extra.error ?? null, onRetry: () => {}, aiOn, onAi: () => {}, registry: REG }),
  )

describe('OutlookView', () => {
  it('starts with the AIFS row off behind its switch', () => {
    const html = render(D)
    const t = text(html)
    expect(t).toContain(OUTLOOK_TITLE)
    expect(html).toContain('role="switch" aria-checked="false"')
    expect(t).toContain(OUTLOOK_SWITCH)
    expect(t).toContain('GFS 31')
    expect(t).toContain('ECMWF 51')
    expect(t).not.toContain('ECMWF AIFS 51 (AI)')
    expect(t).not.toContain(OUTLOOK_LEGEND_AIFS)
    expect(t).toContain(OUTLOOK_LEGEND)
    expect(t).toContain('11 of 31 runs')
  })
  it('shows the AIFS row with its tag and the 6-hour line when the switch is on', () => {
    const html = render(D, true)
    const t = text(html)
    expect(html).toContain('role="switch" aria-checked="true"')
    expect(t).toContain('ECMWF AIFS 51 (AI)')
    expect(html).toMatch(/class="mdl-tag[ "]/)
    expect(t).toContain(OUTLOOK_LEGEND_AIFS)
  })
  it('never makes zero an all-clear, and credits ECMWF and Open-Meteo', () => {
    const html = render(D)
    expect(text(html)).toContain(OUTLOOK_ZERO_NOTE)
    expect(html).toContain('data-tip="0 of 51 runs. Not an all-clear: these models smooth out local winds and dryness.')
    expect(html).toContain('href="https://www.ecmwf.int/"')
    expect(html).toContain('>Weather data by Open-Meteo.com</a>')
  })
  it("gives a past fire's reason verbatim, and the loading and error states", () => {
    const past: FireWeatherOutlookResponse = { ...D, state: 'live_only', reason: OUTLOOK_LIVE_ONLY, days: [] }
    expect(text(render(past))).toContain(OUTLOOK_LIVE_ONLY)
    expect(text(render(null, false, { loading: true }))).toContain('Loading the model outlook…')
    expect(text(render(null, false, { error: 'HTTP 500' }))).toContain('The model outlook could not be loaded. Try again later.')
  })
  it('never presents itself as an NWS product or official text', () => {
    const html = render(D, true)
    expect(html).not.toContain('data-verbatim')
    expect(text(html)).not.toMatch(/Red Flag|Fire Weather Watch|\bOfficial\b|\bsafe\b|low risk|better|smarter|advanced|more accurate/i)
    expect(text(html)).toContain('Model output, not an NWS forecast.')
  })
})
