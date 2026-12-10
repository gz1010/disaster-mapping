// A dotted term (brief 7, PLAN-7 §6.5 G2; CONTRACT §18.4): the word keeps its text and gets a dotted underline; its
// tooltip is the first sentence of the definition (ui/Tooltip.tsx, data-tip); a click or Enter opens the glossary at
// that term (?page=glossary&term=<id>, a history entry, so Back returns).
//   - A link, not a button: a middle click or Ctrl/Cmd click opens the same view with the glossary in a new tab; inside
//     a row or a chip its click never reaches the row.
//   - `inControl`: the text is a control's own name (a layer row's <label> or toggle button, whose whole name is often
//     the word: "Perimeters", "Observed fire"). A link there would take the row's click (and is invalid inside a
//     <button>), so the word is a dotted <span> with the same tooltip and the click stays the row's. The row's "i" card
//     (ui/layerinfo/) opens the glossary at that word and its lines are dotted links.
// Never inside official words: a term rendered inside a [data-verbatim] element shows plain text. A term not listed in
// the current view (the six model-only terms in Public, D17) and an unknown id show plain text too.
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { openPage } from '../../state/page'
import { glossaryTerm, termInView, termTip } from './glossaryTerms'
import { termHref, useGlossaryView } from './glossaryView'
import '../../styles/glossary.css'

export function Term({ id, children, inControl = false }: { id: string; children?: ReactNode; inControl?: boolean }) {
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
  if (inControl)
    return (
      <span ref={setRef} className="gl-term is-in-control" data-tip={termTip(term)} data-term={id}>
        {children}
      </span>
    )
  return (
    <a ref={setRef} className="gl-term" href={termHref(id)} data-tip={termTip(term)} data-term={id} onClick={onClick}>
      {children}
    </a>
  )
}
