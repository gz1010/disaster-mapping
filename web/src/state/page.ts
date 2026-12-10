// Full pages over the app (brief 7, PLAN-7 §5.2, CONTRACT §18): ?page=scorecard or ?page=glossary opens a page that
// covers the whole window, rendered by ui/page/PageHost.tsx through a portal on document.body. The app underneath stays
// mounted (map, camera, event and time kept) and is inert while the page is open.
//   - Opening a page is a navigation: one pushState entry (?page= and its own parameters, every other parameter kept),
//     so the browser's Back closes it. A page opened over a page replaces it: one Back still returns to the view.
//   - closePage() (the page's back button, Esc): history.back() when this page pushed its entry, else (a link or a
//     reload that started on the page) a replaceState without the page parameters, so Back never leads to the page.
//   - Back / Forward: state/history.ts calls applyPageLocation(); a step that only opens or closes a page keeps the view
//     as it is (no time or event reset).
//   - ?term= (glossary) and ?model= (scorecard) are the pages' own parameters; unknown ?page= values are ignored.
// A leaf module (zustand only): history.ts, runtime.ts and workspace.ts import it, never the other way round.
import { create } from 'zustand'

export type PageId = 'scorecard' | 'glossary'
export const PAGE_IDS: readonly PageId[] = ['scorecard', 'glossary']
/** Every address parameter a page owns (no `tab`: the scorecard has no tabs, N9). */
export const PAGE_PARAMS = ['page', 'term', 'model'] as const

export interface PageParams {
  term?: string
  model?: string
}

export interface PageLocation {
  page: PageId | null
  params: PageParams
}

export interface PageState extends PageLocation {
  /** This page pushed its history entry (closing it goes Back). False for a page opened by a link or a reload of one. */
  pushed: boolean
}

export function parsePageId(v: unknown): PageId | null {
  return typeof v === 'string' && (PAGE_IDS as readonly string[]).includes(v) ? (v as PageId) : null
}

/** The page of a query string and its own parameters. An unknown or missing ?page= is no page (and no parameters). */
export function parsePageParams(search: string): PageLocation {
  const q = new URLSearchParams(search)
  const page = parsePageId(q.get('page'))
  if (!page) return { page: null, params: {} }
  const params: PageParams = {}
  const term = q.get('term')?.trim()
  const model = q.get('model')?.trim()
  if (term) params.term = term
  if (model) params.model = model
  return { page, params }
}

/** The address with page `loc` (page null = no page parameters); every other parameter is kept. Path + query + hash. */
export function pageUrl(href: string, loc: PageLocation): string {
  const u = new URL(href)
  for (const k of PAGE_PARAMS) u.searchParams.delete(k)
  if (loc.page) {
    u.searchParams.set('page', loc.page)
    if (loc.params.term) u.searchParams.set('term', loc.params.term)
    if (loc.params.model) u.searchParams.set('model', loc.params.model)
  }
  return `${u.pathname}${u.search}${u.hash}`
}

/** history.state of an entry this app wrote (state/history.ts HistoryEntryState; repeated here so this module stays a
 *  leaf). `page` is set only on an entry a page pushed; entries from before brief 7 have none and still parse. */
interface EntryLike {
  fire3d: 1
  incident: string | null
  flood?: string | null
  fromOverview: boolean
  page?: PageId | null
}

function isEntry(v: unknown): v is EntryLike {
  return typeof v === 'object' && v != null && (v as { fire3d?: unknown }).fire3d === 1
}

/** The page whose open pushed this history entry, else null (no page, a linked page, or an entry from before brief 7). */
export function pushedPageOf(state: unknown): PageId | null {
  return isEntry(state) ? parsePageId(state.page) : null
}

/** The page of the address bar's entry. */
export function pageStateOf(search: string, historyState: unknown): PageState {
  const loc = parsePageParams(search)
  return { ...loc, pushed: loc.page != null && pushedPageOf(historyState) != null }
}

function fromWindow(): PageState {
  if (typeof window === 'undefined') return { page: null, params: {}, pushed: false }
  return pageStateOf(window.location.search, window.history.state)
}

/** The open page. Starts from the address bar, so a reload or a link with ?page= opens it. */
export const usePage = create<PageState>()(() => fromWindow())

