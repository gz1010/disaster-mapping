# Brief 7 · web-odds-links · as built

P4 A1 (odds as dots) and E2 (exact-view links) on the web (PLAN-7 §5.3, §5.4, §6.3, §7.5; CONTRACT §18.3-18.5).
Three milestones, each committed and pushed: M1 44905a4, M2 aa3b314, M3 (the commit that adds this note). This role
was resumed after a cut-off: the earlier agent's `ui/odds/odds.ts`, `oddsCopy.ts` and the count-layer fields in
`location/types.ts` were checked and kept; everything else was written in this run. This note lists the names later
roles use and every place the build differs from PLAN-7.

## Odds dots (M1)

### Pure model: `web/src/ui/odds/odds.ts`

- `EXACT_EPS = 1e-3`, `COUNT_LEADS_H = [24, 48]`, `MAX_PER_ROW = { wide: 52, narrow: 31 }`.
- `exactCount(p, n)`: a burn probability that is a whole number of runs out of `n` (within `EXACT_EPS`), else null.
  `countValue(v, n)`: a count-layer pixel (uint8) that is a whole number from 0 to `n`, else null.
- `columnsFor(n, narrow)`, `rowsFor(n, narrow)`, `dotStates(k, n)`: 31 runs in one row; 51 runs in one row on wide
  screens and two rows (26 + 25) on phones.
- `oddsLine`, `hoverLine` fill the §6.3 strings.
- `oddsModel({ k, n, startMs, horizonH, leads, countLayers, fmt })` returns `OddsModel { n, stops }`, or null when `k`
  is null (no exact count: no dots, D12). Its stops are `OddsStop { id: 'h24' | 'h48' | 'end', label, tip, k, byMs, by }`:
  - A +24 h or +48 h stop appears only when the run has the count layers, the lead is before the end of the run, its
    count is exact, it is not above the end count, and the counts never fall from one stop to the next.
  - The end stop's tip is "Counts before the end of the run need a newer run." when the run has no count layers and
    lasts more than 24 hours.
- `oddsCopy.ts`: the §6.3 strings word for word (`ODDS`), plus `RUNS_WORDS` ("model runs") and `RUNS_TERM`
  (`runs-reached`, the glossary id).

### Component: `<OddsDots>` in `web/src/ui/odds/OddsDots.tsx`

```ts
OddsDots({ k, n, by, stops?, size?: 'md' | 'sm', caption?: 'line' | 'hover' | 'zero', className? })
RunsText({ text })   // wraps "model runs" in <Term id="runs-reached">
```

- The root is `div.odds.is-{size}` with `data-odds="k/n"`. The grid columns are the CSS variables `--odds-cols` and
  `--odds-cols-narrow`.
- `caption="line"`: the dots are `aria-hidden`, and a visible line says "{k} of {n} model runs reached this spot by
  {time}", with "model runs" as a dotted glossary word. With stops, the line is `aria-live="polite"`.
- `caption="zero"` (under the readout sentence): the zero note shows only when k is 0. At zero the dots have
  `role="img"` and the full zero line as their label; with some runs they are `aria-hidden`, because the sentence above
  already says the count (fix R8).
- `caption="hover"` (Forensic): "{k} of {n} runs by {time}".
- With more than one stop, the stops are buttons (`aria-pressed`, `data-tip`, an `aria-label` with the full line).
  With one stop, it is a static span with `tabIndex=0`, so its tip can still be read.
- Only `location/CommandReadout.tsx` and `scene/overlays/SceneOverlays.tsx` import it. A test checks this, so the dots
  never reach Public.

### Where it shows

- **Command readout** (`location/CommandReadout.tsx`):
  - `ModelLine` puts the dots under the existing model sentence (end of run, `caption="zero"`).
  - `More` puts the dots, the stops and the line after the figure row.
  - The picked stop resets when the point or the run changes (`oddsKey`).
- **Readout model** (`location/describe.ts`):
  - `ModelSummary.odds?: OddsModel | null` is set only in Command and only for an exact count.
  - `CommandRun.testing: { text, tip } | null` comes from `testingTag(f)`: AIFS runs get `TAG_TIP`, RRFS-anchored runs
    get `RRFS_RUN_TIP`, all others get null (`models/status.ts`).
  - The tag `In testing: not yet scored` shows as `span.cro-tag.odds-tag` (a dashed amber `--m-forecast` border,
    grey text, focusable, the tip in `data-tip`) in two places: on `ModelLine` itself, after the "Model" tag and
    before the sentence, and on the "More" run line. The first is needed because a shared link can open such a run
    while "More" is closed (fix R3). `ModelLine` is exported for its test.
