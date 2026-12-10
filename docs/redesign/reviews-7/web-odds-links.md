# Review: web-odds-links (brief 7)

- **Reviewer role:** `review-web-odds-links`. I am an independent reviewer and I changed no code.
- **Date:** 2026-12-10.
- **Branch:** `claude/cool-mayer-ki7to6`.
- **Ports used:** API 8749 and web 5229. I stopped both servers by PID afterwards and checked that both ports were closed.
- **Commits reviewed:**
  - `44905a4` M1: odds dots in Command's readout and Forensic's hover, the "In testing" tag on the run line,
    `SceneOverlays` on `useOpenEvent`;
  - `aa3b314` M2: exact-view links, the "Shared view" banner, `ExactViewSync`;
  - `42fe7f7` M3: live checks, screenshots, notes and report.
- **Measured against:**
  - PLAN-7 §5.4, §5.5, §5.6, §6.3 and §7.5 (the role), and D11, D12, D16 and D17;
  - CONTRACT §18 (§18.0, §18.3, §18.4 and §18.5);
  - consistency of SPEC.md, `contracts.py` and `types.ts`;
  - BRIEF-7 scope, and the safety rules in CLAUDE.md and BRIEF-7.
- **Live requests:** none. No Open-Meteo request, no FIRMS request and no other outside request. Everything ran on the
  fixture bundles with `FIRE3D_LIVE=0`.

## Verdict

**Changes needed. There is 1 blocker, 1 major finding, 3 minor findings and 4 nits.**

Most of the role is done well:
- the dots are exact or absent;
- the +24 h and +48 h stops work;
- every string matches PLAN-7 §6.3;
- a link copied in Public never names a run;
- the banner and its RUN_GONE line work in the real app.

All gates are green.

The two serious findings are these:
- **R1 (blocker):** a copied link carries the person's own location, or the address they searched, through the map
  camera (`view=`). It is accurate to about 1 m. The toast then says that the link does not include them.
- **R2 (major):** Forensic's hover box can show two numbers that contradict each other, for example "P(BURN) 73%" next
  to "0 of 31 runs".

Both have small fixes.

## Gates and tests run

| Check | Result |
|---|---|
| `cd web && npm run typecheck` | pass |
| `npm run lint` | pass. 55 warnings, all in `src/scene` (the baseline; none added) |
| `npm test` | pass. 170 files, 2163 passed, 3 skipped |
| `npm run build` | pass |
| `cd backend && uv run pytest -q` | pass. 1635 passed, 9 skipped |
| The role's own tests (`ui/odds`, `share`, `ui/share`, `location/oddsCheck.test.ts`) | 6 files, 85 passed |
| The PLAN-7 §5.1 hazard grep | prints exactly the 8 allowed lines. `SceneOverlays.tsx` no longer appears |
| Secret scan of every file in the three commits (count only) | value of `FIRMS_MAP_KEY`: 0. The name appears once, in the report's leak-scan sentence. `EARTHDATA_TOKEN` is not set |
| Banned words in the role's files ("FireTrace", Google, "safe", "low risk", "better", "smarter", "more accurate") | none in user-facing text. "safe" and "low risk" appear only in a code comment that forbids them |

**Live checks** (Chrome with SwiftShader, fixture data; my scripts are in `docs/redesign/shots-7/review-web-odds-links/`):
- **Stops, Command desktop, More open, point 36.18041, -121.49365:**
  - "End (72 h)": 29 of 31;
  - "+24 h": 1 of 31 "by Dec 11, 10:50 PST";
  - "+48 h": 25 of 31 "by Dec 12, 10:50 PST".

  The line and `aria-pressed` follow each click. These counts agree with the arrival P10, P50 and P90 shown under them.
- **A Command link** with `run=fx-gone-999`, `lyr`, `sel`, `view` and `t`:
  - the banner showed the live wording and RUN_GONE;
  - the default run `fx-001` stayed;
  - the point and the heading were restored;
  - the address bar then held `?ws=map&preset=command&incident=fixture-live&t=…&mode=live` only, so the one-shot
    parameters were dropped.
