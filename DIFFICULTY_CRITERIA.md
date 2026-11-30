# Difficulty criteria — minimum stalls, L and width per grid size and rank

> **Superseded 2026-11-16 by `DIFFICULTY_V4.md`.** v1 and v3 below are history;
> `tools/lib/criteria_v3.mjs` and `tools/build/v3_report.mjs` still measure them.

*Written 2026-11-12 at Zayan's request. **Specification only — nothing here is implemented.***
The game, the banks and the builders are unchanged. When this is implemented, every pond
in every bank must pass the criteria for its grid size and class before it can be dealt.

**Current version: v3 (2026-11-13), directly below.** Everything after it is v1 (2026-11-12),
kept for reference: its rules still apply, its numbers are replaced for R3 and above.

## v3 — harder R3, R4, R4-H and R5 (2026-11-13)

Zayan asked for R3–R5 to be harder, using these parameters, with the minimums raised past
today's median and **narrower gaps** (R3 lifted close to R4). He set the `top` values himself
and approved a new **8×8 R4-H** class.

**What changes from v1**

- **Minimums move up** from the 25th percentile of today's correctly graded ponds to about the
  **70th**. So a v3 pond is harder than about 7 in 10 of today's ponds of its class. The 70th
  percentiles are extrapolated from the measured 25th and 50th; the pass-rate measurement
  checks them.
- **H ≥ 1 for every R3 and above**: the hard move must put a pad down, not only rule out water.
- **top** (new): how many times the rank's own technique is needed (stalls with technique = R).
  So one lucky cell can no longer set the rank.
- **B** (new): a ceiling on the share of the pads to find that the single biggest step and its
  cascade place, so one breakthrough cannot solve the pond.
- **G** (locked share) **no longer decides rank** from pond 51. It becomes a ceiling only, and
  **only from pond 51** (Zayan, 2026-11-13): ponds 1–50 were never capped on locked share, and
  the cap alone removed about half of every early bank.
- **P** (pads to find) is unchanged: it sets length through the floor table in
  `src/lateRules.js`; R4-H and R5 keep the standard's ranges.

**v3 table** (R1, R2, 4×4, 5×5 and the classes that are not dealt keep their v1 rows)

| Size · class | R ≥ | S ≥ | L ≥ | H ≥ | top ≥ | wL ≥ | B ≤ | W ≤ | N ≥ | G ≤ | P |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 6×6 R3 | 3 | 7 | 2 | 1 | 1 | 6.2 | 55 % | 3.0 | 1 | 30 % | floor table |
| 6×6 R4 | 4 | 8 | 3 | 1 | 2 | 7.0 | 50 % | 3.8 | 1 | 25 % | floor table |
| 7×7 R3 | 3 | 10 | 2 | 1 | 1 | 7.0 | 55 % | 4.4 | 1 | 30 % | floor table |
| 7×7 R4 | 4 | 12 | 3 | 1 | 2 | 8.6 | 50 % | 5.0 | 2 | 25 % | floor table |
| 8×8 R3 | 3 | 13 | 3 | 1 | 2 | 9.5 | 55 % | 5.2 | 1 | 30 % | floor table |
| 8×8 R4 | 4 | 15 | 4 | 1 | 2 | 10.8 | 50 % | 5.8 | 2 | 25 % | floor table |
| **8×8 R4-H** (new) | 4 | 17 | 8 | 2 | 2 | 16.0 | 45 % | 7.5 | 2 | 25 % | **23–27** |
| 9×9 R3 | 3 | 15 | 5 | 1 | 2 | 11.5 | 55 % | 6.2 | 1 | 30 % | floor table |
| 9×9 R4 | 4 | 17 | 7 | 2 | 3 | 14.0 | 50 % | 7.0 | 2 | 25 % | floor table |
| 9×9 R4-H | 4 | 20 | 13 | 2 | 3 | 23.0 | 45 % | 9.5 | 2 | 25 % | 28–31 |
| 9×9 R5 | 5 | 25 | 18 | 3 | 3 | 31.0 | 40 % | 12.0 | 3 | 16 % | 32–40 |

Every minimum still rises with rank inside a size and with size inside a rank, and every
ceiling loosens with them (v1 rule 5).

