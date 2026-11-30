# The 5 techniques (R1–R5)

The grader solves a pond simplest-first. A pond's rank is the hardest technique it needed.
Full detail: `GRADER_TRACER_LOGIC.md`.

Each cell is **pad**, **water** or **unknown**. Frog, flower and locked pads start as pads.

## R1 — Basics

Four easy rules, run in order until none settles anything:

- **Cap**: a patch holds one hop (at most 2 pads, touching). After one pad, the cells not
  touching it are water. After two, the rest of the patch is water.
- **Square**: a cell that would complete a 2×2 of pads is water.
- **Reach**: a cell no frog-to-flower path can use is water. A cell every path must cross is a pad.
- **Done**: once pads join frog to flower, every other cell is water.

## R2–R5: the tricks (only when Basics is stuck)

Suppose a cell is a pad (then water) and follow it. If the board **breaks** (a patch with 3 pads
or 2 that don't touch, a 2×2, frog cut off from flower, a pad no route can use), the cell must
be the other value. Settle that one cell, then go back to Basics.

| Rank | Technique | How far you follow the guess |
|---|---|---|
| R2 | **Pairs** | 1 Basics step, then check for a break |
| R3 | **Short check** | up to 3 Basics steps |
| R4 | **Try it** | Basics all the way, until stuck |
| R5 | **Try twice** | Try it, and when stuck, Try it again inside the guess (a guess inside a guess) |

R4-H is an R4 pond that also meets the harder tier-H bar (see `DIFFICULTY_CRITERIA.md`).
