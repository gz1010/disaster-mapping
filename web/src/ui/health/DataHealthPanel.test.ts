// The data-health panel and its menu item, rendered (brief 7, PLAN-7 §5.5, §6.6, §7.8 M2): closed until the menu opens
// it; a dialog with the plan's title, subtitle and column headers; the two loops' rows with no event open; an open flood's
// layers, its Model rows only outside Public, and Public's footnote; amber state words only for Stale and Could not be
// reached; the menu item is one real control.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import floodDetail from '../../api/__fixtures__/floods/detail.json'
import type { FloodDetailResponse, LiveStatus } from '../../api/types'
import { useFlood } from '../../state/flood'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'
import { useAppMenu } from '../menu/appMenuState'
import { DataHealthItem } from '../menu/DataHealthItem'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { DataHealthPanel } from './DataHealthPanel'
import { COLUMNS, MENU_LABEL, MENU_SUB, PANEL_SUBTITLE, PANEL_TITLE, PUBLIC_FOOTNOTE } from './healthCopy'

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el)
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const FLOOD = (floodDetail as unknown as FloodDetailResponse).manifest!
const LIVE: LiveStatus = { last_refresh_ms: Date.now() - 60_000, next_refresh_ms: Date.now() + 600_000, active_incidents: 3, detections_24h_ca: 10, auto_build: true, detections_24h: 40 }

afterEach(() => {
  restoreSsrState()
  useAppMenu.setState({ panel: null })
})

function openPanel(preset: 'public' | 'command', workspace: 'map' | 'forensic' = 'map') {
  ssrState(useWorkspace, { workspace, preset })
  ssrState(useAppMenu, { panel: 'data-health' })
  ssrState(useStore, { liveStatus: LIVE, incidentId: null })
  return html(createElement(DataHealthPanel))
}

describe('DataHealthPanel', () => {
  it('renders nothing until the menu opens it', () => {
    expect(html(createElement(DataHealthPanel))).toBe('')
  })

  it('a dialog with the title, subtitle, column headers and the two loops when no event is open', () => {
    const h = openPanel('command')
    expect(h).toMatch(/^<div class="popover dh-panel is-side" role="dialog" aria-modal="false" aria-labelledby="[^"]+"/)
    expect(h).toContain(`>${PANEL_TITLE}</h2>`)
    expect(text(h)).toContain(PANEL_SUBTITLE)
    for (const c of Object.values(COLUMNS)) expect(h).toContain(`<th scope="col" role="columnheader">${c}</th>`)
    expect(h.match(/data-health-row="/g)).toHaveLength(2)
    expect(h).toContain('data-health-row="loop-fire"')
    expect(h).toContain('data-health-row="loop-flood"')
    // the fire loop answered (from the store); the flood loop has not been asked yet in a server render
    expect(text(h)).toContain('3 fires listed · 40 heat detections in 24 hours')
    expect(text(h)).toContain('Not checked yet')
    expect(h).not.toContain(PUBLIC_FOOTNOTE)
    expect(h).toContain('aria-label="Close: Data sources and freshness"')
    // never a spinner: requests in flight show the static word
    expect(h).not.toMatch(/spinner|animate-spin/)
  })

  it('an open flood: every layer in Command; Public hides the Model rows and says where they are', () => {
    ssrState(useFlood, { floodId: FLOOD.id, manifest: FLOOD })
    const cmd = openPanel('command')
    expect(cmd).toContain('data-health-row="flood-water_model"')
    expect(cmd).toContain('data-health-row="flood-water_forecast"')
    expect(cmd.match(/data-kind="model"/g)).toHaveLength(2)
    const pub = openPanel('public')
    expect(pub).not.toContain('data-kind="model"')
    expect(pub).not.toMatch(/National Water Model|forecast flooded area/)
    expect(pub).toContain('data-health-row="flood-gauges"')
    expect(text(pub)).toContain(PUBLIC_FOOTNOTE)
    // Forensic lists the Model rows too
    expect(openPanel('command', 'forensic').match(/data-kind="model"/g)).toHaveLength(2)
  })

  it('links open in a new tab with a name that says so; an unknown time is "—"', () => {
    ssrState(useFlood, { floodId: FLOOD.id, manifest: FLOOD })
    const h = openPanel('command')
    expect(h).toMatch(/<a href="https:\/\/[^"]+" target="_blank" rel="noopener noreferrer" aria-label="[^"]+: [^"]+ \(opens in a new tab\)">/)
    expect(h).toContain('<span class="dh-time">—</span>')
  })

  it('amber (is-warn) only on Stale and Could not be reached rows', () => {
    const m = structuredClone(FLOOD)
    m.layer_status.water_satellite = { status: 'unavailable', reason: 'NASA did not answer.', source: 'x', time_ms: null }
    m.layer_status.naip = { status: 'not_configured', reason: 'Not set up.', source: 'x', time_ms: null }
    ssrState(useFlood, { floodId: m.id, manifest: m })
    const h = openPanel('command')
    const warn = [...h.matchAll(/<tr role="row" class="dh-row is-([a-z-]+)( is-warn)?" data-health-row="([^"]+)"/g)]
    expect(warn.filter((x) => x[2]).map((x) => x[3])).toEqual(['flood-water_satellite'])
    expect(warn.find((x) => x[3] === 'flood-naip')?.[1]).toBe('not-used')
    expect(text(h)).toMatch(/Water seen by satellite \(NASA OPERA\) could not be reached at [^.]+\./)
  })
})

describe('DataHealthItem', () => {
  it('is one real control with the plan\'s label and sub-line, opening a dialog', () => {
    const h = html(createElement(DataHealthItem, { onDone: () => undefined }))
    expect(h).toMatch(/^<button type="button" class="app-menu-item" data-menu-item="data-health" aria-haspopup="dialog">/)
    expect(h).toContain(`<span class="app-menu-item-label">${MENU_LABEL}</span>`)
    expect(h).toContain(`<span class="app-menu-item-sub">${MENU_SUB}</span>`)
  })
})