**8×8 R4-H.** R4 depth at a length between 8×8 R4 and 9×9 R4-H: 23–27 pads to find, which is the
empty band the flow check found (`tools/flow/FLOW_REPORT.md`, option B). Its row sits between
8×8 R4 and 9×9 R4-H on every line. Its `top` is 2 (Zayan's list did not cover it). Where the
ladder deals it is still to decide.

**Measured 2026-11-13** (every pond in every bank, trace with options; script in the session
scratchpad, `v3pass.mjs`). Share of each bank that passes each line, and all lines together:

| Bank → v3 class | Ponds | S | L | H | top | wL | B | W | N | G | P | **All** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| early 6_3 → 6×6 R3 | 150 | 37 | 68 | 47 | 100 | 21 | 38 | 54 | 77 | 46 | 100 | **0 %** |
| early 6_4 → 6×6 R4 | 200 | 55 | 50 | 64 | 31 | 53 | 35 | 36 | 85 | 37 | 100 | **0 %** |
| early 7_3 → 7×7 R3 | 300 | 38 | 70 | 42 | 100 | 37 | 41 | 69 | 80 | 47 | 100 | **2 %** |
| early 7_4 → 7×7 R4 | 514 | 41 | 55 | 62 | 38 | 50 | 39 | 68 | 48 | 38 | 100 | **1 %** |
| early 8_3 → 8×8 R3 | 60 | 37 | 50 | 50 | 48 | 23 | 50 | 72 | 80 | 50 | 100 | **2 %** |
| early 8_4 → 8×8 R4 | 120 | 47 | 47 | 69 | 51 | 46 | 38 | 72 | 59 | 42 | 100 | **4 %** |
| late 8_3 → 8×8 R3 | 250 | 8 | 22 | 12 | 46 | 12 | 66 | 32 | 22 | 38 | 100 | **0 %** |
| late 8_4 → 8×8 R4 | 300 | 4 | 17 | 11 | 51 | 8 | 59 | 36 | 6 | 0 | 100 | **0 %** |
| 8×8 (any bank) → 8×8 R4-H | 460 | | | | | | | | | | 0 | **0 %** |
| late 9_4 → 9×9 R4-H | 300 | 40 | 35 | 60 | 51 | 39 | 39 | 67 | 77 | 100 | 100 | **5 %** |
| late 9_5 → 9×9 R5 | 333 | 36 | 29 | 51 | 56 | 34 | 41 | 64 | 68 | 100 | 100 | **7 %** |
| Super Hard → 9×9 R5 | 167 | 43 | 32 | 52 | 53 | 38 | 43 | 68 | 65 | 100 | 100 | **10 %** |

(R passes 100 % everywhere except the late 8×8 banks: 14 % and 10 %.)

What it shows:
- **Each line alone does what it was set to do**: roughly 30–60 % of a good bank passes it.
- **All eleven together pass 0–10 %.** The lines are only loosely related, so the losses multiply:
  eleven lines at about 70th-percentile strictness behave like "harder than about 95 % of today's
  ponds", not 70 %. v3 is a build target, not a filter for today's banks.
- **`top` is not the problem it looked like.** Standard R5 ponds need Try twice a median of 3
  times, so top ≥ 3 passes 56 %. Dropping `top` only lifts the 9×9 pass rates from 5–10 % to 9–14 %.
- **G hurts the early banks.** Ponds 1–50 were never capped on locked share; their median is 30–33 %.
- **No 8×8 pond today has 23–27 pads to find** (they have 9–22), so 8×8 R4-H has to be built new.
- **The late 8×8 everyday banks fail everything**: 86 % of them are R1–R2 to the solver.

**Trimmed to core lines (2026-11-13, Zayan: "trim and measure").** S, L and W overlap with other
lines: weighted L already counts every stall and every pad wave, and N already covers width (one
way forward). They stay in the table and in reports but **no longer gate a pond**. The lines a
pond must pass are now **R, H, top, wL, B, N, G, P** (same numbers as the v3 table).

| Bank → v3 class | Ponds | All 11 lines | **Core 8** | Core without G | Most common single failing line (core) |
|---|---|---|---|---|---|
| early 6_3 → 6×6 R3 | 150 | 0 % | **3 %** | 7 % | G, wL, B |
| early 6_4 → 6×6 R4 | 200 | 0 % | **2 %** | 6 % | B, top, G |
| early 7_3 → 7×7 R3 | 300 | 2 % | **6 %** | 10 % | H, G |
| early 7_4 → 7×7 R4 | 514 | 1 % | **3 %** | 7 % | G, B, N, top |
| early 8_3 → 8×8 R3 | 60 | 2 % | **5 %** | 10 % | G |
| early 8_4 → 8×8 R4 | 120 | 4 % | **7 %** | 14 % | G |
| late 8_3 → 8×8 R3 | 250 | 0 % | **0 %** | 1 % | everything |
| late 8_4 → 8×8 R4 | 300 | 0 % | **0 %** | 1 % | everything |
| late 9_4 → 9×9 R4-H | 300 | 5 % | **15 %** | 15 % | B, top |
| late 9_5 → 9×9 R5 | 333 | 7 % | **14 %** | 14 % | B, top |
| Super Hard → 9×9 R5 | 167 | 10 % | **16 %** | 16 % | B, top, N |

8×8 R4-H: only 5 of the 710 8×8 ponds in any bank reach its depth lines, and none has its length.

What the ponds that pass look like (bank median → median of the ponds that pass the core):

| Bank | S | L | wL | W |
|---|---|---|---|---|
| early 7_3 | 9 → 11 | 2 → 5 | 6.0 → 9.9 | 3.7 → 4.7 |
| early 7_4 | 11 → 15 | 3 → 6 | 8.5 → 15.1 | 4.4 → 4.5 |
| early 8_4 | 14 → 17 | 3 → 7 | 10.4 → 16.7 | 5.0 → 4.8 |
| late 9_4 | 17 → 28 | 9 → 18 | 17.8 → 35.9 | 7.8 → 10.6 |
| late 9_5 | 21 → 30 | 13 → 21 | 25.5 → 40.1 | 10.3 → 11.1 |
| Super Hard | 23 → 29 | 14 → 21 | 27.2 → 40.8 | 9.8 → 10.2 |

Reading it:
- **Trimming roughly doubles the pass rate** (to 2–16 %) and the ponds that pass are still far
  harder than today's typical pond: on 9×9 their weighted L is about 1.5–2× the bank median.
  Dropping S, L and W lost no difficulty: the passers clear the old S and L floors anyway.
- **It is still a build target, not a filter.** The remaining compounding comes from B and top on
  9×9, and from G on ponds 1–50.
- **B is the tightest line on 9×9**: its ceilings (40–45 %) sit below the bank medians (44–53 %).
- **G on ponds 1–50** removes about half of every early bank by itself. Early ponds were never
  capped; applying G only from pond 51 doubles their pass rate. **Decided 2026-11-13: G applies
  from pond 51 only**, so the "core without G" column is the one that counts for ponds 1–50
  (6–14 %).

```json
{
  "version": "v3 2026-11-13",
  "gate": ["R", "H", "top", "wL", "B", "N", "G", "P"],
  "reportOnly": ["S", "L", "W"],
  "gFromPond": 51,
  "measuredWith": "tools/depth/trace.mjs (withOptions) and tools/depth/lweighted.mjs v2, pond as dealt, no pre-pad",
  "definitions": {
    "S": "waves.length", "L": "padWaves", "H": "hardPadWaves", "top": "waves with t === rank",
    "wL": "weightedL().value", "B": "biggestShare", "W": "mean of waves[].opts", "N": "waves with opts === 1",
    "G": "given / routeLen", "P": "toFind"
  },
  "criteria": {
    "6": { "R3":  {"R":3,"S":7,"L":2,"H":1,"top":1,"wL":6.2,"Bmax":0.55,"Wmax":3.0,"N":1,"Gmax":0.30},
           "R4":  {"R":4,"S":8,"L":3,"H":1,"top":2,"wL":7.0,"Bmax":0.50,"Wmax":3.8,"N":1,"Gmax":0.25} },
    "7": { "R3":  {"R":3,"S":10,"L":2,"H":1,"top":1,"wL":7.0,"Bmax":0.55,"Wmax":4.4,"N":1,"Gmax":0.30},
           "R4":  {"R":4,"S":12,"L":3,"H":1,"top":2,"wL":8.6,"Bmax":0.50,"Wmax":5.0,"N":2,"Gmax":0.25} },
    "8": { "R3":  {"R":3,"S":13,"L":3,"H":1,"top":2,"wL":9.5,"Bmax":0.55,"Wmax":5.2,"N":1,"Gmax":0.30},
           "R4":  {"R":4,"S":15,"L":4,"H":1,"top":2,"wL":10.8,"Bmax":0.50,"Wmax":5.8,"N":2,"Gmax":0.25},
           "R4H": {"R":4,"S":17,"L":8,"H":2,"top":2,"wL":16.0,"Bmax":0.45,"Wmax":7.5,"N":2,"Gmax":0.25,"P":[23,27]} },
    "9": { "R3":  {"R":3,"S":15,"L":5,"H":1,"top":2,"wL":11.5,"Bmax":0.55,"Wmax":6.2,"N":1,"Gmax":0.30},
           "R4":  {"R":4,"S":17,"L":7,"H":2,"top":3,"wL":14.0,"Bmax":0.50,"Wmax":7.0,"N":2,"Gmax":0.25},
           "R4H": {"R":4,"S":20,"L":13,"H":2,"top":3,"wL":23.0,"Bmax":0.45,"Wmax":9.5,"N":2,"Gmax":0.25,"P":[28,31]},
           "R5":  {"R":5,"S":25,"L":18,"H":3,"top":3,"wL":31.0,"Bmax":0.40,"Wmax":12.0,"N":3,"Gmax":0.16,"P":[32,40]} }
  }
}
```

---

# v1 (2026-11-12)

## Why

From pond 51 the everyday 8×8 R3/R4 ponds are ranked by how many pads are locked, not by how
much thinking they need. Measured on 40 ponds per bank:

- 12–25 of every 40 late R3/R4 ponds have **zero stalls**: the plain rules solve them start to
  finish, with no thinking at all ("click click click").
- Most late "R3" and "R4" ponds are R1/R2 to the solver.
- Late 8×8 R4 comes out shallower than R3.

These criteria make that impossible: a pond's label must match the thinking it really needs, and
every class has a floor.

## What is measured

Every number comes from the depth tracer, `tools/depth/trace.mjs` (with `withOptions: true`).
It runs on the pond **as dealt**: frog, flower and locked pads, no pre-pad. Weighted L comes from
`tools/depth/lweighted.mjs`.

| Symbol | Name | What it counts | Direction |
|---|---|---|---|
| **R** | Solver rank | Hardest technique the solve needs: R1 plain rules only, R2 Pairs, R3 Short check, R4 Try it, R5 Try twice | must be **at least** the label |
| **S** | Stalls | Times the plain rules run dry and a technique is needed (waves) | **minimum** |
| **L** | Pad waves | Stalls whose step + cascade put at least one pad down | **minimum** |
| **H** | Hard pad waves | Pad waves that needed T3 or harder | **minimum** |
| **wL** | Weighted L | Σ step value (T2 1, T3 1.6, T4 2.2, T5 3.0; water-only steps × 0.35) + hardest step once more, × spread (1.2 − 0.4 × biggest share) | **minimum** |
| **W** | Width | Average, over the stalls, of how many cells the stall's technique could settle | **maximum**: wider = easier |
| **N** | Needle stalls | Stalls with exactly one cell that can be settled (width 1) | **minimum** |

Why width is a ceiling: a high W means many right moves at once, which is easier, so a floor on W
would make ponds easier, not harder. Difficulty from width means *not too wide* (W ≤ ceiling) and
*some moments with only one way forward* (N ≥ minimum). The hardest classes are naturally wider,
so the ceilings rise with rank.

## Rules for every pond

1. **The label must be earned.** Solver rank R ≥ the class's rank (R4-H needs R ≥ 4, R5 needs
   R = 5). This replaces "locked share alone" for R3 and R4 from pond 51. Locked share may stay as
   an extra rule, never as the only one.
