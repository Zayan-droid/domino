# Grader, trace and tracer: how each one works

*Written 2026-11-16. Three tools solve ponds. They have similar names but do different jobs.*

| Tool | File | Job | Used for |
|---|---|---|---|
| **Grader** | `tools/lib/grade.mjs` | Solves the pond by logic and gives it a rank (R1–R5) and a rating | Ranking every pond in `bank.js`; the 9×9 standard |
| **Trace** | `tools/depth/trace.mjs` | The grader's exact solve, with every step recorded | All the v3 numbers (S, L, H, top, wL, B, W, N) |
| **Tracer** | `tools/depth/tracer.mjs` | A guess-and-backtrack player that lays a route the way people do | An experiment only; it did not predict solve times |

The grader and the trace are the **same solver**: the trace imports the grader's own pieces
and only writes down what happens. The tracer is a **different player** that guesses.

---

## 1. The grader

### What it keeps

Every cell is one of three states: **PAD**, **WATER** or **UNKNOWN**. At the start, frog,
flower and locked pads are PAD; everything else is UNKNOWN.

### The four easy rules (Basics, R1)

| Rule | What it says |
|---|---|
| **Cap** | A patch holds one hop: at most 2 pads, and they must touch. Once a patch has a pad, the cells not touching it are water. Once it has 2, the rest is water. |
| **Square** | A cell that would complete a 2×2 of pads is water. |
| **Reach** | Using every cell that is not water: a cell that no frog-to-flower path can use is water; a cell that every frog-to-flower path must pass through is a pad. Exact, computed with biconnected blocks (Tarjan). |
| **Done** | Once known pads join frog to flower, that is the route. Every other cell is water. Every unlocked pad must be needed, or the route is not minimal. |

The solver runs the rules in that order. As soon as one settles something, it starts again
from Cap. When none settles anything, it is **stuck**.

### "Broken"

A board is broken if any rule finds a contradiction:
- a patch has more than 2 pads, or 2 that don't touch;
- a 2×2 of pads;
- frog and flower are cut apart;
- a pad that no route can use.

### The tricks (used only when stuck)

Each trick picks a cell, **supposes** it is a pad (then water), and looks for "broken". If the
supposition breaks the board, the cell must be the other value.

| Rank | Trick | How far it follows the supposition |
|---|---|---|
| R2 | **Pairs** | 1 easy-rule step, then just look whether the board is broken |
| R3 | **Short check** | up to 3 easy-rule steps |
| R4 | **Try it** | the easy rules all the way, until they stop |
| R5 | **Try twice** | Try it, and when that gets stuck, Try it again inside the supposition (a guess inside a guess) |

Cells are tried in reading order (top-left first), pad before water. The **first** cell that
works is settled, and the solver goes straight back to the easy rules.

### The loop

```
repeat:
  run Basics until stuck            (broken → no grade)
  if every cell is known → done
  try Pairs       → settled one cell? count it, go back to Basics
  try Short check → same
  try Try it      → same
  try Try twice   → same
  none worked     → no grade (needs more than R5)
check the answer equals the stored route (else no grade)
```

### What it outputs

- **steps[k]:** how often technique k was used. For Basics this counts patches touched; for
  the tricks, cells settled.
- **r (rank)** = the highest technique with steps > 0.
- **toFind** = route cells − locked cells.
- **rating** orders ponds inside a rank:

```
rating = 1000 × (2^(r−1) − 1)
       + min( 600 × 2^(r−1),  (9×top + 3×toFind + 4×n + 2×lower) × mult )

top   = steps of the top technique
lower = steps of every easier technique
mult  = 1 for R1/R2, then 2, 4, 8 for R3, R4, R5
```

The rating stays inside its rank's band (the cap is 60 % of the gap to the next rank).

### The pre-pad

Run Basics and Pairs until stuck. Then hand over the route's cells in the **first patch along
the route** that they could not settle. This is the help the ladder gives after a boss or a
failed pond. It is stored on each pond as `pc`.

---

## 2. The trace

The same loop as the grader, but for every stuck moment it records:

| Recorded | Meaning |
|---|---|
| `t` | the trick that unstuck it (2–5) |
| `pads` | new pads placed by that move and the easy rules after it, until stuck again |
| `water` | the same for water |
| `chained` | the move was *not* possible at the stuck moment before it, so it needed what that moment settled |
| `opts` (only with options on) | how many cells that trick could have settled here, which gives width (W) and needle moments (N) |

It also records, for each cell, what settled it: which rule, which trick, or the final "Done"
sweep.

From these come every v3 number:

| Number | From the trace |
|---|---|
| R | highest `t` |
| S | number of stuck moments |
| L | stuck moments with `pads > 0` |
| H | stuck moments with `t ≥ 3` and `pads > 0` |
| top | stuck moments with `t` = R |
| B | biggest single `pads` ÷ pads to find |
| W | average `opts` |
| N | stuck moments with `opts` = 1 |
| wL | (Σ points × (pads? 1 : 0.35) + peak) × (1.2 − 0.4 × B), where points are 1 / 1.6 / 2.2 / 3 for t = 2 / 3 / 4 / 5 |

**Slow part:** `opts` re-tries the trick on every open cell at every stuck moment, about 1
second per 9×9 pond. So the builder climbs without it and checks N once at the end.

---

## 3. The tracer (trace-and-test player)

Built after watching recorded play: people **lay a route that looks right, see where it
fails, lift pads back, and try again**. The board is free scratch paper.

### How it plays

1. Start at one end (frog or flower).
2. Lay pads one at a time, a **full hop per patch**:
   - never go back into a patch it has left;
   - a new pad may touch the route only at its tip.
3. Locked pads are walked onto for free, and the route must pass through them.
4. At each step pick the move that heads **most directly** for its aim (breadth-first
   distance):
   - aim `end` (default): the far end, collecting locked pads on the way;
   - aim `stop`: the nearest locked pad not yet reached.
5. With `look` on: refuse a pad after which the far end or a locked pad can obviously no
   longer be reached (a glance, not a proof).
6. When stuck, **lift pads back** to the last choice and take the next-best move.
7. Ties between equally direct moves are broken **at random**.

### What it outputs

- **effort** = pads laid + pads lifted before it finds the answer
- **tries**: how many times it lifted back and tried another way
- **longestWrong**: how far its longest wrong attempt got

Each pond is played **25 times from each end** with different random seeds, and averaged. The
easier end is kept, since a player can start from either.

### Result

Against Zayan's recorded times, the tracer's effort scored between −0.36 and 0.31 (Spearman
rank correlation). **It did not predict solve time.** It is kept for experiments and plays no
part in the banks or the v3 criteria.

---

## Grader vs tracer in one table

| | Grader / trace | Tracer |
|---|---|---|
| Thinks like | a logician: proves cells | a player: lays a guess, tests it |
| Guesses | never; it only settles proven cells | constantly, then backtracks |
| Order | fixed (reading order, pad first) | heads for the target, random tie-breaks |
| Unit | a cell | a hop (two pads in a patch) |
| Same result each run | yes | no (averaged over 50 runs) |
| Measures | depth of logic (rank, H, wL, …) | trial-and-error effort |
| Used in banks | yes | no |
