// The full pages (brief 7, PLAN-7 §5.2): one lazy module each, loaded when its ?page= first opens. Each default export
// renders its own PageFrame (ui/page/PageFrame.tsx) with its title. Owners: the scorecard web-scorecard, the glossary
// web-glossary-cards.
// React.lazy keeps a failed load for good, so a page whose module could not be fetched (offline, or an old tab after a
// new deploy) gets a fresh lazy entry here: the next open, or "Try again" on the error frame (PageHost.tsx, review R2),
// fetches it again.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { PageId } from '../../state/page'

type PageModule = { default: ComponentType }
type PageLoad = () => Promise<PageModule>

/** A page's loader: when its module fails to load, the page's entry in PAGES is replaced by a fresh lazy component
 *  (so the page can be loaded again), and the error goes on to the page's error boundary. */
export function pageLoader(id: PageId, load: PageLoad): PageLoad {
  return () =>
    load().catch((e: unknown) => {
      PAGES[id] = lazy(pageLoader(id, load))
      throw e
    })
}

export const PAGES: Record<PageId, LazyExoticComponent<ComponentType>> = {
  scorecard: lazy(pageLoader('scorecard', () => import('../scorecard/ScorecardPage'))),
  glossary: lazy(pageLoader('glossary', () => import('../glossary/GlossaryPage'))),
}
