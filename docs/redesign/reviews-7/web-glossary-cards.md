# Review: web-glossary-cards (brief 7)

- **Reviewer role:** `review-web-glossary-cards`. I am an independent reviewer and I changed no code.
- **Date:** 2026-12-10.
- **Branch:** `claude/cool-mayer-ki7to6`.
- **Ports used:** API 8745 and web 5225. I stopped both servers by PID afterwards (uv 625, uvicorn 638, npm 627,
  sh 643, vite 644) and checked that both ports were closed.
- **Commits reviewed:**
  - `fec9cf2` M1: the glossary page, the 65 terms with their views, the menu item, the Public guard;
  - `2a56379` M2: the layer "i" cards on every legend and layer row, and dotted row names;
  - `1a20e20` M3: the phone sheet, reduced motion, keyboard, wording guards, shown times, NWCG links, notes and report;
  - `4c035d7` the M3 hash in the notes.
- **Measured against:**
  - BRIEF-7 (decision 3a: fixed text, no generated text; the shadow-first and wording rules);
  - PLAN-7 §6.5 (strings, terms and the card table), §5.5 (where things mount and the Public guard), §5.6 (phones and
    reduced motion), §7.4 (the role) and D17;
  - CONTRACT §18.0, §18.4 to §18.6;
  - the role's as-built note `docs/redesign/contract7/web-glossary-cards.md`;
  - the safety rules in CLAUDE.md.
- **Live requests:** I made no Open-Meteo, FIRMS or Earthdata request. Everything ran on fixture data
  (`fixture-demo`, `fixture-live`, `fixture-flood`) with `FIRE3D_LIVE=0`. To check that the glossary's official
  links and quotes are true, I opened each of the 8 official links once, 2 seconds apart (NWS glossary ×5, the NWS
  fire-weather page, NWCG PMS 205 and the Oregon OEM PDF).

## Verdict

**Approve with small fixes. There are no blocker or major findings. There are 3 minor findings and 5 nits.**

The role built what PLAN-7 §7.4 asks for:
- the "Words explained" page, with all 65 terms;
- dotted words, with a model-only guard for Public;
- an "i" card on every legend and layer row of PLAN-7 §5.5, in Public, Command and Forensic;
- a bottom sheet on phones, with motion that stops under reduced motion.

The safety wording is good throughout:
- every model card says "experimental" and "never advice on when to leave";
- every "no outline", "no zone" or "no product" line says it is not an all-clear;
- the two NWS definitions are quoted word for word inside `data-verbatim`, with the issuer, the day they were copied
  and a link.

I compared every card line and every non-README definition with PLAN-7 by script, and all of them match word for
word. The NWS quotes, the NWCG link and the Oregon level names are true today: I checked each one on its own page.

The three minor findings are small:
- **R1:** keyboard focus gets lost after you go from a card to the glossary and back;
- **R2:** the Forensic "i" is smaller on touch screens than the report says;
- **R3:** three cards leave out a time that the app already has.

## Gates and tests run

| Check | Result |
|---|---|
| `cd web && npm run typecheck` | pass |
| `npm run lint` | pass. 55 warnings, all in `src/scene` (the baseline; none added) |
| `npm test` | pass. 170 files, 2163 passed, 3 skipped |
| `npm run build` | pass |
| `cd backend && uv run pytest -q` | pass on the committed tree: 1630 passed, 9 skipped. My first run (with `-x`) stopped at `test_us_pipeline_quota.py::test_refused_ensemble_falls_back_with_the_limit_named`. That was while `backend-ai-weather-fix` was editing the ensemble fetch, and it committed `ddb94e7` during the run. A full re-run after that commit passed. This role changed no backend file. |
| The role's own tests (`ui/glossary`, `ui/layerinfo`, `FloodLegend.test.ts`, and the two edited web-foundations tests) | 7 files, 97 passed |
| Card table, PLAN-7 §6.5 against `howToRead.ts` (my script, all 36 plan keys) | identical, word for word. The only extra key is `selection` (deviation 1 in the as-built note) |
| Terms, PLAN-7 §6.5 against `glossaryTerms.ts` (my script, 65 ids, names and non-README definitions) | identical. The only differences are the ones the plan asks for: term 26 drops the plan's instruction text, and term 53 has its README sentence with "A flood message…" |
| Official links, each opened once | all 8 answered 200. The Red Flag Warning quote matches the NWS glossary entry (only the spacing differs). The Fire Weather Watch quote matches `weather.gov/safety/wildfire-ww`. NWCG PMS 205 serves its own page ("NWCG Glossary of Wildland Fire, PMS 205"). The Oregon OEM release of May 24, 2024 names "Be Ready, Be Set, Go Now" |
| Secret scan of the role's files (count only) | the `FIRMS_MAP_KEY` value: 0. Secret assignments: 0. Google / WeatherNext: 0. Nominatim: 0 |
| Files outside the role's ownership | only `ui/page/PageHost.test.ts` and `ui/menu/AppMenu.test.ts`: one line each, recorded as a cross-role request |

