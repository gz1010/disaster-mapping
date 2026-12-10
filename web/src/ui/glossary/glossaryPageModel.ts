// What the glossary page lists (brief 7, PLAN-7 §6.5 and §5.5; ui/glossary/GlossaryPage.tsx). Pure: the page's
// sections for a view and a search, its count, and the term a ?term= link scrolls to.
//   - The view decides the list: Public leaves out the six model-only terms (D17), from the page, its search and its
//     count alike.
//   - A ?term= id that is unknown, or hidden in this view (?page=glossary&term=aifs in Public), is no target: the page
//     opens at its top with nothing marked.
import { GLOSSARY_GROUPS, searchTerms, termsForView, visibleTerm, type GlossaryGroup, type GlossaryTerm, type GlossaryView } from './glossaryTerms'

export interface GlossarySection {
  id: GlossaryGroup
  title: string
  terms: GlossaryTerm[]
}

export interface GlossaryListing {
  /** The sections with at least one term to show, in page order. */
  sections: GlossarySection[]
  /** Terms shown (after the search). */
  shown: number
  /** Terms listed in this view. */
  total: number
  /** A search is typed (not only spaces). */
  searching: boolean
}

export function glossaryListing(view: GlossaryView, query: string): GlossaryListing {
  const listed = termsForView(view)
  const searching = query.trim().length > 0
  const found = searching ? searchTerms(listed, query) : listed
  const sections = GLOSSARY_GROUPS.map((g) => ({ id: g.id, title: g.title, terms: found.filter((t) => t.group === g.id) })).filter((s) => s.terms.length > 0)
  return { sections, shown: found.length, total: listed.length, searching }
}

/** The term a ?term= link opens the page at, or null (no id, an unknown id, or a term hidden in this view). */
export function glossaryTarget(termParam: string | null | undefined, view: GlossaryView): GlossaryTerm | null {
  return visibleTerm(termParam?.trim().toLowerCase() || null, view)
}

/** The element id of a section heading on the page. */
export function sectionAnchorId(id: GlossaryGroup): string {
  return `gl-group-${id}`
}