- **The same link on a phone** (390 × 844, reduced motion): no running animation. The banner is 358 × 142 px with 44 px
  buttons.
- **Copy link from the More menu in Public** (with `fx-001` selected in the store): the link had no `run=`. The menu
  lists "Copy link to this view" and the glossary only. The toast read "Link copied: this view at Dec 10, 10:50 AM PST.
  It does not include your location or a searched address."
- **A Forensic link** (`ws=forensic`, `view=…,60,45`): the 3D heading became 060°, the pitch stayed at 29° (a known
  issue), and the banner sat in Forensic's own top-centre stack.

## What I checked and found correct

- **D12, exact or absent:**
  - `exactCount` and `countValue` accept only whole numbers of runs.
  - `oddsModel` drops a stop that is not exact, not loaded, later than the run's end, above the end count, or lower
    than an earlier stop.
  - A run without count layers keeps the end stop alone, with "Counts before the end of the run need a newer run."
  - The readout's "about N %" case draws no dots.
- **Strings (§6.3):** I compared `oddsCopy.ts` and `shareCopy.ts` with PLAN-7 §6.3 word for word. All match. One
  string is extra: the hover's zero line, "0 of {n} runs by {time}. Not an all-clear." It is a safety addition and I
  accept it.
- **D17, Public:**
  - `buildExactView` never writes `run=` for the map in Public.
  - `applyExactView` never applies a run from a link to the Public view, even one typed into it.
  - The dots are imported only by `CommandReadout.tsx` and `SceneOverlays.tsx`, and a test guards this.
  - Count layers are fetched only in Command.
- **Forensic keeps `run=` even when the address says `preset=public`.** Forensic shows runs, so I accept this
  deviation. It is documented.
- **D16:** a link's run goes through `selectForecast`, so the store keeps it as a person's pick. A run that is gone
  leaves the default run and shows RUN_GONE (live check above).
- **Address bar:** `writeWorkspaceParams`, `navigationUrl` and `floodNavigationUrl` drop `run`, `fstep`, `lyr` and
  `shared`.
- **Link parsing:** the run id and the `lyr` keys are checked against strict patterns. `Object.prototype` names are
  not taken as layers.
- **Reduced motion:** the dot transitions run only under `no-preference`. The banner has no entrance animation under
  `reduce`. I measured no running animation on the phone check.
- **Phones:**
  - 31 dots fit in one row, and 51 wrap to 26 + 25 at the 760 px query;
  - the stops have 44 px touch targets;
  - the banner is the full width less 32 px, with 44 px buttons.
- **Colours:** amber `--m-forecast` and greys only. There is no green. The tag has a dashed amber edge with grey text.
- **Bundle:** `runtime.ts` now imports `sharedView.ts`, which pulls in `sceneStore` and `handoff`. Their `three`
  import is type-only, and the scene assets are dynamic imports, so the main chunk gains no three.js code.
- **Contract triple:** the role changed no data type. It reads `burned_count_24h` / `_48h` and `weather.anchor` as
  `types.ts` already declares them.

## Findings

### R1 (blocker): a copied link puts the device location or a searched address in `view=`; the toast says it does not

- **Files:**
  - `web/src/share/exactView.ts` 102 (`if (s.view) p.set('view', viewParam(s.view))`, 5 decimals);
  - `web/src/share/sharedView.ts` 73-86 (`currentView()` is the map's live camera);
  - `web/src/share/sharedView.ts` 130 (the toast).
- **What happens:**
  - D11 says a link never carries "my location" or a searched address. The code leaves out `sel` for those two
    sources, but it always writes the camera centre.
  - The app centres the camera on exactly those points:
    - "Use my location" flies the map to the device fix (`location/LocateButton.tsx` 89, zoom 14 for a 30 m fix);
    - an address search flies to the match (`location/SearchBox.tsx` 240-244, zoom 15 or more);
    - the readout's centre buttons fly back to the selected point (`location/CommandReadout.tsx` 44, `location/CardParts.tsx` 42).

  So the link carries the private point in `view=` to about 1 m.
- **Failing input** (`shots-7/review-web-odds-links/check-view-privacy.mjs`, run against the real app on my ports; the
  private point is 36.15123, -121.38765):
  - **Address in Command**, through `selectLocation({source: 'address'…}, {fly: true, zoom: 15})`, which is exactly
    what `chooseAddress` does. Then "Copy link to this view" from the More menu:
    - the link was `…&view=-121.38765,36.15123,15,0,0&run=fx-001&shared=…`;
    - the view centre is **0.0 m** from the address;
    - the toast said "Link copied without the selected point (your location and searched addresses are never put in
      links)." (`r1-address-in-view.png`).
  - **Device location in the overview**, through the real "Use my location" button with a browser geolocation of
    36.15123, -121.38765, then the More menu:
    - the link was `?ws=map&preset=command&view=-121.38765,36.15123,14,0,0&shared=…`, again **0.0 m** from the device;
    - the toast said "Link copied: this view at Dec 10, 21:41 UTC. **It does not include your location or a searched
      address.**" (`r1-device-location-in-view.png`).
