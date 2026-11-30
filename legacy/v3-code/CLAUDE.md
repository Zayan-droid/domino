# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Domino Path ("Frog Pond") is a grid logic puzzle: build one route of lilypads from the frog to
the flower across coloured reed patches. It is a React 18 + Vite static app (installable PWA,
fully offline, all saves in localStorage), with an endless level ladder ported from Meowdoku.
The game in one page is `GAME_GUIDE.md`; the progression system in depth is `PROGRESSION.md`.

## Commands

```bash
npm run dev        # http://localhost:5173 (.claude/launch.json: "domino-dev"; "domino-dev-alt" on 5191)
npm run build      # dist/
npm run preview    # serve the build on 4173
```

There is no test runner, linter or package script for the tools. Everything under `tools/` is
plain Node ESM, run directly:

```bash
node tools/build_banks.mjs --verify            # re-prove every pond in src/bank.js (~15 s)
node tools/late/verify_late.mjs                # re-prove src/lateBank.js
node tools/sim_ladder.mjs 2000                 # play the ladder as 3 player types; counts, mix, repeats
node tools/flow/flow_sim.mjs 300 600 out.json  # "too-easy pond" flow check, then:
node tools/flow/easing_tests.mjs out.json
node tools/check_routes.mjs [count] [seed] [--file bank.js]   # one-route cross-check
node tools/test/route_acceptance.mjs           # route-proof acceptance test
node tools/colours/check_tints.mjs             # patch palette check
node tools/build/v3_report.mjs [--sample k]    # how many dealt ponds pass the v3 criteria
```

Bank builds are long, multi-worker, and resume from a checkpoint (`--fresh` restarts,
`--sample k` does a timed trial): `tools/build_banks.mjs` (ponds 1–50), `tools/late/build_late.mjs`
and `tools/late/build_standard.mjs` (ponds 51+), and the new `tools/build/build.mjs --recipe <name>`
(see below).

**Python does not run on this machine.** `tools/*.py` and `dominogen.py` are legacy; new
tooling goes in Node under `tools/`. This is not a git repository.

Deploy is Vercel: `vercel --prod --yes --archive=tgz` from the repo root. **Ask before
deploying.**

## Architecture

### Game (src/)

- `engine.js` — the pure rules engine (no React, no DOM): `analyze`, `placementBreaksRule`
  (refuses a third or non-touching pad in a patch), `bloomState` (the win test: frog reaches the
  flower with no rule broken; empty patches are fine), `routePath`, `hintCell`. Cell values are
  `EMPTY`/`MARK`(✕)/`FILL`(pad).
- `boardInput.js` — the gesture recogniser (tap = pad, double tap / drag / long-press = ✕),
  shared by the game and the tutorial.
- `ladder.js` — resolves a pond number to a board. There is **no level list**: pond L is dealt
  from a bank the first time it opens and is remembered. Size comes from a fixed 10-pond cycle
  mapped through `SIZE_MAP`; class from a per-player difficulty strategy with Meowdoku's DDA;
  HARD/Super Hard/special/variety/golden-fish/Daily scheduling all live here. A cursor walks
  each bank in order, then again under the next of 8 symmetries. Saves carry `BANK_SIG`; a bank
  change re-deals only uncleared ponds. `UNLOCK_ALL` (tester switch) is here too.
- `lateRules.js` — rules for ponds from 51 (`LATE_FROM`): board one size up, floor on pads to
  find, the class mix (R3/R4/R4-H/R5 weights), and the 9×9 "standard" for R5/R4-H. Shared by
  the ladder and the late builders so a pond is judged the same when made and when dealt.
- `bank.js`, `lateBank.js` — **GENERATED, never hand-edit.** Entry fields: `g` patch id per cell
  (base 36), `a` anchors, `p` locked pins (flower first), `s` route, `f`/`w` frog/flower cell,
  `r` rank, `h` tier H (R4-H), `pc` pre-pad, `z` two-cell patches on the route, `x` rating or
  locked share. Cells are `r*n + c`.
- `Game.jsx` is the play screen (hearts, `SAFE_PONDS` = 8 no-fail opening, power-up tray,
  stars, win sequence). `powerups.js`, `meta.js` (stars/coins/daily/achievements),
  `league.js` (on-device 24-hour leaderboard), `cosmetics.js` + `toon.css`/`styles.css` (themes
  via classes on `<html>`), `palette.js`/`tints.js` (24 patch colours, never repeated on a board).
- `App.jsx` is a screen state machine (splash → tutorial → home → map/game/stats/league/
  customize). `?lab=1` and `?lab=lits` load rule-prototype labs (`LabGame.jsx`, `LitsGame.jsx`)
  that are not part of the game.

### Level tooling (tools/)

Every banked pond has **exactly one route**: every legal pad set joining frog to flower, with
the locked pads down, contains the stored route. Every patch the route uses takes a full hop
(2 pads).

- `tools/lib/` — shared core:
  - `gen.mjs` — boards: patches-first `makeBoard`, route-first `makeRouteFirstBoard`, seeded `rng`.
  - `route.mjs` — `provesOneRoute`, the one-route proof.
  - `pins.mjs` — `chooseLocked`: locks route cells until the proof holds.
  - `grade.mjs` — the R1–R5 technique grader, `rating`, `prePad`.
  - `climb.mjs` — the board climber: move off-route cells between patches, strip pins, keep
    moves that score no worse.
  - `criteria.mjs` — the v3 difficulty judge.
- **Grader** (`grade.mjs`): a simplest-first solver. Basics (Cap, Square, Reach, Done) until
  stuck, then Pairs (R2), Short check (R3), Try it (R4) or Try twice (R5), settling one cell
  then returning to Basics. Rank = hardest technique used.
- **Trace** (`tools/depth/trace.mjs`): the same solve, recording each stall. All depth numbers
  (stalls, pad waves, hard pad waves, weighted L, width, needle moments) come from it.
  `tools/depth/tracer.mjs` is a different, guess-and-backtrack player; experiment only.
- **Three generations of builder:**
  - `build_banks.mjs`: patches first, graded by rank, easier versions made by adding locks.
  - `late/build_late.mjs`: route first, ranked by locked share.
  - `late/build_standard.mjs`: 9×9 R4-H/R5 to the standard.
- **v3 builder** `tools/build/build.mjs --recipe late8|late8h|standard|early7|early6`
  (`recipes.mjs`) climbs each class to its `DIFFICULTY_CRITERIA.md` v3 row. It files results in
  seed order (deterministic) and writes only `tools/build/.out/*.json`, never `src/`.
  Status and decisions: `BUILDER_V3_PLAN.md`.
- Docs for the difficulty system: `PARAMETERS.md` (every measure, simply), `DIFFICULTY_CRITERIA.md`
  (the v3 table), `GRADER_TRACER_LOGIC.md` (the solvers).

## Working rules for this project

- **Game rules are settled**: one hop per patch, one route, no 2×2, reaching the flower wins.
  Don't propose new rules or borrow from the lab prototypes. Difficulty comes from the ponds,
  the generator and the grader.
- When something confuses players, **fix the level data** so the state cannot happen; don't
  add hints or glows.
- **Before shipping regenerated banks**, verify them and also diff what the player sees, old
  vs new: pads to find, locked share, patch sizes, two-cell patches, route length. Proofs alone
  are not enough. Copy the old bank to `legacy/` first.
- Tester tools (the tester map, `UNLOCK_ALL`, playtest/hardest buttons) are opened from Home.
  They must never replace the main screen.
- When asked for analysis, answer in prose. Write scripts or instrumentation only when asked.
