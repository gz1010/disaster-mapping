// Keyboard and focus rules of a full page (brief 7, PLAN-7 §5.2): Tab and Shift+Tab stay inside the page, Esc closes it
// (unless a popover opened from the page is open: Esc closes that first, ui/hooks.ts useDismiss), and no key reaches the
// app's window shortcuts (H, Space, arrows, Q / E / N, "/") underneath; the app root is inert while the page is open.
// Pure parts here (tests: focus.test.ts); the DOM parts take the elements they work on.

/** Everything that can take focus with Tab (filtered further by focusables()). */
export const FOCUSABLE = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, [tabindex], [contenteditable="true"]'

/** What the page does with a key press inside it:
 *  - 'close': Esc closes the page;
 *  - 'tab': Tab / Shift+Tab move focus among the page's controls, wrapping at the ends;
 *  - 'pass': the key goes on to the window (Esc for an open popover, which closes itself);
 *  - 'stop': handled inside the page only (the app's window shortcuts never see it). */
export type PageKeyAction = 'close' | 'tab' | 'pass' | 'stop'

export interface PageKey {
  key: string
  shift?: boolean
  /** Ctrl, Alt or Meta held (browser and system shortcuts). */
  mod?: boolean
  /** A control inside the page already used the key (e.g. a search box clearing itself on Esc). */
  handled?: boolean
  /** A popover (ui/controls.tsx `.popover`) is open. */
  popover?: boolean
}

export function pageKeyAction(k: PageKey): PageKeyAction {
  if (k.key === 'Escape') {
    if (k.handled || k.popover) return 'pass'
    return k.mod ? 'stop' : 'close'
  }
  if (k.key === 'Tab' && !k.mod) return 'tab'
  return 'stop'
}

/** The index to focus on Tab (Shift+Tab: `shift`) among `count` controls, wrapping at both ends. `before` is the number
 *  of controls that come before the focused element in document order, and `onOne` says the focused element is one of
 *  them (then it is control number `before`). -1 when there is no control (focus stays where it is). */
export function nextTabIndex(count: number, before: number, onOne: boolean, shift: boolean): number {
  if (count <= 0) return -1
  const b = Math.max(0, Math.min(before, count))
  if (shift) return (b - 1 + count) % count
  return (onOne ? b + 1 : b) % count
}

/** The controls Tab can reach inside `root`, in document order: not disabled, not tabindex -1, shown, not inert. */
export function focusables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0 && el.closest('[inert]') == null,
  )
}

/** How many of `items` come before `active` in document order (an item that contains `active` counts). */
export function countBefore(items: readonly Node[], active: Node | null): number {
  if (!active) return 0
  let n = 0
  for (const el of items) {
    if (el === active) continue
    if (el.compareDocumentPosition(active) & 4 /* Node.DOCUMENT_POSITION_FOLLOWING */) n++
  }
  return n
}

/** Move focus for Tab / Shift+Tab inside `root`; returns the element focused (null: nothing to focus). */
export function trapTab(root: HTMLElement, shift: boolean): HTMLElement | null {
  const items = focusables(root)
  const active = document.activeElement
  const onOne = active != null && items.includes(active as HTMLElement)
  const i = nextTabIndex(items.length, countBefore(items, active), onOne, shift)
  if (i < 0) return null
  items[i].focus()
  return items[i]
}

/** Focus `el` when it is still in the document and can take focus; returns whether it did. */
export function restoreFocus(el: HTMLElement | null | undefined): boolean {
  if (!el || !el.isConnected || el.closest('[inert]') != null || el.hasAttribute('disabled')) return false
  el.focus({ preventScroll: true })
  return typeof document !== 'undefined' && document.activeElement === el
}

/** The element the app renders into (main.tsx). */
export const APP_ROOT_ID = 'root'
/** The control focus returns to when the opener is gone (the "More" menu button, ui/menu/AppMenu.tsx). */
export const OPENER_FALLBACK = '[data-app-menu-trigger]'

/** Make the app root inert and hidden from screen readers; returns the undo (which restores what was there). */
export function inertApp(doc: Pick<Document, 'getElementById'>): () => void {
  const root = doc.getElementById(APP_ROOT_ID)
  if (!root) return () => undefined
  const hadInert = root.hasAttribute('inert')
  const hadHidden = root.getAttribute('aria-hidden')
  root.setAttribute('inert', '')
  root.setAttribute('aria-hidden', 'true')
  return () => {
    if (!hadInert) root.removeAttribute('inert')
    if (hadHidden == null) root.removeAttribute('aria-hidden')
    else root.setAttribute('aria-hidden', hadHidden)
  }
}
