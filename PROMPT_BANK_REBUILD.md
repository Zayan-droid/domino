# Prompt: rebuild Domino Path's puzzle banks for the one-route rule

Copy everything below the line into a fresh Claude Code session opened in `D:\Enabers\Domino`.

---

You are rebuilding the puzzle banks of **Domino Path** (React 18 + Vite, `D:\Enabers\Domino`). The decision and its reasons are in `BANK_REBUILD_PROPOSAL_2026-11-06.md`. Read it first.

## Background

**The game.** The player lays lilypads under three rules:

1. **One hop per patch:** a reed patch holds at most two pads, and two must touch. This is a cap, not a requirement.
2. **One unbroken route:** the pads join the frog to the flower.
3. **Never a 2×2:** no four pads in a square.

Reaching the flower by a legal route wins. Patches the route doesn't use may stay empty. Locked pads are only clues. The win check is `bloomState().whole` in `src/engine.js`.

**The gameplay is final. Do not change the rules, the win check, or `placementBreaksRule`.**

**Progression** is a port of Meowdoku's level system:

- `src/ladder.js` resolves each pond number to a board from the banks in `src/bank.js`.
- `src/bank.js` is built by `tools/build_banks.mjs`, using `tools/lib/board.mjs`, `gen.mjs`, `grade.mjs` and `pins.mjs`.
- The Meowdoku teardown is in `analysis/` (see `LEVEL_SYSTEM.md` and `SELECTION_STRATEGIES.md`).

**The problem.** Every step of the bank builder assumes the old rule, "every patch must hold a hop":

- `solve()` proves exactly one way to fill every patch.
- `pins.mjs` picks locked pads so that "all pins joined" means "every patch fed".
- The R1–R5 techniques in `grade.mjs` all start from "this patch must get its hop somewhere".

Under the shipped rule, ponds therefore have shortcut wins. Example: the first Super Hard pond (9×9) has three winning routes, the intended 9 pads and two 7-pad shortcuts. Its difficulty labels are also meaningless.

## The decision

Keep Meowdoku's system exactly: the ladder, (size, rank) banks, R1–R5, the rating formula, tier H, the rank walk, the pre-pad, Super Hard, variety and specials.

Rebuild the banks so that **every pond has exactly one route**:

- Every legal pad set that joins frog to flower, under the three rules and with the pond's locked pads down, must contain the stored route.
- Equivalently, the stored route is the only minimal winning set of pads.
- Extra pads the player lays elsewhere are still allowed, and empty patches are still fine.

## What to do

### 0. Retire the old system. Don't delete it.

Follow the precedent of `legacy/old-230/`:

- Move the current `src/bank.js`, `tools/pool/`, and any checkpoint (`tools/.bank-progress.json`) into `legacy/every-patch-banks/`.
- Copy the current `tools/lib/*.mjs` and `tools/build_banks.mjs` there too, so the old builder stays runnable.
- Add a short README there explaining why they were retired.
- Leave `src/bank.js` in place, still playable, until the new one is built. Replace it only at the end.
- Don't touch `src/ladder.js` except to fix its comment that 12100 is given to "about 93% of players". In fact 93% run the 121xx–123xx family, most of which builds on 12100.

### 1. Route-uniqueness proof (`tools/lib/board.mjs` or a new `tools/lib/route.mjs`)

Write a function that, given the regions, frog, flower and locked pads:

- **(a)** finds every minimal winning pad set, or stops at two;
- **(b)** proves the stored route is the only one.

Useful facts for the search:

- Minimal routes are induced paths: no two non-consecutive route cells touch.
- A minimal route never re-enters a patch it has left.
- Locked pads can be crossed for free, but they count toward the patch cap and the 2×2 rule.
- Removing pads never breaks a rule.
- Search outward from the frog's island with a node budget. Return `null` when the budget runs out; treat that as a failure, never as a pass.

The `routes.mjs` approach used during the analysis grew the frog's island one pad at a time, removed duplicate sets, and kept only minimal winning sets. You may start from that idea. It must run in Node: **there is no Python on this machine**.

**Acceptance test:** the current Super Hard #0 must FAIL the new proof with exactly 3 minimal routes, of 9, 7 and 7 pads. Its patch grid, rows top to bottom:

```
777066333
777066333
770006333
772066535
442002555
442222255
442121155
441111115
444111115
```

- Frog at (2,1), flower at (2,7).
- Locked pads at (2,6), (4,4), (4,6), (6,3), (7,3).

### 2. Generator (`tools/lib/gen.mjs`)

Lay a self-avoiding route from frog to flower on a random partition:

- Each patch holds 0, 1 or 2 route cells, and two must touch.
- The route never re-enters a patch.
- No 2×2.
- The route must be induced.

