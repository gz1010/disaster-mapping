// The hazard table (brief 7 P0, PLAN-7 §5.1, CONTRACT §18.4): one row per hazard the app lists, in the order of the
// Fires | Floods switch. Pure data, no store imports. Every place that used to ask "fire or flood?" with a yes / no
// reads a row of this table, or chooses with `byHazard` (an exhaustive lookup: a third hazard adds a row here and the
// type checker then lists every lookup that still needs its entry). Which event is open lives in ./openEvent.ts.
// The `Hazard` type stays 'fire' | 'flood' (state/workspace.ts, api/floodTypes.ts); tests try a fake third row in
// memory (table.test.ts).
import type { MapChrome } from '../ui/shell/views'
import type { Hazard, Preset } from '../state/workspace'
import { FLOOD_OVERVIEW } from '../ui/shell/floodCopy'

export type { Hazard }

export interface HazardDef {
  id: Hazard
  /** The switch option's label ("Fires", "Floods"). */
  label: string
  /** The switch option's tooltip. */
  switchTip: string
  /** The switch option's 10 px glyph. */
  glyph: 'fire-dot' | 'water-drop'
  /** The address-bar parameter that names this hazard's open event (?incident=<id>, ?flood=<id>). */
  eventParam: 'incident' | 'flood'
  /** The ?hazard= value written while this hazard is listed; null for the default hazard (nothing written). */
  hazardParam: string | null
  /** The map's accessible name while this hazard is listed. */
  mapLabel: string
  /** The map chrome of an open event of this hazard, per preset (ui/shell/views.ts mapChromeOf). */
  chromes: Record<Preset, MapChrome>
  /** Whose local time the time line names: the fire's, or the place's (lib/time.ts). */
  timeWord: 'fire' | 'place'
}

export const HAZARDS: readonly HazardDef[] = [
  {
    id: 'fire',
    label: FLOOD_OVERVIEW.fires,
    switchTip: 'Show wildfires: agency fire records (CAL FIRE, NIFC)',
    glyph: 'fire-dot',
    eventParam: 'incident',
    hazardParam: null,
    mapLabel: 'Wildfire map',
    chromes: { public: 'public-fire', command: 'command-fire' },
    timeWord: 'fire',
  },
  {
    id: 'flood',
    label: FLOOD_OVERVIEW.floods,
    switchTip: 'Show floods: NWS flood products and river gauges at flood stage',
    glyph: 'water-drop',
    eventParam: 'flood',
    hazardParam: 'flood',
    mapLabel: FLOOD_OVERVIEW.mapLabel,
    chromes: { public: 'public-flood', command: 'command-flood' },
    timeWord: 'place',
  },
]

/** The hazard the app lists when nothing says otherwise. */
export const DEFAULT_HAZARD: Hazard = 'fire'

/** The ids, in table order. */
export const HAZARD_IDS: readonly Hazard[] = HAZARDS.map((h) => h.id)

/** The row of `id` (`table` is for tests; an unknown id falls back to the default hazard's row). */
export function hazardDef(id: Hazard, table: readonly HazardDef[] = HAZARDS): HazardDef {
  return table.find((h) => h.id === id) ?? table.find((h) => h.id === DEFAULT_HAZARD) ?? table[0]
}

/** A hazard id from an address-bar value, or null when it names none. */
export function parseHazard(v: string | null | undefined, table: readonly HazardDef[] = HAZARDS): Hazard | null {
  return v != null ? (table.find((h) => h.id === v)?.id ?? null) : null
}

/** The value for `hazard` from an exhaustive per-hazard lookup. A new hazard makes every call site a type error until
 *  its entry is added: no branch can quietly treat "not a flood" as "a fire". */
export function byHazard<T>(hazard: Hazard, choices: Record<Hazard, T>): T {
  return choices[hazard]
}

/** The open event (one at a time): its hazard and id; null = none (the overview). */
export type OpenEvent = { hazard: Hazard; id: string } | null

/** The open event from per-hazard ids (pure; hazards/openEvent.ts re-exports it). Table order decides when several are
 *  set: the fire wins, as before brief 7. */
export function eventOf(ids: Partial<Record<Hazard, string | null | undefined>>, table: readonly Pick<HazardDef, 'id'>[] = HAZARDS): OpenEvent {
  for (const h of table) {
    const id = ids[h.id]
    if (id != null && id !== '') return { hazard: h.id, id }
  }
  return null
}

/** One option of the Fires | Floods switch (ui/public/HazardSwitch.tsx). */
export interface SwitchOption {
  value: Hazard
  label: string
  tip: string
  glyph: HazardDef['glyph']
}

/** The switch's options: one per row of the table, in its order (`table` is for tests). */
export function switchOptions(table: readonly HazardDef[] = HAZARDS): SwitchOption[] {
  return table.map((h) => ({ value: h.id, label: h.label, tip: h.switchTip, glyph: h.glyph }))
}
