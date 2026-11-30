# Plan: one builder that makes ponds to the v3 criteria

*Written 2026-11-13 at Zayan's request ("plan it"). **Plan only. Nothing is built, no bank or
game file is changed.** The criteria are `DIFFICULTY_CRITERIA.md` v3, trimmed: a pond must pass
**R, H, top, wL, B, N, P**, plus **G from pond 51 only**. S, L and W are reported, not gates.*

## The goal in one paragraph

Today three scripts build ponds three different ways and rank them three different ways. Only
2–16 % of the ponds they made pass v3, so v3 cannot be met by filtering. The plan is **one
builder** that, for every R3-and-up class, grows a board and **climbs it toward the v3 row of
its class**, keeps it only when it passes every gate line, and writes it to the bank the ladder
already reads. R1, R2, the variety and the special ponds are not touched.

## What exists today (and what it means for the plan)

| | build_banks.mjs | build_late.mjs | build_standard.mjs |
|---|---|---|---|
| Makes | ponds 1–50: every size 4–8 R1–R5, Super Hard (old), variety, specials | 51+: 7×7/8×8 R3, R4 | 51+: 9×9 R4-H, R5, Super Hard |
| Board | patches first (`makeBoard`) | route first (`makeRouteFirstBoard`) | route first, via `hardest.mjs` |
| Then | rank walk: add locks to make easier versions | climb toward fewer locks | climb toward a hardness score, stop when the standard is met |
| Class from | grader rank | locked share | the standard (`standardClass`) |
| Writes | `src/bank.js` | `src/lateBank.js` | rewrites part of `src/lateBank.js` |

Found while reading them:

1. **The climb already exists.** `hardest.mjs` `climb()` moves one off-route cell to a
   neighbouring patch, re-strips the pins, and keeps the move when a score does not drop. It
   takes a `done()` stop. The v3 builder needs a different score and a different `done()`, not a
   new climber.
2. **Today's banks cannot be reproduced byte for byte**, so that check (proposed earlier) is
   dropped. `build_banks` files each board as its worker finishes ("the hardest rank that still
   has room"), so which board lands in which bank depends on worker timing, and the shipped
   bank was built across checkpoint resumes. Instead: the new builder **files results in seed
   order**, so the same seeds give the same banks on any machine. The banks it does not rebuild
   are copied unchanged from the current files (as `--only` already does).
3. **N needs the slow trace** (`withOptions`, about 1 s per 9×9 pond). Every other gate line
   comes from the normal trace, which is fast. So the climb scores without N, and N is checked
   once at the end.
4. **The ladder reads a late pond's class from its bank key and tier** (`CLASS_PICK`:
   R3 `n_3`, R4 `n_4` tier N, R4-H `n_4` tier H, R5 `n_5`). New banks keep those keys, so the
   ladder needs no change except for the new 8×8 R4-H (decision 1 below).

## The design

```
tools/build/
  build.mjs        one entry point:  node tools/build/build.mjs --recipe late8 [--sample 10] [--fresh]
  recipes.mjs      one table: which classes, which board settings, how many, which bank file
tools/lib/
  criteria.mjs     the v3 table + measure(n, entry) + passes(m, size, class, {late})
  climb.mjs        hardest.mjs's climb, moved here, with a pluggable score and done()
  pool.mjs         the worker pool + checkpoint the three builders each copy today
```

**criteria.mjs** is the single place a pond is judged. It holds the v3 JSON from
`DIFFICULTY_CRITERIA.md`, `measure()` (the same numbers as this session's `v3data.json`: R, S,
L, H, top, wL, B, W, N, G, P) and `passes()`. The builders, `verify_late.mjs` and the main
bank's `--verify` all call it, so a pond is judged the same when it is made and when it is
checked.

**The climb score.** Short of the target, a board scores by how close it is on every gate line:

```
score = − Σ over gate lines  max(0, shortfall) / scale of that line
        (shortfall = target − value for a minimum, value − ceiling for a ceiling)
```

Each line's scale is the gap between today's 25th and 75th percentile for that class, so one
stall short counts the same on 6×6 as on 9×9. A board that meets every line scores 0 and the
climb stops (`done`). Ties are broken toward more pads to find, the only measure that has
tracked solve time.

**Moves.** The existing move (an off-route cell changes patch, then the pins are re-stripped)
changes H, top, wL, B and G. Two moves are added, both already used elsewhere:
- **route length**: re-seed with a longer route setting when P is short (8×8 R4-H needs 23–27);
- **lock one pad more** when G or the class is too hard: the rank walk's move from
  `build_banks`. It never breaks the one-route proof.

**The pre-pad rule** (v1 rule 4, still in force): with its pre-pad down, a pond must pass the
class one step easier. It is checked when the board is kept, and boards that fail it are dropped.

**Within a bank,** entries are sorted by weighted L, easiest first, so a bank gets harder as its
cursor walks it (today: by rating or by locked share).

## Recipes (what gets rebuilt)

