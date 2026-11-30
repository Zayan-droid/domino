# Pending design — decided or discussed, not in the game yet

*Written 2026-11-16. Everything here came out of the 2026-11-12 → 11-16 study sessions. **None
of it changes what players get today.** Some of it exists as tools or documents (marked
"built"), but no bank, rule or ladder file in `src/` has changed.*

Related documents: `PARAMETERS.md` (every measure, simply), `DIFFICULTY_CRITERIA.md` (the full
spec and measurements), `BUILDER_V3_PLAN.md` (the build plan and pilot),
`GRADER_TRACER_LOGIC.md` (the solvers), `GAME_GUIDE.md` (the game as it is now).

---

## 1. New definition of a pond's class

**Today**, "R4" means three different things:

| Ponds | What sets the class today |
|---|---|
| 1–50 | the grader: the hardest trick the solve needs |
| 51+ R3/R4 | **locked share**: how much of the route is already given |
| 51+ R4-H/R5 | the 9×9 standard (pads to find, locked share, grader rank) |

Measured: most late 8×8 "R3/R4" ponds are R1–R2 to the grader, about 30 % need no thinking
at all, and late R4 comes out shallower than R3.

**Decided:** a class is earned by the solve. It has three parts:

1. **Rank R:** the hardest trick the grader needs. Every pond must really need its label.
2. **Depth:** the pond must pass its v3 row (section 2).
3. **Length and giveaway:** pads to find (P) sets length, never rank. Locked share (G) becomes
   a cap only, never the rank.

**Six classes: R1, R2, R3, R4, R4-H, R5.** R4-H is its own class: the same hardest trick as R4
(Try it), but more of it, spread out more, on a longer pond with less given away. There are
six classes and five tricks.

| Ponds | Classes a player meets |
|---|---|
| 1–50 | R1, R2, R3, R4 (4×4 to 7×7) |
| 51+ | R3, R4, R4-H, R5 (8×8 and 9×9) |

## 2. The v3 difficulty criteria

**Spec written; the judge is built (`tools/lib/criteria.mjs`); not enforced on any bank.**

A pond must pass every **gate** line of its class: **R, H, top, wL, B, N, G, P**. S, L and W
are measured and reported but never reject a pond (they overlap with weighted L and N). G is a
gate **from pond 51 only**.

| Class | R ≥ | H ≥ | top ≥ | wL ≥ | B ≤ | N ≥ | G ≤ | P |
|---|---|---|---|---|---|---|---|---|
| 6×6 R3 | 3 | 1 | 1 | 6.2 | 55 % | 1 | — | ≥ 6 |
| 6×6 R4 | 4 | 1 | 2 | 7.0 | 50 % | 1 | — | ≥ 6 |
| 7×7 R3 | 3 | 1 | 1 | 7.0 | 55 % | 1 | — | ≥ 7 |
| 7×7 R4 | 4 | 1 | 2 | 8.6 | 50 % | 2 | — | ≥ 7 |
| 8×8 R3 | 3 | 1 | 2 | 9.5 | 55 % | 1 | 30 % | ≥ 17 |
| 8×8 R4 | 4 | 1 | 2 | 10.8 | 50 % | 2 | 25 % | ≥ 17 |
| **8×8 R4-H** | 4 | 2 | 2 | 16.0 | 45 % | 2 | 25 % | 23–27 |
| 9×9 R4-H | 4 | 2 | 3 | 23.0 | 45 % | 2 | 25 % | 28–31 |
| 9×9 R5 | 5 | 3 | 3 | 31.0 | 40 % | 3 | 16 % | 32–40 |

How it got here:

1. **v1** set the minimums at the 25th percentile of today's ponds. It only removed the worst.
2. Zayan asked for **harder R3–R5**. v2 moved the minimums to the median.
3. **v3** raised them to about the **70th percentile**, with **narrower gaps** (R3 lifted close
   to R4). It added three things:
   - **H ≥ 1** for every R3+: the hard move must place a pad;
   - **top**, the number of times the rank's own trick is needed (Zayan set its values);
   - a **B** cap: no single breakthrough may solve most of the pond.
4. **Trimmed:** S, L and W became report-only.
5. **G applies from pond 51 only:** the cap alone removed half of every early bank.

Also kept from v1:
- No zero-thinking pond after pond 8.
- **The pre-pad rule:** with its pre-pad down, a pond must still pass the class one step easier
  (depth lines only).
- Minimums never fall going up in rank or in board size.

**Measured on today's banks:** each line alone passes 30–60 %; all of them together pass 2–16 %
(late 8×8 everyday: 0 %). So v3 cannot be met by filtering. Ponds must be **built** toward it.

## 3. The new 8×8 R4-H class

**Decided (Zayan: "Yes, add 8×8 R4-H" and "Yes, on 8×8 slots"). Not in the ladder.**