## What I checked in the browser (SwiftShader) and found correct

- **The glossary page:**
  - Command, `?page=glossary&term=ensemble`, desktop: it scrolls to "Ensemble", marks it and moves focus to it.
  - The definitions link to other words and never to the word itself, and the official links open in a new tab.
  - Public on a phone (390 px), `?term=aifs`: it opens at the top, says "59 words" and marks nothing. Focus is on the
    h1. The page text contains none of "AIFS", "(AI)", "In testing", "not yet scored" or "ECMWF". The page is 390 px
    wide (no sideways scroll), and the back button is 44 px.
  - Public, `?term=red-flag-warning`, under `--reduced-motion`: the NWS quote keeps its numbered line breaks, then
    comes the caption "NWS's own words, copied Dec 10, 2026." and the link, then the plain line. 0 CSS animations run.
- **Command fire legend:**
  - Enter on the "i" opens the card, and focus goes to its title.
  - The card shows "Shown: Aug 16, 13:39 PDT".
  - Esc closes the card, and focus goes back to the "i".
  - A dotted word or the "Words explained: Observed fire ›" link opens the glossary at that word, and the card closes
    under the page.
- **The Command Layers drawer:**
  - Clicking the "i" does not toggle the row.
  - Esc closes the card and leaves the drawer open.
  - Clicking the card's text keeps both the card and the drawer open.
  - Clicking a dotted row name toggles the row, as documented.
  - 9 rows have 9 "i" buttons, with the keys `observed`, `perimeters`, `detections`, `forecast`, `events`,
    `selection`, `evacuation`, `cameras` and `recentImagery`.
- **Phones (390 px, touch):**
  - The Public flood key's "i" is 32 × 32 px. It opens a modal sheet (`role="dialog"`, `aria-modal`) with a 44 px
    close button.
  - Tab cycles close → dotted word → link → close, and never leaves the sheet.
  - Esc returns focus to the "i", and a tap on the backdrop closes the sheet.
  - With reduced motion, no animation runs at 40 ms. Without it, `li-sheet-up` and `li-fade` run.
  - The phone Layers drawer with a card on top works the same way.
- **Forensic:** all 18 fire rows have an "i" at the end of the name column. The Fuels card reads correctly, and the
  slider and % columns keep their width.
- **Command flood:** the satellite chip's card ends "Shown: Dec 6." The legend row wraps to two lines at 1280 px
  without overflowing (the Command fire legend too).
- **Public fire** (`fixture-demo`, `fixture-live`): the only "i" is the perimeter item's. The only dotted word is
  "perimeter". No AI wording appears.

The screenshots I looked at are in my scratch folder (they stay out of git, because this task commits only the review
file): `/tmp/claude-0/s/664265588536/scratchpad/rev-wgc/shots/`. They are `g-cmd.png`, `g-pub-phone-aifs.png`,
`g-pub-redflag.png`, `card-cmd.png`, `drawer-card-cmd.png`, `pub-flood-phone.png`, `inside-drawer-phone.png`,
`forensic-card.png`, `cmd-flood-sat.png`, `pub-flood-floodplain.png`, `pub-live-desk.png` and `cmd-flood-1280.png`.

## Findings