2. **No zero-stall ponds after the tutorial.** From pond 9 on, every pond has S ≥ 1. R1 ponds
   (S = 0 by definition) are only allowed on ponds 1–8.
3. **Pass every line of its cell** in the table below: S, L, H and wL at or above the minimum,
   W at or below the ceiling, N at or above the minimum.
4. **The pre-pad must not break it.** With its pre-pad down (the ladder hands one over after a
   boss, a failed pond or a step down), the pond must still pass the criteria of the class one
   step easier: R5 → R4-H → R4 → R3 → R2.
5. **Never easier going up.** In each size, every minimum is non-decreasing R1 → R2 → R3 → R4 →
   R4-H → R5. For each rank, every minimum is non-decreasing as the board grows (a 9×9 R3 is never
   shallower than an 8×8 R3). The table below already satisfies this; keep it true when tuning.

## The criteria table

Minimums for S, L, H, wL and N; a ceiling for W. "Not allowed" = no pond of that size may carry
that label (the board is too small for it, measured: no such pond exists in any bank).
**Dealt today** = where the ladder currently deals that size and class.

### 4×4

| Class | Dealt today | R ≥ | S ≥ | L ≥ | H ≥ | wL ≥ | W ≤ | N ≥ |
|---|---|---|---|---|---|---|---|---|
| R1 | pond 1 | 1 | 0 | 0 | 0 | 0 | — | 0 |
| R2 | no | 2 | 1 | 1 | 0 | 1.6 | 6 | 0 |
| R3 | no | 3 | 2 | 1 | 0 | 3.0 | 4.5 | 1 |
| R4, R5 | no | not allowed | | | | | | |

