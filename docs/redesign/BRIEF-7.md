# Brief 7: fix-first, free AI weather, a forecast track record, and a UI that explains itself (Dec 10, 2026)

Starting point: `main` at 064fee5 (the brief-7 research and `ROADMAP-7.md`, merged by the user as PR #7). The branch
`claude/cool-mayer-ki7to6` was restarted from it.

## The request (user's words)

"Be creative and plan what can be added in addition to what I give here: 1. AI, I have access to Google WeatherNext 3,
how do we include AI models in this? We can use others in addition to WeatherNext 3 too. 2. Hurricane model? 3. Be
creative: what can you add in UI, benchmarking, validating, etc." The plan is `ROADMAP-7.md`, and the research behind
it is in `audit-7/`.

On Dec 10, 2026 the user answered the four roadmap questions: "1a, 2: P1, the smallest P2 and P4, 3a. P0 is in as
always, and question 4 doesn't apply since P5 isn't in this pass. Please start building Roadmap 7."

## Decisions (answered Dec 10, 2026)

1. **Google data: the rule stays (1a).** "No Google data" in `CLAUDE.md` is unchanged. No WeatherNext, and no Google
   DeepMind rows from any file. The AI weather model is the free **ECMWF AIFS ensemble** (CC BY 4.0, through
   Open-Meteo, which the app already uses). WeatherNext can be decided later (roadmap P7).
2. **This pass builds P0, P1, the smallest P2 and P4.** Hurricanes (P3) and new layers (P5) are not in this pass.
   - **P0, fix first** (`audit-7/code-integration.md` §8, the "fix-first pack", with the registry of addition A):
     - **The 3 km weather feed.** Open-Meteo announced the end of its HRRR feed (`gfs_hrrr`) for the end of
       November 2026, and named RRFS as the successor. Find out what the feed does now, then make the app's anchor
       weather a registry row that works today, with an honest fallback message. Re-check the fire skill on a small
       hindcast if the anchor changes.
     - **A weather-model registry:** one table instead of about 17 hand-written lists.
     - **A secrets table:** ready for a third key, with no new key added now.
     - **A size cap** on the download cache.
     - **A hazard lookup table** on the web, replacing the "fire or flood" yes / no checks.
     - **A simple full-page mechanism** (`?page=`).
   - **P1, free AI weather** (`audit-7/ai-weather.md` §4 (a), (b), (e) and §6 "First step"; `code-integration.md`
     A and B1):
     - **AIFS as a third ensemble choice**, labelled "ECMWF AIFS 51 (AI)".
     - **A model-disagreement panel** in Command and Forensic: physics models against AI models, at the fire.
     - **A 10-day model fire-weather outlook** next to, and never merged with, official NWS products.
   - **P2, smallest version** (`audit-7/benchmark-validation.md` §8.4, §2.1, §5.1, §5.7):
     - **A forecast ledger** that saves every forecast the app shows, exactly as shown, and stops the live loop
       losing them.
     - **Hooks** for fire runs (every weather driver, AIFS included) and for NWS / NWM river forecasts.
     - **The shadow-first rule**, with a promotion log and model cards.
     - **A one-table Scorecard page.** It shows the existing validated fire numbers, plus what the ledger has
       recorded, with "too few to say" until scores exist. Automatic scoring is a later slice.
   - **P4, understand and trust** (`audit-7/ui-ideas.md`):
     - **A1, odds you can count:** "9 of 31 runs" as dots.
     - **E2, exact-view links:** the link part only, without the printable briefing.
     - **G2, a glossary** and "how to read this" cards.
     - **I1, a data-health panel** and a source card on every layer.
3. **No language-model features (3a).** No `ANTHROPIC_API_KEY`, and no AI text generated in the app. The glossary is
   fixed text written once and read by a person.
4. **Smoke colours: does not apply.** P5 is not in this pass.

## Rules for this brief

**Shadow first** (`benchmark-validation.md` §5.7) applies to AIFS:
- nothing about it appears in Public;
- in Command and Forensic it sits behind a choice or a switch labelled "In testing: not yet scored";
- every AIFS forecast goes into the ledger.

The **wording is neutral**: "another model", "experimental". It never suggests that AI is better.

All rules of `CLAUDE.md`, BRIEF-5 and BRIEF-6 apply. Their safety parts:
- **Model output** is experimental and never evacuation advice. Never say "safe" or "low risk"; outside the modeled
  area is unknown, not low.
- **Official information** keeps its issuer, its own times, verbatim wording and a link. It is never merged with
  model output, and its absence is never an all-clear. A model outlook day below its thresholds is never labelled
  free of danger.
- **Every view** keeps "Research prototype — not for operational use" and "Not an all-clear. Follow local officials."
- **Every animation** stops under `prefers-reduced-motion`.
- **Data sources:** no Google data, no paid map services, no Nominatim. Credit every source and check the terms of
  any new source on its official page. Use polite request rates through `fire3d.http`.
- **Secrets:** only `FIRMS_MAP_KEY` and `EARTHDATA_TOKEN`, with count-only scans.
- **Dependencies:** no new dependency unless clearly needed.
- **File names:** none in one folder that differ only by case.
- **Gates:**
  - backend: `uv run pytest -q`;
  - web: `npm run typecheck && npm run lint && npm test && npm run build`;
  - the lint baseline is 55 warnings, all in `src/scene`; add none;
  - keep `SPEC.md`, `backend/fire3d/contracts.py` and `web/src/api/types.ts` consistent.

**Process** is the brief-5 / brief-6 pattern:
1. A plan, `PLAN-7.md` plus CONTRACT §18, with roles whose files do not overlap. It gets one critique and a revision.
2. Builds run at most two at a time, because this cloud computer has 4 processor cores. Each role gets one
   independent review and a fix step.
3. A final check runs the gates, takes screenshots, scans for secrets and banned wording, and writes a plain-words
   summary for the user.
