// The full-page layer (brief 7, PLAN-7 §5.2; critique F19). Mounted once in App.tsx, above both workspaces. While a
// page is open (state/page.ts usePage):
//   - the page renders through a portal on document.body, beside the app root (#root) and never inside it;
//   - the app root gets `inert` and aria-hidden="true": nothing under the page takes focus, clicks or screen-reader
//     attention, and it stays mounted (the map, its camera, the open event and the time are kept). PLAN-7 names the
//     map's `div.mw`; #root is its parent and also covers the Forensic workspace. Tooltips (TooltipLayer) and popovers
//     render through their own portals on document.body, so they work on the page. Toasts stay inside the root: still
//     visible and still closing themselves, but their close button cannot be pressed while a page is open (accepted);
//   - focus lands on the page's h1 (PageFrame), Tab and Shift+Tab stay inside the page, Esc closes it, and no key
//     reaches the app's window shortcuts (ui/page/focus.ts);
//   - on close, focus returns to the control that opened the page (state/page.ts takePageOpener), else to the "More"
//     menu button (data-app-menu-trigger).
// Styles: styles/page.css (the layer sits at --z-popover: a popover opened later from the page, toasts and tooltips
// stay above it).
import { Suspense, useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { closePage, takePageOpener, usePage, type PageId } from '../../state/page'
import { Spinner } from '../controls'
import { inertApp, OPENER_FALLBACK, pageKeyAction, restoreFocus, trapTab } from './focus'
import { PageFrame } from './PageFrame'
import { PAGE_TITLE_ID } from './pageText'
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

/** The layer itself (exported for tests): the dialog with the page's keyboard rules and the lazy page inside. */
export function PageLayer({ page }: { page: PageId }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const Page = PAGES[page]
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
      <Suspense fallback={<PageLoading />}>
        <Page />
      </Suspense>
    </div>
  )
}

/** The open page, if any, over the whole window (portal on document.body). */
export function PageHost() {
  const page = usePage((s) => s.page)
  usePageModality(page != null)
  if (page == null || typeof document === 'undefined') return null
  return createPortal(<PageLayer page={page} />, document.body)
}
