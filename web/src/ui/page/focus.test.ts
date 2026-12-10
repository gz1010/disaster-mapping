// Keyboard and focus rules of a full page (brief 7, PLAN-7 §5.2): Esc closes (not over an open popover), Tab wraps
// inside the page, no key reaches the app's shortcuts, the app root goes inert, focus returns to the opener.
// The DOM is faked (vitest runs in node); docs/redesign/shots-7/web-foundations/check-page.mjs checks it in a browser.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closePage, openPage, takePageOpener, usePage } from '../../state/page'
import { countBefore, inertApp, nextTabIndex, pageKeyAction, restoreFocus, trapTab } from './focus'

afterEach(() => {
  usePage.setState({ page: null, params: {}, pushed: false })
  takePageOpener()
  vi.unstubAllGlobals()
})

/** A fake focusable element at position `pos` in document order. */
function fakeEl(pos: number, o: { disabled?: boolean; tabIndex?: number; shown?: boolean; inert?: boolean; connected?: boolean } = {}) {
  const el = {
    pos,
    tabIndex: o.tabIndex ?? 0,
    isConnected: o.connected ?? true,
    focused: 0,
    hasAttribute: (a: string) => a === 'disabled' && !!o.disabled,
    getClientRects: () => (o.shown === false ? [] : [{}]),
    closest: (s: string) => (s === '[inert]' && o.inert ? {} : null),
    compareDocumentPosition: (other: { pos: number }) => (other.pos > pos ? 4 : other.pos < pos ? 2 : 0),
    focus() {
      el.focused++
      ;(globalThis as { document?: { activeElement: unknown } }).document!.activeElement = el
    },
  }
  return el
}

describe('pageKeyAction', () => {
  it('Esc closes the page, unless a popover is open or a control inside used the key', () => {
    expect(pageKeyAction({ key: 'Escape' })).toBe('close')
    expect(pageKeyAction({ key: 'Escape', popover: true })).toBe('pass')
    expect(pageKeyAction({ key: 'Escape', handled: true })).toBe('pass')
  })

  it('Tab and Shift+Tab are trapped; every other key stays on the page (no app shortcut underneath)', () => {
    expect(pageKeyAction({ key: 'Tab' })).toBe('tab')
    expect(pageKeyAction({ key: 'Tab', shift: true })).toBe('tab')
    expect(pageKeyAction({ key: 'Tab', mod: true })).toBe('stop')
    for (const key of ['h', ' ', 'ArrowLeft', 'ArrowRight', 'q', 'e', 'n', '/']) expect(pageKeyAction({ key })).toBe('stop')
  })
})

describe('Tab stays inside the page', () => {
  it('wraps forward from the last control and backward from the first', () => {
    // three controls: back button (0), a link (1), a search box (2)
    expect(nextTabIndex(3, 2, true, false)).toBe(0)
    expect(nextTabIndex(3, 0, true, true)).toBe(2)
    expect(nextTabIndex(3, 0, true, false)).toBe(1)
    expect(nextTabIndex(3, 2, true, true)).toBe(1)
  })

  it('from the h1 (focused on open, after the back button): Tab goes to the next control, Shift+Tab to the back button', () => {
    expect(nextTabIndex(3, 1, false, false)).toBe(1)
    expect(nextTabIndex(3, 1, false, true)).toBe(0)
    // from the layer itself (before everything) and from past the end
    expect(nextTabIndex(3, 0, false, false)).toBe(0)
    expect(nextTabIndex(3, 0, false, true)).toBe(2)
    expect(nextTabIndex(3, 3, false, false)).toBe(0)
    expect(nextTabIndex(0, 0, false, false)).toBe(-1)
  })

  it('counts the controls before the focused element in document order', () => {
    const items = [fakeEl(1), fakeEl(3), fakeEl(5)] as unknown as Node[]
    expect(countBefore(items, fakeEl(2) as unknown as Node)).toBe(1)
    expect(countBefore(items, items[2])).toBe(2)
    expect(countBefore(items, fakeEl(0) as unknown as Node)).toBe(0)
    expect(countBefore(items, null)).toBe(0)
  })

  it('trapTab focuses within the page only, skipping disabled, hidden, inert and tabindex -1 controls', () => {
    const back = fakeEl(1)
    const off = fakeEl(2, { disabled: true })
    const hidden = fakeEl(3, { shown: false })
    const skip = fakeEl(4, { tabIndex: -1 })
    const link = fakeEl(5)
    const last = fakeEl(6)
    const root = { querySelectorAll: () => [back, off, hidden, skip, link, last] } as unknown as HTMLElement
    vi.stubGlobal('document', { activeElement: last })
    expect(trapTab(root, false)).toBe(back)
    expect(trapTab(root, true)).toBe(last)
    expect(trapTab(root, true)).toBe(link)
    expect(trapTab(root, true)).toBe(back)
    const empty = { querySelectorAll: () => [] } as unknown as HTMLElement
    expect(trapTab(empty, false)).toBeNull()
  })
})

describe('the app underneath and the opener', () => {
  it('inertApp makes the app root inert and hidden from screen readers, and the undo restores it', () => {
    const attrs = new Map<string, string>()
    const root = {
      hasAttribute: (a: string) => attrs.has(a),
      getAttribute: (a: string) => attrs.get(a) ?? null,
      setAttribute: (a: string, v: string) => attrs.set(a, v),
      removeAttribute: (a: string) => attrs.delete(a),
    }
    const doc = { getElementById: (id: string) => (id === 'root' ? root : null) } as unknown as Document
    const undo = inertApp(doc)
    expect(attrs.get('inert')).toBe('')
    expect(attrs.get('aria-hidden')).toBe('true')
    undo()
    expect(attrs.size).toBe(0)
    expect(inertApp({ getElementById: () => null } as unknown as Document)).toBeTypeOf('function')
  })

  it('Esc returns focus to the control that opened the page', () => {
    const opener = fakeEl(1)
    vi.stubGlobal('document', { activeElement: opener, body: {} })
    openPage('glossary')
    expect(usePage.getState().page).toBe('glossary')
    // Esc on the page: close, then PageHost restores the opener
    expect(pageKeyAction({ key: 'Escape' })).toBe('close')
    closePage()
    ;(globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement = {}
    const back = takePageOpener()
    expect(back).toBe(opener)
    expect(restoreFocus(back)).toBe(true)
    expect(opener.focused).toBe(1)
  })

  it('restoreFocus skips an opener that is gone or inert', () => {
    vi.stubGlobal('document', { activeElement: null })
    expect(restoreFocus(null)).toBe(false)
    expect(restoreFocus(fakeEl(1, { connected: false }) as unknown as HTMLElement)).toBe(false)
    expect(restoreFocus(fakeEl(1, { inert: true }) as unknown as HTMLElement)).toBe(false)
  })

  it('the page body is not the opener (focus then goes to the "More" button)', () => {
    const body = {}
    vi.stubGlobal('document', { activeElement: body, body })
    openPage('scorecard')
    expect(takePageOpener()).toBeNull()
  })
})