- **Check** (`location/locationCheck.ts`, `types.ts`):
  - `countLayersOf(f)` reads the count layers.
  - The forecast check's ok state gains `leadCounts`, `countLayers` and `anchor`.
  - `useLocationCheck` asks for `burned_count_24h` and `burned_count_48h` only in Command (`REQ_COMMAND`).
- **Forensic hover**:
  - `scene/sceneStore.ts` `Probe` gains `runs`, `burnedRuns` and `runEndMs`, set by `scene/probe/ProbeDriver.tsx`
    through `hoverBurn(nearest, smooth, members)` (`ui/odds/odds.ts`). While the pixel's count is exact, `pBurn` is
    that same pixel's k / n, so the box never shows "P(BURN) 73%" beside "0 of 31 runs" (fix R2). Without an exact
    count it stays the bilinear value between pixels.
  - `SceneOverlays.tsx` `ProbeReadout` draws small dots with "{k} of {n} runs by {time}".
  - A touch tap now pins the hover readout. The next touch, or a press, lets it go. A camera move probes the same
    screen point again; it does not release the pin.
  - The box is measured again when the zero line appears or goes (fix R6).
- `SceneOverlays.tsx` `ViewDock` reads the hazard from `useOpenEvent()` (the line PLAN-7 named). The hazard grep prints
  only the allowed lines.

### Styles: `web/src/styles/odds.css`

- Dots are 6 px (`md`) or 4 px (`sm`) with 2 px gaps: amber `--m-forecast` when filled, a grey ring when empty.
- Stops are small mono buttons. On phones, a `::before` gives each one a 44 px touch target.
- Transitions run only under `prefers-reduced-motion: no-preference`.
- There are no new colours.

## Exact-view links (M2)

### Pure: `web/src/share/exactView.ts`

- `ONE_SHOT_PARAMS` (= `SHARED_LINK_ONE_SHOT` from `state/workspace.ts`: `run`, `fstep`, `lyr`, `shared`).
- `SHAREABLE_SOURCES = ['click', 'coords', 'event', 'incident']` (D11). `'device'` and `'address'` are never written.
- `SCENE_LAYER_PREFIX = '3d.'`: Forensic's own 3D layers in `lyr` (fix R4).
- `PRIVATE_NEAR_PX = 1500` and `viewNear(view, point)`: the camera frames a point when its centre lies within that many
  screen pixels of it, at the camera's zoom (fix R1).
- `MINUTE_MS`, `toMinute(ms)`.
- `isPublicView({ workspace, preset })`: the map with the Public preset.
- `ShareState`: a snapshot of what a link describes. Fix R1 adds `deviceShown` and `privatePoints`; fix R4 adds
  `sceneLayers` (Forensic only). `viewParam(v)`, `layersParam(current, defaults)`.
- `buildExactView(s) → { url, pointLeftOut, viewLeftOut }`, `buildExactViewUrl(s) → string`.
  - It keeps the origin and path. Every parameter is rebuilt from the snapshot (no stale `?t=`, `?page=` or hash).
  - It writes `ws`, `preset`, `persp`, `basemap`, `units` and `hazard` through `writeWorkspaceParams`, then the event
    (`incident` / `flood`).
  - A fire gets `t` (always, minute-rounded) and `mode`. A flood gets `fstep` (the handle in ms, minute-rounded;
    none when the handle is at now, and none from the Public view, which always shows now: fix R5).
  - Then `view` (lon,lat to 5 decimals, zoom to 2, bearing 0-360 to 1, pitch to 1), and `sel` only from a shareable
    source.
  - **Privacy (D11, fix R1).** The app flies the camera to the device location and to a searched address, so the
    camera centre can be that point to the metre. `view` is left out (`viewLeftOut`) when any of these holds:
    - the selected point is a device location or an address (then `sel` is left out too: `pointLeftOut`);
    - the device location is shown on the map (`deviceShown`);
    - the camera frames (`viewNear`) a device location or an address from this visit (`privatePoints`), for example
      after the address card was closed or the location hidden.

    The person who opens the link gets the event's own framing, or the overview's.
  - `lyr` lists only the switches that differ from the shown hazard's defaults (`key` on, `-key` off). From Forensic
    it then lists Forensic's own 3D layers that differ from their defaults, prefixed `3d.` (`-3d.trees,3d.wind`;
    fix R4). The fire's 3D layers are `useStore.layers` (`DEFAULT_LAYERS`), the flood's are `useForensicFlood.layers`
    (`FLOOD_FORENSIC_DEFAULTS`).
  - `run` for a fire outside the Public view, then `shared`.
  - Commas are left readable (`view=-121.43,36.2,11.4,20,0`); they parse the same.
