// The full pages (brief 7, PLAN-7 §5.2): one lazy module each, loaded when its ?page= first opens. Each default export
// renders its own PageFrame (ui/page/PageFrame.tsx) with its title. Owners: the scorecard web-scorecard, the glossary
// web-glossary-cards.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { PageId } from '../../state/page'

export const PAGES: Record<PageId, LazyExoticComponent<ComponentType>> = {
  scorecard: lazy(() => import('../scorecard/ScorecardPage')),
  glossary: lazy(() => import('../glossary/GlossaryPage')),
}