- **Why it is a blocker:**
  - This is a privacy promise the app makes in its own words, and it is false.
  - The person's home is the most likely thing they locate or search before they share a fire view.
  - The test that should catch it (`exactView.test.ts` 150-156) puts the camera far from the private point, so it
    passes.
- **Fix** (in `exactView.ts` / `sharedView.ts`, owned by this role):
  1. Treat a link as having a private point when either of these is true:
     - the selection's source is `device` or `address`;
     - a device location is shown (`useWorkspace.device != null`).
  2. When it has one, leave `view=` out. The recipient then gets the event's own framing, or the overview's default.
     Rounding the centre is weaker, because a zoom-15 view of a street is still the street.
  3. Then use the existing `copiedNoPoint` toast. Its wording already fits.
  4. Forensic's `currentView()` needs the same rule, because the map's hand-off makes the 3D camera target the same
     point.
  5. Add a test with the realistic case: the camera centred on the device or address point. Check that neither its
     latitude nor its longitude appears anywhere in the URL, and that the copied toast does not claim "does not
     include your location" when a device location is shown.

### R2 (major): Forensic's hover shows "P(BURN) 73%" next to "0 of 31 runs" at the same spot

- **Files:**
  - `web/src/scene/probe/ProbeDriver.tsx` 186: `pBurn` is **bilinear** between four pixels;
  - `ProbeDriver.tsx` 189: `burnedRuns` is the **nearest** pixel;
  - `web/src/scene/overlays/SceneOverlays.tsx` 355 and 366: both are shown in the same box.
- **Failing input:**
  - I ported `localToPixel`, `sampleBilinear` and `sampleNearest` (`lib/geo.ts`) exactly. I then sampled the fixture's
    `fixture-live/fx-001/burn_probability.bin` at 20,000 random points in the modeled area.
  - At 192 points (about 1 %) the two numbers differ by 10 percentage points or more.
  - The worst point is local (x -373.7, z -3062.6). The box reads "P(BURN) **73%** by horizon" and, below it, "**0 of
    31** runs by Dec 13, 10:50 PST. Not an all-clear."
- **Why it matters:**
  - A1's purpose is "odds you can count". Two different answers in one box undo it, and they confuse a newcomer.
  - The gaps sit along fire edges, where people look most.
  - Command does not have this problem, because its readout uses the nearest pixel for both its figure and its dots.
- **Fix:** when `burnedRuns` is exact, show the P(BURN) figure from the same nearest pixel, as `k / n`. Keep bilinear
  only where no count is shown. Or, more simply, use the nearest pixel for both. Add a unit test that a pixel boundary
  gives the same figure in both places.

### R3 (minor): a shared link can open a run made with a model in testing, and Command shows its tag only inside the closed "More"

- **Files:**
  - `web/src/location/CommandReadout.tsx` 123-152: `ModelLine` has no tag;
  - `CommandReadout.tsx` 177: the tag is only in `More`;
  - `location/cardPrefs.ts` 13: `More` is closed by default.
