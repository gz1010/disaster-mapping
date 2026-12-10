# Review: web-foundations (brief 7)

- **Reviewer role:** `review-web-foundations`. I am an independent reviewer and I changed no code.
- **Date:** 2026-12-10.
- **Branch:** `claude/cool-mayer-ki7to6`.
- **Ports used:** API 8737 and web 5217. I stopped both servers by PID afterwards and checked that both ports were closed.
- **Commits reviewed:**
  - `f293cf2` M1: hazard table, open event, click order, default run;
  - `d2435b8` M2: `?page=` full pages;
  - `49c9f51` M3: the "More" menu (AppMenu) and the slot files;
  - `9cf8f29` notes and report.
- **Measured against:**
  - PLAN-7 §5.1 to §5.6, §6.2 and §7.2 (the role), and D9, D16 and D17;
  - plan7-critique F1 and F19;
  - CONTRACT §18 (§18.3 to §18.7);
  - consistency of SPEC.md, `contracts.py` and `types.ts`;
  - BRIEF-7 scope;
  - the safety rules in CLAUDE.md.
- **Live requests:** I made none. No Open-Meteo request, no FIRMS request and no other outside request. Everything ran on fixture bundles with `FIRE3D_LIVE=0`.

## Verdict

**Approve with fixes. There are 2 major findings, 4 minor findings and 3 nits.**

The role did what PLAN-7 §7.2 asks:
- the hazard table and the open-event module replace the two-way checks;
- the map's click order is a list;
- `?page=` opens a full page with Back, Esc and focus handled;
- the More menu and the slot files are mounted in every chrome;
- the default run skips the AI model.

All gates are green. Every string I checked matches the plan word for word.

The two major findings are about what happens around these pieces:
- **R1:** a forecast job started by someone else can still switch a viewer onto an AI-model run. This is the critique F1 scenario, reached by another path.
- **R2:** a page that fails to load blanks the whole app.

Both have small fixes.

## Gates and tests run

| Check | Result |
|---|---|
| `cd web && npm run typecheck` | pass |
| `npm run lint` | pass. 55 warnings, all in `src/scene` (the baseline; none added) |
| `npm test` | pass. 160 files, 1984 passed, 3 skipped |
| `npm run build` | pass |
| `cd backend && uv run pytest -q` | pass. 1537 passed, 9 skipped |
| The role's own tests (hazards, mapModules, status, page, store, ui/page, ui/menu) | 10 files, 82 passed |
| The PLAN-7 §5.1 grep for two-way hazard checks | prints exactly the 9 allowed lines: AnalysisTab 122; SceneOverlays 187; describe.ts 236, 396, 403 and 534; time.ts 123; timeZone.ts 60 and 65 |
| The role's browser check `docs/redesign/shots-7/web-foundations/check-page.mjs` on my ports, SwiftShader | 22 of 22 passed |
| Secret scan of the role's diffs (count only) | `FIRMS_MAP_KEY`: 0. `EARTHDATA_TOKEN`: 0 |
| Banned words in added lines ("safe", "low risk", "FireTrace", google, nominatim) | none in user-facing text. "safe" appears only in test regexes that forbid it and in one code comment |

## What I checked and found correct

- **M1 does not change behaviour.** I went through each converted check case by case:
  - `parseWorkspaceParams`, LocationCard, LayersPanel, `fireMode`, FrameButton, ForensicWorkspace, HazardSwitch, OverviewChrome, `handoff` (`SCENE_ASSETS`), `views` (`mapChromeOf`), LeaderLabels (`LEADERS`), MapAttribution, MapControls, CoordinateStrip, SearchBox and `extras/client.ts` all keep their old results for fire and flood.
  - `byHazard` is an exhaustive `Record<Hazard, T>`, so a third hazard will not compile until every row is filled. That is the plan's intent.
  - The subscription that focused the fire hazard when a fire opened moved from `state/flood.ts` to `openEvent.ts` without changing what it does.
  - The only import cycles are type-only (`table.ts` → `views.ts`), so there is no cycle when the code runs.
