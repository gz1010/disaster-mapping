// A layer's "i" card (brief 7, PLAN-7 §6.5 "Layer cards", §7.4 M2-M3; CONTRACT §18.4): the layer's name, its tabs
// (layerInfoTabs: only "How to read" now; web-data-health adds "Source" here) and the three fixed lines Is / Is not /
// How old (ui/layerinfo/howToRead.ts), the last ending "Shown: {time}" when the row knows the layer's own time. The lines
// carry dotted glossary words (one local Set per card, so a word is marked once across the three lines; never a Set
// shared between child renders, which StrictMode runs twice).
//   - Wide screens: the shared Popover (ui/controls.tsx): next to the "i", closed by Esc, a click outside or the close
//     button; it is non-modal (Tab can leave it).
//   - Phones (NARROW_QUERY): a bottom sheet over a dimmed backdrop, modal: Tab and Shift+Tab stay inside, Esc, the
//     close button or a tap on the backdrop close it.
//   - Both carry the `.popover` class, so the app's own Esc handlers (drawers, fire card, page) and its rotation keys
//     stand down while a card is open (App.tsx, state/runtime.ts).
//   - Focus: the card's title on open (keyboard users hear the layer's name first); on close, back to the "i" when focus
//     was inside the card or nowhere (ui/page/focus.ts restoreFocus).
//   - Under the lines, "Words explained: {word} ›" opens the glossary at the row's own word when its name has one (a
//     toggle row's name is a dotted tip only, its click stays the row's: ui/glossary/Term.tsx inControl). A dotted
//     word or that link opens the glossary page, and the card closes under it. Just before, focus moves to the "i"
//     (cardFocus.ts focusOpenerFirst, review R1): the page remembers the focused control and gives focus back to it
//     when it closes, and the "i" stays in the document while the link closes with the card.
//   - Motion: the sheet slides up only when the reader has not asked for reduced motion (styles/layerinfo.css).
import { X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { openPage, usePage } from '../../state/page'
import { GLOSSARY_TITLE } from '../glossary/glossaryCopy'
import { glossaryTerm } from '../glossary/glossaryTerms'
import { TermPieces } from '../glossary/TermText'
import { termHref, useGlossaryView } from '../glossary/glossaryView'
import { Popover } from '../controls'
import { useDismiss } from '../hooks'
import { restoreFocus, trapTab } from '../page/focus'
import { NARROW_QUERY, useMediaQuery } from '../shell/hooks'
import { focusOpenerFirst, opensInPlace } from './cardFocus'
import { cardLines, cardTermOf } from './cardLines'
import { CLOSE_CARD } from './howToRead'
import { layerInfoTabs, type LayerInfoKey, type LayerInfoTab, type LayerInfoTabId } from './layerInfoKeys'
import '../../styles/layerinfo.css'

export interface LayerInfoCardProps {
  layer: LayerInfoKey
  /** The row's own name for the layer (the card's title). */
  label: string
  /** The layer's own time, already formatted in the view's zone and clock ("Dec 9, 4:10 PM PST"). */
  shown?: string | null
  /** The "i" that opened the card (placement; focus returns to it). */
  anchor: RefObject<HTMLElement | null>
  onClose: () => void
}

/** The card's width on wide screens (px). */
export const CARD_WIDTH = 320

export function LayerInfoCard(props: LayerInfoCardProps) {
  const narrow = useMediaQuery(NARROW_QUERY)
  // a dotted word opened the glossary over the app: the card closes under it
  const pageOpen = usePage((s) => s.page != null)
  const { onClose } = props
  useEffect(() => {
    if (pageOpen) onClose()
  }, [pageOpen, onClose])
  return narrow ? <CardSheet {...props} /> : <CardPopover {...props} />
}

function HowToReadPanel({ layer, label, shown }: { layer: LayerInfoKey; label: string; shown?: string | null }) {
  const view = useGlossaryView()
  const word = cardTermOf(label, view)
  const term = word ? glossaryTerm(word) : null
  const onWord = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!word || !opensInPlace(e)) return
    e.preventDefault()
    openPage('glossary', { term: word })
  }
  return (
    <>
      <dl className="li-lines">
        {cardLines(layer, shown, view).map((l) => (
          <div key={l.key} className={`li-line is-${l.key}`}>
            <dt>{l.label}</dt>
            <dd>
              <TermPieces pieces={l.pieces} />
            </dd>
          </div>
        ))}
      </dl>
      {word && term && (
        <p className="li-more">
          <a href={termHref(word)} onClick={onWord}>
            {GLOSSARY_TITLE}: {term.name} ›
          </a>
        </p>
      )}
    </>
  )
}