- **What happens:**
  - A Command link with `run=<an ecmwf_aifs025 run>` selects that run for the person who opens it. D16 keeps a link's
    run.
  - The readout's first view then shows the AI run's sentence and dots with no "In testing: not yet scored". The tag
    appears only after "More about this spot" is opened.
  - The person opening the link made no choice. BRIEF-7 puts AIFS "behind a choice or a switch labelled 'In testing:
    not yet scored'". The link made that choice for them.
  - web-model-compare will tag the Layers run list later. That list is not the readout either.
  - I did not run this live, because there is no AIFS run in the fixtures. The code path is direct:
    `describe.ts testingTag` → `CommandRun.testing` → rendered only at line 177.
- **Fix:** show the existing tag (`run.testing`, `TAG_TEXT` with its tip) on `ModelLine` too. Or add one banner line
  when the applied run `isShadowRun`, using `TAG_TEXT`. No new wording is needed for the first option.

### R4 (minor): a Forensic link does not carry Forensic's own layers, although the menu says "Opens this event, place, time and layers"

- **Files:**
  - `web/src/share/exactView.ts` 106: `lyr` is built from the map's `MapLayerKey` / `FloodLayerKey`;
  - `web/src/share/sharedView.ts` 108;
  - Forensic's Layers tab uses `useStore.layers` (`LayerKey`, `ui/LayersTab.tsx` 150), which is a separate set.
- **Failing input:**
  - I opened `?ws=forensic&incident=fixture-live&…&lyr=-detections&shared=…`. Forensic's "Detections" stayed on
    (`r3-forensic-link-layers.png`).
  - In the other direction, switching off Trees or Isochrones in Forensic and copying the link writes nothing about
    them.
- **Why minor:** PLAN-7 §5.4 defines `lyr` as `MapLayerKey` / `FloodLayerKey`, so the role followed the plan. But in
  Forensic the menu's sub-line promises something the link does not do.
- **Fix:** pick one:
  - add Forensic's layer switches as a diff, for example under the same `lyr` with a `3d.` prefix;
  - or, in Forensic, write no `lyr` and say in the as-built note that Forensic layers are not part of a link.

  The orchestrator may prefer to note this in CONTRACT §18.3 instead.

### R5 (minor): a flood link copied in Public writes `fstep`, which is never applied; the banner then shows that old time

- **Files:**
  - `web/src/share/exactView.ts` 97-99: `fstep` is written for any flood with a cursor, Public too;
  - `web/src/share/sharedView.ts` 227: it is never applied in Public;
  - `web/src/ui/share/SharedViewBanner.tsx` 66: the banner shows `view.t ?? view.fstep ?? view.sharedMs`.
- **Failing input:**
  - The cursor survives a switch from Command to Public, because `state/flood.ts` keeps `cursorMs`.
  - In the running app I called `buildExactViewUrl` with `preset: 'public'`, the flood `fixture-flood` and
    `floodCursorMs` at Nov 20, 12:00 UTC. It returned `…&flood=fixture-flood&fstep=1795176000000&view=…&shared=…`.
  - When this link opens, the Public view shows now, while the banner reads "Shared view: Nov 20, 05:00 MST".
  - The as-built note says "A Public link carries no step", which this contradicts.
- **Fix:** in `buildExactView`, skip `fstep` when `isPublicView(s)`. Add the case to the "Public" tests.

### R6 (nit): the hover box is not measured again when its zero line adds a second line

- **File:** `web/src/scene/overlays/SceneOverlays.tsx` 298-302. `oddsShape` is only `n`, so moving between a pixel with
  some runs and a pixel with none does not measure the box again.
- **Effect:** the zero line "0 of 31 runs by … Not an all-clear." wraps to two lines. Near the bottom or right edge of
  the 3D view, the box can then extend about 15 px past the 8 px margin that the placement keeps.
- **Fix:** key the measure on `odds.k === 0` too.

### R7 (nit): a link to a past event first shows the live wording, then switches

- **File:** `web/src/ui/share/SharedViewBanner.tsx` 65. `past` is false until the linked event is open and its mode is
  known.
- **Effect:** while the bundle loads, the banner says "Shared view: {time}. Data may have changed since." It then
  changes to "Shared view of a past event at {time}."