- **The default run (D16).**
  - `defaultRunOf` returns the newest ready run whose ensemble is not `ecmwf_aifs025`, and `null` when only AI runs exist.
  - It is used at the three places PLAN-7 §1.3 names (`store.ts` 454, 595 and 940).
  - `TAG_TEXT` ("In testing: not yet scored"), `TAG_TIP` and `RRFS_RUN_TIP` match §6.2 word for word.
- **Click order.** `MAP_CLICK_ORDER = ['flood', 'fire']`, and `routeClick` goes through it. A click on a flood feature over a fire still opens the flood, as before.
- **Pages: history and Back.** These flows passed in my own browser checks:
  - **(a)** Floods overview → page → Back: the hazard stays "flood", the map canvas is the same element (not remounted), and history grows by exactly one entry while the page is open.
  - **(b)** Public flood view → page → Esc: the flood stays open.
  - **(d)** Change the time and open a page at the same moment, then Back: the time is kept and `t=` stays in the URL.
  - **(g)** Fire → flood switch: history grows by one entry, and Back returns to the fire.
- **Page modality.**
  - `#root` gets `inert` and `aria-hidden` while a page is open.
  - Tab and Shift+Tab stay inside the page, and Esc closes it.
  - Focus returns to the control that opened the page, or else to the More button.
  - No key typed on a page reaches the app's window shortcuts.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, the page and the menu run no animations (check **e**).
- **Menu.** It opens with Enter (`aria-expanded="true"`, role dialog), Esc closes it, and focus goes back to the button (check **h**).
  - The label, the tip and the empty text match §5.3 word for word.
  - The popover is never wider than `100vw − 32px`. On a 390 px phone it spans 62 to 382 px.
- **Slot stubs.** All nine slot files from the §5.3 table exist with the exact exports and props listed there, and they are mounted where §5.3 says. A stub that returns `null` leaves no gap.
- **Contracts.** SPEC.md, `contracts.py` and `types.ts` are untouched by this role, and none of them needed to change.
- **Safety.**
  - The page footer uses the shared `NOT_ALL_CLEAR` line.
  - The page text says nothing about evacuation, never says "safe" or "low risk", and uses no Google data.

## Findings

### R1 (major): someone else's AI-model forecast job still becomes the run a viewer sees

- **Files:** `web/src/state/store.ts` 605, 700-704 and 923; the backend's `latest_for` at `backend/fire3d/api/jobs.py:207`.
- **What happens:**
  1. When a viewer opens a fire (`selectIncident`, line 605) or the live refresh runs (`refreshManifest`, line 923), the store adopts any running forecast job named in `detail.job`. It then polls that job with `selectFinishedForecast` as its "on done" step.
  2. The backend fills `detail.job` from `latest_for(incident_id)`. That returns the newest active job for the fire, **whoever started it**: another tab, another person, or a Forensic user trying the AI model.
  3. When the job finishes, `selectFinishedForecast` calls `selectForecast(result.run_id)`. If that run is an `ecmwf_aifs025` run, the viewer is switched onto the AI-model run although they never picked it.
  4. If the job's result has no `run_id`, the fallback (line 702) picks the newest ready run **of any ensemble**, so an AI run that happens to be newest is chosen. This is the same fault that `defaultRunOf` was written to remove.
- **Failing input:** my scratch vitest repro (`repro/adopt.test.ts`; it fakes `fetch` and was not added to the repo). Both cases pass, which proves the bug:
  - A viewer shows `gfs-1`. `refreshManifest` sees another session's running forecast job, which finishes with `result.run_id = 'aifs-9'`. The viewer ends on `aifs-9`.
  - A viewer opens the fire while that job runs. The viewer also ends on `aifs-9`.
