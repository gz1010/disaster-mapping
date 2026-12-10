// "Shown: {time}" on the cards that left it out (review R3; PLAN-7 §6.5: "Every 'How old' line ends with the layer's
// own time when the app has it"): the Forensic forecast row, the Public flood key's FEMA floodplain (and its NWS
// forecast area), and the Command flood legend's floodplain chip. The pure helpers first, then each row's wiring: the
// "i" is replaced here by a stub that shows the `shown` it is given (a closed card renders no lines on the server).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DETAIL } from '../../api/__fixtures__/floods/edgeCases'
import nfhlFixture from '../../api/__fixtures__/floods/maps-nfhl.json'
import rfcFimFixture from '../../api/__fixtures__/floods/maps-rfc_fim.json'
import type { FloodMapResponse } from '../../api/types'
import { fmtAt, timeFmt } from '../../lib/time'
import { FloodLegend } from '../../map/FloodLegend'
import { useFloodOfficial } from '../../official/floodHooks'
import { NO_ANSWER } from '../../official/floodModel'
import { DEFAULT_FLOOD_LAYERS, useFlood } from '../../state/flood'
import { useFloodLayerData } from '../../state/floodLayerData'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'
import { LayersTab } from '../LayersTab'
import { FloodKey } from '../public/FloodKey'
import { nfhlEffective } from '../public/floodView'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { floodKeyShown, forensicShown } from './shownTimes'

vi.mock('./LayerInfoButton', async () => {
  const { createElement: h } = await import('react')
  return {
    LayerInfoButton: ({ layer, shown }: { layer: string; shown?: string | null }) => h('i', { 'data-layer-info': layer, 'data-shown': shown ?? '' }),
  }
})

afterEach(() => restoreSsrState())

const nfhl = () => structuredClone(nfhlFixture) as unknown as FloodMapResponse
const fim = () => structuredClone(rfcFimFixture) as unknown as FloodMapResponse
const ans = <T,>(data: T | null) => ({ data, loading: false, error: null })
const DENVER = timeFmt('America/Denver', '12h')

/** The `shown` each "i" got, by card key (the first "i" of a key). */
function shownOf(html: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of html.matchAll(/data-layer-info="([^"]+)" data-shown="([^"]*)"/g)) if (!(m[1] in out)) out[m[1]] = m[2].replace(/&amp;/g, '&')
  return out
}

describe('the helpers (pure)', () => {
  it("floodKeyShown: the item's own time, else FEMA's effective dates, else the NWS forecast's issue time", () => {
    const o = { fim: fim(), nfhl: nfhl(), tf: DENVER, nowMs: fim().now_ms ?? 0 }
    expect(floodKeyShown({ key: 'satellite', time: 'Oct 31, 4:06 PM MDT' }, o)).toBe('Oct 31, 4:06 PM MDT')
    // the fixture's FEMA panels: effective Sep 25, 2010 to Aug 2, 2021 (the item's own words)
    expect(floodKeyShown({ key: 'floodplain', time: null }, o)).toBe('Sep 25, 2010–Aug 2, 2021')
    expect(floodKeyShown({ key: 'floodplain' }, o)).toBe(nfhlEffective(o.nfhl, 'America/Denver'))
    // the forecast's reference time, as its item says "issued {time}"
    expect(floodKeyShown({ key: 'forecast' }, o)).toBe(fmtAt(o.fim.reference_ms as number, DENVER, { zone: true, year: 'auto', refMs: o.nowMs }))
    // none known: no "Shown"
    expect(floodKeyShown({ key: 'floodplain' }, { ...o, nfhl: null })).toBeNull()
    expect(floodKeyShown({ key: 'forecast' }, { ...o, fim: null })).toBeNull()
    expect(floodKeyShown({ key: 'channel' }, o)).toBeNull()
    expect(floodKeyShown({ key: 'warning' }, o)).toBeNull()
  })

  it("forensicShown: the forecast run's issue time with its zone; no time for the other rows", () => {
    const ms = Date.UTC(2026, 11, 9, 23, 10)
    expect(forensicShown('forecast', ms, DENVER)).toBe('Dec 9, 4:10 PM MST')
    expect(forensicShown('forecast', null, DENVER)).toBeNull()
    expect(forensicShown('perimeters', ms, DENVER)).toBeNull()
    expect(forensicShown('fuels', ms, DENVER)).toBeNull()
  })
})

describe("each row passes its layer's time to its card", () => {
  it("Forensic fire Layers tab: the forecast row's card gets the run's issue time", () => {
    const ms = Date.UTC(2026, 11, 9, 23, 10)
    ssrState(useStore, { incidentId: 'fx', summary: { id: 'fx', time_zone: 'America/Denver' }, forecast: { issued_ms: ms } } as never)
    const shown = shownOf(renderToStaticMarkup(createElement(LayersTab)))
    expect(shown.forecast).toMatch(/^Dec 9, (4:10 PM|16:10) MST$/)
    // the rows that keep no single time of their own say none
    expect(shown.fuels).toBe('')
    expect(shown.perimeters).toBe('')
  })

  function floodState(layers: Record<string, boolean>) {
    const s = DETAIL().summary
    ssrState(useWorkspace, { preset: 'command', selection: null } as never)
    ssrState(useFlood, { floodId: s.id, summary: s, filter: 'live', layers: { ...DEFAULT_FLOOD_LAYERS, ...layers } } as never)
    ssrState(useFloodOfficial, { floodId: s.id, alerts: NO_ANSWER, gauges: NO_ANSWER, fim: ans(fim()), satellite: NO_ANSWER, nfhl: ans(nfhl()), local: NO_ANSWER } as never)
    ssrState(useFloodLayerData, { floodId: s.id, model: NO_ANSWER, highFlow: NO_ANSWER, catfim: NO_ANSWER, catfimFor: null, asked: {} } as never)
  }

  it("Public flood key: the FEMA floodplain's card gets the effective dates, the forecast area's its issue time", () => {
    floodState({ floodplain: true, forecastArea: true })
    const html = renderToStaticMarkup(createElement(FloodKey, { details: false }))
    const shown = shownOf(html)
    expect(html).toContain('effective Sep 25, 2010–Aug 2, 2021')
    expect(shown.floodplain).toBe('Sep 25, 2010–Aug 2, 2021')
    expect(shown.forecastArea).toMatch(/^[A-Z][a-z]{2} \d{1,2}, .+ M[DS]T$/)
    expect(html).toContain(`issued ${shown.forecastArea}`)
  })

  it("Command flood legend: the floodplain chip's card gets FEMA's effective dates", () => {
    floodState({ floodplain: true })
    const shown = shownOf(renderToStaticMarkup(createElement(FloodLegend, { variant: 'chips' } as never)))
    expect(shown.floodplain).toBe('Sep 25, 2010–Aug 2, 2021')
  })
})