### R1 (minor): focus lands on the "More" button, not the "i", after going from a card to the glossary and back

- **What happens:**
  1. Open the Command fire view (`?preset=command&incident=fixture-demo`).
  2. Focus the "Observed fire" legend "i" and press Enter.
  3. Activate "Words explained: Observed fire ›", or a dotted word in the card's lines. The glossary opens.
  4. Press Esc.

  Focus ends on `BUTTON.tb-icon.app-menu-btn`, the More menu. I measured this in the browser, the same way for both
  the link and a dotted word. A keyboard or screen-reader user loses their place in the legend or the Layers drawer.
- **Why:**
  - `state/page.ts:143` (`openPage`) stores the focused element as the page's opener. Here that element is the link
    inside the card.
  - `LayerInfoCard.tsx:52-56` then closes the card because a page opened, so that link leaves the document.
  - On close, `PageHost.tsx:36-41` cannot focus the opener and falls back to `[data-app-menu-trigger]`.
- **Plan:** PLAN-7 §7.4 M3 asks for "keyboard (Enter / Esc / focus return)". The report says focus goes "back to the
  'i' after Esc or the close button". That is true for Esc and the close button, but not on the way back from the
  glossary.
- **Fix (role's own files):** before `openPage`, move focus to the card's anchor, the "i". Two places need it:
  - `HowToReadPanel`'s `onWord` (`LayerInfoCard.tsx:64-68`);
  - the dotted words inside the card. For these, an `onClickCapture` on `.li-body` can focus `anchor.current` when the
    target is an `a.gl-term`. `Term.tsx`'s own click still opens the page.

  The opener is then the "i", which stays mounted.

### R2 (minor): the Forensic "i" stays 20 × 20 px on touch screens

- **What happens:** in a touch context (1180 × 820, `pointer: coarse` true), every Forensic layer-row "i" measures
  20 × 20 px. I measured this on Forensic `fixture-demo`, Layers tab.
- **Why:** `layerinfo.css:86-90` (`.lrow-name > .li-btn { width: 20px; height: 20px }`) is more specific than the
  touch rule at `layerinfo.css:36-42` (`@media (pointer: coarse) { .li-btn { width: 32px; height: 32px } }`), so the
  touch rule never applies there.
- **Report and test:**
  - The report and the as-built note say "the 'i' is 32 px on touch screens".
  - The CSS test (`layerInfo.test.ts:270-274`) checks only the generic rule, so it does not catch this.
  - 20 px is also below the 24 px minimum target size in WCAG 2.2.
- **Fix:**
  - Add `@media (pointer: coarse) { .lrow-name > .li-btn { width: 32px; height: 32px; margin: -6px -4px; } }` after
    the Forensic rule. The negative margin keeps the 30 px row height.
  - Extend the CSS test to check this rule too.

### R3 (minor): three cards leave out a time the app already has ("Shown: {time}")

PLAN-7 §6.5 says: "Every 'How old' line ends with the layer's own time when the app has it." These three cards do not:

- **The Forensic forecast row** (`LayersTab.tsx:225` passes no `shown`):
  - The card reads "Made at the run's issue time, from the weather and fire data of that moment." and gives no time.
  - The store already holds that time: `window.__store.getState().forecast.issued_ms` was `1796918561517` in
    `fixture-demo`. It is the same store and field that `LayersPanel.tsx:83` (`useShownTime`) uses for Command's
    forecast row.
  - The report's known issue ("that tab keeps no time for each layer") is not true for the forecast. The forecast is
    the experimental layer, where the age matters most.
- **The Public flood key's FEMA floodplain item:**
  - The item reads "… · effective Sep 25, 2010–Aug 2, 2021", but its card's How old line is only "The map's effective
    date." I reproduced this by turning the floodplain on in the Layers drawer.
  - The cause: `FloodKey.tsx:63` passes `it.time`, and `floodKeyItems` (`floodView.ts:651-653`) puts the date only in
    the item's text, so `it.time` is empty for this item.
- **The Command flood legend's floodplain chip** (`FloodLegend.tsx:222`) also has no `shown`. `FloodLegend` already
  reads `nfhl` (`FloodLegend.tsx:145`), and Forensic's flood tab does pass `floodplainEffective`.

**Fix:**
- pass `fmtAt(forecast.issued_ms, …)` for the Forensic `forecast` row;
- pass `nfhlEffective(nfhl, tz)` for the floodplain item and chip.

All of these are in the role's own files.

### R4 (nit): dotted row names promise a definition that a keyboard or touch user cannot reach

- **What happens:** toggle-row names are dotted `<span>`s (`Term.tsx:38-43`, `inControl`):
  - they take no focus;
  - their tip shows only on mouse hover (`ui/Tooltip.tsx` ignores touch);
  - a tap on them toggles the layer.

  On a phone, a newcomer who taps the dotted "perimeters" to learn the word hides the perimeters instead.
- **Status:** this is deviation 2 in the as-built note, and the reason (a link inside a `<label>` or `<button>` would
  take the row's click) is sound. The "i" card's "Words explained" link gives the way to the word.
- **Suggestion (optional):** drop the dotted style for in-control words under `(pointer: coarse)`, so the underline
  does not promise a tip that never comes. Otherwise, accept it as documented.

### R5 (nit): two tooltips on two legend "i" buttons

- **Where:**
  - `MapLegend.tsx:70` and `FloodLegend.tsx:88` render `<li title={title}>`, and the "i" sits inside it.
  - So the "i" of the NWS fire-weather row (`MapLegend.tsx:166-170`) and of the last gauge diamond
    (`FloodLegend.tsx:211`, `:265`) show the browser's native `title` ("National Weather Service Red Flag Warnings…",
    "River gauge: Major…").
  - The app's own tip "How to read: …" shows as well.
- **How I verified it:** by reading the code. A native tooltip cannot be captured in a headless screenshot.
- **Fix:** move the `title` to the label `<span>`, or give the "i" an empty `title`.

### R6 (nit, for the orchestrator): the RRFS term is listed in Public

- **What happens:** `glossaryTerms.ts:414` (`rrfs`) has all three views, so Public lists "RRFS: NOAA's Rapid Refresh
  Forecast System…".
- **The conflict:**
  - CONTRACT §18.0 says: "A model with registry status `shadow` (now `ecmwf_aifs025`, and `rrfs_conus` as an
    anchor)…: Nothing about it… appears in Public."
  - PLAN-7 §6.5 and D17 make only six terms model-only, and RRFS is not one of them. BRIEF-7 says the shadow-first
    rule "applies to AIFS".
