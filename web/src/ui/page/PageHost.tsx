// The full-page layer (brief 7, PLAN-7 §5.2; critique F19). Mounted once in App.tsx, above both workspaces. While a
// page is open (state/page.ts usePage):
//   - the page renders through a portal on document.body, beside the app root (#root) and never inside it;
//   - the app root gets `inert` and aria-hidden="true": nothing under the page takes focus, clicks or screen-reader
//     attention, and it stays mounted (the map, its camera, the open event and the time are kept). PLAN-7 names the
//     map's `div.mw`; #root is its parent and also covers the Forensic workspace. Tooltips (TooltipLayer) and popovers
//     render through their own portals on document.body, so they work on the page;
//   - toasts show on the page too (review R3): the app's own toast stack sits inside #root, under the page, so the layer
//     renders the same stack (ui/Overlays.tsx Toasts) at its bottom edge, where it can be read, announced and closed;
//   - focus lands on the page's h1 (PageFrame), Tab and Shift+Tab stay inside the page, Esc closes it, and no key
//     reaches the app's window shortcuts (ui/page/focus.ts);
//   - on close, focus returns to the control that opened the page (state/page.ts takePageOpener), else to the "More"
//     menu button (data-app-menu-trigger);
//   - the layer is keyed by the page: a page opened over another page starts at its top (review R6);
//   - an error boundary holds each page (review R2): a page whose module cannot be fetched (offline, or an old tab after
//     a new deploy) or that fails while drawing shows a short notice with "Try again" in the same frame, instead of
//     taking the whole app down (React passes errors up through portals).
// Styles: styles/page.css (the layer sits at --z-popover: a popover opened later from the page and tooltips stay above
// it).
import { RotateCcw } from 'lucide-react'
import { Component, Suspense, useLayoutEffect, useRef, type ErrorInfo, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { closePage, takePageOpener, usePage, type PageId } from '../../state/page'
import { Spinner } from '../controls'
import { Toasts } from '../Overlays'
import { inertApp, OPENER_FALLBACK, pageKeyAction, restoreFocus, trapTab } from './focus'
import { PageFrame } from './PageFrame'
import { PAGE_FAILED, PAGE_FAILED_TITLE, PAGE_RETRY, PAGE_TITLE_ID } from './pageText'
import { PAGES } from './pages'

/** The app root inert while a page is open; on close, focus back to the opener (the root first loses `inert`). */
function usePageModality(open: boolean): void {
  useLayoutEffect(() => {
    if (!open || typeof document === 'undefined') return
    const undo = inertApp(document)
    return () => {
      undo()
      const opener = takePageOpener()
      if (restoreFocus(opener)) return
      const fallback = [...document.querySelectorAll<HTMLElement>(OPENER_FALLBACK)].find((el) => el.getClientRects().length > 0)
      restoreFocus(fallback)
    }
  }, [open])
}

function PageLoading() {
  return (
    <PageFrame title="Loading…">
      <p className="page-loading">
        <Spinner size={12} /> Loading this page…
      </p>
    </PageFrame>
  )
}

/** The notice of a page that could not open (review R2), in the usual frame: back button, title, fixed lines. */
export function PageFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <PageFrame title={PAGE_FAILED_TITLE}>
      <div className="page-failed" role="alert">
        <p>{PAGE_FAILED}</p>
        <button type="button" className="page-retry" onClick={onRetry}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>{PAGE_RETRY}</span>
        </button>
      </div>
    </PageFrame>
  )
}

/** The page itself inside its error boundary (review R2). On an error it shows PageFailed; "Try again" draws the page
 *  again, reading PAGES afresh (a module that failed to load is fetched again: pages.ts). */
export class PageContent extends Component<{ page: PageId }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[page] could not open', error, info.componentStack)
  }

  retry = () => this.setState({ failed: false })

  render() {
    if (this.state.failed) return <PageFailed onRetry={this.retry} />
    const Page = PAGES[this.props.page]
    return (
      <Suspense fallback={<PageLoading />}>
        <Page />
      </Suspense>
    )
  }
}

/** The layer itself (exported for tests): the dialog with the page's keyboard rules and the lazy page inside. */
export function PageLayer({ page }: { page: PageId }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const action = pageKeyAction({
      key: e.key,
      shift: e.shiftKey,
      mod: e.ctrlKey || e.altKey || e.metaKey,
      handled: e.defaultPrevented,
      popover: typeof document !== 'undefined' && document.querySelector('.popover') != null,
    })
    if (action === 'pass') return
    // no key typed on the page reaches the app's window shortcuts underneath
    e.stopPropagation()
    if (action === 'close') {
      e.preventDefault()
      closePage()
    } else if (action === 'tab' && ref.current) {
      e.preventDefault()
      trapTab(ref.current, e.shiftKey)
    }
  }
  return (
    <div className="page-layer" role="dialog" aria-modal="true" aria-labelledby={PAGE_TITLE_ID} tabIndex={-1} ref={ref} onKeyDown={onKeyDown} data-page={page}>
      <PageContent page={page} />
      {/* the toasts, readable on the page (review R3): a zero-height strip held at the layer's bottom edge */}
      <div className="page-toasts">
        <Toasts />
      </div>
    </div>
  )
}

/** The open page, if any, over the whole window (portal on document.body). Keyed by the page: a page opened over another
 *  page gets a fresh layer, scrolled to its top, with a clean error boundary (review R6). */
export function PageHost() {
  const page = usePage((s) => s.page)
  usePageModality(page != null)
  if (page == null || typeof document === 'undefined') return null
  return createPortal(<PageLayer key={page} page={page} />, document.body)
}