- `parseExactView(search) → ExactView | null`. It is null without a positive `shared=`.
  - `ExactView { sharedMs, workspace, preset, event, hazard, t, view, run, fstep, layers }`.
  - Run ids must match `/^[A-Za-z0-9][\w.:-]{0,127}$/`.
  - `t` and `fstep` are minute-rounded and must be positive.
- `parseLayers(v) → LayerSwitch[]` (keys may carry the `3d.` prefix), `knownLayers(list, defaults, prefix = '')`
  (unknown keys and `Object.prototype` names are ignored; with the prefix, only the prefixed entries, without it),
  `withoutOneShot(href)`.

### At run time: `web/src/share/sharedView.ts`

- `useSharedView`: zustand `{ view, notes: ('RUN_GONE' | 'STEP_GONE')[], open, close() }`.
- `startupView`: the link in the address when the module loads, read before any address-bar sync can drop its
  parameters.
- `currentView()`: the map's live camera (else `useWorkspace.view`). In Forensic it is the 3D camera as it would hand
  back to the map (`ui/shell/handoff.ts`).
- `shareStateNow(nowMs?)`, `viewTimeOf(s)`.
- `privatePoints()`, `forgetPrivatePoints()` (tests): the device locations and searched addresses of this visit, kept
  in memory only (never stored, never in the address). A `useWorkspace` subscription adds each device location set
  and each selected point whose source is `device` or `address` (also a dragged address pin), the newest 32.
- `copyExactView()`:
  - It writes to the clipboard, else opens `window.prompt("Copy this link", url)`.
  - The toast says "Link copied: this view at {time}. …". When the selected point was a device location or an address
    it says `copiedNoPoint`. When only the map position was left out it says `copiedNoView`: "Link copied without the
    map position, to keep out your location and searched addresses (they are never put in links)." (fix R1; the
    one string added to §6.3).
- `stepFor(frames, fstep, nowMs)` (pure). It snaps to a step within `STEP_EPS_MS` plus 30 s. Otherwise it keeps the
  time when it lies after some listed step or after now (a handle moved by hand). Otherwise the step is gone.
- `applyExactView(v) → cancel`:
  1. It drops the one-shot parameters (`history.replaceState`) and sets the linked hazard's layers: the map's, and
     Forensic's own from the `3d.` entries.
  2. **Fire:** it waits for the linked bundle (ready and not loading; it stops if another event opens or the fire is
     missing). Outside the Public view with `run=`:
     - a kept, ready run is selected with `selectForecast`, an explicit pick, so D16 keeps it;
     - otherwise `RUN_GONE` is added.
     Then `t` is applied again.
  3. **Flood**, unless the link is to the Public view: it waits for the flood's timeline, then calls `moveHandle`
     with `stepFor`'s answer (`STEP_GONE` when the step is gone).
  4. **Forensic `view`:** once the event's grid is known, it calls `flyToLocal` (the same distance as the map's
     hand-off), and again after the scene assets arrive. A view outside the modeled area keeps the event's own framing.
  5. The banner closes when another event opens (from an overview link, when any event opens) or when the linked
     event is missing.
- `isLinkedEvent(now, ev)`: a flood link may name an alias. The store then holds the canonical id, and the summary's
  aliases match.
- `goToNow()`: for a fire, stop playing and move to `defaultTimeFor(manifest)`; for a flood, `moveHandle(id, null)`.
  Then it closes the banner.

### UI

- `ui/share/ExactViewSync.tsx` calls `applyExactView(startupView)` once per page. A module flag guards against
  StrictMode running effects twice. It renders null.