- **Status:** the role followed the plan exactly. The definition is neutral, and Public shows no RRFS output anywhere
  else. This needs a decision, not a code change:
  - if §18.0 is meant literally, add `rrfs` to the model-only views (the count becomes 58);
  - otherwise, note in §18.0 that the glossary's RRFS entry is allowed.

### R7 (nit): a strings file the contract does not list, and the wording guard does not cover

- **What happens:**
  - The page title, subtitle, search label and tip, the no-match line and the menu label and sub-line live in
    `ui/glossary/glossaryCopy.ts`.
  - CONTRACT §18.6 lists only `glossaryTerms.ts` and `howToRead.ts` as this role's strings files. The as-built note
    lists `glossaryCopy.ts`, but not as a deviation.
  - The wording guard (`layerInfo.test.ts:70-83`) checks `HOW_TO_READ` and `GLOSSARY_TERMS`. It does not check these
    strings or the section headings `GLOSSARY_GROUPS`.
- **Risk:** low. The strings are plain and match PLAN-7.
- **Fix:** add these strings to the guard, and add the file to the as-built note's deviations, so the final check's
  per-file wording scan finds it.

### R8 (nit): the section buttons scroll the page but leave focus behind

- **What happens:** `GlossaryPage.tsx:68-70` (`jump`) scrolls to a section heading but does not move focus. After
  pressing "Floods and rivers", the next Tab goes to the next section button instead of into the flood words.
- **How I verified it:** by reading the code. `jump` only calls `scrollIntoView`.
- **Fix:** give the section `h2` `tabIndex={-1}` and focus it after the scroll (`preventScroll`, as `?term=` already
  does for an entry).