export function pageOpen(): boolean {
  return usePage.getState().page != null
}

// ---------------------------------------------------------------------------------------------------------------------
// The address bar's throttled syncs (state/runtime.ts useUrlSync, state/workspace.ts useWorkspaceUrlSync) register a
// flush here, so the entry a page pushes over holds the current view (its time, preset, layers) when Back returns to it.

const flushers = new Set<() => void>()

/** Register a function that writes a pending address-bar update at once. Returns the unregister. */
export function registerUrlFlush(fn: () => void): () => void {
  flushers.add(fn)
  return () => {
    flushers.delete(fn)
  }
}

function flushUrl(): void {
  for (const f of [...flushers]) f()
}

// ---------------------------------------------------------------------------------------------------------------------

/** The control that opened the page (focus returns to it on close). */
let opener: HTMLElement | null = null
/** closePage() went Back: the next popstate is that step (page only). */
let awaitingBack = false

function activeControl(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const el = document.activeElement as HTMLElement | null
  return el && el !== document.body && typeof el.focus === 'function' ? el : null
}

/** The control that opened the current page, once (ui/page/PageHost.tsx restores focus to it). */
export function takePageOpener(): HTMLElement | null {
  const el = opener
  opener = null
  return el
}

/** Open page `id`. From the view: a new history entry (?page= and its parameters, every other parameter kept), and the
 *  focused control is remembered as the opener. Over another page: that page's entry is replaced. */
export function openPage(id: PageId, params: PageParams = {}): void {
  const cur = usePage.getState()
  const loc: PageLocation = { page: id, params: { ...params } }
  if (cur.page == null) opener = activeControl()
  if (typeof window === 'undefined') {
    usePage.setState({ ...loc, pushed: false })
    return
  }
  const st: unknown = window.history.state
  if (cur.page != null) {
    // a page over a page: the same entry, so one Back still returns to the view
    window.history.replaceState(cur.pushed && isEntry(st) ? { ...st, page: id } : st, '', pageUrl(window.location.href, loc))
    usePage.setState({ ...loc, pushed: cur.pushed })
    return
  }
  awaitingBack = false
  flushUrl()
  const q = new URLSearchParams(window.location.search)
  const now: unknown = window.history.state
  const base: EntryLike = isEntry(now)
    ? now
    : { fire3d: 1, incident: q.get('incident') || null, flood: q.get('incident') ? null : q.get('flood') || null, fromOverview: false }
  // "All fires" / "All floods" never go Back from a page entry (fromOverview false): Back from it is the view itself
  const entry: EntryLike = { ...base, fromOverview: false, page: id }
  window.history.pushState(entry, '', pageUrl(window.location.href, loc))
  usePage.setState({ ...loc, pushed: true })
}

/** Close the open page: Back when it pushed its entry, else the address loses the page parameters in place. */
export function closePage(): void {
  const cur = usePage.getState()
  if (cur.page == null) return
  usePage.setState({ page: null, params: {}, pushed: false })
  if (typeof window === 'undefined') return
  const st: unknown = window.history.state
  if (cur.pushed && pushedPageOf(st) != null) {
    awaitingBack = true
    window.history.back()
    return
  }
  window.history.replaceState(isEntry(st) ? { ...st, page: null } : st, '', pageUrl(window.location.href, { page: null, params: {} }))
}

/** The page goes without a history step: another event was opened while it was open (its new entry has no page). */
export function dropPage(): void {
  if (usePage.getState().page == null) return
  awaitingBack = false
  usePage.setState({ page: null, params: {}, pushed: false })
}

/** Back / Forward (state/history.ts): the page of the entry now in the address bar. Returns true when this step opened,
 *  closed or changed a page (the caller then keeps the view when the entry's event is the one already open). */
export function applyPageLocation(): boolean {
  const expected = awaitingBack
  awaitingBack = false
  const next = fromWindow()
  const cur = usePage.getState()
  const changed = next.page !== cur.page
  if (changed || next.pushed !== cur.pushed || JSON.stringify(next.params) !== JSON.stringify(cur.params)) usePage.setState(next)
  return changed || expected
}
