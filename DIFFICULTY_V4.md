# Pond difficulty v4

*Written 2026-11-16. Replaces `PARAMETERS.md` and `DIFFICULTY_CRITERIA.md` (v3) as the difficulty
rules. This is the v4 spec (`legacy/v3-code/v4_spec_original.md`) with the fixes from its review
(`V4_SPEC_REVIEW.md`) folded in, and what was built. The code before v4 is in `legacy/v3-code/`.*

**Status (2026-11-17):** the v4 banks for ponds 1–500 are built and installed in `src/`
(section 11), verified, and not deployed. Strict mode, the Easy / Medium / Hard rating and the
play log (free and strict kept apart) are in. The next step is the play test (section 9), then
tuning from its results.

---

## 1. Goal

A pond should need real thinking per move, not just length. The solver measures how much thinking a
pond needs, and a play test checks that the measure matches what players feel.

The solver has three jobs: prove one route, give a rank, and reject ponds that are too mechanical.

## 2. The solver

Unchanged from v3 (`tools/lib/grade.mjs`, `tools/depth/trace.mjs`):
- Basics: Cap, Square, Reach, Done.
- Tricks: Pairs, Short check, Try it, Try twice. Cells are tried in reading order.

**Not done: the spec's locked-pad fix.** The spec assumed players are told the route passes through
every locked pad. They aren't (`GAME_GUIDE.md`), and Zayan decided on 2026-11-16 not to tell them.
So the solver still does not assume it.

## 3. Numbers

A **thinking move** is a stuck moment whose trick and its Basics cascade place at least one pad.

| Symbol | Name | Formula |
|---|---|---|
| P | Pads to find | route cells − locked cells |
| L | Thinking moves | stuck moments that place a pad |
| D | Density | L ÷ P |
| R | Rank | from the hardest trick among **thinking moves** (fix 2) |
| Score | Thinking score | Pairs 1 · Short check 2 · Try it 3 · Try twice 4, summed over thinking moves |

## 4. Ranks

| Rank | Name | Hardest trick on a thinking move |
|---|---|---|
| 1 | See it | none: the solver never gets stuck |
| 2 | Think ahead | Pairs or Short check |
| 3 | Work it out | Try it |
| 4 | Boss | Try twice |

If the solver gets stuck but no move ever places a pad, the pond has no rank and is rejected.
**Tier H** is the top 30 % of a class (rank + board size) by Score.

## 5. Gates

A pond is kept only if it passes every gate for its rank and size. Code: `tools/lib/criteria.mjs`.
The numbers the ladder also needs are in `src/lateRules.js`.

