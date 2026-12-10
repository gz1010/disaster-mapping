// Full pages over the app (brief 7, PLAN-7 §5.2): ?page= parsing, the address, one history entry per page, Back and
// Esc closing it, a reload with ?page=, entries from before brief 7, and Back over a page step keeping the view.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installHistorySync, isHistoryEntry, sameView } from './history'
import {
  applyPageLocation,
  closePage,
  dropPage,
  openPage,
  PAGE_IDS,
  PAGE_PARAMS,
  pageOpen,
  pageStateOf,
  pageUrl,
  parsePageId,
  parsePageParams,
  pushedPageOf,
  registerUrlFlush,
  takePageOpener,
  usePage,
} from './page'
import { useStore } from './store'
import { useFlood } from './flood'
import { useWorkspace } from './workspace'

/** A browser history in memory: entries, Back, popstate (as in history.test.ts). */
function fakeBrowser(start: string, startState: unknown = null) {
  const listeners = new Set<() => void>()
  const entries: { state: unknown; url: string }[] = [{ state: startState, url: new URL(start, 'http://x').href }]
  let i = 0
  const win = {
    location: new URL(entries[0].url),
    history: {
      get state() {
        return entries[i].state
      },
      pushState(state: unknown, _t: string, url: string) {
        entries.splice(i + 1)
        entries.push({ state, url: new URL(url, win.location.href).href })
        i++
        win.location = new URL(entries[i].url)
      },
      replaceState(state: unknown, _t: string, url: string) {
        entries[i] = { state, url: new URL(url, win.location.href).href }
        win.location = new URL(entries[i].url)
      },
      back() {
        if (i === 0) return
        i--
        win.location = new URL(entries[i].url)
        for (const l of [...listeners]) l()
      },
      forward() {
        if (i >= entries.length - 1) return
        i++
        win.location = new URL(entries[i].url)
        for (const l of [...listeners]) l()
      },
    },
    addEventListener: (t: string, l: () => void) => t === 'popstate' && listeners.add(l),
    removeEventListener: (t: string, l: () => void) => t === 'popstate' && listeners.delete(l),
  }
  return { win, entries, index: () => i }
}

const CLOSED = { page: null, params: {}, pushed: false }

afterEach(() => {
  usePage.setState(CLOSED)
  takePageOpener()
  vi.unstubAllGlobals()
})

describe('?page= parameters', () => {
  it('knows the two pages and their own parameters (no `tab`, N9)', () => {
    expect(PAGE_IDS).toEqual(['scorecard', 'glossary'])
    expect(PAGE_PARAMS).toEqual(['page', 'term', 'model'])
    expect(parsePageId('glossary')).toBe('glossary')
    expect(parsePageId('settings')).toBeNull()
    expect(parsePageId(3)).toBeNull()
  })

  it('parses the page and its parameters; an unknown or empty ?page= is ignored', () => {
    expect(parsePageParams('?page=glossary&term=ensemble')).toEqual({ page: 'glossary', params: { term: 'ensemble' } })
    expect(parsePageParams('?page=scorecard&model=ecmwf_aifs025&incident=x')).toEqual({ page: 'scorecard', params: { model: 'ecmwf_aifs025' } })
    expect(parsePageParams('?page=glossary&term=')).toEqual({ page: 'glossary', params: {} })
    expect(parsePageParams('?page=nope&term=ensemble')).toEqual({ page: null, params: {} })
    expect(parsePageParams('?page=')).toEqual({ page: null, params: {} })
    expect(parsePageParams('')).toEqual({ page: null, params: {} })
  })

  it('writes the page into the address and keeps every other parameter', () => {
    const href = 'http://x/?ws=map&incident=2026-a&t=1720000000000&page=scorecard&model=gfs#h'
    expect(pageUrl(href, { page: 'glossary', params: { term: 'ros' } })).toBe('/?ws=map&incident=2026-a&t=1720000000000&page=glossary&term=ros#h')
    expect(pageUrl(href, { page: null, params: {} })).toBe('/?ws=map&incident=2026-a&t=1720000000000#h')
  })

  it('a history entry from before brief 7 (no `page`) still parses, and says no page was pushed', () => {
    const old = { fire3d: 1, incident: '2026-a', fromOverview: true }
    const older = { fire3d: 1, incident: null, flood: 'x', fromOverview: false }
    expect(isHistoryEntry(old)).toBe(true)
    expect(isHistoryEntry(older)).toBe(true)
    expect(pushedPageOf(old)).toBeNull()
    expect(pushedPageOf(older)).toBeNull()
    expect(pushedPageOf(null)).toBeNull()
    expect(pushedPageOf({ fire3d: 1, incident: null, fromOverview: false, page: 'glossary' })).toBe('glossary')
    expect(pushedPageOf({ fire3d: 1, incident: null, fromOverview: false, page: 'bogus' })).toBeNull()
    expect(pageStateOf('?incident=2026-a', old)).toEqual(CLOSED)
  })

  it('a reload with ?page= opens the page (pushed when its entry says so)', () => {
    expect(pageStateOf('?page=glossary&term=ensemble', null)).toEqual({ page: 'glossary', params: { term: 'ensemble' }, pushed: false })
    expect(pageStateOf('?page=glossary', { fire3d: 1, incident: null, fromOverview: false, page: 'glossary' })).toEqual({ page: 'glossary', params: {}, pushed: true })
    // the store starts from the address bar
    const b = fakeBrowser('/?ws=map&page=scorecard')
    vi.stubGlobal('window', b.win)
    expect(applyPageLocation()).toBe(true)
    expect(usePage.getState()).toEqual({ page: 'scorecard', params: {}, pushed: false })
    expect(pageOpen()).toBe(true)
  })
})

