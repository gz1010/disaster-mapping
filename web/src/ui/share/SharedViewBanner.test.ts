// The "Shared view" banner and the menu item (brief 7, PLAN-7 §5.4 and §6.3): verbatim wording, "Go to now" only for
// the open live event, the past-event wording without it, RUN_GONE / STEP_GONE lines, one workspace each, nothing
// when closed; the menu item is a real control with its label and sub-line.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { makeManifest, ZONE11 } from '../../location/fixtures.testutil'
import { parseExactView } from '../../share/exactView'
import { useSharedView } from '../../share/sharedView'
import { SHARE } from '../../share/shareCopy'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { ShareItem } from '../menu/ShareItem'
import { SharedViewBanner } from './SharedViewBanner'

const T = Date.UTC(2026, 11, 3, 18, 41)
const M = makeManifest(ZONE11)
const html = (where: 'map' | 'forensic') => renderToStaticMarkup(createElement(SharedViewBanner, { where }))
const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"')
const text = (s: string) => decode(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())

afterEach(() => restoreSsrState())

function shared(q: string, notes: ('RUN_GONE' | 'STEP_GONE')[] = []) {
  ssrState(useSharedView, { view: parseExactView(q), notes, open: true })
}

describe('SharedViewBanner', () => {
  it('renders nothing without a shared link, or once closed', () => {
    expect(html('map')).toBe('')
    ssrState(useSharedView, { view: parseExactView(`?shared=${T}`), open: false })
    expect(html('map')).toBe('')
  })

  it('a link to the overview: the live wording, no "Go to now" (no event open), Close', () => {
    shared(`?ws=map&shared=${T}`)
    const out = html('map')
    expect(out).toContain('role="status"')
    expect(out).toContain(`aria-label="${SHARE.bannerLabel}"`)
    const t = text(out)
    expect(t).toMatch(/^Shared view: Dec 3, \d{1,2}:41( [AP]M)? [A-Z]{2,5}\. Data may have changed since\. Close$/)
    expect(t).not.toContain(SHARE.goToNow)
  })

  it('a live fire open from the link: "Go to now" and Close', () => {
    shared(`?ws=map&incident=${M.id}&t=${T}&shared=${T + 3_600_000}`)
    ssrState(useStore, { incidentId: M.id, manifest: { ...M, mode: 'live' }, mode: 'live' })
    const t = text(html('map'))
    expect(t).toContain('Shared view: Dec 3, ')
    expect(t).toContain('. Data may have changed since.')
    expect(t).toContain(`${SHARE.goToNow} ${SHARE.close}`)
  })

  it('a past fire: "Shared view of a past event at {time}." and only Close', () => {
    shared(`?ws=map&incident=${M.id}&t=${T}&shared=${T}`)
    ssrState(useStore, { incidentId: M.id, manifest: M, mode: 'historical' })
    const t = text(html('map'))
    expect(t).toMatch(/^Shared view of a past event at Dec 3, .+\. Close$/)
    expect(t).not.toContain(SHARE.goToNow)
  })

  it('a link to an event waits until it is open and known to be live or past (never the live wording first: review R7)', () => {
    shared(`?ws=map&incident=${M.id}&t=${T}&shared=${T}`)
    // nothing open yet, then the fire opening with its bundle still loading
    expect(html('map')).toBe('')
    ssrState(useStore, { incidentId: M.id, manifest: null, mode: 'live' })
    expect(html('map')).toBe('')
    // the bundle arrives: a past event
    ssrState(useStore, { incidentId: M.id, manifest: M, mode: 'historical' })
    expect(text(html('map'))).toMatch(/^Shared view of a past event at Dec 3, .+\. Close$/)
  })

  it('RUN_GONE / STEP_GONE lines, verbatim', () => {
    shared(`?ws=map&shared=${T}`, ['RUN_GONE', 'STEP_GONE'])
    const t = text(html('map'))
    expect(t).toContain(SHARE.RUN_GONE)
    expect(t).toContain(SHARE.STEP_GONE)
  })

  it('shows in its own workspace only', () => {
    shared(`?ws=forensic&shared=${T}`)
    ssrState(useWorkspace, { workspace: 'forensic' })
    expect(html('map')).toBe('')
    const out = html('forensic')
    expect(out).toContain('share-banner is-forensic')
    // before the 3D view's own stack is in the page it floats below the bar
    expect(out).toContain('is-floating')
  })

  it('never says "safe" or "low risk"', () => {
    for (const s of Object.values(SHARE)) expect(s).not.toMatch(/\bsafe\b|low risk/i)
  })
})

describe('ShareItem', () => {
  it('is a real menu control with the label and sub-line', () => {
    const out = renderToStaticMarkup(createElement(ShareItem, { onDone: () => undefined }))
    expect(out).toMatch(/^<button type="button" class="app-menu-item" data-menu-item="share">/)
    expect(text(out)).toBe(`${SHARE.menuLabel} ${SHARE.menuSub}`)
  })
})
