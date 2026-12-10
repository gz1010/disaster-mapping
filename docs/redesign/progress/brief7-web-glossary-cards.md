# Brief 7 · web-glossary-cards · progress

Role: P4 G2 web (PLAN-7 §6.5, §5.5, §7.4): the "Words explained" glossary page and its menu item, dotted glossary words,
and a "How to read" card behind an "i" on every legend row and layer row, in all workspaces, on desktop and phone.
Ports for this run: API 8743, web 5223 (both stopped by PID at the end). Branch `claude/cool-mayer-ki7to6`. As-built
details: `docs/redesign/contract7/web-glossary-cards.md`.

This role was resumed after a cut-off. The earlier agent's uncommitted glossary data, view helpers and word matcher were
checked and kept; the rest was written in this run.

## Log

- 2026-12-10 · **M1 glossary** (fec9cf2).
  - 65 terms in plan order. The six model-only terms are hidden in Public.
  - The 17 README rows are reused word for word; a test compares them with `README.md`.
  - Official links: NWS (7 terms), NWCG (9) and Oregon OEM (the 2 evacuation terms). Two NWS definitions are quoted
    word for word, with the day they were copied and a link.
  - The page opens at `?page=glossary&term=<id>`, with search, sections and term anchors.
  - The "Words explained (glossary)" menu item.
  - `<Term>`, `withTerms`, `TermText`.
  - Tests: terms, word matching, the page in Public / Command / Forensic. A hidden id opens the page at the top.
  - One-line edits to web-foundations' `PageHost.test.ts` and `AppMenu.test.ts`, because the stubs were now filled.
  - The NWCG glossary page answered 503 twice, so its link was switched off behind a flag.
- 2026-12-10 · **M2 layer cards** (2a56379).
  - `ui/layerinfo/`: the §6.5 card table word for word (`HOW_TO_READ`), key maps typed against each panel's key
    type, `LayerInfoButton`, and `LayerInfoCard` (a popover on desktop).
  - The "i" in `MapLegend`, `FloodLegend`, `LayersPanel`, `FloodLayersPanel`, `LayersTab`, `FloodLayersTab`,
    `FireKey` and `FloodKey`.
  - Row names show dotted words as tips only (`inControl`), so a click still toggles the row. The card links each word
    once and ends with "Words explained: {word} ›".
  - Two existing tests adjusted for the new dotted words: OverviewPanel's details rows are now left plain;
    FloodLegend's chip checks compare text without tags.
- 2026-12-10 · **M3 phones, reduced motion, keyboard, guards** (this commit).
  - On phones the card is a bottom sheet: aria-modal, Tab kept inside, 44 px close button, a backdrop.
  - The sheet and the backdrop animate only under `prefers-reduced-motion: no-preference`. The "i" is 32 px on touch
    screens.
  - Keyboard: focus starts on the card title (no ring); Esc or the close button returns focus to the "i".
  - The Command drawer's card shows the layer's own time ("Shown: Aug 16, 13:39 PDT.").
  - The wording guard runs over every card line and every glossary name, definition and tip. It bans "safe", "low
    risk", a bare "all-clear", the reference demo's name, "better", "smarter", "advanced", "cutting-edge" and "more
    accurate".
  - Other tests:
    - every card has three lines and the forecast and model cards say "experimental";
    - every panel key has a card;
    - one "i" per row in the four panels;
    - CSS checks: reduced motion, the 44 px and 32 px targets, no green.
  - NWCG answered 200 with its own page on a later check the same day, so the nine NWCG links are back on.
  - `Term`'s children became optional, which fixes a test-only type error committed in M2.
- 2026-12-10 · **Browser checks** (shot.mjs `--eval-after-wait`, SwiftShader, fixture data):
  - Desktop card:
    - the title has focus;
    - Esc closes it and returns focus to the "i"; so does the close button;
    - a click inside keeps the legend's details popout open;
    - the first click outside closes only the card.
  - Phone sheet:
    - aria-modal is set;
    - Tab goes close → dotted word → "Words explained" link and wraps, and Shift+Tab goes back;
    - a backdrop tap closes it and returns focus to the "i".
- 2026-12-10 · **Screenshots** (all viewed, 0 page errors), in `docs/redesign/shots-7/web-glossary-cards/`:
  - `glossary-desktop.png`, `glossary-phone.png`, `glossary-public-desktop.png`, `glossary-term-desktop.png`;
  - `layer-card-command.png` (Command drawer, Observed fire card);
  - `layer-card-public-flood-phone.png` (bottom sheet, 390 × 844);
  - `layer-card-forensic.png` (Fuels card).
- 2026-12-10 · **End checks.**
  - Web `npm run typecheck && npm run lint && npm test && npm run build` passed.
    - Lint: 55 warnings, all in `src/scene`.
    - Tests: 170 files, 2163 passed, 3 skipped.
  - Backend `uv run pytest -q`: 1627 passed, 9 skipped.
  - No import cycle in `web/src`.
  - Count-only leak scan: 0 occurrences of either secret in this role's diffs.
  - No Open-Meteo request was made. The flood screenshot uses the synthetic `fixture-flood` bundle.

## Known issues

- The desktop card is not modal: a click elsewhere closes it, as other popovers do. On phones it is modal.
- In Forensic, hovering a dotted word in a row name shows the word's tip, not the row's own tip. The row tip still shows
  on the rest of the row.
- On touch screens a dotted word inside a toggle row has no tap action of its own (the tap toggles the row); the "i"
  card is the way to its glossary entry there.
- Forensic fire rows pass no "Shown" time: that tab has no per-layer time in its state.
- The NWCG page was unreliable on 2026-12-10 (503, then 200). If it fails again, set `NWCG_LINK_CHECKED = false` in
  `glossaryTerms.ts`.
- Two of the commits along the way were not clean: fec9cf2 had 5 lint warnings in a test, and 2a56379 a test-only type
  error. Both are fixed at the M3 commit.
