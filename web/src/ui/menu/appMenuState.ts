// The "More" menu's panel state (brief 7, PLAN-7 §5.3): which panel the menu opened, if any. The data-health panel
// (ui/health/DataHealthPanel.tsx, web-data-health) is a panel, not a page (D10); the glossary and the scorecard are
// pages (state/page.ts openPage).
import { create } from 'zustand'

export type AppMenuPanel = 'data-health'

export interface AppMenuState {
  panel: AppMenuPanel | null
  openPanel: (panel: AppMenuPanel) => void
  closePanel: () => void
}

export const useAppMenu = create<AppMenuState>()((set) => ({
  panel: null,
  openPanel: (panel) => set({ panel }),
  closePanel: () => set({ panel: null }),
}))

// Keyboard use of the menu (review R5). The menu is the only way into the glossary, the scorecard and the data-health
// panel, so it must work without a mouse: when it opens, focus moves into it (its first control, else the menu box,
// which has tabIndex -1); Esc closes it and focus goes back to the "More" button. The menu is a popover at the end of
// the page, so Tab at its edges is steered to read as if it came right after its button: Shift+Tab before its first
// control closes it and goes back to the button, Tab after its last control closes it and goes on to the control after
// the button. The DOM parts take the elements they work on (tests: appMenuState.test.ts).

/** Anything that can hold focus, as far as these rules need: `contains` and `focus`. */
interface FocusBox {
  contains(other: unknown): boolean
}

/** The control that takes focus when the menu opens: its first item (the controls Tab reaches, in order), else the
 *  menu box itself. */
export function menuFocusTarget<T>(menu: T | null, controls: (menu: T) => readonly T[]): T | null {
  if (menu == null) return null
  return controls(menu)[0] ?? menu
}

/** On close (Esc, or a press outside the menu): send focus back to the "More" button only when focus was inside the
 *  menu. A press elsewhere keeps the focus it gives. */
export function returnFocusOnClose(menu: FocusBox | null, active: unknown): boolean {
  return menu != null && active != null && menu.contains(active)
}

/** Focus moved from the menu to `next`: close the menu when `next` is another control outside it and is not the "More"
 *  button (which toggles the menu itself). `next` is null when focus went nowhere (a press on plain text in the menu,
 *  or the window losing focus): the menu stays open. */
export function closesOnFocusOut(menu: FocusBox | null, button: unknown, next: unknown): boolean {
  if (menu == null || next == null || next === button) return false
  return !menu.contains(next)
}

/** Tab or Shift+Tab inside the menu (`controls`: its controls in order; `active`: the focused element). 'button': close
 *  and focus the "More" button; 'after': close and focus the control after the button; null: the browser moves focus
 *  inside the menu (from the menu box itself, Tab reaches the first control). */
export function menuTabExit<T>(controls: readonly T[], active: T | null, shift: boolean): 'button' | 'after' | null {
  const i = active == null ? -1 : controls.indexOf(active)
  if (shift) return i <= 0 ? 'button' : null
  if (controls.length === 0 || i === controls.length - 1) return 'after'
  return null
}

/** The control after `from` in `all` (the page's controls in document order) that is not inside the menu; null when
 *  there is none. */
export function nextOutside<T>(all: readonly T[], from: T | null, inMenu: (el: T) => boolean): T | null {
  const i = from == null ? -1 : all.indexOf(from)
  if (i < 0) return null
  return all.slice(i + 1).find((el) => !inMenu(el)) ?? null
}
