// The hazard table and the open-event module (brief 7 P0, PLAN-7 §5.1): the rows, the lookups, and a fake third hazard
// row in memory: the map chrome, the open event, the closing rule and the switch options all follow the table.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mapChromeOf, type MapChrome } from '../ui/shell/views'
import { closeOthers, eventPorts, registerEventPort, shownHazard, type EventPort } from './openEvent'
import { byHazard, DEFAULT_HAZARD, eventOf, HAZARD_IDS, HAZARDS, hazardDef, parseHazard, switchOptions, type Hazard, type HazardDef } from './table'

/** A third hazard, in memory only (the app's Hazard type stays 'fire' | 'flood'). */
const STORM = {
  id: 'storm' as Hazard,
  label: 'Storms',
  switchTip: 'Show storms',
  glyph: 'water-drop',
  eventParam: 'storm' as HazardDef['eventParam'],
  hazardParam: 'storm',
  mapLabel: 'Storm map',
  chromes: { public: 'public-storm' as MapChrome, command: 'command-storm' as MapChrome },
  timeWord: 'place',
} satisfies HazardDef
const WITH_STORM: readonly HazardDef[] = [...HAZARDS, STORM]

describe('the hazard table', () => {
  it('lists fires then floods, in switch order, with fires the default', () => {
    expect(HAZARD_IDS).toEqual(['fire', 'flood'])
    expect(DEFAULT_HAZARD).toBe('fire')
    expect(hazardDef('fire').eventParam).toBe('incident')
    expect(hazardDef('flood').eventParam).toBe('flood')
    // ?hazard= is written for floods only (fires are the default), as before brief 7
    expect(HAZARDS.map((h) => h.hazardParam)).toEqual([null, 'flood'])
    expect(HAZARDS.map((h) => h.mapLabel)).toEqual(['Wildfire map', 'Flood map'])
    expect(HAZARDS.map((h) => h.label)).toEqual(['Fires', 'Floods'])
  })

  it('parses address-bar values and picks per-hazard values exhaustively', () => {
    expect(parseHazard('flood')).toBe('flood')
    expect(parseHazard('fire')).toBe('fire')
    expect(parseHazard('storm')).toBeNull()
    expect(parseHazard('storm', WITH_STORM)).toBe('storm')
    expect(parseHazard(null)).toBeNull()
    expect(byHazard('flood', { fire: 1, flood: 2 })).toBe(2)
    expect(byHazard('fire', { fire: 1, flood: 2 })).toBe(1)
  })
})

describe('the open event (pure)', () => {
  it('a fire wins when both ids are set; empty ids are none', () => {
    expect(eventOf({ fire: 'a', flood: 'b' })).toEqual({ hazard: 'fire', id: 'a' })
    expect(eventOf({ flood: 'b' })).toEqual({ hazard: 'flood', id: 'b' })
    expect(eventOf({ fire: null, flood: '' })).toBeNull()
    expect(eventOf({})).toBeNull()
  })

  it('the hazard a view shows: the open event, else the listed one', () => {
    expect(shownHazard({ hazard: 'flood', id: 'b' }, 'fire')).toBe('flood')
    expect(shownHazard(null, 'flood')).toBe('flood')
    expect(shownHazard(null, 'fire')).toBe('fire')
  })
})

describe('a fake third hazard row (in memory)', () => {
  const unregister: Array<() => void> = []
  afterEach(() => {
    while (unregister.length) unregister.pop()?.()
  })

  it('mapChromeOf reads the chrome from the row', () => {
    expect(mapChromeOf('storm' as Hazard, 'public', WITH_STORM)).toBe('public-storm')
    expect(mapChromeOf('storm' as Hazard, 'command', WITH_STORM)).toBe('command-storm')
    // the two real hazards are unchanged
    expect(mapChromeOf('fire', 'command', WITH_STORM)).toBe('command-fire')
    expect(mapChromeOf('flood', 'public', WITH_STORM)).toBe('public-flood')
    expect(mapChromeOf(null, 'public', WITH_STORM)).toBe('overview')
  })

  it('eventOf finds the third hazard by table order (a fire still wins)', () => {
    const ids = { storm: 'al09' } as Partial<Record<Hazard, string>>
    expect(eventOf(ids, WITH_STORM)).toEqual({ hazard: 'storm', id: 'al09' })
    expect(eventOf({ ...ids, fire: 'a' }, WITH_STORM)).toEqual({ hazard: 'fire', id: 'a' })
    expect(eventOf({ ...ids, flood: 'b' }, WITH_STORM)).toEqual({ hazard: 'flood', id: 'b' })
  })

  it('closeOthers closes every other hazard, the third one included, and keeps its own', () => {
    const fake = (hazard: string, open: string | null) => {
      let id = open
      const port: EventPort = { hazard: hazard as Hazard, id: () => id, close: vi.fn(() => void (id = null)), useId: () => id, subscribe: () => () => undefined }
      return port
    }
    const storm = fake('storm', 'al09')
    const flood = fake('flood', 'fl1')
    expect(closeOthers('fire', [flood, storm])).toEqual(['flood', 'storm'])
    expect(flood.close).toHaveBeenCalledTimes(1)
    expect(storm.close).toHaveBeenCalledTimes(1)
    // opening the storm closes the flood and keeps the storm
    const storm2 = fake('storm', 'al10')
    const flood2 = fake('flood', 'fl2')
    expect(closeOthers('storm' as Hazard, [flood2, storm2])).toEqual(['flood'])
    expect(storm2.close).not.toHaveBeenCalled()
    expect(storm2.id()).toBe('al10')
  })

  it('a registered third port takes part in the default port list, after the table rows', () => {
    const port: EventPort = { hazard: 'storm' as Hazard, id: () => null, close: () => undefined, useId: () => null, subscribe: () => () => undefined }
    unregister.push(registerEventPort(port))
    const hazards = eventPorts().map((p) => p.hazard)
    expect(hazards[0]).toBe('fire')
    expect(hazards[hazards.length - 1]).toBe('storm')
  })

  it('the switch offers one option per row, in table order', () => {
    expect(switchOptions().map((o) => o.value)).toEqual(['fire', 'flood'])
    expect(switchOptions(WITH_STORM).map((o) => [o.value, o.label, o.glyph])).toEqual([
      ['fire', 'Fires', 'fire-dot'],
      ['flood', 'Floods', 'water-drop'],
      ['storm', 'Storms', 'water-drop'],
    ])
    expect(switchOptions().map((o) => o.tip)).toEqual(['Show wildfires: agency fire records (CAL FIRE, NIFC)', 'Show floods: NWS flood products and river gauges at flood stage'])
  })
})