- 8×8, 23–27 pads to find. That fills the empty 23–27 band between today's 8×8 (up to 22) and
  9×9 (28+), the flow check's open "option B". It should remove the remaining dips between
  8×8 and 9×9 ponds.
- **Dealt on 8×8 slots:** an R4-H draw on an 8×8 slot gets 8×8 R4-H. R5, HARD and Super Hard
  stay 9×9.
- Stored as tier `h` inside the `8_4` bank, as the ladder already reads R4-H.
- Not pursued: 8×8 R5 (would reverse "R5 always 9×9") and 7×7 R4-H (7×7 isn't dealt after
  pond 50).

## 4. One builder instead of three

**Built in tools and piloted; full build not run; nothing written to `src/`.**

- **Why three builders exist today:** they were added at different times for different jobs
  (ponds 1–50 by grader rank, 51+ by locked share, the 9×9 standard), each with its own way of
  making boards and its own idea of a class.
- **New:**
  - `tools/build/build.mjs --recipe late8|late8h|standard|early7|early6`;
  - recipes in `tools/build/recipes.mjs`;
  - one judge, `tools/lib/criteria.mjs`;
  - one climber, `tools/lib/climb.mjs`, moved out of the hardest-ponds experiment with
    identical output.
- **How it works:** each task climbs a board toward its class's v3 row and keeps it only if
  every gate line passes. Ponds are filed in **seed order**, so a recipe gives the same bank on
  any machine. Today's banks can't be rebuilt byte for byte: the old builder files ponds as
  workers finish.
- **Pilot** (10 per class): every class is reachable. A full build takes about **4.5 h**,
  mostly the 9×9 standard. The ponds look the same (pads, locked share, route, patches), but
  weighted L rises 1.5–7×. Late 8×8 R3 goes from 2.4 to 16.2.
- **Seen in the pilot:** 8×8 R3 and R4 come out almost equally deep (16.2 vs 17.6). The early
  recipes now forbid two-cell patches, to match today's early ponds.

**Remaining steps** (`BUILDER_V3_PLAN.md`):

1. Run the full builds (waiting for Zayan's go-ahead).
2. Copy the old banks to `legacy/pre-v3-banks/`, then write the new banks.
3. **Change the ladder:**
   - `sizeForClass`: R4-H takes the slot's size;
   - R3/R4 stop reading locked share as their rank;
   - allow up to 4 two-cell patches on 8×8 R4-H;
   - sort banks by weighted L.
4. Make the verifiers gate on `criteria.mjs`.
5. Retire `build_late.mjs` and `build_standard.mjs`. `build_banks.mjs` stays for R1/R2, variety
   and specials.
6. **Checks:**
   - verify both bank files;
   - colours;
   - `sim_ladder`;
   - flow sim and easing tests;
   - weighted L rises R3 < R4 < R4-H < R5;
   - the player-visible diff.
7. A playtest set for Zayan. **Deploy only when he says so.**

**Open decisions:**
- **Two-cell patches on 8×8 R4-H:** cap of 4 proposed (the ladder's cap is 2; the 9×9
  standard allows 9).
- **Bank sizes:** today's counts proposed.

## 5. Things measured or discussed, not pursued

| Topic | Where it stands |
|---|---|
| **Bigger boards than 9×9** | Possible, not blocked by the engine. `hardest.mjs` already has a 10×10 setting. The limits are elsewhere: a 9 cap in `lateRules.lateSize`; at most 36 patches per board in the bank format; 24 patch colours that must not repeat (10×10 needs ~25 patches unless they're bigger); cells about 38 pt on a phone at 10×10. Bigger means longer, not deeper. Option: a rare 10×10 boss tier. Offered: run the experiment at 10×10 and measure. |
| **Trap T as a number** | Discussed as a count instead of yes/no. The only T-like measure, detour, failed against play times, so not pursued. |
| **The PDF's R (failed tries)** | The grader counts only the moves that work, not the wrong attempts before them. It could be recorded for measurement only. Not done. |
| **Grader + tracer hybrid** | A "deduce, then guess when stuck" tool, offered as a way to combine both. Not built. |
| **Solve-time calibration** | No measure (solver hard steps, the tracer, detour, locked share, weighted L) has predicted Zayan's times. Pads to find held up in 2 of 3 sessions only. Needs per-pond times from more testers before any weights are fitted. |
| **Early ponds vs the no-zero-thinking rule** | Would affect 6×6/7×7 R1 ponds still dealt to lowest-difficulty players up to pond 20. To measure before deciding. |

## 6. What did not change

- The game rules (one hop per patch, one route, no 2×2, reaching the flower wins).
- The 9×9 maximum board.
- The R5 standard (9×9, 32–40 pads to find, ≤ 16 % locked).
- Weighted L is used as a floor, not a target, because it does not predict time.
- Playtests decide whether "harder" feels harder.
