// The official NWS block of the weather-model section, rendered on the server from recorded NWS answers
// (official/__fixtures__/samples.ts): verbatim event and headline with issuer, own times and link; "none" is never an
// all-clear; errors and demo bundles say so; nothing of the models is in it.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { timeFmt } from '../../lib/time'
import { FW_COOLEY_LIVE_QUIET, NWS_LIVE_LOX_RFW } from '../../official/__fixtures__/samples'
import { fireWeatherNow } from '../../official/model'
import type { FireWeatherResponse } from '../../official/types'
import { OfficialFireWeatherView } from './OfficialFireWeatherBlock'
import { OFFICIAL_ERROR, OFFICIAL_LOADING, OFFICIAL_NONE, OFFICIAL_TITLE } from './modelCopy'

const tf = timeFmt('America/Los_Angeles', '12h')
const AT = Date.UTC(2026, 9, 17, 18) // Oct 17, 11:00 PDT: the LOX Red Flag Warning is in effect
const RFW: FireWeatherResponse = { ...FW_COOLEY_LIVE_QUIET, alerts: NWS_LIVE_LOX_RFW, alert_states: ['CA'] }
const render = (q: { data: FireWeatherResponse | null; loading: boolean; error: string | null }, demo = false) =>
  renderToStaticMarkup(createElement(OfficialFireWeatherView, { fw: fireWeatherNow(q, AT, { demo, hasIncident: true, tf }), nowMs: AT, tf }))
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

describe('OfficialFireWeatherView', () => {
  it('shows each alert verbatim with its issuer, its own times and a link', () => {
    const html = render({ data: RFW, loading: false, error: null })
    const t = text(html)
    expect(t).toContain(OFFICIAL_TITLE)
    expect(html).toContain('<strong data-verbatim="">Red Flag Warning</strong>')
    expect(html).toContain('data-verbatim="">Red Flag Warning issued October 17 at 9:11AM PDT until October 17 at 8:00PM PDT by NWS Los Angeles/Oxnard CA</p>')
    expect(t).toContain('NWS Los Angeles/Oxnard CA')
    expect(t).toMatch(/until Oct 17, 8:00 PM PDT/)
    expect(html).toContain('href="https://api.weather.gov/alerts/')
    expect(t).toContain('not an evacuation order')
    expect(t).toContain('Source: National Weather Service')
  })
  it('says that no alert is not an all-clear, with the weather.gov link', () => {
    const html = render({ data: FW_COOLEY_LIVE_QUIET, loading: false, error: null })
    expect(text(html)).toContain(OFFICIAL_NONE)
    expect(html).toContain('href="https://www.weather.gov/"')
  })
  it('says when the alerts could not be loaded, and for a demo bundle that they are not checked', () => {
    expect(text(render({ data: null, loading: false, error: 'HTTP 502' }))).toContain(`${OFFICIAL_ERROR} That is not an all-clear.`)
    expect(text(render({ data: null, loading: false, error: null }, true))).toContain('Demo data: NWS alerts are not checked for simulated incidents.')
    expect(text(render({ data: null, loading: true, error: null }))).toContain(OFFICIAL_LOADING)
  })
  it('holds no model output', () => {
    for (const html of [render({ data: RFW, loading: false, error: null }), render({ data: FW_COOLEY_LIVE_QUIET, loading: false, error: null })]) {
      const t = text(html)
      expect(t).not.toMatch(/\bmodel|AIFS|\bruns\b|experimental|In testing/i)
    }
  })
})