/** One tab's content. web-data-health adds the Source tab's panel here (PLAN-7 §7.8). */
function TabPanel({ tab, layer, label, shown }: { tab: LayerInfoTabId; layer: LayerInfoKey; label: string; shown?: string | null }): ReactNode {
  if (tab === 'how') return <HowToReadPanel layer={layer} label={label} shown={shown} />
  return null
}

/** Left / Right / Home / End move among the tabs (the tab pattern's roving focus). */
function nextTab(tabs: readonly LayerInfoTab[], current: LayerInfoTabId, key: string): LayerInfoTabId | null {
  const i = tabs.findIndex((t) => t.id === current)
  if (i < 0 || tabs.length < 2) return null
  if (key === 'ArrowRight') return tabs[(i + 1) % tabs.length].id
  if (key === 'ArrowLeft') return tabs[(i - 1 + tabs.length) % tabs.length].id
  if (key === 'Home') return tabs[0].id
  if (key === 'End') return tabs[tabs.length - 1].id
  return null
}

/** The card's content (title, close, tabs and the tab's panel); the popover and the sheet hold it. */
export function LayerInfoCardBody({
  layer,
  label,
  shown,
  anchor,
  onClose,
  titleId,
  titleRef,
}: Omit<LayerInfoCardProps, 'anchor'> & { anchor?: RefObject<HTMLElement | null>; titleId: string; titleRef: RefObject<HTMLHeadingElement | null> }) {
  const tabs = layerInfoTabs(layer)
  const [tab, setTab] = useState<LayerInfoTabId>(tabs[0]?.id ?? 'how')
  const base = useId()
  const tabId = (t: LayerInfoTabId) => `${base}-tab-${t}`
  const panelId = (t: LayerInfoTabId) => `${base}-panel-${t}`
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextTab(tabs, tab, e.key)
    if (!next) return
    e.preventDefault()
    setTab(next)
    document.getElementById(tabId(next))?.focus()
  }
  const many = tabs.length > 1
  // a dotted word or "Words explained" opens the glossary: the "i" takes focus first (capture: before Term's own click)
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    focusOpenerFirst(e.target, e, anchor?.current)
  }
  return (
    <div className="li-body" data-layer-card={layer} onClickCapture={onClickCapture}>
      <header className="li-head">
        <h2 className="li-title" id={titleId} ref={titleRef} tabIndex={-1}>
          {label}
        </h2>
        <button type="button" className="li-close" aria-label={`${CLOSE_CARD}: ${label}`} data-tip={`${CLOSE_CARD} (Esc)`} onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </button>
      </header>
      {many ? (
        <div className="li-tabs" role="tablist" aria-label={label}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={tabId(t.id)}
              className="li-tab"
              aria-selected={t.id === tab}
              aria-controls={panelId(t.id)}
              tabIndex={t.id === tab ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={onTabKey}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="li-tab-one">{tabs[0]?.label}</p>
      )}
      <div className="li-panel" role={many ? 'tabpanel' : undefined} id={panelId(tab)} aria-labelledby={many ? tabId(tab) : undefined}>
        <TabPanel tab={tab} layer={layer} label={label} shown={shown} />
      </div>
    </div>
  )
}

/** The title takes focus once the card is shown (the popover is placed, and visible, a frame after it mounts); focus
 *  returns to the "i" on close when it was inside the card or nowhere. */
function useCardFocus(cardRef: RefObject<HTMLElement | null>, titleRef: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const card = cardRef.current
    const opener = anchor.current
    const raf = requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
    return () => {
      cancelAnimationFrame(raf)
      const a = document.activeElement
      const box = card?.closest('.popover') ?? card
      if (a == null || a === document.body || (box != null && box.contains(a))) restoreFocus(opener)
    }
    // the refs are stable RefObjects; this runs once per card
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

function CardPopover(props: LayerInfoCardProps) {
  const titleId = useId()
  const cardRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  useCardFocus(cardRef, titleRef, props.anchor)
  return (
    <Popover anchor={props.anchor} open onClose={props.onClose} placement="bottom-start" width={CARD_WIDTH} className="li-card" label={props.label}>
      <div ref={cardRef} className="li-pop">
        <LayerInfoCardBody {...props} titleId={titleId} titleRef={titleRef} />
      </div>
    </Popover>
  )
}

function CardSheet(props: LayerInfoCardProps) {
  const titleId = useId()
  const cardRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  // a tap on the backdrop (outside the sheet) or Esc closes it
  useDismiss(true, [cardRef, props.anchor], props.onClose)
  useCardFocus(cardRef, titleRef, props.anchor)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (cardRef.current) trapTab(cardRef.current, e.shiftKey)
  }
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="li-sheet-layer">
      <div className="li-backdrop" aria-hidden="true" />
      <div ref={cardRef} className="popover li-card li-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <span className="li-handle" aria-hidden="true" />
        <LayerInfoCardBody {...props} titleId={titleId} titleRef={titleRef} />
      </div>
    </div>,
    document.body,
  )
}