### 5×5

| Class | Dealt today | R ≥ | S ≥ | L ≥ | H ≥ | wL ≥ | W ≤ | N ≥ |
|---|---|---|---|---|---|---|---|---|
| R1 | ponds 2–4, 6 | 1 | 0 | 0 | 0 | 0 | — | 0 |
| R2 | pond 6, once the difficulty has risen | 2 | 1 | 1 | 0 | 1.9 | 9 | 0 |
| R3 | no | 3 | 3 | 1 | 0 | 3.6 | 4.8 | 1 |
| R4 | no | 4 | 4 | 1 | 0 | 4.6 | 5.5 | 1 |
| R5 | no | not allowed | | | | | | |

### 6×6

| Class | Dealt today | R ≥ | S ≥ | L ≥ | H ≥ | wL ≥ | W ≤ | N ≥ |
|---|---|---|---|---|---|---|---|---|
| R1 | ponds 5, 7–9; up to 20 for a player still on the lowest difficulty (rule 2 ends that at 9) | 1 | 0 | 0 | 0 | 0 | — | 0 |
| R2 | ponds 7–50 (normal and variety slots), specials 10 and 20 | 2 | 2 | 1 | 0 | 2.0 | 12 | 0 |
| R3 | variety ponds 21–47, specials 62 and 314 | 3 | 4 | 1 | 0 | 4.4 | 5 | 1 |
| R4 | specials 55, 75, 123, 250, 456 (from 51 only if they pass the floor) | 4 | 5 | 1 | 0 | 5.1 | 6 | 1 |
| R5 | no | 5 | 8 | 2 | 1 | 7.5 | 11 | 1 |

