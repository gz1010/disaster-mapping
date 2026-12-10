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
