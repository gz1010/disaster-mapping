# Brief 7 · web-foundations · as built

P0 web (PLAN-7 §5.1, §5.1b, §5.2, §5.3, §7.2). Three milestones, each committed and pushed: M1 f293cf2, M2 d2435b8,
M3 49c9f51. This note lists the names later roles use and every place the build differs from PLAN-7. The import graph
of `web/src` has no cycles (checked after each milestone).

## M1 · one hazard table, one "open event" module (f293cf2)

### `web/src/hazards/table.ts` (pure; type imports only, plus `FLOOD_OVERVIEW` copy)

- `HazardDef { id, label, switchTip, glyph: 'fire-dot' | 'water-drop', eventParam: 'incident' | 'flood',
  hazardParam: string | null, mapLabel, chromes: Record<Preset, MapChrome>, timeWord: 'fire' | 'place' }`.
- `HAZARDS` (rows `fire`, `flood`), `DEFAULT_HAZARD` (`'fire'`), `HAZARD_IDS`, `hazardDef(id, table?)`,
  `parseHazard(v, table?)`, **`byHazard(hazard, { fire, flood })`** (an exhaustive lookup: a third hazard becomes a type
  error at every call), `type OpenEvent = { hazard; id } | null`, `eventOf(ids, table?)` (table order; a link with
  both opens the fire), `SwitchOption`, `switchOptions(table?)`.
- The `Hazard` type stays `'fire' | 'flood'` in `state/workspace.ts`; `table.ts` re-exports it.

### `web/src/hazards/openEvent.ts` (the stores' side)

- `EventPort { hazard; id(); close(); useId(); subscribe(fn) }`. The fire port is built in; `state/flood.ts` registers
  the flood port with `registerEventPort(port)` (returns the unregister). `eventPorts()` lists them in table order.
- `openEvent()`, `useOpenEvent()` (memoised), `useEventIds()`, `sameEvent(a, b)`, `closeOthers(keep, list?)` (closes
  every other open event inside `crossingHazard`, so a switch writes one history entry), `shownHazard(event, listed)`,
  `useShownHazard()`, `listsHazard(h)`, `hazardActive(h)` / `useHazardActive(h)` (listed or open), `focusHazard(h)`.
- Opening a fire closes an open flood from here (one module-level `useStore.subscribe`), replacing the subscription
  that used to live at the bottom of `state/flood.ts`; `openFlood` calls `closeOthers('flood')`.
- `state/selectors.ts` `noEventOpen`, `openEventKind`, `eventKindOf` are kept as thin wrappers (return `Hazard | null`).

**Deviation:** `eventOf` and `OpenEvent` live in `table.ts` (pure) and `openEvent.ts` re-exports them: `state/workspace.ts`
needs `eventOf` to parse a link, and importing `openEvent.ts` there made an import cycle. The flood store registers its
own port for the same reason (no `openEvent.ts` → `state/flood.ts` import).

### The 34 checks

All replaced by table reads, `byHazard` lookups or `Record<Hazard, …>` maps: `App.tsx`, `extras/client.ts`,
`location/*` (CoordinateStrip, LocationCard, SearchBox), `map/*` (LeaderLabels `LEADERS: Record<Hazard, LeaderSpec>`,
MapAttribution, MapControls, floodController, mapController), `official/runtime.ts`, `state/*` (flood, runtime,
selectors, workspace), `ui/public/HazardSwitch.tsx` (`switchOptions()`), `ui/shell/*` (ForensicWorkspace, LayersPanel,
OverviewChrome, handoff `SCENE_ASSETS: Record<Hazard, …>`, views `mapChromeOf(event, preset, table?)`). The PLAN-7 §5.1
grep prints exactly the 9 allowed lines (AnalysisTab.tsx 122, SceneOverlays.tsx 187, describe.ts 236/396/403/534,
time.ts 123, timeZone.ts 60/65).

### Map click order: `web/src/map/mapModules.ts`

`type MapModule = 'flood' | 'fire'`, `MAP_CLICK_ORDER = ['flood', 'fire']`, `routeClick(handlers, order?)` (the first
handler that returns true wins; returns its module or null). `mapController.onClick` calls it with
`{ flood: floodMapMode() && floodClick(e), fire: fireClick(e) }`.

