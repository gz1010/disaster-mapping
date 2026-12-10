// The "More" menu and its slots (brief 7, PLAN-7 §5.3): the button's words, one button in every top bar (the five map
// chromes, Forensic's fire and flood headers and its "open an event first" page), and stubs that render nothing.
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'
import { DataHealthPanel } from '../health/DataHealthPanel'
import { ExactViewSync } from '../share/ExactViewSync'
import { SharedViewBanner } from '../share/SharedViewBanner'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { APP_MENU_LABEL, APP_MENU_TIP, APP_MENU_TIP_PUBLIC, AppMenu } from './AppMenu'
import { useAppMenu } from './appMenuState'
import { DataHealthItem } from './DataHealthItem'
import { GlossaryItem } from './GlossaryItem'
import { ScorecardItem } from './ScorecardItem'
import { ShareItem } from './ShareItem'

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el)
const TRIGGER = /data-app-menu-trigger=""/g

afterEach(() => {
  restoreSsrState()
  useAppMenu.setState({ panel: null })
})

describe('AppMenu', () => {
  it('is one round button named "More: words, records, sources and links", with its tip, closed at first', () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const h = html(createElement(AppMenu))
    expect(h).toMatch(/^<button type="button" class="tb-icon app-menu-btn" aria-expanded="false"/)
    expect(h).toContain(`data-tip="${APP_MENU_TIP}"`)
    expect(h).toContain(`<span class="tb-label">${APP_MENU_LABEL}</span>`)
    expect(h).toContain('aria-haspopup="dialog"')
    expect(h.match(TRIGGER)).toHaveLength(1)
    // the popover renders only once opened (a portal on document.body)
    expect(h).not.toContain('app-menu-pop')
  })

  it("Public's tip does not promise the scorecard, which Public does not have (D9, review R7)", () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'public' })
    let h = html(createElement(AppMenu))
    expect(h).toContain(`data-tip="${APP_MENU_TIP_PUBLIC}"`)
    expect(APP_MENU_TIP_PUBLIC).not.toMatch(/forecasts did|scorecard/i)
    restoreSsrState()
    // Command and Forensic keep the full tip (their menus hold the scorecard)
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    expect(html(createElement(AppMenu))).toContain(`data-tip="${APP_MENU_TIP}"`)
    restoreSsrState()
    ssrState(useWorkspace, { workspace: 'forensic', preset: 'public' })
    h = html(createElement(AppMenu))
    expect(h).toContain(`data-tip="${APP_MENU_TIP}"`)
  })

  it('takes the Forensic tool style; in the fire bar it is marked for the second row on phones (review R4)', () => {
    expect(html(createElement(AppMenu, { className: 'fx-tool fx-more' }))).toContain('class="tb-icon app-menu-btn fx-tool fx-more"')
    expect(html(createElement(AppMenu, { className: 'fx-tool' }))).toContain('class="tb-icon app-menu-btn fx-tool"')
  })
})

describe('the slot stubs render nothing (no gap) until their roles fill them', () => {
  it('menu items, banner, start-up sync and the data-health panel', () => {
    const onDone = () => undefined
    // an item renders nothing (no gap) until its role fills it, then one real control (review R5)
    for (const Item of [ShareItem, GlossaryItem, ScorecardItem, DataHealthItem]) expect(html(createElement(Item, { onDone }))).toMatch(/^$|^<(button|a) [^>]*class="app-menu-item"/)
    expect(html(createElement(SharedViewBanner, { where: 'map' }))).toBe('')
    expect(html(createElement(SharedViewBanner, { where: 'forensic' }))).toBe('')
    expect(html(createElement(ExactViewSync))).toBe('')
    expect(html(createElement(DataHealthPanel))).toBe('')
    // filled by web-data-health: the panel renders once the menu opens it (ui/health/DataHealthPanel.test.ts)
    ssrState(useAppMenu, { panel: 'data-health' })
    expect(html(createElement(DataHealthPanel))).toMatch(/^<div class="popover dh-panel[^"]*" role="dialog"/)
  })
})

describe('one "More" button in every top bar', () => {
  const count = (h: string) => (h.match(TRIGGER) ?? []).length

  it('the five map chromes', async () => {
    const chromes: Array<[string, string, Partial<ReturnType<typeof useWorkspace.getState>>]> = [
      ['OverviewChrome', 'public', { hazard: 'fire' }],
      ['OverviewChrome', 'command', { hazard: 'flood' }],
      ['PublicFireChrome', 'public', {}],
      ['CommandFireChrome', 'command', {}],
      ['PublicFloodChrome', 'public', { hazard: 'flood' }],
      ['CommandFloodChrome', 'command', { hazard: 'flood' }],
    ]
    for (const [name, preset, ws] of chromes) {
      const mod = (await import(`../shell/${name}.tsx`)) as Record<string, ComponentType<{ credits: null }>>
      ssrState(useWorkspace, { workspace: 'map', preset: preset as 'public' | 'command', ...ws })
      const h = html(createElement(mod[name], { credits: null }))
      expect(count(h), `${name} (${preset})`).toBe(1)
      restoreSsrState()
    }
  })

  it("Forensic's fire header, flood header and its open-an-event-first page", async () => {
    ssrState(useStore, { panelsCollapsed: false, incidentId: null, summary: null })
    ssrState(useWorkspace, { workspace: 'forensic', fireCardId: null })
    const { Header } = await import('../Header')
    const { FloodHeader } = await import('../forensic-flood/FloodHeader')
    const { default: ForensicWorkspace } = await import('../shell/ForensicWorkspace')
    expect(count(html(createElement(Header)))).toBe(1)
    expect(count(html(createElement(FloodHeader)))).toBe(1)
    expect(count(html(createElement(ForensicWorkspace)))).toBe(1)
  })
})