- **Fix:** render the banner's line only once the event is open or missing. An overview link keeps the live wording.

### R8 (nit): screen readers hear the count twice under the model sentence

- **Files:**
  - `web/src/ui/odds/OddsDots.tsx` 62: with `caption="zero"`, the dots are `role="img"` named by the full line;
  - `CommandReadout.tsx`: `ModelLine` passes `caption="zero"`.
- **Effect:** the readout's own sentence ("29 of 31 model runs burned this spot by …") is read, and then "29 of 31
  model runs reached this spot by …" right after it.
- **Fix:** in `caption="zero"` mode, hide the dots from screen readers (`aria-hidden`) when `k > 0`. The sentence
  already says the count, and the zero note is visible text.

### R9 (nit): CONTRACT §18.3 and §18.4 no longer match the as-built names

- **What differs:** §18.3 lists `applyExactView` in `share/exactView.ts`, but it is in `share/sharedView.ts`. §18.4
  sketches `OddsDots({ k, n, stops?, size? })`, but the component also takes `by`, `caption` and `className`. The
  as-built note documents both, with reasons I accept.
- **Fix:** none for the role, because only the orchestrator edits CONTRACT.md. The orchestrator can point §18.3 and
  §18.4 at `contract7/web-odds-links.md` in the final check.

## Known issues in the role's report that I checked

- **Pitch is not applied in Forensic:** confirmed (029° kept).
- **The phone banner is tall:** confirmed, 142 px.
- **The touch-tap pin was checked only by reading the code:** I also read it.
  - `onUp` sets `pinned` with `dirty`.
  - `onLeave` ignores the touch leave while pinned.
  - The next `pointerdown` releases it.
  - A camera move does not release it: the box is probed again at the same screen point. That is acceptable, but the
    note's "until … a camera move" is not quite what the code does.

## Screenshots

In `docs/redesign/shots-7/review-web-odds-links/`. I looked at each one.
- `r1-address-in-view.png`: Command after an address pick and "Copy link". The toast promises the point was left out.
- `r1-device-location-in-view.png`: the overview after "Use my location" and "Copy link". The toast says the link does
  not include your location.
- `r3-forensic-link-layers.png`: a Forensic link with `lyr=-detections`. Detections is still on. The banner sits in
  Forensic's top-centre stack, and the heading is 060°.
- `odds-stops-24h-desktop.png`: Command's More with "+24 h" chosen: "1 of 31 model runs reached this spot by Dec 11,
  10:50 PST".
- `banner-run-gone-phone-reduced-motion.png`: the Shared view banner with RUN_GONE on a 390 px phone, under reduced
  motion.
- `check-view-privacy.mjs`: the script behind R1. It needs the API and the web server on my ports.

## Fixes

- **Fixer role:** `web-odds-links-fix`. **Date:** 2026-12-10. **Ports:** API 8747 and web 5227, both stopped by PID
  afterwards (both answered 000).
- **Commits:**
  - `424b5bf`: R1, R4 and R5, with their tests;
  - `a1938b1`: R2, R3, R6, R7 and R8, with their tests;
  - `71a62aa`: live checks, screenshots and the as-built note (`contract7/web-odds-links.md`);
  - the commit that adds this section and the report `reports/brief7-web-odds-links-fix.json`.
- I first confirmed each finding by reading the code. R1, R2, R4, R5 and R7 were also reproduced in the real app or by
  a failing unit test before the fix.

| Id | Severity | Outcome | What changed |
|---|---|---|---|
| R1 | blocker | fixed | A link leaves `view=` out when the selected point is a device location or an address, when the device location is shown, or when the camera frames a device location or a searched address from this visit (also after the address card is closed or the location hidden). |
| R2 | major | fixed | Forensic's hover takes P(BURN) from the same pixel as the run count (k / n) whenever that count is exact. |
| R3 | minor | fixed | "In testing: not yet scored" also shows on Command's model line, next to the sentence and the dots, so it is seen with "More" closed. |
| R4 | minor | fixed | A Forensic link carries Forensic's own 3D layers in `lyr`, prefixed `3d.`, and opening the link applies them. |
| R5 | minor | fixed | A flood link copied in Public writes no `fstep`. |
| R6 | nit | fixed | The hover box is measured again when its zero line appears or goes. |
| R7 | nit | fixed | A link to an event shows the banner only once the event is open and known to be live or past. |
| R8 | nit | fixed | Under the model sentence the dots are hidden from screen readers when some runs reached the spot. |
| R9 | nit | not fixed | Only the orchestrator edits CONTRACT.md. The as-built note gives the real names. |

