// The full-page layer (brief 7, PLAN-7 §5.2; critique F19): a portal on document.body (never inside the app root), a
// modal dialog named by the page's h1, the frame's back button and fixed lines, the two stub pages.
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePage } from '../../state/page'
import { useWorkspace } from '../../state/workspace'
import GlossaryPage from '../glossary/GlossaryPage'
import ScorecardPage from '../scorecard/ScorecardPage'
import { NOT_ALL_CLEAR, PROTOTYPE_LINE } from '../shell/fixedCopyText'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { PageFrame } from './PageFrame'
import { PageHost, PageLayer } from './PageHost'
import { PAGES } from './pages'
import { BACK_TIP, backLabel, PAGE_TITLE_ID } from './pageText'

const portal = vi.hoisted(() => ({ calls: [] as unknown[] }))
vi.mock('react-dom', async (orig) => {
  const real = await orig<typeof import('react-dom')>()
  return {
    ...real,
    createPortal: (node: ReactNode, container: unknown) => {
      portal.calls.push(container)
      return node
    },
  }
})

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el)
const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')

afterEach(() => {
  restoreSsrState()
  portal.calls.length = 0
  vi.unstubAllGlobals()
})

describe('PageHost', () => {
  it('renders the open page through a portal on document.body, as a modal dialog named by its h1', () => {
    const body = { nodeName: 'BODY' }
    vi.stubGlobal('document', { body })
    ssrState(usePage, { page: 'glossary', params: {}, pushed: true })
    const h = html(createElement(PageHost))
    expect(portal.calls).toEqual([body])
    expect(h).toMatch(/^<div class="page-layer" role="dialog" aria-modal="true" aria-labelledby="page-title" tabindex="-1" data-page="glossary">/)
    // the lazy page is still loading in a server render: the loading frame, with its h1 and back button
    expect(text(h)).toContain('Loading this page…')
    expect(h).toContain(`id="${PAGE_TITLE_ID}"`)
  })

  it('renders nothing (and no portal) when no page is open', () => {
    vi.stubGlobal('document', { body: {} })
    ssrState(usePage, { page: null, params: {}, pushed: false })
    expect(html(createElement(PageHost))).toBe('')
    expect(portal.calls).toEqual([])
  })

  it('has one lazy module per page', () => {
    expect(Object.keys(PAGES).sort()).toEqual(['glossary', 'scorecard'])
    const h = html(createElement(PageLayer, { page: 'scorecard' }))
    expect(h).toContain('data-page="scorecard"')
  })
})

describe('PageFrame', () => {
  it('back button "Back to the map" in the map workspace, "Back to 3D" in Forensic; the h1 takes focus (tabindex -1)', () => {
    expect(backLabel('map')).toBe('Back to the map')
    expect(backLabel('forensic')).toBe('Back to 3D')
    ssrState(useWorkspace, { workspace: 'map' })
    let h = html(createElement(PageFrame, { title: 'Words explained', subtitle: 'Plain meanings.' }, 'Body'))
    expect(h).toContain('<h1 class="page-title" id="page-title" tabindex="-1">Words explained</h1>')
    expect(h).toMatch(/<button type="button" class="page-back" data-tip="[^"]+" data-page-back="">/)
    expect(h).toContain(`data-tip="${BACK_TIP}"`)
    expect(text(h)).toContain('Back to the map')
    expect(text(h)).toContain('Plain meanings.')
    expect(text(h)).toContain('Body')
    restoreSsrState()
    ssrState(useWorkspace, { workspace: 'forensic' })
    h = html(createElement(PageFrame, { title: 'Scorecard' }))
    expect(text(h)).toContain('Back to 3D')
    expect(h).not.toContain('page-subtitle')
  })

  it('keeps the two fixed lines every view keeps', () => {
    const t = text(html(createElement(PageFrame, { title: 'Scorecard' })))
    expect(t).toContain(PROTOTYPE_LINE)
    expect(t).toContain(NOT_ALL_CLEAR)
  })
})

describe('the stub pages (filled by web-scorecard and web-glossary-cards)', () => {
  it('render their frame and title; a tooltip target on the page', () => {
    const g = html(createElement(GlossaryPage))
    expect(text(g)).toContain('Words explained')
    expect(g).toMatch(/class="page-stub" data-tip="/)
    const s = html(createElement(ScorecardPage))
    expect(text(s)).toContain('Scorecard')
    expect(text(s)).toContain('Tests of past forecasts. Not a statement about any place today.')
    for (const h of [g, s]) {
      expect(text(h)).not.toMatch(/\bsafe\b|low risk|FireTrace/i)
      expect(text(h)).toContain(NOT_ALL_CLEAR)
    }
  })
})
