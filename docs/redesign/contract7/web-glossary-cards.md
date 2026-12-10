# Brief 7 · web-glossary-cards · as built

P4 G2 web (PLAN-7 §6.5, §5.5, §7.4; CONTRACT §18.4). Three milestones, each committed and pushed: M1 fec9cf2, M2
2a56379, M3 1a20e20. This role was resumed after a cut-off: the earlier agent's uncommitted
glossary data, view helpers and word matcher were kept and finished; everything else was written here. This note lists
the names later roles use and every place the build differs from PLAN-7.

## Glossary (M1)

### Data: `web/src/ui/glossary/glossaryTerms.ts` (pure)

- `GlossaryTerm { id, name, definition, group, views, match, official?, tip? }`; `OfficialDefinition { issuer, url,
  label?, quote?, quotedOn? }`; `GlossaryView = 'public' | 'command' | 'forensic'`.
- `GLOSSARY_TERMS`: the 65 terms of §6.5 in plan order, ids as in the plan. The 17 README rows are reused word for word
  (a test reads `README.md` and compares). `GLOSSARY_GROUPS` (7 sections), `ALL_VIEWS`, `MODEL_ONLY_VIEWS`.
- The six model-only terms (`physics-model`, `ai-weather-model`, `ecmwf`, `aifs`, `model-disagreement`, `in-testing`)
  have `views: ['command', 'forensic']` (F4, D17).
- `glossaryTerm(id)`, `termInView(term, view)`, `termsForView(view)`, `visibleTerm(id, view)`, `firstSentence`,
  `termTip(term)`, `officialLinkText(official)`, `searchTerms(terms, query)`.
- NWS quotes, copied from NWS's own pages on 2026-12-10 (F17), shown inside `data-verbatim` with "NWS's own words,
  copied Dec 10, 2026." and the link:
  - `NWS_RED_FLAG_QUOTE`, from `https://forecast.weather.gov/glossary.php?word=red+flag+warning`;
  - `NWS_FIRE_WEATHER_WATCH_QUOTE`, from `https://www.weather.gov/safety/wildfire-ww`.
- The two evacuation terms say "Terms differ by state", with Oregon OEM's "Be Ready, Be Set, Go Now" levels linked.
  Term 53 (`nws-product`) explains NWS flood products and links to the NWS glossary.
- `NWCG_LINK_CHECKED = true`: NWCG's PMS 205 page.
  - It answered 503 twice in the morning of 2026-12-10, so the link was dropped in M1.
  - It answered 200 with its own page on the one later check (M3), so the nine (NWCG) terms link to it again.
  - Setting the flag to false drops the link again. The test follows the flag.

### Page, words and menu

- `glossaryCopy.ts`: `GLOSSARY_TITLE` "Words explained", the subtitle, the search label, `noMatch(q)`, `officialLink`,
  `quoteCaption`, `MENU_LABEL`, `MENU_SUB`, …
- `glossaryPageModel.ts`:
  - `glossaryListing(view, query)` returns `{ sections, shown, total, searching }`;
  - `glossaryTarget(termParam, view)` returns null for a hidden or unknown id;
  - `sectionAnchorId`.
- `GlossaryPage.tsx` (the stub's default export) opens at `?page=glossary&term=<id>`:
  - It scrolls to the term's article, smooth only without reduced motion.
  - The article is marked and focused.
  - A hidden or unknown id opens the page at the top.
  - Esc in a search box that has text clears it first.
- `glossaryView.ts`: `glossaryViewOf`, `useGlossaryView`, `termHref(id)`, `termAnchorId(id)`.
- `termMatch.ts`: `matchTerms(text, { view, exclude?, used? })`, `termIdOfWord`, `TermPiece`. It matches whole words,
  longest first, once each, and leaves hidden terms plain.
- **`<Term id inControl?>`** (CONTRACT §18.4):
  - By default it is a dotted link to the glossary. Its tip is the definition's first sentence. A click or Enter opens
    the page, and a click never reaches a row or a label.
  - **`inControl`**: the word is a control's own name (a toggle row's label or button). It renders a dotted `<span>`
    with the same tip, and the click stays the row's.
  - Inside `[data-verbatim]` it renders plain text. Unknown or hidden ids render plain text too.
- **`withTerms(text, { exclude?, inControl? })`** returns `TermText`. `TermPieces({ pieces, inControl? })` renders
  pieces you computed yourself.
- `ui/menu/GlossaryItem.tsx`: the "Words explained (glossary)" item, with the sub-line "About 60 words, from perimeter
  to ensemble".
- `styles/glossary.css`.

## Layer cards (M2, M3): `web/src/ui/layerinfo/`

