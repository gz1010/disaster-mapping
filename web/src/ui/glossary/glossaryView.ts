// Which glossary words a view lists, and the links of dotted terms (brief 7, PLAN-7 §6.5, D17; ui/glossary/Term.tsx,
// withTerms.tsx, GlossaryPage.tsx). Kept apart from the components so React's fast refresh keeps working.
import { pageUrl } from '../../state/page'
import { useWorkspace, type Preset, type Workspace } from '../../state/workspace'
import type { GlossaryView } from './glossaryTerms'

/** The glossary view of the app's view: Forensic, else the map's preset (Public or Command). Public is the map with
 *  preset=public, as the "More" menu reads it (ui/menu/AppMenu.tsx). */
export function glossaryViewOf(workspace: Workspace, preset: Preset): GlossaryView {
  return workspace === 'forensic' ? 'forensic' : preset
}

export function useGlossaryView(): GlossaryView {
  return useWorkspace((s) => glossaryViewOf(s.workspace, s.preset))
}

/** The address of the glossary at a term, every other parameter kept (a dotted term's href: opening it in a new tab
 *  opens the same view with the glossary over it). */
export function termHref(id: string): string {
  const loc = { page: 'glossary' as const, params: { term: id } }
  if (typeof window === 'undefined' || !window.location?.href) return `?page=glossary&term=${encodeURIComponent(id)}`
  return pageUrl(window.location.href, loc)
}

/** The element id of a term on the glossary page. */
export function termAnchorId(id: string): string {
  return `gl-term-${id}`
}
