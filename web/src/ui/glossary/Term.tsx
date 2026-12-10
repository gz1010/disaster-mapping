// A dotted term (brief 7, PLAN-7 §6.5 G2; CONTRACT §18.4): the word keeps its text and gets a dotted underline; its
// tooltip is the first sentence of the definition (ui/Tooltip.tsx, data-tip); a click or Enter opens the glossary at
// that term (?page=glossary&term=<id>, a history entry, so Back returns).
//   - A link, not a button: it is valid inside a <label> (a layer row's text), where a click on it opens the glossary
//     and never toggles the layer, and a middle click or Ctrl/Cmd click opens the same view with the glossary in a new
//     tab.
//   - `inButton`: inside a <button> (Forensic's layer rows, whose label is the row's toggle) a link would be invalid
//     HTML, so the word is a dotted <span> with the same tooltip; a pointer click on it opens the glossary and does not
//     toggle the row. Keyboard users reach the same words through the row's "i" card (ui/layerinfo/), whose lines are
//     dotted links.
// Never inside official words: a term rendered inside a [data-verbatim] element shows plain text. A term not listed in
// the current view (the six model-only terms in Public, D17) and an unknown id show plain text too.
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { openPage } from '../../state/page'
import { glossaryTerm, termInView, termTip } from './glossaryTerms'
import { termHref, useGlossaryView } from './glossaryView'
import '../../styles/glossary.css'

export function Term({ id, children, inButton = false }: { id: string; children: ReactNode; inButton?: boolean }) {
  const view = useGlossaryView()
  const ref = useRef<Element | null>(null)
  const setRef = (el: Element | null) => {
    ref.current = el
  }
  const [verbatim, setVerbatim] = useState(false)
  useLayoutEffect(() => {
    if (ref.current?.closest('[data-verbatim]')) setVerbatim(true)
  }, [])
  const term = glossaryTerm(id)
  if (!term || !termInView(term, view) || verbatim) return <>{children}</>
  const onClick = (e: MouseEvent<HTMLElement>) => {
    // a new tab or window keeps the browser's own behaviour
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    // inside a <label>: no toggle of its control; inside a row, a chip or a button: no row action
    e.preventDefault()
    e.stopPropagation()
    openPage('glossary', { term: id })
  }
  if (inButton)
    return (
      <span ref={setRef} className="gl-term is-in-button" data-tip={termTip(term)} data-term={id} onClick={onClick}>
        {children}
      </span>
    )
  return (
    <a ref={setRef} className="gl-term" href={termHref(id)} data-tip={termTip(term)} data-term={id} onClick={onClick}>
      {children}
    </a>
  )
}