## Notes that are not findings

- **History:** the role disclosed that `fec9cf2` has 5 lint warnings and that `2a56379` has a type error in a test
  file. Both are fixed from `1a20e20` on. Pushed history cannot change, so nothing to do.
- **Desktop card:** it is a non-modal popover, so Tab can leave it to the end of the page. This is the shared
  `Popover`'s behaviour and the role documented it. The phone sheet is modal.
- **Cross-role test edits:** the two one-line edits in web-foundations' tests (`PageHost.test.ts`,
  `AppMenu.test.ts`) are reasonable, and the role recorded them as a cross-role request.
- **Outside this role:** `ui/page/PageHost.test.ts:126` and `:145` (web-foundations, from `d2435b8` / `3c0b804`)
  spell the banned reference-demo name literally inside a regex. This role's own guard builds the name from parts. I
  am passing this to the final check; it is not counted above.

## Fixes

- **Fixer role:** `web-glossary-cards-fix`, 2026-12-10, branch `claude/cool-mayer-ki7to6`.
- **Commits:**
  - `940e663`: the code fixes for R1, R2, R3, R5, R7 and R8, their tests, and the as-built note;
  - `62420f2`: a cleaner keyboard ring on the section headings (R8) and the screenshots;
  - the commit that adds this section and the report `docs/redesign/reports/brief7-web-glossary-cards-fix.json`.
- **Ports used:** API 8743 and web 5223, both stopped by PID afterwards. All checks ran on fixture data
  (`FIRE3D_LIVE=0`). I made no Open-Meteo, FIRMS or Earthdata request.

### What was fixed

| Finding | Fix | Test | Checked in the browser |
|---|---|---|---|
| **R1** (minor): focus lands on "More" after card → glossary → back | New `ui/layerinfo/cardFocus.ts`. A click capture on the card body (`LayerInfoCard.tsx`) calls `focusOpenerFirst`: when a dotted word or "Words explained: … ›" opens the glossary in this tab, focus moves to the card's "i" first (no scroll). The page then remembers the "i" as its opener, and the "i" stays in the document. A Ctrl / Cmd / Shift / Alt click or a middle click (a new tab) leaves focus alone. `HowToReadPanel` uses the same `opensInPlace` test as `Term.tsx`. | `layerInfo.test.ts`: the helper moves focus only for a plain click on a card link, never for other clicks or a new tab; the selector names what the card renders. | Command `fixture-demo`, desktop: Enter on the Observed fire "i", then Enter on "Words explained" or on a dotted word, or a mouse click on either, then Esc: focus is on `button.li-btn[observed]` (or `[perimeters]`) every time. Back (browser history) does the same. Phone (390 px, touch, Layers drawer, bottom sheet): the same for the perimeters and forecast "i". No tooltip stays over the glossary page; after Esc the "i" shows its own tip "How to read: Observed fire", as after closing a card with Esc. |
| **R2** (minor): the Forensic "i" stays 20 px on touch screens | `styles/layerinfo.css`: `@media (pointer: coarse) { .lrow-name > .li-btn { width: 32px; height: 32px; margin: -6px -4px } }`, after the 20 px desktop rule. | `layerInfo.test.ts`: the touch rule exists and comes after the desktop rule. Any other rule that sizes the "i" under 32 px must also have a later touch rule of 32 px or more. | Forensic `fixture-demo`, 1180 × 820: with touch (`pointer: coarse`), all 18 "i" are 32 × 32. Without touch, they are 20 × 20. Rows stay 30 px high both ways, and the column widths are unchanged (18 / 26 / 115 / 60 / 32 px). |
| **R3** (minor): three cards leave out a time the app has | New `ui/layerinfo/shownTimes.ts`. `forensicShown` gives the Forensic forecast row the run's issue time (`ui/LayersTab.tsx`), in the same format as Command's Layers drawer. `floodKeyShown` gives the Public flood key its times (`ui/public/FloodKey.tsx`): FEMA's effective dates for the floodplain and, by the same §6.5 rule, the NWS forecast area's issue time, whose item said "issued {time}" while its card did not. Command's floodplain chip (`map/FloodLegend.tsx`) passes `nfhlEffective(nfhl, zone)`. | New `shownTimes.test.ts`: the helpers, then each row's wiring, with the "i" replaced by a stub that shows the `shown` it gets. I checked that the Forensic and Command floodplain tests fail without the fix. | Forensic forecast card: "Made at the run's issue time, … Shown: Dec 10, 08:02 PST." Public floodplain: "The map's effective date. Shown: Sep 25, 2010–Aug 2, 2021." Public forecast area: "The forecast's reference time. Shown: Dec 10, 7:00 AM MST." Command floodplain chip: "Shown: Sep 25, 2010–Aug 2, 2021." |
| **R5** (nit): two tooltips on two legend "i" | `LayerInfoButton` has `title=""`. In HTML, an empty title says the ancestors' advisory text does not apply, so the row's native `<li title>` no longer shows over the "i". The row's own words keep their native tip. This also covers the Command flood chips whose `<li title>` carries a layer's state. | `layerInfo.test.ts`: the button renders `title=""`. | Read only: a native tooltip cannot be captured in a headless screenshot (the same limit as the review). |
| **R7** (nit): `glossaryCopy.ts` is not in CONTRACT §18.6 or the wording guard | The wording guard (`layerInfo.test.ts`) now checks every string that `glossaryCopy.ts` exports, a sample of each of its functions, the section headings `GLOSSARY_GROUPS`, the close button's word and the "i"'s name. A new export without a sample fails the test. The as-built note lists the file as deviation 9. | the guard itself | — |
| **R8** (nit): section buttons scroll but leave focus behind | `glossaryPageModel.ts` `jumpToSection` scrolls to the heading (smooth unless reduced motion), then focuses it without a second scroll. The section `h2` has `tabIndex={-1}`. A keyboard-only ring is drawn a little outside the heading. | `GlossaryPage.test.ts`: every heading has `tabindex="-1"` in page order; the order of scrolling and focusing; a missing heading does nothing. | Enter on "Floods and rivers": focus is on `h2#gl-group-flood`. The next Tab goes to the flood section's first link. A mouse click moves focus with no ring. |

