// The glossary page "Words explained" (brief 7, PLAN-7 §6.5 G2, §5.2 and §5.5; CONTRACT §18.3-18.4):
// ?page=glossary&term=<id>. A full page (ui/page/PageFrame.tsx: back button, h1, the two fixed lines) with
//   - a search ("Find a word"; Esc clears it, and closes the page only when it is already empty) and the count of words;
//   - the words in sections (glossaryTerms.ts GLOSSARY_GROUPS), each with its plain meaning, whose own glossary words
//     are dotted links to their entries (cross-links), and the official definition's link where an agency defines the
//     word. The two NWS fire-weather terms quote NWS's own words in a [data-verbatim] block, with the link, then the
//     plain line;
//   - ?term=<id>: the page scrolls to that word, marks it and moves focus to it (a dotted term on the page opens
//     another word in place: state/page.ts replaces the entry, so one Back still returns to the map);
//   - a section button scrolls to its heading and moves focus there, so Tab goes on into its words (review R8).
// Public lists none of the six model-only words (D17): not on the page, not in the search, not in the count; a link to
// one of them (?page=glossary&term=aifs) opens the page at its top with nothing marked (glossaryPageModel.ts).
import { ExternalLink, Search, X } from 'lucide-react'
import { useLayoutEffect, useState, type KeyboardEvent } from 'react'
import { usePage } from '../../state/page'
import { prefersReducedMotion } from '../hooks'
import { PageFrame } from '../page/PageFrame'
import {
  GLOSSARY_CLEAR,
  GLOSSARY_SEARCH_LABEL,
  GLOSSARY_SEARCH_PLACEHOLDER,
  GLOSSARY_SEARCH_TIP,
  GLOSSARY_SECTIONS_LABEL,
  GLOSSARY_SUBTITLE,
  GLOSSARY_TITLE,
  NEW_TAB,
  noMatch,
  quoteCaption,
  wordCount,
} from './glossaryCopy'
import { glossaryListing, glossaryTarget, jumpToSection, sectionAnchorId } from './glossaryPageModel'
import { officialLinkText, type GlossaryTerm } from './glossaryTerms'
import { termAnchorId, useGlossaryView } from './glossaryView'
import { TermText } from './TermText'
import '../../styles/glossary.css'

export { GLOSSARY_TITLE }

export default function GlossaryPage() {
  const view = useGlossaryView()
  const params = usePage((s) => s.params)
  const target = glossaryTarget(params.term, view)
  const [query, setQuery] = useState('')
  // the word to scroll to and mark; `n` changes on every new ?term= (the same word again scrolls again)
  const [scroll, setScroll] = useState<{ id: string | null; n: number }>({ id: target?.id ?? null, n: 0 })
  const [seenParams, setSeenParams] = useState(params)
  if (seenParams !== params) {
    // a new ?term= (a dotted term on the page, or a link): clear a search that would hide the word, then scroll to it
    setSeenParams(params)
    setScroll({ id: target?.id ?? null, n: scroll.n + 1 })
    if (target && query) setQuery('')
  }
  const listing = glossaryListing(view, query)
  useLayoutEffect(() => {
    if (!scroll.id) return
    const el = document.getElementById(termAnchorId(scroll.id))
    if (!el) return
    el.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    // after PageFrame has focused its h1 on open: focus the word, so a keyboard or screen-reader user starts there
    const raf = requestAnimationFrame(() => el.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(raf)
  }, [scroll])
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Escape' || !query) return
    // Esc clears the search first; with an empty search it closes the page (ui/page/PageHost.tsx)
    e.preventDefault()
    setQuery('')
  }
  // a section button scrolls to its heading and moves focus there (review R8)
  const jump = (id: string) => jumpToSection(document, id, !prefersReducedMotion())
  return (
    <PageFrame title={GLOSSARY_TITLE} subtitle={GLOSSARY_SUBTITLE}>
      <div className="gl-page" data-view={view}>
        <div className="gl-tools">
          <label className="gl-search" data-tip={GLOSSARY_SEARCH_TIP}>
            <span className="gl-search-label">{GLOSSARY_SEARCH_LABEL}</span>
            <span className="gl-search-box">
              <Search size={15} aria-hidden="true" className="gl-search-icon" />
              <input
                type="search"
                className="gl-search-input"
                value={query}
                placeholder={GLOSSARY_SEARCH_PLACEHOLDER}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKey}
              />
              {query && (
                <button type="button" className="gl-search-clear" aria-label={GLOSSARY_CLEAR} data-tip={GLOSSARY_CLEAR} onClick={() => setQuery('')}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </span>
          </label>
          <p className="gl-count" role="status" aria-live="polite">
            {wordCount(listing.shown, listing.total, listing.searching)}
          </p>
        </div>
        {!listing.searching && (
          <nav className="gl-nav" aria-label={GLOSSARY_SECTIONS_LABEL}>
            {listing.sections.map((s) => (
              <button key={s.id} type="button" className="gl-nav-btn" onClick={() => jump(sectionAnchorId(s.id))}>
                {s.title}
              </button>
            ))}
          </nav>
        )}
        {listing.shown === 0 && <p className="gl-empty">{noMatch(query)}</p>}
        {listing.sections.map((s) => (
          <section key={s.id} className="gl-section" aria-labelledby={sectionAnchorId(s.id)}>
            <h2 className="gl-section-title" id={sectionAnchorId(s.id)} tabIndex={-1}>
              {s.title}
            </h2>
            {s.terms.map((t) => (
              <GlossaryEntry key={t.id} term={t} marked={t.id === scroll.id} />
            ))}
          </section>
        ))}
      </div>
    </PageFrame>
  )
}

function OfficialLink({ term }: { term: GlossaryTerm }) {
  const o = term.official
  if (!o) return null
  const text = officialLinkText(o)
  return (
    <a className="gl-official" href={o.url} target="_blank" rel="noreferrer noopener" aria-label={`${text} ${NEW_TAB}`}>
      {text}
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  )
}

/** One word: its name, the official quote (when the issuer's own words are quoted) with its link, then the plain
 *  meaning with its own glossary words dotted (never the word itself). */
function GlossaryEntry({ term, marked }: { term: GlossaryTerm; marked: boolean }) {
  const quote = term.official?.quote
  const nameId = `${termAnchorId(term.id)}-name`
  return (
    <article className={`gl-entry${marked ? ' is-target' : ''}`} id={termAnchorId(term.id)} tabIndex={-1} aria-labelledby={nameId} data-term-entry={term.id}>
      <h3 className="gl-name" id={nameId}>
        {term.name}
      </h3>
      {quote && term.official && (
        <figure className="gl-quote">
          <blockquote data-verbatim="" cite={term.official.url}>
            “{quote}”
          </blockquote>
          <figcaption>
            {quoteCaption(term.official.issuer, term.official.quotedOn)} <OfficialLink term={term} />
          </figcaption>
        </figure>
      )}
      <p className="gl-def">
        <TermText text={term.definition} exclude={[term.id]} />
      </p>
      {!quote && <OfficialLink term={term} />}
    </article>
  )
}
