// Focus on the way from a layer card to the glossary and back (brief 7, PLAN-7 §7.4 M3; review R1). A dotted word or
// "Words explained: {word} ›" in a card opens the glossary page. state/page.ts openPage remembers the focused control
// as the page's opener, and ui/page/PageHost.tsx gives focus back to it when the page closes. The card, with the link
// in it, closes under the page (LayerInfoCard.tsx), so the link is gone by then. Just before the page opens, focus
// therefore moves to the card's "i", which stays in the document: Esc or Back on the glossary lands on the "i" again.
// Pure parts (tests: layerInfo.test.ts); LayerInfoCard.tsx calls focusOpenerFirst from its body's click capture.

/** The card's links that open the glossary page over the app: its dotted words and "Words explained: {word} ›". */
export const CARD_GLOSSARY_LINKS = 'a.gl-term, .li-more a'

/** The click parts that decide whether a link opens the glossary in this tab. */
export interface ClickLike {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  defaultPrevented: boolean
}

/** A plain primary click (or Enter on the link): the glossary opens in this tab. A middle click or Ctrl / Cmd / Shift /
 *  Alt keeps the browser's own way (a new tab or window), as ui/glossary/Term.tsx does. */
export function opensInPlace(e: ClickLike): boolean {
  return !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
}

/** Before a link in the card opens the glossary, focus moves to the card's "i" (`anchor`), without scrolling. Returns
 *  whether it moved focus: not for a click elsewhere in the card, nor for a click that opens a new tab or window. */
export function focusOpenerFirst(target: EventTarget | null, e: ClickLike, anchor: Pick<HTMLElement, 'focus'> | null | undefined): boolean {
  if (!anchor || !opensInPlace(e)) return false
  const el = target as Partial<Pick<Element, 'closest'>> | null
  if (typeof el?.closest !== 'function' || el.closest(CARD_GLOSSARY_LINKS) == null) return false
  anchor.focus({ preventScroll: true })
  return true
}
