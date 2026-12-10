// The full-page layer (brief 7, PLAN-7 §5.2; critique F19): a portal on document.body (never inside the app root), a
// modal dialog named by the page's h1, the frame's back button and fixed lines, the two stub pages.
import { createElement, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePage } from '../../state/page'
import { useWorkspace } from '../../state/workspace'
import GlossaryPage from '../glossary/GlossaryPage'
import ScorecardPage from '../scorecard/ScorecardPage'
import { NOT_ALL_CLEAR, PROTOTYPE_LINE } from '../shell/fixedCopyText'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { useToasts } from '../toast'
import { PageFrame } from './PageFrame'
import { PageContent, PageFailed, PageHost, PageLayer } from './PageHost'
import { pageLoader, PAGES } from './pages'
import { BACK_TIP, backLabel, PAGE_FAILED, PAGE_FAILED_TITLE, PAGE_RETRY, PAGE_TITLE_ID } from './pageText'

const portal = vi.hoisted(() => ({ calls: [] as unknown[], nodes: [] as unknown[] }))
vi.mock('react-dom', async (orig) => {
  const real = await orig<typeof import('react-dom')>()
  return {
    ...real,
    createPortal: (node: ReactNode, container: unknown) => {
      portal.calls.push(container)
      portal.nodes.push(node)
      return node
    },
  }
})

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el)
const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')

afterEach(() => {
  restoreSsrState()
  portal.calls.length = 0
  portal.nodes.length = 0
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

  it('keys the layer by its page, so a page opened over another page starts at its top (review R6)', () => {
    vi.stubGlobal('document', { body: {} })
    ssrState(usePage, { page: 'glossary', params: {}, pushed: true })
    html(createElement(PageHost))
    restoreSsrState()
    ssrState(usePage, { page: 'scorecard', params: {}, pushed: true })
    html(createElement(PageHost))
    const keys = portal.nodes.map((n) => (isValidElement(n) ? n.key : null))
    // a new key is a new layer element (React mounts it afresh): scroll offset and error state are not carried over
    expect(keys).toEqual(['glossary', 'scorecard'])
  })

  it('shows the toast stack inside the page layer, above the page (review R3)', () => {
    ssrState(useToasts, { toasts: [{ id: 1, text: 'Link copied', tone: 'ok' }] })
    const h = html(createElement(PageLayer, { page: 'glossary' }))
    expect(h).toContain('<div class="page-toasts"><div class="toasts" role="status" aria-live="polite">')
    expect(text(h)).toContain('Link copied')
    // the strip comes after the page itself, inside the dialog (so it is read out and its close button can be reached)
    expect(h.indexOf('class="page-toasts"')).toBeGreaterThan(h.indexOf(`id="${PAGE_TITLE_ID}"`))
    expect(h.lastIndexOf('</div>')).toBe(h.length - '</div>'.length)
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
    // filled by web-glossary-cards (brief 7): the search's tooltip is the page's tooltip target
    expect(g).toMatch(/class="gl-search" data-tip="/)
    const s = html(createElement(ScorecardPage))
    expect(text(s)).toContain('Scorecard')
    expect(text(s)).toContain('Tests of past forecasts. Not a statement about any place today.')
    for (const h of [g, s]) {
      expect(text(h)).not.toMatch(/\bsafe\b|low risk|FireTrace/i)
      expect(text(h)).toContain(NOT_ALL_CLEAR)
    }
  })
})

describe('a page that cannot open (review R2)', () => {
  it('the error boundary catches a page that throws or whose module fails to load, and keeps the frame', () => {
    expect(PageContent.getDerivedStateFromError()).toEqual({ failed: true })
    const boundary = new PageContent({ page: 'glossary' })
    boundary.state = { failed: true }
    const h = html(boundary.render() as ReturnType<typeof createElement>)
    // the usual frame: the back button, the h1 the dialog is named by, the notice, "Try again" and the fixed lines
    expect(h).toContain(`<h1 class="page-title" id="${PAGE_TITLE_ID}" tabindex="-1">${PAGE_FAILED_TITLE}</h1>`)
    expect(h).toContain('data-page-back=""')
    expect(h).toContain('<div class="page-failed" role="alert">')
    expect(text(h)).toContain(PAGE_FAILED)
    expect(text(h)).toContain(PAGE_RETRY)
    expect(text(h)).toContain(NOT_ALL_CLEAR)
    expect(text(h)).not.toMatch(/\bsafe\b|low risk|FireTrace/i)
  })

  it('"Try again" clears the error and draws the page again', () => {
    const boundary = new PageContent({ page: 'scorecard' })
    const states: unknown[] = []
    boundary.setState = ((patch: unknown) => states.push(patch)) as typeof boundary.setState
    boundary.retry()
    expect(states).toEqual([{ failed: false }])
    const failed = PageFailed({ onRetry: boundary.retry })
    expect(isValidElement(failed)).toBe(true)
    // without an error the page itself renders (inside Suspense: its loading frame until its module is in)
    const t = text(html(boundary.render() as ReturnType<typeof createElement>))
    expect(t).toMatch(/Loading this page…|Tests of past forecasts/)
    expect(t).not.toContain(PAGE_FAILED)
  })

  it('a module that failed to load is fetched again next time (React.lazy keeps a failure for good)', async () => {
    const before = PAGES.glossary
    try {
      let tries = 0
      const load = pageLoader('glossary', () => (++tries === 1 ? Promise.reject(new Error('Failed to fetch dynamically imported module')) : Promise.resolve({ default: () => null })))
      await expect(load()).rejects.toThrow('Failed to fetch')
      expect(PAGES.glossary).not.toBe(before)
      await expect(load()).resolves.toHaveProperty('default')
      expect(tries).toBe(2)
    } finally {
      PAGES.glossary = before
    }
  })
})