describe('openPage / closePage', () => {
  it('opening a page pushes one entry with ?page= (other parameters kept); closing goes Back', () => {
    const b = fakeBrowser('/?ws=map&incident=2026-a&t=1720000000000', { fire3d: 1, incident: '2026-a', fromOverview: true })
    vi.stubGlobal('window', b.win)
    openPage('glossary', { term: 'ensemble' })
    expect(b.entries).toHaveLength(2)
    expect(b.win.location.search).toBe('?ws=map&incident=2026-a&t=1720000000000&page=glossary&term=ensemble')
    expect(b.entries[1].state).toEqual({ fire3d: 1, incident: '2026-a', fromOverview: false, page: 'glossary' })
    expect(usePage.getState()).toEqual({ page: 'glossary', params: { term: 'ensemble' }, pushed: true })
    closePage()
    expect(usePage.getState()).toEqual(CLOSED)
    expect(b.index()).toBe(0)
    expect(b.win.location.search).toBe('?ws=map&incident=2026-a&t=1720000000000')
  })

  it('a page over a page replaces its entry: one Back still returns to the view', () => {
    const b = fakeBrowser('/?ws=map')
    vi.stubGlobal('window', b.win)
    openPage('glossary', { term: 'ensemble' })
    openPage('scorecard', { model: 'gfs025' })
    expect(b.entries).toHaveLength(2)
    expect(b.win.location.search).toBe('?ws=map&page=scorecard&model=gfs025')
    expect(pushedPageOf(b.entries[1].state)).toBe('scorecard')
    expect(usePage.getState()).toEqual({ page: 'scorecard', params: { model: 'gfs025' }, pushed: true })
    closePage()
    expect(b.index()).toBe(0)
  })

  it('a page opened by a link (or a reload of one) closes in place: no Back out of the app', () => {
    const b = fakeBrowser('/?ws=map&page=glossary&term=ensemble')
    vi.stubGlobal('window', b.win)
    applyPageLocation()
    expect(usePage.getState().pushed).toBe(false)
    closePage()
    expect(b.entries).toHaveLength(1)
    expect(b.win.location.search).toBe('?ws=map')
    expect(usePage.getState()).toEqual(CLOSED)
  })

  it('the address-bar syncs flush before the page pushes, so Back returns to the current view', () => {
    const b = fakeBrowser('/?ws=map&incident=2026-a')
    vi.stubGlobal('window', b.win)
    const flush = vi.fn(() => b.win.history.replaceState(b.win.history.state, '', '/?ws=map&incident=2026-a&t=1720003600000'))
    const off = registerUrlFlush(flush)
    openPage('scorecard')
    off()
    expect(flush).toHaveBeenCalledTimes(1)
    expect(b.entries[0].url).toBe('http://x/?ws=map&incident=2026-a&t=1720003600000')
    expect(b.entries[1].url).toBe('http://x/?ws=map&incident=2026-a&t=1720003600000&page=scorecard')
  })

  it('dropPage closes without a history step (another event opened from the page)', () => {
    usePage.setState({ page: 'scorecard', params: {}, pushed: true })
    dropPage()
    expect(usePage.getState()).toEqual(CLOSED)
  })
})

