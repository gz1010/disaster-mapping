// The "More" menu's panel state (brief 7, PLAN-7 §5.3).
import { afterEach, describe, expect, it } from 'vitest'
import { useAppMenu } from './appMenuState'

afterEach(() => useAppMenu.setState({ panel: null }))

describe('useAppMenu', () => {
  it('starts closed, opens the data-health panel and closes it', () => {
    expect(useAppMenu.getState().panel).toBeNull()
    useAppMenu.getState().openPanel('data-health')
    expect(useAppMenu.getState().panel).toBe('data-health')
    useAppMenu.getState().closePanel()
    expect(useAppMenu.getState().panel).toBeNull()
  })
})

describe('keyboard use of the "More" menu (review R5)', () => {
  /** A stand-in element: `contains` by membership. */
  const box = (...inside: unknown[]) => ({ contains: (x: unknown) => x === box || inside.includes(x) })

  it('opening moves focus to the first item, else to the menu box itself', async () => {
    const { menuFocusTarget } = await import('./appMenuState')
    expect(menuFocusTarget('menu', () => ['first', 'second'])).toBe('first')
    expect(menuFocusTarget('menu', () => [])).toBe('menu')
    expect(menuFocusTarget(null, () => ['first'])).toBeNull()
  })

  it('Esc (or a press outside) sends focus back to the button only when focus was in the menu', async () => {
    const { returnFocusOnClose } = await import('./appMenuState')
    const item = {}
    const menu = box(item)
    expect(returnFocusOnClose(menu, item)).toBe(true)
    expect(returnFocusOnClose(menu, {})).toBe(false)
    expect(returnFocusOnClose(menu, null)).toBe(false)
    expect(returnFocusOnClose(null, item)).toBe(false)
  })

  it('focus moving to another control outside the menu closes it; to the button or to nowhere it stays open', async () => {
    const { closesOnFocusOut } = await import('./appMenuState')
    const item = {}
    const button = {}
    const menu = box(item)
    expect(closesOnFocusOut(menu, button, {})).toBe(true)
    expect(closesOnFocusOut(menu, button, item)).toBe(false)
    expect(closesOnFocusOut(menu, button, button)).toBe(false)
    expect(closesOnFocusOut(menu, button, null)).toBe(false)
  })

  it('Tab at the menu edges reads as if the menu came right after its button', async () => {
    const { menuTabExit } = await import('./appMenuState')
    const items = ['a', 'b', 'c']
    // inside: the browser moves focus
    expect(menuTabExit(items, 'a', false)).toBeNull()
    expect(menuTabExit(items, 'c', true)).toBeNull()
    // from the menu box itself, Tab reaches the first item (the browser's own order)
    expect(menuTabExit(items, 'box', false)).toBeNull()
    // the edges: back to the button, or on to the control after it
    expect(menuTabExit(items, 'a', true)).toBe('button')
    expect(menuTabExit(items, 'box', true)).toBe('button')
    expect(menuTabExit(items, 'c', false)).toBe('after')
    // an empty menu: either way out
    expect(menuTabExit([], 'box', false)).toBe('after')
    expect(menuTabExit([], 'box', true)).toBe('button')
  })

  it('"the control after the button" skips the menu\'s own controls (the popover is at the end of the page)', async () => {
    const { nextOutside } = await import('./appMenuState')
    const all = ['back', 'more', 'coords', 'search', 'm1', 'm2']
    const inMenu = (el: string) => el.startsWith('m') && el !== 'more'
    expect(nextOutside(all, 'more', inMenu)).toBe('coords')
    expect(nextOutside(['more', 'm1', 'm2'], 'more', inMenu)).toBeNull()
    expect(nextOutside(all, 'gone', inMenu)).toBeNull()
    expect(nextOutside(all, null, inMenu)).toBeNull()
  })
})
