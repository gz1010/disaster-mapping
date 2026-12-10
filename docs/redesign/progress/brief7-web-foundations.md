# Brief 7 · web-foundations · progress

Role: P0 web (PLAN-7 §7.2): one hazard table and one "open event" module in place of the 34 fire-or-flood checks, the
map's click order as a list, the default run never a shadow-model run, full pages (`?page=`), and the "More" menu with
the slot files later roles fill. Ports for this run: API 8735, web 5215 (both stopped by PID at the end).
Branch `claude/cool-mayer-ki7to6`. As-built details: `docs/redesign/contract7/web-foundations.md`.

## Log

- 2026-12-10 · **Baseline.** Web tests 151 files, 1916 passed, 3 skipped; lint 55 warnings, all in `src/scene`.
- 2026-12-10 · **M1 hazard table, open event, click order, default run** (f293cf2). `hazards/table.ts`,
  `hazards/openEvent.ts` (event ports; the flood store registers its own), every two-way check replaced (the PLAN-7
  §5.1 grep prints exactly the 9 allowed lines), `map/mapModules.ts` (`MAP_CLICK_ORDER`, `routeClick`),
  `models/status.ts` (`defaultRunOf`) and the one `store.ts` change at its three automatic picks. Tests: the fake
  `storm` row (`hazards/table.test.ts`), `openEvent.test.ts`, `mapModules.test.ts`, `status.test.ts`, five store tests
  (GFS opens when AIFS is newest; a job's AIFS result opens; a picked AIFS run is kept on refresh; only AIFS → no run;
  a live refresh picks GFS). A mutation check (no shadow filter) failed those five, as it should. No import cycle.
- 2026-12-10 · **M2 `?page=`** (d2435b8). `state/page.ts`, `history.ts` (`page` in entries; a page-only Back keeps the
  view and its time), `ui/page/*` (portal on `document.body`, `#root` inert and aria-hidden, h1 focus, Tab wrap, Esc,
  focus back to the opener), stub Scorecard and Glossary pages, guards on the app's Esc and shortcut handlers.
  Unit tests 30 (page 14, focus 10, PageHost 6); a mutation of the page-only Back step failed the time test.
  Browser check `docs/redesign/shots-7/web-foundations/check-page.mjs`: 22 of 22 passed (SwiftShader).
- 2026-12-10 · **M3 "More" menu and slots** (49c9f51). `AppMenu` in the five map chromes, both Forensic headers and the
  Forensic entry bar; `useAppMenu`; stubs for the four items, `SharedViewBanner`, `ExactViewSync`, `DataHealthPanel`
  and their mounts. Tests: `AppMenu.test.ts` (one button in every top bar, stubs render nothing),
  `appMenuState.test.ts`. `scripts/check-topbar.mjs`: no overlapping top-bar items at 1024-1440 px (24 pages).
  Screenshots viewed: `appmenu-command-desktop.png`, `appmenu-public-phone.png`, `page-stub-phone.png`; also checked
  (not kept) Overview and Command at 390 / 360 px, Forensic entry and fire bars, reduced motion on a page (0 running
  animations).
- 2026-12-10 · **End checks.** Web `npm run typecheck && npm run lint && npm test && npm run build`: green; lint 55
  warnings, all in `src/scene`; 160 files, 1984 passed, 3 skipped. Backend `uv run pytest -q`: 1537 passed, 9 skipped.
  No import cycle in `web/src`. The §5.1 grep: 9 lines. Count-only leak scan: 0 occurrences of either secret in
  tracked files, this role's diffs and scratch files. No Open-Meteo or other live request made.

## Known issues

- Command on phones: the "More" button takes 44 px of the bar, so the event name shortens further ("Ced…" instead of
  "Cedar Can…" at 390 px). Nothing overlaps.
- Pre-existing, not from this role: in Forensic's "open an event first" bar, below 1440 px the Fires | Floods switch
  runs under the centre view pill (measured: switch right edge 557 px, pill left edge 381-552 px at 1024-1366 px). The
  "More" button does not change it (the bar's two sides share the width equally); `styles/forensic-entry.css` is not
  this role's.
- Until the slot owners fill them, the menu opens on "Nothing to show here yet." and the two pages say "This page is not
  ready yet."