- `layerInfoKeys.ts`:
  - `LAYER_INFO_KEYS` / `LayerInfoKey`: every key of the §6.5 card table, plus `selection`;
  - `isLayerInfoKey`;
  - `MAP_LAYER_INFO`, `FORENSIC_LAYER_INFO`, `FLOOD_LAYER_INFO`, `FLOOD_FORENSIC_LAYER_INFO` and `EXTRAS_LAYER_INFO`,
    typed as `Record<that panel's key type, LayerInfoKey>`, so a new layer key without a card fails the type check;
  - `LayerInfoTabId = 'how' | 'source'`, `LayerInfoTab`;
  - **`layerInfoTabs(layer)`**, which returns only `[{ id: 'how', label: 'How to read' }]` for now.
- `howToRead.ts`:
  - `HOW_TO_READ: Record<LayerInfoKey, { is, isNot, howOld }>`, the plan's lines word for word, one object shared where
    a table row lists several keys;
  - `howToRead`, `howOldLine(line, shown)` ("… Shown: {time}.");
  - `LINE_LABELS`, `HOW_TO_READ_TAB`, `howToReadLabel(label)`, `CLOSE_CARD`.
- `shownTimes.ts` (fix of review R3): `floodKeyShown(item, { fim, nfhl, tf, nowMs })` for the Public flood key (the
  item's own time, else FEMA's effective dates or the NWS forecast's issue time) and `forensicShown(key, issuedMs, tf)`
  for Forensic's forecast row.
- `cardFocus.ts` (fix of review R1): `CARD_GLOSSARY_LINKS`, `opensInPlace(e)`, `focusOpenerFirst(target, e, anchor)`.
- `cardLines.ts`: `cardLines(layer, shown, view)` marks each glossary word once across the three lines, with one local
  Set. `cardTermOf(label, view)` finds the glossary word in a row's name.
- **`<LayerInfoButton layer label shown? className?>`**:
  - a `button.li-btn` with the Info icon;
  - `aria-label` and `data-tip` "How to read: {label}", `aria-haspopup="dialog"`, `aria-expanded`,
    `data-layer-info={layer}`;
  - its click stops propagation;
  - an empty `title`, so a legend row's own native tooltip (`<li title>`) stays off the "i" (fix of review R5);
  - `shown` is the layer's own time, already formatted in the view's zone and clock.
- **`LayerInfoCard`** (`layer, label, shown?, anchor, onClose`), on wide screens:
  - the shared `Popover` (class `popover li-card`), 320 px wide;
  - non-modal; Esc, a click outside or the close button closes it.
- **`LayerInfoCard`** on phones (`NARROW_QUERY`):
  - a portal `div.li-sheet-layer` with a backdrop and `div.popover.li-card.li-sheet` (`role="dialog"`,
    `aria-modal`);
  - Tab and Shift+Tab stay inside (`ui/page/focus.ts` `trapTab`);
  - Esc, the backdrop or the close button (44 px) closes it.
- **`LayerInfoCard`**, both forms:
  - The title gets focus a frame after opening, with no ring: it is not a control.
  - On close, focus goes back to the "i" when it was inside the card or nowhere.
  - The card closes when a page opens over the app, for example from a dotted word. Just before, focus moves to the
    "i" (`cardFocus.ts` `focusOpenerFirst`, from the card body's click capture), so the page takes the "i" as its
    opener and focus returns there when the glossary closes (fix of review R1).
- `LayerInfoCardBody` holds the title, the close button and the tabs. The tablist (Left / Right / Home / End) shows only
  from two tabs; one tab shows as a small "How to read" label. Under the lines, "Words explained: {word} ›" links to the
  row's own glossary word.
- `styles/layerinfo.css`:
  - no new colours;
  - the sheet and the backdrop animate only under `prefers-reduced-motion: no-preference`;
  - the "i" is 32 px under `pointer: coarse`, the Forensic row "i" included (its own touch rule after its 20 px
    desktop rule; fix of review R2).

### Where the "i" is (§5.5)

| File | Rows with an "i" (card key) | Shown time passed |
|---|---|---|
| `map/MapLegend.tsx` (compact chips / inline rows) | NWS fire weather (`nws-fire-weather`), observed, forecast, heat detections, perimeter / latest perimeter, other or prepared perimeters (`perimeters`), selected location, each optional source (`EXTRAS_LAYER_INFO`), aerial photos (`imagery`) | observed time, forecast issue, newest perimeter, photo date |
| `map/FloodLegend.tsx` (view chips, overview rows) | satellite, forecast area, warnings, the gauge diamonds (one "i" after the last), FEMA floodplain, CatFIM, model, high-flow, selected location; on the overview the diamonds and the warning area | satellite date, forecast reference, FEMA effective dates |
| `ui/shell/LayersPanel.tsx` | the six "Wildfire layers" rows, the three "Official and optional sources" rows, the flood overview's gauges | observed time, newest perimeter, forecast issue |
| `ui/shell/FloodLayersPanel.tsx` | every flood toggle, evacuation zones | — |
| `ui/LayersTab.tsx` | all 18 Forensic fire rows | forecast issue |
| `ui/forensic-flood/FloodLayersTab.tsx` | all 13 Forensic flood rows | satellite day, FEMA effective date |
| `ui/public/FireKey.tsx` | the perimeter item (also the "no perimeter" items) | the perimeter's time |
| `ui/public/FloodKey.tsx` | satellite (incl. picture / none / unavailable / checking), forecast area (incl. unavailable / checking), channel, warning, floodplain | the satellite's time, forecast issue, FEMA effective dates |

The Command panels' "i" is outside the `<label>`, in a `div.li-row`. In Forensic rows the name column becomes
`span.lrow-name` (the toggle button, then the "i"), so the slider and % keep their widths and the "i"s line up. While a
card is open, the map legend's own details popout ignores the card's clicks and Esc.

### Dotted words in rows (§6.5 "Where dotted terms go")

- Legend chips, FireKey and FloodKey items: `withTerms` links.
- Toggle-row names (LayersPanel, FloodLayersPanel, and LayersTab and FloodLayersTab while the layer is available):
  `withTerms(label, { inControl: true })`, a dotted tip whose click stays the row's.
- The card lines: links. Cross-links between definitions on the page: links (M1).

## For web-data-health (handover of `ui/layerinfo/**`, PLAN-7 §7.8)

1. In `layerInfoKeys.ts`, have `layerInfoTabs(layer)` return `[HOW_TAB, { id: 'source', label: 'Source' }]`, for
   every layer or for those with a source.
2. In `LayerInfoCard.tsx`, have `TabPanel` render your `SourceTab` for `tab === 'source'`. The tablist, the roving
   focus and `role="tabpanel"` appear by themselves from two tabs, in the popover and in the sheet.
3. `shown` (the row's formatted time) and `label` already reach `TabPanel`.

## Deviations from PLAN-7

1. **`selection` card**: an extra key beyond the §6.5 table. The legend's "Selected location" row needed one. Its lines:
   - Is: "The point you picked: a map click, coordinates, an address, an event, or your shared location."
   - Is not: "An exact position when a dashed ring marks it as approximate."
   - How old: "It stays until you clear it or pick another point."
2. **Row names are dotted tips, not links** (`inControl`):
   - The reason: many names are the word itself ("Perimeters", "Observed fire", "Isochrones"). A link would take the
     row's toggle click, and it is invalid inside a `<button>`.
   - The card adds "Words explained: {word} ›" instead.
   - Forensic rows that are unavailable keep a plain name, so their reason stays the tip.
3. **No "i"** on the overview's fire and flood markers and groups, the reported location, the 3D buildings, "No
   satellite view" and "Edge of the satellite image": the card table has no row for them. The legends' details sections
   have no "i" either; their compact rows do.
4. `?page=glossary&term=` focuses the term's article (marked), not the h1 (M1).
5. The Fire Weather Watch quote comes from `weather.gov/safety/wildfire-ww`: the NWS glossary has no entry for it.
6. `TermText` and `withTerms` have no `used` option: StrictMode renders twice, so a Set shared between child renders
   would mark nothing. A block that must mark each word once computes pieces in one render (`cardLines`).
7. Two one-line test edits in web-foundations' files, both because the stubs were filled (M1):
   - `ui/page/PageHost.test.ts` expects `gl-search` in place of `page-stub`;
   - `ui/menu/AppMenu.test.ts`: a slot is empty or one real `app-menu-item` control.
8. `map/FloodLegend.test.ts` compares chip text with tags stripped: "NWM" in "Model (NWM, experimental)" is now a dotted
   link.
9. **A third strings file, `ui/glossary/glossaryCopy.ts`** (review R7): CONTRACT §18.6 lists only `glossaryTerms.ts`
   and `howToRead.ts`. This file holds the page's title, subtitle, search label, placeholder and tip, the section-nav
   label, the clear button, the no-match line, the word count, the quote caption, "(opens in a new tab)" and the menu
   item's label and sub-line, all as the plan words them. The wording guard (`layerInfo.test.ts`) checks every string
   it exports, a sample of each of its functions, and the section headings `GLOSSARY_GROUPS`.
10. **Section buttons move focus** (review R8): a section button on the glossary page scrolls to its heading and
    focuses it (`h2` with `tabIndex={-1}`, `glossaryPageModel.ts` `jumpToSection`), so the next Tab goes into that
    section's words.