| Recipe | Classes and bank | Board | Count (today's) | Gate | Notes |
|---|---|---|---|---|---|
| `late8` | 8×8 R3 `8_3`, R4 `8_4` in lateBank | route first, 26–30 route | 250 + 300 | v3 + G | today 0 % pass: the main fix |
| `late8h` | 8×8 R4-H (new), `8_4` tier H | route first, longer route (~32–36) | 250 | v3 + G + P 23–27 | new class, fills the 23–27 band |
| `standard` | 9×9 R4-H `9_4`, R5 `9_5`, LATE_SUPER | `hardest.mjs` setting | 300 + 500 (every 3rd R5 to Super) | v3 + G + standard P | today 5–10 % pass |
| `early7` | 7×7 R3 `7_3`, R4 `7_4` in bank | patches first, as today | 300 + 514 | v3, no G | ponds 21–50 and HARD 30–50 |
| `early6` | 6×6 R3 `6_3`, R4 `6_4` in bank | patches first | 150 + 200 | v3, no G | specials and variety R3/R4 |
Not rebuilt: R1, R2, 4×4, 5×5, the variety and special banks below R3, the old 7×7/8×8 R5
banks, and the early 8×8 banks (`8_3`, `8_4` in bank.js). None of these are dealt: ponds 1–50
top out at 7×7 (ladder.js `SIZE_MAP`, largest everyday size 7). The late 7×7 banks are not dealt since the 8×8 breathers; they are left as
they are.

## Order of work

1. **Shared parts, no bank change.** criteria.mjs, climb.mjs (moved from hardest.mjs,
   unchanged behaviour), pool.mjs. Add the v3 check to `verify_late.mjs` and the main
   `--verify` as a **report** (counts what fails, fails nothing yet). Check: `hardest.mjs` and
   `build_standard.mjs --sample` give the same boards as before the move.
2. **Pilot: measure yield before committing hours.** `--sample 10` for every recipe. Record the
   boards per hour per class and which line stops climbs. **Stop and report to Zayan here.** If
   a class is very slow, the likely culprits are B on 9×9 (its ceiling is below today's median)
   and top ≥ 3; they get looked at with numbers, not guessed.
3. **Late banks first** (most of what players see from 51): `late8`, `late8h`, then
   `standard`. Each writes a new lateBank.js. The current one is copied to
   `legacy/pre-v3-banks/` first.
4. **Early banks**: `early7`, `early6`. The current bank.js goes
   to `legacy/pre-v3-banks/`.
5. **Ladder** (after decision 1): deal 8×8 R4-H, and update `lateRules.js` so R3/R4 no longer
   read locked share as their rank (G stays a ceiling). The old builders `build_late.mjs` and
   `build_standard.mjs` retire to `legacy/`. `build_banks.mjs` stays for R1/R2, variety and specials.
6. **Checks before anything ships:**
   - `verify_late.mjs` and the main `--verify`, now with v3 as a gate: zero failures
   - `node tools/colours/check_tints.mjs`
   - `node tools/sim_ladder.mjs 2000`: nothing under the floor, no repeats within 100
   - `node tools/flow/flow_sim.mjs 300 600 out.json` + `easing_tests.mjs out.json`: falls and dips no worse
   - `lweighted.mjs`: class averages rise R3 < R4 < R4-H < R5 at every size
   - player-visible diff, old vs new, per class: pads to find, locked share, patch sizes,
     two-cell patches, route length
7. **Playtest set** for Zayan from the new banks (`pick_playtest.mjs`), timed like the earlier
   sessions. **Deploy only when Zayan says so.**

## Cost (estimates, the pilot replaces them)

- The 9×9 standard took about 1.5 h for 800 boards with a climb that stopped at the standard.
  About 15 % of those boards also pass v3, so climbing on to v3 could take **5–10 h** for 9×9,
  more if B or top block.
- 8×8 everyday boards are cheaper (a trace is a fraction of a 9×9 one); `build_late` took
  about 1 min, and v3 asks far more of them. Guess: **1–3 h** for `late8` + `late8h`.
- Early banks: under an hour each.
- Everything resumes from a checkpoint, as today.

## What players will notice

- **Late everyday ponds (8×8 R3/R4) change most**: from ponds the rules alone solve (86 % are
  R1–R2 to the grader) to ponds that need at least one hard deduction that places a pad. Expect
  fewer locked pads, and longer solves.
- **9×9 R4-H/R5** get harder still: today's v3 passers have about twice the weighted L.
- `BANK_SIG` changes, so in-progress saves are redealt (as on every bank change).
- **Risk:** the measures are logic, not time. None has predicted Zayan's solve times. The
  playtest in step 7 is what says whether "harder" is felt.

## Progress

**Step 1 done (2026-11-13).**
- `tools/lib/climb.mjs`: the climber moved out of `hardest.mjs` (which re-exports it), with
  pluggable grade, score and seed board. Same seeds give identical climbs before and after the move.
- `tools/lib/criteria.mjs`: the v3 judge. It reproduces the session's measurement exactly
  (75 ponds checked).
- `tools/build/v3_report.mjs`: the v3 pass rate of every dealt bank (report only; `--sample k`).
  The verifiers will gate on criteria.mjs once v3 banks are in.
- Not done: a shared `pool.mjs`. The worker pool lives in `build.mjs` for now.

**Step 2, pilot done (2026-11-13).** `tools/build/build.mjs` + `recipes.mjs`, `--sample 10`
per class, 10 workers. Outputs in `tools/build/.out/*.sample.json`, src untouched. Two runs of a
recipe give identical ponds (seed-order filing works).

| Recipe · class | Climbs per kept pond | CPU s per kept | ≈ ponds/hour | Full bank (today's count) | ≈ time |
|---|---|---|---|---|---|
| late8 · 8×8 R3 | 7 | 7.7 | 4,700 | 250 | 3 min |
| late8 · 8×8 R4 | 24 | 31 | 1,160 | 300 | 16 min |
| late8h · 8×8 R4-H | 30 | 57 | 630 | 250 | 24 min |
| standard · 9×9 R4-H | 37 | 155 | 230 | 300 | 1.3 h |
| standard · 9×9 R5 | 32 | 165 | 220 | 500 | 2.3 h |
| early7 · 7×7 R3 | 11 | 5.8 | 6,200 | 300 | 3 min |
| early7 · 7×7 R4 | 16 | 14 | 2,500 | 514 | 12 min |
| early6 · 6×6 R3 | 18 | 4.2 | 8,600 | 150 | 1 min |
| early6 · 6×6 R4 | 34 | 9.7 | 3,700 | 200 | 3 min |

**About 4.5 hours in all** (samples of 10, so roughly ±50 %), most of it the 9×9 standard. That is
less than the 5–10 h guessed above. No class is blocked; the lines that stop most climbs are R
(the rank is not reached), H, N and wL. B and top, the two feared, stop far fewer.

What a player would see (median; today's dealt bank → pilot):

| Class | Pads to find | Locked | Route | Patches | Two-cell / pond | Weighted L |
|---|---|---|---|---|---|---|
| 8×8 R3 | 19 → 20 | 31 → 29 % | 28 → 28 | 15 → 15 | 0.3 → 0.3 | **2.4 → 16.2** |
| 8×8 R4 | 19 → 21 | 27 → 23 % | 26 → 26 | 15 → 14 | 0.3 → 0.7 | **2.7 → 17.6** |
| 8×8 R4-H (new) | — → 23 | — → 18 % | — → 28 | — → 16 | — → 2.7 | — → 20 |
| 9×9 R4-H | 30 → 29 | 19 → 19 % | 38 → 36 | 20 → 19 | 3.8 → 4.1 | **17.8 → 32.5** |
| 9×9 R5 | 34 → 34 | 15 → 16 % | 40 → 40 | 20 → 20 | 4.6 → 4.2 | **25.5 → 39.4** |
| 7×7 R3 | 8 → 8 | 33 → 36 % | 12 → 14 | 9 → 10 | 0 → 0 | **6.0 → 9.6** |
| 7×7 R4 | 9 → 8 | 30 → 20 % | 12 → 12 | 10 → 10 | 0 → 0 | **8.5 → 15.6** |
| 6×6 R3 | 7 → 7 | 33 → 30 % | 10 → 10 | 8 → 8 | 0 → 0 | **5.0 → 8.0** |
| 6×6 R4 | 7 → 7 | 30 → 30 % | 10 → 10 | 8 → 8 | 0 → 0 | **7.2 → 13.6** |

- **The ponds look the same; they think harder.** Pads to find, locked share, route length and
  patch count barely move. Weighted L rises 1.5–7×, most of all on the late 8×8 everyday ponds.
- **Two-cell patches:** the first early pilot gave 6×6/7×7 ponds 0.4–1.0 two-cell patches each,
  where today's have none. The early recipes now forbid them (`minPatch` 3, `maxTwoCell` 0),
  and the re-run kept 0. 8×8 R4 rises from 0.3 to 0.7, within the ladder's cap of 2. 8×8 R4-H
  has 2.7 on average, under the proposed cap of 4 (decision 2).
- **8×8 R3 and R4 come out close** (weighted L 16.2 vs 17.6). Zayan asked for narrower gaps, but
  this is narrower than the table: the climb stops at the first board that passes every line,
  and the lines that are hardest to reach (R, H, N) pull weighted L well past R3's floor of 9.5.
  The classes still differ by the trick (Short check vs Try it) and by locked share.

## Decisions needed from Zayan

1. **Where is 8×8 R4-H dealt? DECIDED 2026-11-13 (Zayan: "Yes, on 8×8 slots").** An R4-H
   draw on an 8×8 slot takes 8×8 R4-H, and HARD and Super Hard ponds stay 9×9. So R4-H is no
   longer always 9×9: `sizeForClass` keeps 9 for R5 only, and R4-H takes the slot's size (8 or 9).
   The ladder's class mix and NO CLIFFS order are unchanged (R3, R4, R4-H, R5).
2. **Two-cell patches on 8×8 R4-H.** The ladder caps them at 2 (`MAX_FORCED`); the 9×9 standard
   allows 9. Recommended: 4, since the longer route needs smaller patches, but fewer free hops
   than 9×9.
3. **Bank sizes.** Recommended: today's counts. Smaller banks would build faster but repeat sooner.