### R1 (blocker): the camera no longer carries a private point

- **Rule** (`share/exactView.ts` `buildExactView`): `view=` is left out (`viewLeftOut`) when any of these holds:
  - the selected point's source is `device` or `address` (then `sel` is left out too, as before);
  - a device location is shown (`useWorkspace.device`);
  - the camera centre lies within `PRIVATE_NEAR_PX` (1500) screen pixels, at the camera's zoom, of a device location
    or a searched address from this visit.
- **Why the third case:** the review's two cases are covered by the first two. But the card's clear button and "Stop
  showing my location" leave the camera where it was, on the address or the device point. `share/sharedView.ts`
  therefore remembers those points for this visit, in memory only (never stored, never in the address bar).
- **Forensic:** the rule applies to the camera that Forensic hands back as well, so Forensic is covered.
- **Toasts:**
  - When the point was left out, the existing `copiedNoPoint` toast shows.
  - When only the map position was left out, a new string `SHARE.copiedNoView` shows: "Link copied without the map
    position, to keep out your location and searched addresses (they are never put in links)."
  - So the toast never says "It does not include your location" while that location's map position was the risk.
- **Who opens the link:** they get the event's own framing (or the overview's). That framing is the same one the
  sender gets from "Incident".
- **Tests:**
  - `exactView.test.ts`: the camera centred on the private point at zooms 8 to 17; the device shown with no point and
    with a clicked point; an address no longer selected, with the camera near it and far from it; `viewNear` at
    0.95× and 1.05× the radius.
  - `sharedView.test.ts`: the address in Command; "Use my location" in the overview (the toast is `copiedNoView`, and
    "It does not include your location" is absent); the card closed and the location hidden; Forensic's 3D camera on
    an address.
  - In each case neither the latitude nor the longitude appears anywhere in the URL.
  - With the old line restored, 9 of these tests fail.
