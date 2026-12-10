# Brief 7 · web-odds-links · progress

Role: P4 A1 and E2 on the web (PLAN-7 §5.3, §5.4, §6.3, §7.5).
- **A1:** odds shown as dots, for exact counts only, in Command's readout and in Forensic's hover. The +24 h and +48 h
  stops show only when the run has count layers.
- **E2:** a "Copy link to this view" link that reopens the same view, with a "Shared view" banner.

Ports for this run: API 8747 and web 5227. Both were stopped by PID at the end. Branch: `claude/cool-mayer-ki7to6`.
As-built details: `docs/redesign/contract7/web-odds-links.md`.

This role was resumed after a cut-off. The earlier agent's odds model (`ui/odds/odds.ts`), its strings
(`oddsCopy.ts`) and the count-layer fields in `location/types.ts` were checked and kept. Everything else was written in
this run.

## Log

- 2026-12-10 · **M1 odds dots** (44905a4).
  - The check reads `burned_count_24h` and `burned_count_48h` (Command only) and gives exact counts per lead.
  - `<OddsDots>` sits under the readout's model sentence, and with its stops in "More". Forensic's hover shows small
    dots with "{k} of {n} runs by {time}".
  - A touch tap pins the 3D hover readout.
  - The "More" run line has the tag "In testing: not yet scored" (AIFS and RRFS runs, from `models/status.ts`).
  - `SceneOverlays.tsx` reads the hazard from `useOpenEvent()`.
  - Tests use synthetic uint8 count layers: the stops show with layers and not without; "about" gives no dots;
    Public gets no odds; the tag; a guard that only the two views import the dots.
- 2026-12-10 · **M2 exact-view links** (aa3b314).
  - `share/exactView.ts` builds and parses links. `share/sharedView.ts` holds the snapshot, the copy action, the
    start-up apply and the banner's state.
  - The UI: `ExactViewSync`, `SharedViewBanner` and `ShareItem`. Forensic's Share pill and the flood header copy the
    same link. `runtime.shareUrl` is a wrapper.
  - The workspace and history address writers drop the one-shot parameters.
  - Tests: round trips for every parameter. A device location or a searched address never reaches a link. A link
    copied in Public with an AIFS run has no `run=` and no "aifs". Also: `lyr`, `fstep` rounding and steps,
    RUN_GONE, STEP_GONE, the Forensic camera, and the banner's wording and closing.
- 2026-12-10 · **M3 checks, screenshots and notes** (this commit).
  - Links keep their commas readable. The banner's link icon is grey.
  - Live checks in Chrome with SwiftShader, on fixture data:
    - A Command link restores the time, heading, layers and point, shows RUN_GONE for a run that is gone, and drops
      `run`, `lyr` and `shared` from the address.
    - Copying from the More menu gives the full link and the toast.
    - A link copied in Public has no `run=`.
    - A flood link with an old step shows STEP_GONE on a phone.
    - A Forensic link sets the 3D heading, and the banner sits in Forensic's own top-centre stack.
  - Five screenshots in `docs/redesign/shots-7/web-odds-links/`.
  - Gates: typecheck green; lint 55, all in `src/scene`; 170 test files passed; build green; backend pytest (see the
    report).

## Decisions

- **`applyExactView` is in `share/sharedView.ts`.** `exactView.ts` stays pure, and a re-export would create an import
  cycle.
- **`run=` is left out only from the Public view (the map with the Public preset).** A Forensic link keeps its run.
- **`fstep` keeps a handle that sits between two steps, or after now.** Only a step that is no longer listed gives
  STEP_GONE.
- **The count layers are fetched only in Command,** the only place their stops show.