### 7×7

| Class | Dealt today | R ≥ | S ≥ | L ≥ | H ≥ | wL ≥ | W ≤ | N ≥ |
|---|---|---|---|---|---|---|---|---|
| R1 | ponds 12–20 for a player still on the lowest difficulty (rule 2 ends that) | 1 | 0 | 0 | 0 | 0 | — | 0 |
| R2 | ponds 12–50 | 2 | 3 | 1 | 0 | 2.6 | 14 | 0 |
| R3 | ponds 22–49; late 7×7 R3 bank (no longer dealt) | 3 | 7 | 1 | 0 | 5.5 | 6.5 | 1 |
| R4 | HARD 30/40/50; late 7×7 R4 bank (no longer dealt) | 4 | 7 | 2 | 0 | 5.8 | 7 | 1 |
| R5 | no (old HARD bank) | 5 | 10 | 2 | 1 | 9.6 | 14 | 2 |

### 8×8

| Class | Dealt today | R ≥ | S ≥ | L ≥ | H ≥ | wL ≥ | W ≤ | N ≥ |
|---|---|---|---|---|---|---|---|---|
| R1 | never | not allowed (pond 51+ floor is R3) | | | | | | |
| R2 | never | not allowed (pond 51+ floor is R3) | | | | | | |
| R3 | **pond 51+ everyday and breathers** | 3 | 8 | 1 | 0 | 5.7 | 7.5 | 1 |
| R4 | **pond 51+ everyday and breathers; Daily from 101** | 4 | 11 | 2 | 0 | 8.0 | 8 | 1 |
| R5 | no (R5 is 9×9 from 51) | 5 | 14 | 3 | 1 | 10.9 | 13.6 | 2 |

