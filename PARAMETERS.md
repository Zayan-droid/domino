# Pond parameters, simply explained

> **Superseded 2026-11-16 by `DIFFICULTY_V4.md`** (ranks See it / Think ahead / Work it out / Boss,
> gates R, P, D). Kept for the v3 history; `tools/lib/criteria_v3.mjs` still measures these.

*Written 2026-11-16. The full rules are in `DIFFICULTY_CRITERIA.md` (v3) and the code in
`tools/lib/criteria.mjs`.*

## How the robot solves a pond

Every number below comes from a robot that solves the pond like a careful player.

1. It uses the **easy rules** (Basics) over and over:
   - **Cap:** a patch holds one hop only.
   - **Square:** no 2×2 of pads.
   - **Reach:** frog and flower must stay connected.
   - **Done:** once the path is complete, the rest is water.
2. When the easy rules can't fill in anything more, it is **stuck**.
3. When stuck, it uses the easiest **trick** that works. A trick is: suppose a cell is a pad (or water) and see whether the pond breaks. If it breaks, the cell must be the other one.

| Trick | How far it follows the supposition | Rank it gives |
|---|---|---|
| Basics only | no tricks needed | R1 |
| Pairs | 1 easy-rule step | R2 |
| Short check | up to 3 steps | R3 |
| Try it | all the way | R4 |
| Try twice | a guess inside a guess | R5 |

4. One trick settles one cell, then it goes back to the easy rules.

**"The pond breaks"** means: a patch gets too many pads, a 2×2 appears, frog and flower are
cut apart, or a pad can never be used.

**A hard move** is a stuck moment that needed Short check or deeper.

## The parameters

| | Name | In plain words | More is |
|---|---|---|---|
| **R** | Rank | The hardest trick needed, even once | harder |
| **S** | Stuck moments | How many times the easy rules ran out | harder |
| **L** | Pad moments | Stuck moments that ended with a pad placed (not just water) | harder |
| **H** | Hard pad moments | Pad moments that needed Short check or deeper | harder |
| **top** | Top-trick count | How many times the pond's own hardest trick was needed | harder |
| **wL** | Weighted L | One thinking score for the whole pond (formula below) | harder |
| **B** | Biggest breakthrough | Share of the pads to find placed by the single biggest moment and what falls in after it | **easier** (one "aha" solves it) |
| **W** | Width | Average number of cells you could solve next when stuck | **easier** (many ways forward) |
| **N** | Needle moments | Stuck moments with exactly one way forward | harder |
| **G** | Giveaway | Share of the answer path already locked at the start | **easier** |
| **P** | Pads to find | Pads you must place yourself | longer (not deeper) |

## Weighted L

```
weighted L = ( sum of moment points + peak ) × ( 1.2 − 0.4 × B )
```

- **Moment points:** Pairs 1 · Short check 1.6 · Try it 2.2 · Try twice 3.
  A moment that only finds water counts × 0.35.
- **Peak:** the hardest trick's points, added once more. It is the moment you remember.
- **Spread** (1.2 − 0.4 × B): ×1.2 when the thinking is spread out, down to ×0.8 when one
  moment does everything.

**Example:** 3 moments that place pads, Pairs + Try it + Short check, with B = 50 %.

(1 + 2.2 + 1.6 + 2.2) × 1.0 = **7.0**

## The six classes

**R1, R2, R3, R4, R4-H, R5.** R4-H uses the same trick as R4 (Try it), but needs more of it,
on a longer pond with less given away.

| Ponds | Boards | Classes |
|---|---|---|
| 1–50 | 4×4 to 7×7 | R1, R2, R3, R4 |
| 51+ | 8×8 and 9×9 | R3, R4, R4-H, R5 |

## The v3 rules

A pond must pass every **gate** line of its class: **R, H, top, wL, B, N, G, P**.

S, L and W are measured but never reject a pond: weighted L already counts them, and N
covers width. G only applies from pond 51.

| Class | R ≥ | H ≥ | top ≥ | wL ≥ | B ≤ | N ≥ | G ≤ | P |
|---|---|---|---|---|---|---|---|---|
| 6×6 R3 | 3 | 1 | 1 | 6.2 | 55 % | 1 | — | ≥ 6 |
| 6×6 R4 | 4 | 1 | 2 | 7.0 | 50 % | 1 | — | ≥ 6 |
| 7×7 R3 | 3 | 1 | 1 | 7.0 | 55 % | 1 | — | ≥ 7 |
| 7×7 R4 | 4 | 1 | 2 | 8.6 | 50 % | 2 | — | ≥ 7 |
| 8×8 R3 | 3 | 1 | 2 | 9.5 | 55 % | 1 | 30 % | ≥ 17 |
| 8×8 R4 | 4 | 1 | 2 | 10.8 | 50 % | 2 | 25 % | ≥ 17 |
| 8×8 R4-H | 4 | 2 | 2 | 16.0 | 45 % | 2 | 25 % | 23–27 |
| 9×9 R4-H | 4 | 2 | 3 | 23.0 | 45 % | 2 | 25 % | 28–31 |
| 9×9 R5 | 5 | 3 | 3 | 31.0 | 40 % | 3 | 16 % | 32–40 |

**Where the numbers come from:**

- Most minimums sit where a pond beats about **70 %** of today's ponds of that class on that
  line.
- `top` was set by Zayan.
- G and P for R4-H and R5 come from the 9×9 standard.
- G ≤ 30 % for R3 comes from the Puzzle Factor PDF.

## Ordering inside a class

These change only which pond comes first, never the class.

- **Ponds 1–50:** by rating, lowest first.
  - rating = rank base + (9 × top + 3 × pads to find + 4 × board size + 2 × easier moments),
    doubled for each rank above R2.
  - The top 30 % of R4/R5 are tier H.
- **Ponds 51+ today:** most-locked first.
- **v3 builder:** lowest weighted L first.

## What none of this does

None of these numbers has predicted real solve times yet. They measure how much logic a pond
needs, not how long it takes a person. Playtests decide whether "harder" feels harder.