- `ui/share/SharedViewBanner.tsx` (`where: 'map' | 'forensic'`):
  - It renders only in its own workspace, while open.
  - It is `role="status"`, labelled "Shared view".
  - The live wording (also for an overview link) has "Go to now" only while the linked live event is open. The past
    wording has Close only.
  - A link to an event shows the banner only once that event is open and known to be live or past, so a past event
    never reads "Data may have changed since" first while its data load (fix R7). An overview link shows it at once.
  - RUN_GONE and STEP_GONE appear as lines below.
  - `{time}` is `t`, else `fstep`, else the share time, with its zone and the year when it differs from this year.
  - In Forensic it is portalled into the 3D view's own `.top-center` stack. Until that stack exists (or on a "not
    prepared" page) it floats below the bar (`is-floating`).
- `ui/menu/ShareItem.tsx`: `button.app-menu-item[data-menu-item="share"]`, with the Link2 icon, "Copy link to this
  view" and its sub-line. It calls `onDone()`, then `copyExactView()`.
- Forensic's Share pill (`ui/Menus.tsx` `ShareButton`) and the flood header (`ui/forensic-flood/FloodHeader.tsx`)
  call `copyExactView()`. Their tip is now "Copy link to this view".
- `state/runtime.ts` `shareUrl()` is the wrapper `buildExactViewUrl(shareStateNow())`.
- `state/workspace.ts` `writeWorkspaceParams` and `state/history.ts` `navigationUrl` / `floodNavigationUrl` drop
  `run`, `fstep`, `lyr` and `shared`.
- `styles/share.css` reuses the info banner:
  - the link icon is grey, there are no new colours, and the buttons have a focus ring;
  - phones (760 px) get the full width less 32 px, wrapped text and 44 px buttons;
  - there is no entrance animation under reduced motion.

## Differences from PLAN-7 and CONTRACT §18

- **`applyExactView` lives in `share/sharedView.ts`, not `share/exactView.ts`.** `exactView.ts` stays pure (the round
  trip tests need no stores or window). A re-export from `exactView.ts` would make an import cycle in which
  `startupView` could read `exactView.ts` before it has run.
- **`run=` is left out only for the Public view (the map with the Public preset).** A Forensic link keeps its run even
  when the address still says `preset=public`, because Forensic is not Public and shows its runs (D17, §5.5).
  PLAN-7's sentence "with `preset=public` never writes `run=`" is met for every link copied in Public. The F4 test (an
  AIFS run in Public: no `run=`, no "aifs") passes, and a test pins the Forensic case.
- **`fstep` accepts a time between two steps,** because the Command hydrograph lets the handle sit on any minute. It
  also accepts a time after now. A time before every listed step, or with no steps, gives STEP_GONE and the newest
  step.
- **A Public link applies no flood step,** and a Public view has no handle. The flood step waits for the timeline,
  which only the views with a handle load. A Command or Forensic link gets its step once that view loads the timeline
  (2 minutes at most, then it gives up).
- **The 3D camera takes the link's centre, zoom (as distance) and heading. It does not take the pitch:** `flyToLocal`
  has no pitch, and the map's own hand-off does the same.
- **`OddsDots` has more props than the §18.4 sketch** (`by`, `caption`, `className`). They are additive.
- **`view` is not written "always" (fix R1, review blocker).** D11 wins over the §5.4 table: a camera that may frame
  a device location or a searched address is left out, as described above.
- **`lyr` also carries Forensic's own 3D layers from a Forensic link** (`3d.` prefix, fix R4). The §5.4 table names
  only `MapLayerKey` / `FloodLayerKey`, but the menu's sub-line promises the layers, and Forensic's are a separate set.
- **One string was added to §6.3:** `SHARE.copiedNoView` (fix R1).
- **The narrow breakpoint is the app's 760 px (`NARROW_QUERY`),** not the 640 px in the plan's dot text.
- **The stop tips are plain text, with no dotted glossary word,** because tooltips are text only. The visible line
  carries the glossary word.
- **The count layers are asked for only in Command.** Public never shows odds, and Forensic's hover reads the end of
  run from `burn_probability`.
- **Share pill tips changed** from "Copy a link to this incident at the current time" and "Copy a link to this flood
  in 3D" to the menu item's label, because the link now carries the whole view.