### 9×9

| Class | Dealt today | R ≥ | S ≥ | L ≥ | H ≥ | wL ≥ | W ≤ | N ≥ |
|---|---|---|---|---|---|---|---|---|
| R1, R2 | never | not allowed | | | | | | |
| R3 | no | 3 | 9 | 2 | 0 | 6.5 | 8.5 | 1 |
| R4 | no | 4 | 12 | 3 | 0 | 9.0 | 9 | 1 |
| R4-H | **pond 51+, the standard** | 4 | 12 | 5 | 1 | 13.3 | 13.2 | 2 |
| R5 | **pond 51+ R5, HARD from 60, Super Hard** | 5 | 15 | 10 | 2 | 20.0 | 15.3 | 2 |

R4-H and R5 also keep the standard in `src/lateRules.js` (pads to find and locked share). These
criteria are on top of it.

## Where the numbers come from

Measured 2026-11-12 on 40 ponds per bank, spread through each bank. The source for each column:

| Criterion | Taken from |
|---|---|
| S, L, wL | The **25th percentile** of today's solver-ranked bank for that size and rank, so about 3 in 4 good ponds pass each line on its own |
| H | The 25th percentile; for R5 at least 1 (2 on 9×9), so every R5 has a hard step that places pads |
| W ceiling | About the **90th percentile**, so it only removes ponds where almost everything opens at once |
| N | The 25th percentile of needle stalls (1 for R3/R4, 2 for R5 from 7×7 up) |

Cells with no bank to measure (for example 9×9 R3, 5×5 R4) are filled in between their neighbours
so rule 5 holds.

What today's banks show, for reference (25th / 50th percentile):

| Bank | S | L | wL | W (50th / 90th) | Ponds with ≥ 1 needle | Zero-stall ponds of 40 |
|---|---|---|---|---|---|---|
| 6×6 R3 (solver-ranked) | 4 / 6 | 1 / 2 | 4.4 / 5.5 | 2.6 / 4.5 | 90 % | 0 |
| 7×7 R3 (solver-ranked) | 7 / 9 | 1 / 2 | 5.5 / 6.4 | 4.0 / 6.4 | 78 % | 0 |
| 7×7 R4 (HARD 30–50) | 7 / 10 | 2 / 2 | 5.8 / 7.6 | 4.6 / 6.6 | 85 % | 0 |
| 8×8 R3 (old solver-ranked bank) | 8 / 11 | 1 / 3 | 5.7 / 7.8 | 4.5 / 7.4 | 75 % | 0 |
| 8×8 R4 (old solver-ranked bank) | 11 / 14 | 2 / 3 | 8.0 / 9.7 | 5.1 / 8.1 | 88 % | 0 |
| **late 8×8 R3 (dealt from 51)** | **0 / 2** | **0 / 1** | **0 / 2.3** | 2.8 / — | — | **15** |
| **late 8×8 R4 (dealt from 51)** | **0 / 2** | **0 / 1** | **0 / 2.4** | 4.0 / — | — | **12** |
| 9×9 R4-H (standard) | 12 / 17 | 5 / 10 | 13.3 / 19.3 | 8.8 / 13.2 | 98 % | 0 |
| 9×9 R5 (standard) | 15 / 21 | 10 / 15 | 20.0 / 27.0 | 11.7 / 15.3 | 93 % | 0 |

The two bold rows are what these criteria exist to stop: today's late 8×8 R3/R4 ponds fail
almost every line.

## When implementing (not now)

1. Put the table and rules in one shared file the builders and the verifier both read (as
   `src/lateRules.js` is for the late banks), so a pond is judged the same way when it is made
   and when it is checked.
