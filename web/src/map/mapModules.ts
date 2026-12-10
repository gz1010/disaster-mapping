// The map's click order (brief 7 P0, PLAN-7 §5.1, CONTRACT §18.4). A click on the map is offered to each hazard's map
// module in this order and stops at the first that handles it: the flood layers first (a flood marker, a group of
// floods or a river gauge), then the fire handling of map/mapController.ts (which always handles the click). A third
// hazard's module is one more entry here, not another `if` in the controller.
// Pure: map/mapController.ts passes its handlers (mapModules.test.ts).

/** The map modules, in the order a click is offered to them. */
export type MapModule = 'flood' | 'fire'

export const MAP_CLICK_ORDER: readonly MapModule[] = ['flood', 'fire']

/** A module's click handler: true when the click meant something to it (the others are not asked). */
export type ClickHandler = () => boolean

/** Offer a click to each module in `order`; returns the module that handled it, or null. A module without a handler
 *  is skipped. */
export function routeClick<M extends string>(handlers: Partial<Record<M, ClickHandler>>, order: readonly M[] = MAP_CLICK_ORDER as readonly string[] as readonly M[]): M | null {
  for (const m of order) {
    const h = handlers[m]
    if (h && h()) return m
  }
  return null
}