- **Live** (`shots-7/web-odds-links-fix/check-fixes.mjs`, the review's private point 36.15123, -121.38765):
  - **Address in Command:** the link was `…&incident=fixture-live&t=…&mode=live&run=fx-001&shared=…`, with no `view`
    and no `sel`. The toast was `copiedNoPoint` (`r1-address-no-view.png`).
  - **Address, then the card's clear button:** no `view`; the toast was `copiedNoView`
    (`r1-address-closed-no-view.png`).
  - **"Use my location" in the overview:** `?ws=map&preset=command&shared=…`; the toast was `copiedNoView`
    (`r1-device-no-view.png`).
  - **"Back to the fire" after the address:** the fire's framing (zoom 10.9) still frames the address, about 7 km from
    its centre, so `view` stays out. This is deliberate. The person who opens the link gets that same framing anyway.

### R2 (major): P(BURN) and the count agree

- **Change:** a new pure helper, `hoverBurn(nearest, smooth, members)` in `ui/odds/odds.ts`. `ProbeDriver.tsx` uses it.
  - While the pixel's count is exact, `pBurn = k / n` from that pixel.
  - Otherwise it stays the bilinear value, and no dots are drawn.
- **Tests** (`odds.test.ts`): a float32 raster with a pixel boundary. Just west of the boundary the smooth value is
  about 34 %, and the box now says 0 % beside 0 of 31. The test also sweeps the whole raster: the percentage is
  k / n at every point.
- **Live:** I ran the app's own `lib/geo` and `hoverBurn` over the fixture's real raster at 20,000 random points.
  - Before the fix, the largest gap was 62 points. After it, no box disagrees.
  - At the review's worst point the box now says "P(BURN) 0%" beside "0 of 31 runs" (it said 73 % before).
  - A real hover read "P(BURN) 100% by horizon · 0% now" with "31 of 31 runs by Dec 13, 10:50 PST"
    (`r2-forensic-hover.png`).
  - Every pixel of `fixture-live/fx-001` is a whole number of runs, so the percentage there is always k / n.

### R3 (minor): the tag on the first view

- **Change:** `ModelLine` shows the same tag (`TAG_TEXT` with its tip) after the "Model" tag and before the sentence.
  The run line in "More" keeps its own tag. No new wording.
- **Test** (`oddsCheck.test.ts`): the tag is rendered on the model line for an AIFS run and an RRFS-anchored run, and
  not for other runs.
- **Live:** no AIFS run is in the fixtures. I rewrote `fx-001`'s `forecast.json` to `ecmwf_aifs025` in the test
  browser only, and opened a Command link with `run=fx-001`. With "More" closed, the model line read: the tag
  "EXPERIMENTAL MODEL", the tag "IN TESTING: NOT YET SCORED", then "29 of 31 model runs burned this spot by Dec 13,
  10:50 PST (72 h)…".
  Screenshots: `r3-testing-tag-on-model-line.png`, and `r3-testing-tag-phone.png` (390 px, the tag fits on the line).

### R4 (minor): Forensic's layers in a Forensic link

- **Change:** from Forensic, `lyr` also lists Forensic's own layers that differ from their defaults, prefixed `3d.`
  (for example `-3d.trees,3d.wind`).
  - Fire: `useStore.layers` against `DEFAULT_LAYERS`.
  - Flood: `useForensicFlood.layers` against `FLOOD_FORENSIC_DEFAULTS`.
- **Applying:** `applyExactView` sets those layers. A `3d.` key never switches a map layer of the same name, and
  unknown keys are ignored. The map's own entries keep working as before.
- **Tests:** build, parse, the prefix filter, applying for a fire and a flood, and a round trip that copies from
  Forensic.
- **Live:** `?ws=forensic&incident=fixture-live&lyr=-3d.detections,3d.wind&shared=…` turned Forensic's Detections off
  and Wind on (`r4-forensic-link-layers.png`). A copy from Forensic then wrote `lyr=-3d.trees,-3d.detections,3d.wind`.
- **Documentation:** the as-built note records this difference from the §5.4 table.

### R5, R6, R7 and R8

- **R5:**
  - `fstep` is skipped when `isPublicView(s)`. A test covers Public, Command, and Forensic with `preset=public`.
  - Live, in the running app: `fstep` was null in Public and `1795176000000` in Command.
- **R6:** the measure key is now `n|k>0`.
- **R7:**
  - While the linked event is not open, or its live/past state is not known, the banner renders nothing. A missing
    event already closes it. A test steps through nothing open, then loading, then past.
  - Live, the banner texts seen while a past-event link loaded (polled every 50 ms) were "(no banner)" and then "Shared
    view of a past event at Jul 2, 2025 11:00 PDT." only (`r7-banner-past.png`).
- **R8:** with `caption="zero"` and k > 0, the dots are `aria-hidden`. At zero they keep the image with the full zero
  line. Test added.

### Not fixed

- **R9:** CONTRACT §18.3 and §18.4 belong to the orchestrator. `contract7/web-odds-links.md` lists the real names
  (now including `viewLeftOut`, `SCENE_LAYER_PREFIX`, `hoverBurn` and `copiedNoView`), for the final check to point at.

### Gates after the fixes

- **Web:**
  - `npm run typecheck`: pass;
  - `npm run lint`: 55 warnings, all in `src/scene` (the baseline);
  - `npm test`: 171 files, 2194 passed, 3 skipped;
  - `npm run build`: pass.
- **Backend:** `uv run pytest -q`: 1686 passed, 9 skipped.
- **Scans:**
  - the secret scan of the changed files, count only: the `FIRMS_MAP_KEY` value appears 0 times, and
    `EARTHDATA_TOKEN` is not set;
  - "FireTrace": 0;
  - the new strings have no "safe", no "low risk" and no Google.
- **Outside requests:** no live outside request was made (fixture data, `FIRE3D_LIVE=0`).