### Default run (§5.1b): `web/src/models/status.ts`

`SHADOW_ENSEMBLES = ['ecmwf_aifs025']`, `SHADOW_ANCHORS = ['rrfs_conus']`, `TAG_TEXT = 'In testing: not yet scored'`,
`TAG_TIP`, `RRFS_RUN_TIP`, `RunLike`, `isShadowEnsemble`, `isShadowAnchor`, `isShadowRun`, `defaultRunOf(forecasts)`
(the newest ready run whose ensemble is not a shadow; a shadow-anchor run can still be the default). `state/store.ts`
uses `defaultRunOf` at its three automatic picks (bundle load, cached refresh, same-build manifest refresh); a run the
user picked (`keepRun`) and a job's own result are still opened. Tests: `models/status.test.ts`, five in
`state/store.test.ts` ("brief 7 (D16, critique F1)").

### Fake third hazard

`hazards/table.test.ts` builds a `storm` row in memory and checks `mapChromeOf(…, table)`, `eventOf`, `closeOthers` with
fake ports, `registerEventPort` ordering and `switchOptions`.

## M2 · full pages, `?page=` (d2435b8)

### `web/src/state/page.ts` (a leaf: zustand only)

- `type PageId = 'scorecard' | 'glossary'`, `PAGE_IDS`, `PAGE_PARAMS = ['page', 'term', 'model']`, `PageParams { term?,
  model? }`, `PageLocation`, `PageState { page, params, pushed }`.
- `parsePageId`, `parsePageParams(search)` (unknown or empty `?page=` → no page and no params), `pageUrl(href, loc)`
  (every other parameter kept), `pushedPageOf(historyState)`, `pageStateOf(search, historyState)`.
- `usePage` (starts from the address bar: a link or a reload with `?page=` opens the page), `pageOpen()`.
- **`openPage(id, params?)`**: from the view, flushes the address-bar syncs, then one `pushState` entry
  `{ ...entry, fromOverview: false, page: id }`; the focused control is remembered as the opener. Over another page:
  `replaceState` (one Back still returns to the view).
- **`closePage()`**: `history.back()` when the page pushed its entry, else `replaceState` without the page parameters
  (a linked or reloaded page never leads Back out of the app).
- `applyPageLocation()` (popstate; returns true when the step opened, closed or changed a page), `dropPage()`,
  `takePageOpener()`, `registerUrlFlush(fn)` (used by `useUrlSync` and `useWorkspaceUrlSync`).

### `state/history.ts`

- `HistoryEntryState` gains `page?: PageId | null`, set only on the entry a page pushed. Entries from before brief 7
  have no `page` and still parse (tests in `state/page.test.ts`).
- Back / Forward over a step that only opens or closes a page keeps the view: `sameView(search, now)` (same incident,
  flood, workspace and listed hazard) → no `applyLocation`, so the time and the camera stay.
- Opening another event while a page is open drops the page (the new entry has none); a replaced entry keeps its page
  marker. `applyLocation` uses `DEFAULT_HAZARD`.

### `web/src/ui/page/`

- `PageHost.tsx` (`PageHost`, `PageLayer`): mounted once in `App.tsx` after both workspaces; renders the open page
  **through a portal on `document.body`** as `div.page-layer[role=dialog][aria-modal=true][aria-labelledby=page-title]`.
  Keys on the page never reach the app's window shortcuts (`stopPropagation`); Esc closes (not over an open
  `.popover`, not when a control inside already used it: `preventDefault`); Tab / Shift+Tab wrap inside the page.
  Review fixes (docs/redesign/reviews-7/web-foundations.md "Fixes"): the layer is keyed by the page (a page opened over
  a page starts at its top, R6); `PageContent` is the page's error boundary (a page whose module cannot be fetched, or
  that throws while drawing, shows `PageFailed`: "Could not open this page" with "Try again" in the usual frame, and the
  app stays mounted, R2); the layer ends with `div.page-toasts`, a zero-height sticky strip holding the app's toast
  stack (`Toasts` from `ui/Overlays.tsx`), so toasts show, are read out and can be closed while a page is open (R3).
