// Words of the glossary page and its menu item (brief 7, PLAN-7 §6.5, exact text where the plan gives it). The terms
// themselves are in glossaryTerms.ts.

export const GLOSSARY_TITLE = 'Words explained'
export const GLOSSARY_SUBTITLE = 'Plain meanings of the words this map uses. Official terms link to the agency that defines them.'
export const GLOSSARY_SEARCH_LABEL = 'Find a word'
export const GLOSSARY_SEARCH_PLACEHOLDER = 'perimeter, ensemble, flood stage…'
export const GLOSSARY_SEARCH_TIP = 'Type part of a word or of its meaning. Esc clears the search.'
export const GLOSSARY_SECTIONS_LABEL = 'Sections'
export const GLOSSARY_CLEAR = 'Clear the search'

/** "No word matches “{q}”." */
export function noMatch(q: string): string {
  return `No word matches “${q.trim()}”.`
}

/** The count next to the search: every word listed in this view, or the matches of the search. */
export function wordCount(shown: number, total: number, searching: boolean): string {
  const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`
  return searching ? `${shown} of ${words(total)}` : words(total)
}

/** "Official definition: {issuer}" (PLAN-7 §6.5), unless the link has words of its own. */
export function officialLink(issuer: string, label?: string): string {
  return label ?? `Official definition: ${issuer}`
}

/** The line under a quoted official definition: whose words they are and when they were copied. */
export function quoteCaption(issuer: string, isoDay: string | undefined): string {
  const day = isoDay ? fmtIsoDay(isoDay) : null
  return `${issuer}'s own words${day ? `, copied ${day}` : ''}.`
}

/** Opens in a new tab (the link's accessible name ends with it). */
export const NEW_TAB = '(opens in a new tab)'

export const MENU_LABEL = 'Words explained (glossary)'
export const MENU_SUB = 'About 60 words, from perimeter to ensemble'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-10" → "Dec 10, 2026" (a calendar day: no time zone). */
export function fmtIsoDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  return `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${Number(m[3])}, ${m[1]}`
}