- **Why it matters:**
  - D16 says "The run a view opens by default is never a shadow-model run". Critique F1's scenario was "every Command viewer of that fire gets the AIFS run by default".
  - With this path, every viewer who has the fire open while someone runs the AI model is moved onto the AI run when it finishes.
  - The plan (§5.1b) does say that "the run of `selectFinishedForecast` (a job's own result)" stays unchanged. It means the viewer's **own** job. The adoption path was not considered, so this is partly a gap in the plan that the role inherited.
- **Fix:**
  - Remember the job ids this session started (in `startForecast`).
  - In `selectFinishedForecast`, follow `result.run_id` only for those jobs.
  - For an adopted job, keep the current run, or use `defaultRunOf` when no run is shown.
  - Replace the "any ensemble" fallback on line 702 with `defaultRunOf(manifest.forecasts)`.
  - Add the two store tests above. The expected result is that the viewer stays on `gfs-1`, and that the viewer's own AIFS job still opens its run.

### R2 (major): a page that fails to load blanks the whole app, and a reload does it again

- **Files:** `web/src/ui/page/PageHost.tsx` 72-77 (`PageLayer`). There is also no error boundary in `main.tsx` or `App.tsx`.
- **What happens:**
  - `PageLayer` wraps the lazy page in `<Suspense>` but not in an error boundary.
  - React sends errors up the component tree even through a portal. So a page chunk that fails to download, or a page that throws while rendering, unmounts the whole React root.
- **Failing input (browser, SwiftShader):** I blocked the request for `GlossaryPage.tsx` and then called `openPage('glossary')`.
  - `#root` dropped to 0 children and there was no page layer: a blank white window.
  - The page error was "Failed to fetch dynamically imported module".
  - The URL still had `page=glossary`, so reloading opens the same failing page again.
  - Screenshot: `page-module-fails-blank-app.png`.
- **Why it matters:**
  - A lost connection or a redeploy (old chunk names) is enough to cause this.
  - The map, the open event and the two fixed safety lines all disappear, and the only way out is to edit the URL by hand.
  - Later roles will put real data into these pages (scorecard, data health), so a render error in one of them takes the whole app down.
- **Fix:**
  - Put an error boundary inside `PageLayer`, around the `Suspense`.
  - Its fallback renders `PageFrame` (so the back button still works) with one plain line, for example "This page could not be opened just now. Go back and try again."
  - Key the boundary by `page` so that opening another page resets it.
  - Add a test with a page component that throws.

### R3 (minor): toasts are hidden under an open page, although the plan and the code comments say they stay visible

- **Files:** `web/src/ui/page/PageHost.tsx` 7-8 and 13-14; `web/src/styles/page.css` 2-3. PLAN-7 §5.2 (line 965) says toasts "are still visible and still close themselves".
- **What happens:**
  - Toasts render inside the app (`App.tsx` 411).
  - Their container sits inside `.mw` (map) or `.app` (Forensic). Both are `position: fixed`, which makes each its own stacking context.
  - So the toasts' `z-index: 50` only counts inside that box. The whole box sits below the body-level page layer at `--z-popover` (40).
- **Failing input (browser):** on the map, with no page, a toast is visible. With a page open, `document.elementFromPoint` at the toast's centre returns `.page-body`, and the toast cannot be seen.
  - Screenshot: `page-toast-hidden.png`.
  - Forensic gave no clear result because SwiftShader was too slow, but `.app` has the same `position: fixed`.
- **Why it matters:**
  - Later roles plan toasts that are shown while a page may be open. Examples are "Link copied: this view at {time}…" (PLAN-7 line 1219) and its privacy variant, which says what was left out of the link.
  - The reader would not see them.
- **Fix:** either
  - render `<Toasts/>` inside `PageLayer` while a page is open (or portal the toast stack to `document.body` above `--z-popover`); or
  - accept the behaviour and correct the comments and PLAN-7 §5.2.

  The first is better, because the share toast carries privacy wording.

