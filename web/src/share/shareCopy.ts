// Exact-view links (brief 7, PLAN-7 §5.4 and §6.3; ui-ideas E2, the link part): every word of the "Copy link to this
// view" item, its toasts and the "Shared view" banner, verbatim from the plan. Views and tests read them from here and
// never retype them. `{x}` are slots, filled with `fillCopy(text, { x })` (ui/shell/floodCopy.ts).

export const SHARE = {
  /** The "More" menu item and its sub-line. */
  menuLabel: 'Copy link to this view',
  menuSub: 'Opens this event, place, time and layers',
  /** Toast after copying. {time}: the view's time with its zone. */
  copied: 'Link copied: this view at {time}. It does not include your location or a searched address.',
  /** Toast when the selected point was the device location or a searched address and was left out. */
  copiedNoPoint: 'Link copied without the selected point (your location and searched addresses are never put in links).',
  /** Toast when the map position was left out because it may show the device location or a searched address (review
   *  R1, D11): the link opens the event's own view instead. */
  copiedNoView: 'Link copied without the map position, to keep out your location and searched addresses (they are never put in links).',
  /** The browser's own copy box when the clipboard cannot be used. */
  prompt: 'Copy this link',
  /** The banner of a link to a live event (or to the overview): {time} with its zone. */
  bannerLive: 'Shared view: {time}. Data may have changed since.',
  /** The banner of a link to a past event. */
  bannerPast: 'Shared view of a past event at {time}.',
  goToNow: 'Go to now',
  close: 'Close',
  /** The banner's region name (screen readers). */
  bannerLabel: 'Shared view',
  /** The run in the link is no longer kept: the default run is shown (D16). */
  RUN_GONE: 'The forecast run in this link is no longer kept here; the newest run is shown.',
  /** The flood time step in the link is no longer listed: the newest step (now) is shown. */
  STEP_GONE: 'The time step in this link is no longer listed; the newest step is shown.',
} as const

export type SharedNote = 'RUN_GONE' | 'STEP_GONE'