- `PageFrame.tsx` `PageFrame({ title, subtitle?, children })`: sticky 52 px header, 44 px back button ("Back to the
  map", "Back to 3D" in Forensic, "Back" on phones with the full words as its accessible name), the title as
  `h1#page-title` (tabindex -1, focused on mount), body max 880 px with 16 px gutters on phones, footer with the two
  fixed lines (`FixedCopy variant="pill"` + "Not an all-clear. Follow local officials.").
- `pages.ts` `PAGES: Record<PageId, lazy(...)>` (each through `pageLoader(id, load)`: a module that failed to load
  gets a fresh lazy entry, so the next open or "Try again" fetches it again); `pageText.ts` (`PAGE_TITLE_ID`,
  `backLabel`, `BACK_SHORT`, `BACK_TIP`, `PAGE_FAILED_TITLE`, `PAGE_FAILED`, `PAGE_RETRY`); `focus.ts` (`pageKeyAction`, `nextTabIndex`, `focusables`, `countBefore`, `trapTab`, `restoreFocus`,
  `inertApp`, `APP_ROOT_ID`, `OPENER_FALLBACK = '[data-app-menu-trigger]'`).
- `styles/page.css`: the layer at `--z-popover` (a popover opened from the page and tooltips stay above it; the app's
  own toasts sit inside `#root`, under the layer, hence the layer's `.page-toasts` copy); a short fade-and-rise only
  under `prefers-reduced-motion: no-preference`.
- **Each page renders its own `PageFrame` with its title** (the lazy default export takes no props), so PageHost wraps
  the page in the dialog layer, not in the frame. While the page module loads, a frame titled "Loading…" shows.

**Deviations from PLAN-7 §5.2:**
- **`inert` and `aria-hidden="true"` go on `#root`** (main.tsx's container), not on `div.mw`: `#root` holds both
  workspaces (the map's `div.mw` and Forensic's `div.app`), so one rule covers both. Portals (the page, popovers,
  tooltips) are siblings of `#root` on `document.body` and stay usable.
- Guards added so no app handler acts under a page: `App.tsx` Esc handlers (the fire-card one runs in the capture
  phase, before the page), `state/runtime.ts` `useHotkeys`, the `/` shortcut in `location/SearchBox.tsx`.
- Focus on close: the opener if it is still in the page and not inert, else the visible "More" button
  (`[data-app-menu-trigger]`), else nothing.
- A **browser check** stands in for the "render-count" test (vitest runs in node, no DOM):
  `docs/redesign/shots-7/web-foundations/check-page.mjs` (22 checks: portal on body, `#root` inert, h1 focus, Tab wrap
  with three controls, tooltip on the page, H does nothing, Esc closes and restores focus, the same map canvas and
  element before and after, time kept, browser Back, reload, unknown page ignored, Forensic label, phone sizes, no
  page errors). Unit tests: `state/page.test.ts` (14), `ui/page/focus.test.ts` (10), `ui/page/PageHost.test.ts` (6,
  with `createPortal` mocked to check the container is `document.body`).

### Stub pages (filled later)

`ui/scorecard/ScorecardPage.tsx` (default export; `SCORECARD_TITLE` "Scorecard", `SCORECARD_SUBTITLE`) and
`ui/glossary/GlossaryPage.tsx` (default export; `GLOSSARY_TITLE` "Words explained"): a `PageFrame` with the title and
"This page is not ready yet." (with a `data-tip`). The owners replace the body; keep the default export.

## M3 · the "More" menu and slot files (49c9f51)

- `ui/menu/AppMenu.tsx` `AppMenu({ className? })`: `IconPill` (lucide `Info`, label `APP_MENU_LABEL` "More: words,
  records, sources and links", tip `APP_MENU_TIP`, `aria-haspopup="dialog"`, `data-app-menu-trigger`) opening the
  shared `Popover` (`placement="bottom-end"`, class `app-menu-pop`, 320 px, at most `100vw − 32px`) with
  `ShareItem`, `GlossaryItem`, `ScorecardItem`, `DataHealthItem`, each given `onDone` (closes the menu and focuses its
  button). When every item renders nothing, the menu shows `APP_MENU_EMPTY` "Nothing to show here yet." (CSS hides it
  as soon as one item renders).
- `ui/menu/appMenuState.ts` `useAppMenu { panel: 'data-health' | null, openPanel(panel), closePanel() }`.
- Review fixes (docs/redesign/reviews-7/web-foundations.md "Fixes"):
  - keyboard (R5): opening the menu moves focus to its first control (else to the menu box `div.app-menu`, tabindex
    -1); Esc closes it with focus back on the button; Shift+Tab before the first control closes it and focuses the
    button; Tab after the last control closes it and focuses the control after the button (the popover is at the end
    of the page, so the menu reads as if it came right after its button). Helpers in `appMenuState.ts`:
    `menuFocusTarget`, `returnFocusOnClose`, `closesOnFocusOut`, `menuTabExit`, `nextOutside`. **Slot owners: make
    each item a real control (`button.app-menu-item` or `a.app-menu-item`), so Tab and the first-item focus find it.**
  - Public's tip is `APP_MENU_TIP_PUBLIC` "Words explained, data sources and freshness, and a link to this view" (no
    scorecard in Public, D9; R7); Command and Forensic keep `APP_MENU_TIP`.
  - Forensic phones (R4): in both Forensic bars the button takes the bar's 34 px tool size with the 44 px `::before`
    touch target the other tools have; in the fire bar (`ui/Header.tsx`, class `fx-tool fx-more`) it moves to the
    second row, left of "Hide panels", from 341 to 760 px wide, so the fire's name keeps its room.
- Item markup for the slot owners (styles in `styles/appmenu.css`):
  `button.app-menu-item > svg.app-menu-item-icon + span.app-menu-item-text > span.app-menu-item-label +
  span.app-menu-item-sub` (44 px tall rows).
- Stubs (render nothing): `ui/menu/{Share,Glossary,Scorecard,DataHealth}Item.tsx` `({ onDone })`,
  `ui/share/SharedViewBanner.tsx` `({ where: 'map' | 'forensic' })`, `ui/share/ExactViewSync.tsx` `()`,
  `ui/health/DataHealthPanel.tsx` `()` (reads `useAppMenu`).
- Mounts: `AppMenu` last in the top bar's right group of `OverviewChrome`, `PublicFireChrome`, `CommandFireChrome`,
  `PublicFloodChrome`, `CommandFloodChrome`; in Forensic `ui/Header.tsx` and `ui/forensic-flood/FloodHeader.tsx` (in the
  Tools nav before "Hide panels", class `fx-tool`); in Forensic's "open an event first" bar (`right`).
  `SharedViewBanner where="map"`: first child of `App.tsx`'s `top-center`. `SharedViewBanner where="forensic"`:
  `ForensicWorkspace` default export, before the fire, flood or entry view (it positions itself).
  `ExactViewSync`, `DataHealthPanel`, `PageHost`: once each in `App.tsx`'s fragment around the workspaces.

**Deviations from PLAN-7 §5.3 / §5.6:**
- `ExactViewSync` is in `App.tsx` **above both workspaces**, not literally next to `ExtrasSync` (which lives inside
  the map workspace only), so it runs in the map and in Forensic as §5.3 asks.
- Phone size: the button is at least 40 × 40 px; in the overview and the Public fire view every bar button is 44 px
  (`styles/view-public.css`, brief 4 decision h) and the "More" button follows them.
- Forensic phones (review fix R4): 34 px like the bar's other tools, with the same 44 px touch target (PLAN-7 §5.6
  asks for a 40 px pill; the orchestrator confirms this exception).

## Screenshots (`docs/redesign/shots-7/web-foundations/`)

`appmenu-command-desktop.png` (Command, fire open, menu open: empty line until the items are filled),
`appmenu-public-phone.png` (Public fire view at 390 px, menu open), `page-stub-phone.png` (`?page=glossary` at 390 px).