| Gate | Rule | Where it comes from |
|---|---|---|
| Rank | Filed under the rank it gets. Rank 1 has no stuck moments. | spec |
| D | Rank 2 ≥ 25 %, rank 3 ≥ 35 %, rank 4 ≥ **30 %** | spec; Boss lowered from 40 % (see below) |
| P minimum | 4×4 4 · 5×5 5 · 6×6 6 · 7×7 7 · 8×8 17 · 9×9 28 (Boss 32) | spec |
| P maximum | 9×9 Work it out ≤ 31, Boss ≤ 40 | fix 4 (keeps the flow check's lengths) |
| Locked share | From pond 51: Think ahead ≤ 30 %, Work it out ≤ 25 %, Boss ≤ 16 % | fix 1 (more locks would raise D) |
| Late trick | From pond 51 the hardest thinking move is at least a Short check | fix 3 |
| Boss | ~~Try twice on at least 2 thinking moves~~ dropped (see below) | fix 2, withdrawn |
| Two-cell patches | At most 2 (9×9 from pond 51: 9), the ladder's own caps | fix 6 |
| All 8 turns | The pond passes, at the same rank, under every rotation and mirror | fix 8 |

**Boss fallback (2026-11-16, approved by Zayan).** With all 8 turns required, no Boss pond could be
built (0 of about 3,600 tries). Measured on today's 250 9×9 R5 / Super Hard ponds under all 8 turns:
"Try twice on two moves" let 1 pond pass at any D; with it dropped, 2 passed at D 40 %, 9 at 35 %, 15
at 30 %, 26 at 25 %. Only 96 of the 250 even need Try twice in every turn. So the two-moves rule is
dropped and the Boss D gate lowered two steps to 30 %. The builder then kept 6 of 6 in a trial.

**Builder (2026-11-16).** The climber now reaches the rank before anything else (the depth lines
weigh 20–50× the others), climbs longer for Work it out and Boss, and starts most of those climbs from
a pre-v4 pond that already needs the trick, turned one of 8 ways (`recipes.mjs seedFrom`).

**Pre-pad (fix 7).** A pre-pad is stored only if, with it down, the pond still passes the rank one
step easier (rank and D) and still meets its own P minimum. If not, the entry just offers no pre-pad.

**Ladder (fix 3).** From pond 11 no pond is rank 1 (`src/ladder.js` `NO_SEE_IT_FROM`; pond 9 until
2026-11-28, when ponds 1–10 became the all-R1 gentle opening). The DDA, the
easier first pond of the day and the bank fallback never go below rank 2 there. This already applies
to today's banks.

## 6. Slots: how v4 ranks fill the ladder

The ladder keeps its six slots and bank keys, so `src/ladder.js` hardly changes. A v4 entry carries
`v4: [rank, L, score]`, `r` = its slot, and `th: 1` for tier H. Old entries keep `h`, and
`lateRules.js tierOf()` reads either (fix 10).

| Slot (bank key) | Ponds 1–50 | From pond 51 |
|---|---|---|
| R1 (`n_1`) | See it | not dealt |
| R2 (`n_2`) | Think ahead, tier N | not dealt |
| R3 (`n_3`, `L8_3`) | Think ahead, tier H | Think ahead 8×8, the whole class* |
| R4 (`n_4`, `L8_4`) | Work it out (tier H in `th`) | Work it out 8×8, the whole class* |
| R4-H (`L9_4`) | — | Work it out 9×9, the whole class* |
| R5 (`n_5`, `L9_5`) | Boss | Boss 9×9, tier N |
| Super Hard (`LATE_SUPER`) | — | Boss 9×9, tier H, in fixed order |

*Deviations from the spec (`src/ladder.js` CLASS_PICK): from pond 51 every Think ahead pond already
needs a Short check (fix 3), so the whole class serves R3; R4 is the only 8×8 Work it out slot and R4-H
the only 9×9 one, so each takes its whole class. Otherwise 70 % of those banks would be built and never
dealt. Tier H is still marked on every entry.

**Bank sizes cover ponds 1–500 with no board met twice** (`tools/build/bank_needs.mjs`: the most any
simulated strong, average or weak player drew from each key, plus a margin). Not rebuilt, because ponds
1–500 never deal them: Boss below 9×9 (`6_5`, `7_5`), early 8×8 (`8_x`, a Daily backup only), late 7×7.
They stay as the pre-v4 ponds.

Fix 11, the other slots:
- **Strict mode and ratings (testers):** a Strict toggle and Easy / Medium / Hard buttons on the play
  screen and the end cards; strict plays are stored and reported apart (`tools/playtest/TELEMETRY.md`).
- **HARD:** Work it out on 7×7 before pond 51 (`7_4`), Boss on 9×9 after.
- **Daily:** the R3 key to pond 100, then the R4 key, never tier H.
- **Golden fish:** draws like a normal late pond.
- **Specials and variety ponds:** they keep their curated banks (`SPECIAL_BANK`, `VARIETY_BANK`), which
  the v4 builder does not make. They need their own pass if they are to be v4.

## 7. Tools

```bash
node tools/build/v4_report.mjs [--sample k] [--json out.json]   # today's banks under v4 (rollout step 2)
node tools/build/build.mjs --recipe <r> [--sample k] [--ranks 3,4] [--fresh]   # build to .out/, never src/
node tools/test/v4_acceptance.mjs <.out json | bank.js | lateBank.js>  # spec section 12 on v4 entries
node tools/playtest/pick_v4_set.mjs [more.json]                   # the 25-pond play-test set
node tools/playtest/analyze.mjs pond-logs-*.json                  # the play-test checks
```

Recipes (`tools/build/recipes.mjs`): `early4`, `early5`, `early6`, `early7`, `early8`, `late8`,
`standard`. `tools/build_banks.mjs --verify` and `tools/late/verify_late.mjs` check v4 entries against
the v4 criteria and old entries as before. The v3 tools stay as they were: `tools/lib/criteria_v3.mjs`
and `tools/build/v3_report.mjs`.

## 8. Today's banks under v4 (measured 2026-11-16)

From `tools/build/.out/v4_report.txt`, on every pond:

| Bank (slot → rank) | Pass | Median D | Main failing lines |
|---|---|---|---|
| 4–7 `_1` (See it) | 80–100 % | 0 | two-cell patches on 4×4/5×5 |
| `n_2`, `n_3` (Think ahead) | 13–47 % | 0.17–0.40 | D, D under a turn |
| `6_4`, `7_4` (Work it out) | 2 % | 0.33 | D, rank (about 45 % are really Think ahead) |
| `6_5`, `7_5` (Boss) | 0 % | 0.39–0.54 | Boss needs Try twice twice, rank |
| early `8_x` | 0 % | 0.25–0.38 | P: their P is 10–11, the 8×8 minimum is 17 |
| `L8_3`, `L8_4` | 0 % | 0.05–0.06 | everything: about a third are See it ponds |
| `L9_4`, `L9_5`, `Lsuper` | 0–0.3 % | 0.30–0.42 | D, Boss, and **turns** |

What the measurement turned up:
1. **The numbers depend on which way the board is turned.** The solver reads cells in order, so a
   rotated pond can get a very different L. One 9×9 R5 pond gave L from 10 to 23 across its 8 turns
   (D 0.27–0.62). Of today's 9×9 ponds that pass facing one way, almost every one fails in at least
   one other turn (only 1 of about 800 passes all 8). So
   D, as the solver measures it, is partly reading order. **Decided 2026-11-16 (Zayan): all 8 turns
   must pass**, not the median turn: a pond must measure hard enough however the player meets it.
   The cost is yield, mainly on 9×9; the yield pilot shows how much.
2. **"Boss needs Try twice twice"** removes about half of today's 9×9 R5 ponds by itself.
3. **The 8×8 P minimum of 17** removes every early 8×8 pond (they have 10–11 pads to find).
4. **The yield pilot comes next:** the 9×9 classes cannot be filled from today's ponds, and a 7×7
   Boss climb found 0 of 300 (mostly short on rank). Per the spec, if a class can't fill, lower its
   D gate by 5 points and note it.

## 9. The play test

**The set** (`src/playtestV4Bank.js`, from `pick_v4_set.mjs`): 7×7 only.
- 5 See it, 5 Think ahead (Pairs), 5 Think ahead (Short check), 5 Work it out, 5 Boss.
- Within each group the ponds are spread from low D to high D. Ponds do **not** have to pass the D
  gate, because the play test is what checks it. Each pond records whether it passes (`t.pass`) and
  its study numbers W, N and B (fix 9).
- The order is shuffled once per player. The tester metrics strip is hidden, so it is played blind.

**Running it:**
1. Home → the tester button opens strict mode on/off, the tester name, Export play logs and Clear
   logs (`src/playlog.js`).
2. Home → "v4 play test (25 ponds)".
3. After each pond, testers answer Too easy / Good / Too hard.
4. Records upload to Vercel by themselves (`tools/playtest/TELEMETRY.md`: what is recorded, the
   Blob setup, privacy). Then `fetch_logs.mjs` → `replay.mjs` → `analyze.mjs`. Export stays as a
   backup. The replay labels every move with the technique that proves it from what was on the
   board, and every stuck moment by kind (real stall, missed easy move, lost, on a mistake); the
   report adds thinking time per trick and per depth, Basics rules, guesses and trials, the
   locked-pad question, patch timing and player habits to the four checks.
5. First pass in free mode. Rerun in strict mode only if the lifts warning shows.

**Strict mode** (tester switch, off by default):
- A pad off the stored route is refused: it costs a heart and leaves an ✕.
- ✕ marks are always free.
- Ponds 1–8 still cannot be lost.
- The double-tap window is kept, so a double tap meant as ✕ is never charged.

**Checks** (`analyze.mjs`):

| Check | Passes if |
|---|---|
| 1. Rank order | Median time per pad of each rank is ≥ 1.2 × the rank below |
| 2. Density | Inside rank 2 (10 ponds), Spearman(D, time per pad) ≥ 0.5. Other ranks are a lead only. |
| 3. Thinking | All ponds: Spearman(D, long pauses **per pad**) ≥ 0.5 (fix 5: length is out of both sides). Raw L, and P alone, are printed for comparison. |
| 4. Fun zone | ≥ 60 % of rank 2–3 ratings are "Good" |

What the results decide is as in the spec: lock the gates, merge ranks, stop gating on D, revisit
the solver, rerun in strict mode, or split rank 2.

## 10. Rollout, from here

1. ~~Solver fix~~ (skipped, see section 2).
2. ~~Trace and classify today's banks~~ (section 8).
3. **Yield pilot:** `build.mjs --recipe <r> --sample 20` for each recipe, with all 8 turns
   required (decided). Lower a D gate by 5 points only where a class can't fill.
4. ~~Play-test set~~.
5. ~~Strict mode and play log~~.
6. **Run the play test** (open), then tune `criteria.mjs` / `lateRules.js` from the results.
7. ~~**Full builds**~~ (done 2026-11-17, section 11; all the checks below ran). Before shipping a rebuild:
   - copy `src/bank.js` and `src/lateBank.js` to `legacy/`;
   - write the `.out` entries into the bank files;
   - run `tools/depth/bank_diff.mjs old new` (what the player sees) and both verifiers;
   - run `v4_acceptance.mjs`, `tools/sim_ladder.mjs` and `tools/flow/`;
   - the old locked-share code in `lateRules.js` stays while late 7×7, specials and variety are
     old banks (section 11).
   Saves survive: only uncleared ponds are re-dealt.

## 11. The v4 banks (built 2026-11-16/17, installed)

Built with `tools/build/build.mjs` (recipes in `recipes.mjs`, about 10 h on 10 workers), put in
with `tools/build/install_banks.mjs`. The old banks are in `legacy/pre-v4-banks/`.

| file | key | v4 rank | ponds | tier H |
|---|---|---|---|---|
| bank.js | 4_1 · 4_2 · 4_3 | 1 · 2 · 2 (H) | 15 · 7 · 3 | |
| bank.js | 5_1 · 5_2 · 5_3 | 1 · 2 · 2 (H) | 40 · 38 · 17 | |
| bank.js | 6_1 · 6_2 · 6_3 · 6_4 | 1 · 2 · 2 (H) · 3 | 50 · 189 · 81 · 30 | |
| bank.js | 7_1 · 7_2 · 7_3 · 7_4 | 1 · 2 · 2 (H) · 3 | 40 · 350 · 150 · 60 | |
| lateBank.js | 8_3 · 8_4 | 2 · 3 | 290 · 140 | 87 · 42 |
| lateBank.js | 9_4 · 9_5 | 3 · 4 (N) | 230 · 147 | 69 · 0 |
| lateBank.js | LATE_SUPER | 4 (H) | 63 | 63 |

1,940 v4 ponds. **Kept as they were** (old banks, never or rarely dealt in 1–500): early 6_5 / 7_5
(Boss below 9×9), early 8_x (Daily backup), late 7_3 / 7_4, SPECIAL_BANK, VARIETY_BANK, SUPER_BANK.

**Checks, all passed:** `build_banks.mjs --verify` (2,193 entries) and `late/verify_late.mjs`
(1,420); `v4_acceptance.mjs` on both files (1,070 + 870 v4 entries: own gates under all 8 turns,
pre-pad, two-cell caps, tier H 30 %); `sim_ladder.mjs 500` (no missing boards, none under the
floor, no repeats within 100); `tools/flow/` (22/22 easing tests, no class fallback; abrupt
falls from pond 201 at 0.1–0.6 %, was about 2 %); `bank_needs.mjs` (every key covers ponds 1–500);
`npm run build`. The simulators now name slot-4 v4 ponds by bank (9_4 = R4-H, 8_4 = R4), as
`ladder.js` deals them.

**What the player sees, old vs new** (`tools/build/.out/bank_diff_early.txt`, `bank_diff_late.txt`):
route length, patch count and sizes and two-cell patches stay within about a pad. 8×8 ponds have
about one more pad to find and one lock fewer. **The pre-pad changed most:** it is kept only
where the pond still passes the rank below with it down (fix 7). Early Think ahead tier H and
Work it out ponds fell from 100 % to 15 % (6_3, 7_3) and 60–77 % (6_4, 7_4); 9×9 from 100 % to
62 % (9_4) and 32 % (9_5); 8×8 rose from about 15 % to 84–100 %. Struggling players on the early
boards get the pre-pad less often.

## 12. The 10×10 set (2026-11-24, testers only)

Zayan asked for more R4-H and R5 ponds on 10×10. The ladder still tops out at 9×9 (`lateSize`,
`sizeForClass`); the 10×10 ponds are a developer-mode tester set: Home → "10×10 ponds (R4-H, R5)",
`src/tenBank.js`, `playtest.js` set `ten`, dealt R4-H, R5, R4-H, R5 … Putting 10×10 into the ladder
is a separate decision.

**Gates.** Section 5's, with 10×10 pad counts (`lateRules.js` `V4_P_RANGE_10`): the 9×9 ranges
scaled by area (100 / 81), held to what 24 patches can carry. All 8 turns, late rules.

| Slot | v4 rank | Pads to find | Locked share | D | Two-cell patches |
|---|---|---|---|---|---|
| R4-H | Work it out | 35–38 (9×9: 28–31) | ≤ 25 % | ≥ 35 % | ≤ 9 |
| R5 | Boss | 39–46 (9×9: 32–40) | ≤ 16 % | ≥ 30 %, Try twice | ≤ 9 |

**At most 24 patches** (`lateRules.js` `MAX_PATCHES`). A pond never repeats a colour and the
palette has 24 (`tints.js`), so a 10×10 route has at most 24 hops, 48 cells. A 10×10 pond is
bigger patches (4.3–4.4 cells, 9×9 4.0–4.1), almost all of them on the route, not more of them.

**Built** with `tools/build/build.mjs --recipe ten` (`recipes.mjs`): fresh route-first boards
(there are no older 10×10 ponds to start from), 44–48-cell routes, patches on the route 5–7 cells,
idle patches 4–8, seed boards over 24 patches redrawn. 85 min on 10 workers:

| Class | Kept | Climbs | CPU per kept | Lines climbs failed most |
|---|---|---|---|---|
| R4-H (Work it out) | 40 | 1,721 (2 %) | 622 s | turn-D, D, rank, late |
| R5 (Boss) | 40 | 832 (5 %) | 578 s | rank, P, turn-D, D, G |

A trial with Boss on 46–48-cell routes only (to clear the 39-pad floor more easily) kept 0 of 88
climbs against 3 of 60 on 44–48: a longer route needs more locks and fails the 16 % cap instead.
So R5 ponds sit near the floor: 39 pads to find on most, 41 at most.

**What the player sees** (min / median / max):

| | Route | To find | Locked | Patches | Two-cell | Thinking moves L | Score |
|---|---|---|---|---|---|---|---|
| 9×9 R4-H (`9_4`) | 36 / 38 / 40 | 28 / 30 / 31 | 5 / 8 / 10 | 18 / 20 / 22 | 0 / 4 / 8 | 10 / 12 / 29 | 12 / 15 / 31 |
| 10×10 R4-H | 44 / 46 / 48 | 35 / 35 / 38 | 7 / 9 / 12 | 22 / 23 / 24 | 0 / 4 / 7 | 13 / 14 / 26 | 15 / 18 / 29 |
| 9×9 R5 (`9_5`) | 36 / 38 / 44 | 32 / 33 / 38 | 3 / 6 / 7 | 18 / 20 / 23 | 0 / 5 / 9 | 10 / 12 / 16 | 13 / 16 / 19 |
| 9×9 Super Hard | 36 / 40 / 44 | 32 / 34 / 38 | 3 / 6 / 7 | 18 / 21 / 22 | 1 / 5 / 9 | 10 / 15 / 23 | 19 / 21 / 27 |
| 10×10 R5 | 44 / 46 / 48 | 39 / 39 / 41 | 5 / 7 / 7 | 22 / 23 / 24 | 1 / 5 / 9 | 12 / 14 / 20 | 15 / 20 / 27 |

A 10×10 R5 has about 6 more pads to find than a 9×9 R5 and two more thinking moves, and scores
about like a 9×9 Super Hard. On a 375×812 phone a 10×10 cell is 35.7 px (9×9 39.7 px); on a
360×640 one about 30 px.

**Checks, all passed:** `tools/build/install_ten.mjs` (route rules, locked pads, one-route proof
with and without the pre-pad, `classify` at its slot's rank under all 8 turns, ≤ 24 patches,
≤ 9 two-cell); `v4_acceptance.mjs tools/build/.out/ten.json`; a second one-route checker written
from scratch (per route cell: can a legal winning set leave it empty?) agrees on all 80, and on
the 9×9 experiment, v4 and Super Hard ponds; `check_tints.mjs` (no colour repeated, closest
touching pair 25.0); `npm run build`; played to a win in the browser at 375×812.
