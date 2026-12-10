// Which event is open (brief 7 P0, PLAN-7 §5.1, CONTRACT §18.4): one module instead of the "fire or flood?" checks.
// One event is open at a time. Each hazard's store is an "event port" here (its open id, how to close it, a hook for
// views): the fire's is built in (state/store.ts), every other hazard's store registers its own when it loads
// (state/flood.ts). That keeps the import graph free of cycles: this module never imports a hazard's store module
// that imports it back.
//   eventOf(ids)        pure: the open event from per-hazard ids (a fire wins when both are set, as before);
//   openEvent()         the open event now; useOpenEvent() the same for views;
//   closeOthers(keep)   one rule for N hazards: opening one closes every other, through floodNav.crossingHazard, so the
//                       closes write no history entry (the opening event's own entry is the switch, C21);
//   shownHazard(…)      the hazard whose content a view shows: the open event's, else the listed one (the switch);
//   hazardActive(h)     h is listed or has an open event (a hazard's map module draws then).
import { useMemo } from 'react'
import { useStore } from '../state/store'
import { crossingHazard } from '../state/floodNav'
import { useWorkspace } from '../state/workspace'
import { eventOf, HAZARDS, type Hazard, type HazardDef, type OpenEvent } from './table'

export { eventOf, type OpenEvent }

/** One hazard's store, as this module sees it. */
export interface EventPort {
  hazard: Hazard
  /** The open event's id, or null. */
  id(): string | null
  /** Close the open event (its store's own close, which writes its history entry unless crossing). */
  close(): void
  /** React hook: the open event's id (a zustand selector, so server renders read the initial state as stores do). */
  useId(): string | null
  /** Subscribe to changes of the store; returns the unsubscribe. */
  subscribe(fn: () => void): () => void
}

const FIRE_PORT: EventPort = {
  hazard: 'fire',
  id: () => useStore.getState().incidentId,
  close: () => useStore.getState().closeIncident(),
  useId: () => useStore((s) => s.incidentId),
  subscribe: (fn) => useStore.subscribe(fn),
}

let ports: EventPort[] = [FIRE_PORT]

const rank = (h: string) => {
  const i = HAZARDS.findIndex((d) => d.id === h)
  return i < 0 ? HAZARDS.length : i
}

/** Register a hazard's store (once, when its module loads). Returns the unregister (tests). Ports keep table order. */
export function registerEventPort(port: EventPort): () => void {
  ports = [...ports.filter((p) => p.hazard !== port.hazard), port].sort((a, b) => rank(a.hazard) - rank(b.hazard))
  return () => {
    ports = ports.filter((p) => p !== port)
  }
}

/** The registered ports, in table order. */
export function eventPorts(): readonly EventPort[] {
  return ports
}

function idsNow(): Partial<Record<Hazard, string | null>> {
  const ids: Partial<Record<Hazard, string | null>> = {}
  for (const p of ports) ids[p.hazard] = p.id()
  return ids
}

/** Ports of hazards outside the table (tests' fake rows) still take part, after the table's rows. */
const order = (): readonly Pick<HazardDef, 'id'>[] => [...HAZARDS, ...ports.filter((p) => rank(p.hazard) >= HAZARDS.length).map((p) => ({ id: p.hazard }))]

/** The open event now (store reads; not reactive). */
export function openEvent(): OpenEvent {
  return eventOf(idsNow(), order())
}

/** Every hazard's open id, for views. The port list is fixed once the stores have loaded (before the first render), so
 *  the order of the hooks is stable. */
export function useEventIds(): Partial<Record<Hazard, string | null>> {
  const ids: Partial<Record<Hazard, string | null>> = {}
  for (const p of ports) ids[p.hazard] = p.useId()
  return ids
}

/** The open event, for views. */
export function useOpenEvent(): OpenEvent {
  const ids = useEventIds()
  const ev = eventOf(ids, order())
  const hazard = ev?.hazard ?? null
  const id = ev?.id ?? null
  // a stable object while the event is the same (safe as an effect or memo dependency)
  return useMemo(() => (hazard != null && id != null ? { hazard, id } : null), [hazard, id])
}

/** True when both describe the same event (null = no event). */
export function sameEvent(a: OpenEvent, b: OpenEvent): boolean {
  return a === b || (a != null && b != null && a.hazard === b.hazard && a.id === b.id)
}

/** Close the open event of every hazard but `keep` (one event at a time). The closes write no history entry: the
 *  event that opens next writes the one entry of the switch. Returns the hazards it closed. */
export function closeOthers(keep: Hazard, list: readonly EventPort[] = ports): Hazard[] {
  const closed: Hazard[] = []
  for (const p of list) {
    if (p.hazard === keep || p.id() == null) continue
    crossingHazard(() => p.close())
    closed.push(p.hazard)
  }
  return closed
}

/** The hazard a view's content is about: the open event's, else the one the map lists (the Fires | Floods switch). */
export function shownHazard(event: OpenEvent, listed: Hazard): Hazard {
  return event?.hazard ?? listed
}

/** The same for views. */
export function useShownHazard(): Hazard {
  const event = useOpenEvent()
  const listed = useWorkspace((s) => s.hazard)
  return shownHazard(event, listed)
}

/** `h` is the hazard the map lists (the switch), whatever is open. */
export function listsHazard(h: Hazard): boolean {
  return useWorkspace.getState().hazard === h
}

/** `h` is listed or has an open event: its map module draws (state reads; not reactive). */
export function hazardActive(h: Hazard): boolean {
  return listsHazard(h) || (ports.find((p) => p.hazard === h)?.id() ?? null) != null
}

/** The same for views and effects. */
export function useHazardActive(h: Hazard): boolean {
  const listed = useWorkspace((s) => s.hazard === h)
  const ids = useEventIds()
  return listed || ids[h] != null
}

/** Make `h` the hazard in focus when its event opens: every other event closes (no history entry) and the map lists
 *  `h`. */
export function focusHazard(h: Hazard): void {
  closeOthers(h)
  const ws = useWorkspace.getState()
  if (ws.hazard !== h) ws.setHazard(h)
}

// The fire's store is frozen (brief 5), so its rule is a subscription: a fire that opens closes every other event,
// without a history entry of its own (the fire's entry is the switch, C21), and the map lists fires again.
useStore.subscribe((s, p) => {
  if (s.incidentId === p.incidentId || s.incidentId == null) return
  focusHazard('fire')
})