### R4 (minor): on phones the Forensic bar's fire name shrinks to nothing

- **Files:** `web/src/styles/appmenu.css` 96-101; `web/src/ui/Header.tsx` 130; `web/src/styles/forensic-narrow.css` 77-86.
- **What happens:**
  - The narrow rule `.tb-icon.app-menu-btn { min-width: 40px; min-height: 40px }` overrides Forensic's compact 34 × 34 px tools, which get their 44 px touch target from a transparent `::before`.
  - The More button is the widest pill in the bar, and the fire picker and name lose the space.
- **Measured (Forensic fire, SwiftShader):**

  | Width | Picker / name with the More button | Without it |
  |---|---|---|
  | 390 px | 108 px / 13 px ("R.") | 158 px / 63 px |
  | 360 px | 78 px / 0 px (only "2025" shows) | 128 px / 33 px |

  - Screenshots: `forensic-fire-phone.png` and `forensic-fire-phone-360.png`.
  - The role's report already lists Command's "Ced…" truncation. The Forensic case is not listed.
- **Why it matters:** on a phone in Forensic the reader cannot see which fire is open.
- **Fix:**
  - In `.app .fx-bar`, let the More button use the bar's 34 px size and the existing 44 px `::before` touch target. That is how its neighbours meet the touch-size rule.
  - Or, on phones, move one existing Forensic tool into the menu.
  - PLAN-7 §5.6 asks for a 40 × 40 pill, so the orchestrator should confirm the Forensic exception.

### R5 (minor): the More menu cannot be used with the keyboard alone

- **File:** `web/src/ui/menu/AppMenu.tsx` 36-57.
- **What happens:**
  - Enter opens the menu, but focus stays on the button.
  - The next Tab goes to the next app control underneath ("Copy reported incident coordinates" in my check), not into the menu.
  - The menu stays open, and focus never reaches its items.
  - This is how the shared `Popover` already behaves (it does not move focus). But the More menu is the only way into Words explained, the Scorecard and Data sources and freshness, and `aria-haspopup="dialog"` tells screen readers to expect a dialog.
- **Failing input:** browser probe `tab.mjs`. Open the menu with Enter, add an item to the menu, press Tab. `document.activeElement` is outside the popover.
- **Fix:**
  - When the menu opens, focus its first `.app-menu-item`. If the menu is empty, focus the popover itself.
  - Keep the existing return of focus to the button on Esc.
  - Add a test for each.

### R6 (minor): a page opened over another page starts at the old scroll position

- **Files:** `web/src/ui/page/PageHost.tsx` 73 (the layer is not keyed by page); `web/src/ui/page/PageFrame.tsx` 21-23 (`focus({ preventScroll: true })`).
- **What happens:**
  - `openPage` over an open page replaces the history entry, and the same `.page-layer` element stays mounted, so its scroll offset is kept.
  - The new `h1` is focused with `preventScroll`, so nothing scrolls back up.
- **Failing input:** browser probe `scroll.mjs`. On the glossary page, scroll to 2000 px, then call `openPage('scorecard')`. `scrollTop` stays 2000 and focus is on `#page-title`, which is off screen.
- **Why it matters:**
  - The reader lands in the middle of the new page with its title out of view.
  - PLAN-7 expects pages to open at the top (lines 1049 and 1300).
  - Later roles will link from page to page, for example a glossary term on the scorecard.
- **Fix:** give `PageLayer`'s content `key={page}`, or set `scrollTop = 0` when `page` changes. Add a test.

### R7 (nit): in Public, the More button's tip promises "how forecasts did"

- **File:** `web/src/ui/menu/AppMenu.tsx` (`APP_MENU_TIP`).
- **What happens:**
  - The tip is "Words explained, how forecasts did, data sources and freshness, and a link to this view". That is PLAN-7 §5.3's exact text.
  - But D9 keeps the Scorecard out of Public, so the Public menu has no such item.