The as-built note `docs/redesign/contract7/web-glossary-cards.md` now has:
- the new files;
- the shown-time column for `LayersTab`, `FloodKey` and `FloodLegend`;
- the 32 px touch rule for Forensic;
- the empty `title`;
- the focus step;
- deviations 9 (`glossaryCopy.ts`) and 10 (section focus).

The role's report listed a known issue: "Forensic fire rows pass no 'Shown' time". That no longer holds for the
forecast row. The other Forensic fire rows still pass none, because each of them has no single time of its own.

### What was not fixed, and why

- **R4 (nit, optional): dotted row names on touch screens.** Not changed:
  - The review accepts it as documented (deviation 2), and the "i" card's "Words explained" link reaches the word on any
    screen.
  - Dropping the dotted style only on touch would make the same word look different by device. Whether that is better
    is a design decision, not a plain fix.
- **R6 (nit): RRFS listed in Public.** The review addresses this to the orchestrator. The role followed PLAN-7 §6.5 and
  D17, so it needs a decision on CONTRACT §18.0, not a code change here.
- **Outside this role:** the banned reference-demo name spelled inside a regex in `ui/page/PageHost.test.ts` belongs to
  web-foundations. It stays a note for the final check.

### Gates after the fixes

| Check | Result |
|---|---|
| `cd web && npm run typecheck` | pass |
| `npm run lint` | pass. 55 warnings, all in `src/scene` (the baseline; none added) |
| `npm test` | pass. 171 files, 2172 passed, 3 skipped |
| `npm run build` | pass |
| `cd backend && uv run pytest -q` | pass. 1686 passed, 9 skipped. This role changed no backend file |
| Secret and wording scan of the changed files (count only) | the `FIRMS_MAP_KEY` value: 0. Secret assignments: 0. Google / WeatherNext: 0. Nominatim: 0. The reference demo's name: 0 |

Screenshots (cropped): `docs/redesign/shots-7/web-glossary-cards-fix/`.
