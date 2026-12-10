// The open-event module against the real stores (brief 7, PLAN-7 §5.1): which event is open, the hazard shown, "listed
// or open", the views' hook (server render reads the stores' initial state, as zustand's hooks do), and the one rule
// for N hazards wired through the stores (a fire that opens closes the flood; opening a flood closes the fire).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { useFlood } from '../state/flood'
import { useStore } from '../state/store'
import { useWorkspace } from '../state/workspace'
import { restoreSsrState, ssrState } from '../ui/ssr.testutil'
import { eventPorts, hazardActive, listsHazard, openEvent, sameEvent, useHazardActive, useOpenEvent, useShownHazard } from './openEvent'

afterEach(() => {
  restoreSsrState()
  useStore.setState({ incidentId: null })
  useFlood.setState({ floodId: null })
  useWorkspace.setState({ hazard: 'fire' })
})

describe('openEvent (store reads)', () => {
  it('has a port per hazard store, in table order (the flood store registers its own)', () => {
    expect(eventPorts().map((p) => p.hazard)).toEqual(['fire', 'flood'])
  })

  it('names the open event; a fire wins when both are somehow set', () => {
    expect(openEvent()).toBeNull()
    useFlood.setState({ floodId: 'fl1' })
    expect(openEvent()).toEqual({ hazard: 'flood', id: 'fl1' })
    useStore.setState({ incidentId: 'a' })
    expect(openEvent()).toEqual({ hazard: 'fire', id: 'a' })
    expect(sameEvent(openEvent(), { hazard: 'fire', id: 'a' })).toBe(true)
    expect(sameEvent(openEvent(), { hazard: 'flood', id: 'fl1' })).toBe(false)
    expect(sameEvent(null, null)).toBe(true)
  })

  it('a hazard is active while listed or while its event is open', () => {
    expect(hazardActive('flood')).toBe(false)
    expect(hazardActive('fire')).toBe(true)
    useWorkspace.setState({ hazard: 'flood' })
    expect(listsHazard('flood')).toBe(true)
    expect(hazardActive('flood')).toBe(true)
    useWorkspace.setState({ hazard: 'fire' })
    useFlood.setState({ floodId: 'fl1' })
    expect(listsHazard('flood')).toBe(false)
    expect(hazardActive('flood')).toBe(true)
  })
})

describe('the views\' hooks (server render)', () => {
  function Probe() {
    const ev = useOpenEvent()
    const shown = useShownHazard()
    const floodActive = useHazardActive('flood')
    return createElement('i', null, `${ev ? `${ev.hazard}:${ev.id}` : 'none'}|${shown}|${floodActive}`)
  }
  const render = () => renderToStaticMarkup(createElement(Probe)).replace(/<\/?i>/g, '')

  it('no event: the listed hazard is shown', () => {
    ssrState(useStore, { incidentId: null })
    ssrState(useFlood, { floodId: null })
    ssrState(useWorkspace, { hazard: 'flood' })
    expect(render()).toBe('none|flood|true')
  })

  it('an open flood is shown even while fires are listed', () => {
    ssrState(useStore, { incidentId: null })
    ssrState(useFlood, { floodId: 'fl1' })
    ssrState(useWorkspace, { hazard: 'fire' })
    expect(render()).toBe('flood:fl1|flood|true')
  })

  it('an open fire is shown', () => {
    ssrState(useStore, { incidentId: 'a' })
    ssrState(useFlood, { floodId: null })
    ssrState(useWorkspace, { hazard: 'fire' })
    expect(render()).toBe('fire:a|fire|false')
  })
})

describe('one event at a time, through the stores', () => {
  it('a fire that opens closes the open flood and lists fires again', () => {
    useWorkspace.setState({ hazard: 'flood' })
    useFlood.setState({ floodId: 'fl1' })
    useStore.setState({ incidentId: 'a' })
    expect(useFlood.getState().floodId).toBeNull()
    expect(useWorkspace.getState().hazard).toBe('fire')
    expect(openEvent()).toEqual({ hazard: 'fire', id: 'a' })
  })
})