Patches the route skips stay empty. Keep the partition shapes the variety banks need (`shape` silhouettes, `open` water). The patch-size ranges in `build_banks.mjs` were measured for the old rule: re-measure them, and replace the numbers in that comment with the new measurements.

### 3. Locked pads (`tools/lib/pins.mjs`)

Choose locked pads from the **route's own cells** until the proof in step 1 passes. Choose them greedily: each new pad should kill the most alternative routes, as the current chooser does with its witness boards. Never put the frog's own cell in the list.

### 4. Grader (`tools/lib/grade.mjs`)

Keep the five tiers, the step counting, `rating()` and the R1–R5 thresholds as they are. Rebase the techniques from per-patch hop candidates to a per-cell state (pad / water / unknown) for the route:

- **R1 Basics:**
  - A cell is water if a pad there would break the cap or close a 2×2 with certain pads.
  - A cell is water if no frog-to-flower path through non-water cells can use it.
  - A cell is a pad if every such path must pass through it.
  - Once a patch holds a certain pad, its cells that don't touch that pad are water.
- **R2 Pairs:** suppose a pad, or water, and see the very next basic deduction break the pond.
- **R3 Short check:** the same, within the existing QUICK cap of easy deductions.
- **R4 / R5 Try it:** lookahead depth 1 and 2, as `lookahead()` does today.

Then:

- `prePad()` keeps its meaning: the route cells in the first patch the R1–R2 techniques cannot settle.
- The `z` field and `MAX_FORCED` in `src/ladder.js` keep their meaning: two-cell patches **on the route** are free placements.

### 5. Builder (`tools/build_banks.mjs`)

- Keep the same output format, so `ladder.js` needs no change:
  - fields `g`, `a`, `p`, `s`, `f`, `w`, `r`, `x`, `k`, `id`, `h`, `pc`, `z`, `sh`, `sm`;
  - `s` = the route cells, including frog, flower and locked pads on it.
- Keep the same targets: `TARGET`, `SUPER_TARGET`, `VARIETY_TARGET`, `SPECIAL_NEED`.
- Keep the same rank walk, which adds route cells as anchors, cheapest first.
- Keep checkpointing.
- Rewrite `verifyEntry()` / `--verify` to prove, for every shipped entry: one route, rule-valid, locked pads all on the route, and rank as filed.

### 6. Game-side fixes (small)

- **Tap grade:** in `src/Game.jsx`, `need` = route pads minus locked pads.
- **Reveal-a-Hop** (`revealHop` in `Game.jsx`): deliver the route's cells in the next patch **on the route** that isn't finished, instead of "the first unfinished patch". It may hand over one cell when the route uses only one cell there. Reword "Every patch already has its hop."
- **Tutorial and How to Play:** find any line that says a patch *needs* its hop and reword it so a hop is the most a patch can hold. Keep the three rule cards and their titles.

### 7. Build and verify

1. Before the full build, build a small sample: about 20 boards per size, including 9×9. Report the time per board and the rank mix, and estimate the full build time. **Stop and report this before starting the full build.**
2. Run the full build in the background. It checkpoints and can resume.
3. Run `node tools/build_banks.mjs --verify` and confirm every entry passes.
4. Run `node tools/sim_ladder.mjs 2000` and confirm it still reproduces: 1003 normal / 596 variety / 195 Super Hard / 188 HARD / 18 special, the 20/30/50 R2/R3/R4 draw from pond 52 on, about 487 golden-fish ponds, and a flat mean rank past pond ~100.
5. Re-run the route search on a random sample of shipped ponds as an independent check: each must have exactly one minimal route.
6. Play-check in the app (`.claude/launch.json`, config `domino-dev`):
   - one pond per size;
   - one Super Hard;
   - a shortcut attempt that must not win;
   - the tap grade on a win;
   - Reveal-a-Hop.

   Take screenshots and check for console errors. Saved progress drops its board references automatically when the banks change (`BANK_SIG` in `ladder.js`); confirm a save made before the rebuild still loads cleanly.

## Constraints

- Do not change gameplay rules, the win check, `ladder.js` logic, or the meta layer.
- Do not deploy to Vercel. Report when ready and ask.
- Node only for tooling. No Python.
- Report honestly what is proven and what is estimated. If a bank comes up short of target, say which one and by how much.
- When done, update the memory notes `domino-path-meowdoku-ladder.md` and `domino-path-bloom-rule.md`:
  - banks are now one-route;
  - the old every-patch banks are in `legacy/every-patch-banks/`.

## Done means

- A new `src/bank.js` where every entry is proven to have exactly one route.
- R1–R5 graded by route techniques.
- `--verify` and `sim_ladder` both pass.
- Super Hard #0's old shortcut case cannot happen.
- The game-side fixes are in and play-checked.
- The old system is preserved under `legacy/every-patch-banks/`.