2. Measure the **combined** pass rate of every current bank first. Each line passes about 75 % of
   good ponds alone, so all lines together will pass fewer; the late 8×8 R3/R4 banks will pass
   almost none. Rebuild what fails (see `TODO.md`).
3. Add the criteria to `tools/late/verify_late.mjs` (and the main bank's verify) so a failing pond
   can never ship.
4. Re-run the flow check (`tools/flow/`) afterwards: stricter everyday ponds also narrow the dips
   between 8×8 and 9×9.
5. These measure logic, not solve time: against 17 timed ponds none of S, L, wL or W tracked solve
   time. They are floors against no-thinking and mislabelled ponds, not a difficulty target.

## Machine-readable copy

```json
{
  "version": "2026-11-12",
  "measuredWith": "tools/depth/trace.mjs (withOptions) and tools/depth/lweighted.mjs v2, pond as dealt, no pre-pad",
  "rules": {
    "rankAtLeastLabel": true,
    "minStallsFromPond": 9,
    "prePadMustPassClassBelow": true,
    "nonDecreasingByRankAndSize": true
  },
  "criteria": {
    "4": { "R1": {"R":1,"S":0,"L":0,"H":0,"wL":0,"Wmax":null,"N":0},
           "R2": {"R":2,"S":1,"L":1,"H":0,"wL":1.6,"Wmax":6,"N":0},
           "R3": {"R":3,"S":2,"L":1,"H":0,"wL":3.0,"Wmax":4.5,"N":1},
           "R4": null, "R5": null },
    "5": { "R1": {"R":1,"S":0,"L":0,"H":0,"wL":0,"Wmax":null,"N":0},
           "R2": {"R":2,"S":1,"L":1,"H":0,"wL":1.9,"Wmax":9,"N":0},
           "R3": {"R":3,"S":3,"L":1,"H":0,"wL":3.6,"Wmax":4.8,"N":1},
           "R4": {"R":4,"S":4,"L":1,"H":0,"wL":4.6,"Wmax":5.5,"N":1},
           "R5": null },
    "6": { "R1": {"R":1,"S":0,"L":0,"H":0,"wL":0,"Wmax":null,"N":0},
           "R2": {"R":2,"S":2,"L":1,"H":0,"wL":2.0,"Wmax":12,"N":0},
           "R3": {"R":3,"S":4,"L":1,"H":0,"wL":4.4,"Wmax":5,"N":1},
           "R4": {"R":4,"S":5,"L":1,"H":0,"wL":5.1,"Wmax":6,"N":1},
           "R5": {"R":5,"S":8,"L":2,"H":1,"wL":7.5,"Wmax":11,"N":1} },
    "7": { "R1": {"R":1,"S":0,"L":0,"H":0,"wL":0,"Wmax":null,"N":0},
           "R2": {"R":2,"S":3,"L":1,"H":0,"wL":2.6,"Wmax":14,"N":0},
           "R3": {"R":3,"S":7,"L":1,"H":0,"wL":5.5,"Wmax":6.5,"N":1},
           "R4": {"R":4,"S":7,"L":2,"H":0,"wL":5.8,"Wmax":7,"N":1},
           "R5": {"R":5,"S":10,"L":2,"H":1,"wL":9.6,"Wmax":14,"N":2} },
    "8": { "R1": null, "R2": null,
           "R3": {"R":3,"S":8,"L":1,"H":0,"wL":5.7,"Wmax":7.5,"N":1},
           "R4": {"R":4,"S":11,"L":2,"H":0,"wL":8.0,"Wmax":8,"N":1},
           "R5": {"R":5,"S":14,"L":3,"H":1,"wL":10.9,"Wmax":13.6,"N":2} },
    "9": { "R1": null, "R2": null,
           "R3": {"R":3,"S":9,"L":2,"H":0,"wL":6.5,"Wmax":8.5,"N":1},
           "R4": {"R":4,"S":12,"L":3,"H":0,"wL":9.0,"Wmax":9,"N":1},
           "R4H": {"R":4,"S":12,"L":5,"H":1,"wL":13.3,"Wmax":13.2,"N":2},
           "R5": {"R":5,"S":15,"L":10,"H":2,"wL":20.0,"Wmax":15.3,"N":2} }
  }
}
```