- **Fix (for the orchestrator and web-scorecard):** a Public tip without "how forecasts did", or one tip that does not list the items. The role did follow the plan here.

### R8 (nit): the browser checks are outside the gates

- **File:** `docs/redesign/shots-7/web-foundations/check-page.mjs`.
- **What happens:**
  - The checks that the map is not remounted, that the app is inert, that focus returns and that history grows by one entry live only in this script.
  - It is not run by `npm test` or by the final check, so a later role could break page modality and no gate would fail.
- **Fix:** move it to `web/scripts/` and run it in the final check. The role already filed this as a `cross_role_request`.

### R9 (nit): three converted hazard checks are `switch … case 'flood'`, which the grep cannot see

- **Files:**
  - `web/src/map/mapController.ts` 1394 and 1657;
  - `web/src/map/floodController.ts` 531.
- **What happens:**
  - These compare a click-hit kind or a camera-frame kind, not the hazard.
  - I checked all three: they behave correctly and are not hazard checks.
  - But the §5.1 grep looks for `=== 'fire'`-style comparisons only, so a real hazard check written as `case 'flood'` would get past it.
- **Fix:** have the final check's grep also match `case '(fire|flood)'`, with these three lines allowed by content.

## Notes for the integrator (not defects of this role)

- **The Forensic entry page bar at 1280 px:** the Fires | Floods switch (x 414 to 557) sits under the view pill (x 509 to 771). This was already the case before brief 7. The More button does not change it, because the right-hand group always rendered. Screenshot: `forensic-entry-1280.png`.
- **Page header alignment on wide screens:** the back button and title sit at the window's left edge, while the 880 px body column is centred. On a 1920 px window they are more than 300 px apart. Worth one look when web-glossary-cards and web-scorecard fill the pages.
- **The 40 px More pill on Command phones** adds to the existing "Ced…" name truncation that the role reported. R4's fix could be applied there too.

## Screenshots

I looked at every screenshot. They are saved locally under `docs/redesign/shots-7/review-web-foundations/`. They are not committed: this role commits only this file.

- `command-desktop-menu.png`: the More menu open in Command, desktop. The empty text shows, because all slots are stubs.
- `public-fire-phone-menu.png`: Public fire at 390 px with the menu open. The popover fits on screen (x 62 to 382, 8 px from the right edge).
- `command-fire-phone.png`: Command fire at 390 px. Nothing overlaps, and the name is cut to "Ced…" (already reported by the role).
- `page-scorecard-desktop.png`: the scorecard stub page, with the sticky header, "Back to the map" and the footer line.
- `forensic-fire-menu.png`: the menu in Forensic, desktop.
- `forensic-fire-phone.png` and `forensic-fire-phone-360.png`: R4.
- `forensic-flood-phone.png`: Forensic flood header at 390 px. It fits.
- `forensic-entry-1280.png`: the integrator note above.
- `overview-floods-phone.png`: Floods overview at 390 px with the More pill.
- `page-module-fails-blank-app.png`: R2.
- `page-toast-hidden.png`: R3.

## How the findings were verified

- **R1:** a vitest repro in my scratch folder that loads the real `useStore` and fakes `fetch`, run with the repo's vitest. Both cases fail the D16 expectation, as described.
- **R2, R3, R5 and R6:** Playwright probes against the running app on ports 8737 and 5217 with SwiftShader, using fixture bundles. Each probe printed the measured DOM state that I quote above.
- **R4:** element widths measured with `getBoundingClientRect` at 390 and 360 px, with the More button present and with it removed from the DOM.
- **R7 to R9:** reading the code against PLAN-7.
- **Dropped:** whether chrome that renders through its own portal on `document.body` (for example the orbit hint) stays reachable while `#root` is inert. My probe could not check it, because the hint had already closed itself, so I made no finding.
