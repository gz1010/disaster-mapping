// The map's click order (brief 7, PLAN-7 §5.1): floods first, then fires; the first module that handles a click stops it.
import { describe, expect, it, vi } from 'vitest'
import { MAP_CLICK_ORDER, routeClick } from './mapModules'

describe('routeClick', () => {
  it('asks the flood layers first, then the fire handling', () => {
    expect(MAP_CLICK_ORDER).toEqual(['flood', 'fire'])
    const seen: string[] = []
    const who = routeClick({
      fire: () => (seen.push('fire'), true),
      flood: () => (seen.push('flood'), false),
    })
    expect(seen).toEqual(['flood', 'fire'])
    expect(who).toBe('fire')
  })

  it('stops at the first module that handles the click', () => {
    const fire = vi.fn(() => true)
    expect(routeClick({ flood: () => true, fire })).toBe('flood')
    expect(fire).not.toHaveBeenCalled()
  })

  it('returns null when nobody handles it; a module without a handler is skipped', () => {
    expect(routeClick({ flood: () => false, fire: () => false })).toBeNull()
    expect(routeClick({ fire: () => true })).toBe('fire')
  })

  it('a third module is one more entry in the order (in memory)', () => {
    const seen: string[] = []
    const order = ['storm', 'flood', 'fire'] as const
    const who = routeClick({ storm: () => (seen.push('storm'), false), flood: () => (seen.push('flood'), true), fire: () => (seen.push('fire'), true) }, order)
    expect(who).toBe('flood')
    expect(seen).toEqual(['storm', 'flood'])
  })
})