describe('Back / Forward over a page (state/history.ts)', () => {
  let uninstall: (() => void) | null = null
  beforeEach(() => {
    useStore.setState({ incidentId: null, summary: null, manifest: null, missingIncidentId: null })
    useFlood.setState({ floodId: null, summary: null })
    useWorkspace.setState({ hazard: 'fire', workspace: 'map' })
  })
  afterEach(() => {
    uninstall?.()
    uninstall = null
    useStore.setState({ incidentId: null })
  })

  it('sameView: same event, workspace and listed hazard', () => {
    const now = { incident: '2026-a', flood: null, workspace: 'map' as const, hazard: 'fire' as const }
    expect(sameView('?incident=2026-a&t=1', now)).toBe(true)
    expect(sameView('?incident=2026-a&ws=forensic', now)).toBe(false)
    expect(sameView('?incident=2026-b', now)).toBe(false)
    expect(sameView('?flood=f', now)).toBe(false)
    const overview = { incident: null, flood: null, workspace: 'map' as const, hazard: 'flood' as const }
    expect(sameView('?hazard=flood', overview)).toBe(true)
    expect(sameView('', overview)).toBe(false)
  })

  it('Back from a page keeps the open fire and its time (the entry behind has an older ?t=)', () => {
    const b = fakeBrowser('/?ws=map&incident=2026-a&t=1720000000000', { fire3d: 1, incident: '2026-a', fromOverview: false })
    vi.stubGlobal('window', b.win)
    uninstall = installHistorySync()
    useStore.setState({ incidentId: '2026-a' })
    const setTimeMs = vi.fn()
    useStore.setState({ setTimeMs, manifest: { id: '2026-a', status: 'ready' } as never })
    openPage('glossary')
    b.win.history.back()
    expect(usePage.getState()).toEqual(CLOSED)
    expect(useStore.getState().incidentId).toBe('2026-a')
    expect(setTimeMs).not.toHaveBeenCalled()
    // Forward reopens the page (it pushed that entry, so closing it goes Back again)
    b.win.history.forward()
    expect(usePage.getState()).toEqual({ page: 'glossary', params: {}, pushed: true })
    closePage()
    expect(b.index()).toBe(0)
    expect(setTimeMs).not.toHaveBeenCalled()
  })

  it('an event opened while a page is open drops the page from its new entry', () => {
    const b = fakeBrowser('/?ws=map')
    vi.stubGlobal('window', b.win)
    uninstall = installHistorySync()
    openPage('scorecard')
    useStore.setState({ incidentId: '2026-a', incidentSource: 'picker' } as never)
    expect(b.entries).toHaveLength(3)
    expect(b.win.location.search).toBe('?ws=map&incident=2026-a')
    expect(pushedPageOf(b.entries[2].state)).toBeNull()
    expect(usePage.getState()).toEqual(CLOSED)
  })

  it('a replaced entry keeps its page marker (a page entry stays the page entry)', () => {
    const b = fakeBrowser('/?ws=map&incident=bad-id', { fire3d: 1, incident: 'bad-id', fromOverview: false })
    vi.stubGlobal('window', b.win)
    uninstall = installHistorySync()
    useStore.setState({ incidentId: 'bad-id' })
    openPage('glossary')
    // the not-found fallback replaces the entry
    useStore.setState({ incidentId: null, missingIncidentId: 'bad-id' })
    expect(b.entries).toHaveLength(2)
    expect(pushedPageOf(b.entries[1].state)).toBe('glossary')
    expect(b.win.location.search).toBe('?ws=map&page=glossary')
  })
})
