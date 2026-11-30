# Pond difficulty v4: implementation spec

*Written 2026-11-16. Replaces `PARAMETERS.md` and `DIFFICULTY_CRITERIA.md` (v3).*

*This spec was written from the docs (`PARAMETERS.md`, `GAME_GUIDE.md`,
`GRADER_TRACER_LOGIC.md`, the study deck), not from the code. File and function names are
taken from those docs. Where the code differs, keep the behaviour described here.*

---

## 1. Goal

A pond should need real thinking per move, not only length. The solver measures how much
thinking a pond needs. A play test then checks that the measure matches what players feel.

The solver has three jobs and no others:

1. Prove the pond has exactly one route.
2. Give the pond a rank.
3. Reject ponds that are too mechanical (density gate).

## 2. What changes from v3

| Area | v3 | v4 |
|---|---|---|
| Gates | R, H, top, wL, B, N, G, P | **R, P, D** |
| Thinking number | weighted L with peak and spread | **D = L ÷ P** as the gate, **Score** for ordering |
| Ranks | R1, R2, R3, R4, R4-H, R5 | **4 ranks** plus an **H tier** on any rank |
| Meaning of rank from pond 51 | band of locked share (G) | hardest trick, same as ponds 1–50 |
| Solver and locked pads | may or may not be on the route | **must be on the route** |
| Options pass (`opts`, W, N) | needed for the N gate | not needed for any gate |
| Wrong but legal pad | free | free by default, costs a heart in **strict mode** (switch) |
| Proof the numbers are right | none | play test with four checks |

Removed as gates: H, top, wL, B, N, G. They can still be printed by the trace for study.

---

## 3. The solver

### 3.1 Unchanged

- Cell states: PAD, WATER, UNKNOWN. Frog, flower and locked pads start as PAD.
- The four easy rules, in order: Cap, Square, Reach, Done. When one settles something,
  start again from Cap. When none does, the solver is stuck.
- The four tricks, tried easiest first: Pairs (1 step), Short check (up to 3 steps),
  Try it (to the end), Try twice (nested).
- Cells are tried in reading order, pad before water. The first cell that works is settled,
  then back to the easy rules.
- The final answer must equal the stored route, or the pond gets no grade.

### 3.2 Change: locked pads must be on the route

**Problem.** The game tells the player that the route passes through every locked pad. The
solver did not use that fact, so the player could deduce things the solver could not. The
solver then counted thinking moves the player does not need.

**Fix.** Treat a locked pad like any other pad in the "broken" test.

| Where | Today | v4 |
|---|---|---|
| Reach, broken test | an **unlocked** PAD that is not usable → broken | **any** PAD that is not usable → broken |
| Done | known pads join frog to flower → the rest is water | same, and if any locked pad is not part of that joined route → broken |

"Usable" keeps its meaning: the cell lies in a block on the frog-to-flower walk of the
block tree.

**Safety.** Locked pads are always route cells, so no valid pond can become broken by this
change. Test: every pond in the current banks must still solve to its stored route.

**Expected effect.** Some ponds drop a rank or lose thinking moves. That is correct.

### 3.3 The trace

For each stuck moment the trace records:

| Field | Meaning |
|---|---|
| `t` | the trick that unstuck it: 2 Pairs, 3 Short check, 4 Try it, 5 Try twice |
| `pads` | pads placed by that move and the easy rules after it, until stuck again |

Nothing else is needed for v4. The options pass (`opts`) is no longer run in the builder.
It was the slow part (about 1 second per 9×9 pond).

---

## 4. Parameters

A **thinking move** is a stuck moment with `pads > 0`.

| Symbol | Name | Formula | Use |
|---|---|---|---|
| **P** | Pads to find | route cells − locked cells (frog, flower and pins count as locked) | Gate |
| **L** | Thinking moves | number of stuck moments with `pads > 0` | Feeds D |
| **D** | Density | L ÷ P | Gate |
| **R** | Rank | from the hardest `t` over all stuck moments (table in section 5) | Gate |
| **Score** | Thinking score | sum of points over thinking moves | Ordering |

**Score points:** Pairs 1, Short check 2, Try it 3, Try twice 4. Stuck moments that only
find water score nothing.

**Example.** P = 10. Thinking moves: Pairs, Short check, Pairs.
L = 3, D = 30 %, Score = 1 + 2 + 1 = 4.

**Edge case.** A pond whose stuck moments all find only water has L = 0 and D = 0. It gets
a rank above 1 but fails the D gate. It is rejected.

---

## 5. Ranks

| Rank | Name | Hardest trick | What the player does |
|---|---|---|---|
| 1 | See it | none (Basics only) | Applies the rules directly |
| 2 | Think ahead | Pairs or Short check | One what-if, held in the head |
| 3 | Work it out | Try it | One what-if followed to the end |
| 4 | Boss | Try twice | A what-if inside a what-if |

```
rank(trace):
  tmax = highest t over all stuck moments, or 0 if never stuck
  tmax = 0        → 1
  tmax = 2 or 3   → 2
  tmax = 4        → 3
  tmax = 5        → 4
```

The rank means the same on every pond and every board size.

**H tier.** Inside one class (rank + board size), the top 30 % of ponds by Score are
tier H. Any rank from 2 up can have an H tier. This replaces R4-H.

The trace still records Pairs and Short check separately. If the play test shows a clear
difference between them, rank 2 can be split again without a rebuild.

---

## 6. Gates and thresholds

A pond is kept only if it passes all three gates for its rank and board size.

### 6.1 R gate

The pond is filed under the rank the solver gives it. Rank 1 must have no stuck moments.

### 6.2 D gate

| Rank | D at least |
|---|---|
| 1 See it | none |
| 2 Think ahead | 25 % |
| 3 Work it out | 35 % |
| 4 Boss | 40 % |

### 6.3 P gate

| Board | P at least |
|---|---|
| 4×4 | 4 |
| 5×5 | 5 |
| 6×6 | 6 |
| 7×7 | 7 |
| 8×8 | 17 |
| 9×9 | 28 (32 for Boss) |

There are no upper limits on P and no limits on G.

### 6.4 Pre-pad

The pre-pad is computed as today (Basics and Pairs until stuck, then the first open patch
along the route), using the fixed solver. It is handed over only if P minus the pre-pad
cells still meets the P gate.

### 6.5 Code

```
classify(pond, n):
  if not oneRoute(pond)            → reject
  tr = trace(pond)                 // with the locked-pad fix
  if tr is null                    → reject   // needs more than Try twice
  P = routeCells − lockedCells
  L = count(tr.moments where pads > 0)
  D = L / P
  R = rank(tr)
  if P < P_MIN[n][R]               → reject
  if R ≥ 2 and D < D_MIN[R]        → reject
  score = sum(POINTS[m.t] for m in tr.moments where m.pads > 0)
  return { n, R, P, L, D, score }
```

```
D_MIN  = { 2: 0.25, 3: 0.35, 4: 0.40 }
POINTS = { 2: 1, 3: 2, 4: 3, 5: 4 }
P_MIN  = by board size as in 6.3; 9×9 rank 4 is 32
H_SHARE = 0.30
```

Keep all constants in one file (`tools/lib/criteria.mjs`).

### 6.6 These numbers are starting points

They sit a little above the averages measured on today's banks, before the locked-pad fix.
After the fix, densities will fall somewhat. Run the yield pilot in section 10 before the
full build, and tune only if a class cannot be filled.

---

## 7. Classes and the ladder

A class is **rank + tier + board size**.

To keep `src/ladder.js` changes small, map the six old ladder slots to six new ones:

| Old slot | New slot | Board from pond 51 |
|---|---|---|
| R1 | See it | 8×8 |
| R2 | Think ahead | 8×8 |
| R3 | Think ahead, tier H | 8×8 |
| R4 | Work it out | 8×8 |
| R4-H | Work it out, tier H | 9×9 |
| R5 | Boss | 9×9 |

- The strategy number, the weights from pond 51, the difficulty adjuster, no-cliffs, the
  first-pond-of-day rule and the board size cycle all stay as they are. Only the slot names
  and the banks behind them change.
- HARD ponds: Work it out on 7×7 before pond 51, Boss on 9×9 after. Super Hard: Boss on
  9×9, tier H, in fixed order.
- Remove the locked-share rank (`rankOfShare`) from `src/lateRules.js`. The floor check
  from pond 51 keeps only its minimum-P part.

---

## 8. The builder

Per candidate pond:

1. Generate patches and route (unchanged).
2. Choose locks until the one-route proof passes (unchanged).
3. Run `classify` (section 6.5).
4. If kept, file it in its class.

Per class, after the bank is full:

5. Sort by Score, lowest first. Ties: lower P first.
6. Mark the top 30 % by Score as tier H.

Store on each bank entry, next to the existing fields: rank, L, score and tier. P and D can
be computed from the route and locks, so they need not be stored.

The old rating (`x`) and the old climb score are no longer used for ordering.

---

## 9. Game changes

### 9.1 Strict mode (switch)

A tester switch, off by default.

| When strict mode is on | Behaviour |
|---|---|
| Tap a pad on a cell that is not on the stored route | Refused, costs one heart, the cell gets an ✕ |
| Tap a pad that breaks a rule | As today: refused, costs one heart |
| ✕ marks | Free, including wrong ones |
| Ponds 1–8 | Still cannot be lost |
| Second Chance, Extra Life | Work as today |
| Double-tap window | As today, so a double tap for ✕ is never charged |
| Stars | 3 stars still means no hint and no wrong taps |

### 9.2 Play log (tester build)

For every pond played, record:

```
{
  pond: <bank id>, n, rank, tier, P, L, score,
  mode: "free" | "strict",
  player: <tester name>,
  start: <ms>, end: <ms>, result: "win" | "fail",
  taps: [ { t: <ms since start>, cell, kind } ],
  rating: "easy" | "good" | "hard"
}
```

`kind` is one of: `pad`, `lift`, `x`, `clearx`, `refused`, `heart`, `hint`, `powerup`.

- After each pond, show one question with three buttons: Too easy, Good, Too hard.
- Add an Export button on the tester screen that saves all logs as one JSON file. The game
  is offline, so this is how the data leaves the device.

---

## 10. Rollout order

1. **Solver fix** (3.2). Test: every bank pond still solves to its stored route.
2. **Trace and classify** (3.3, 6.5). Print rank, P, L, D and Score for every pond in
   today's banks. This shows how many current ponds pass.
3. **Yield pilot.** Generate a few thousand candidates per board size and count how many
   land in each class. If a class yields too few to fill its bank in reasonable time,
   lower its D gate by 5 points and note it.
4. **Build the play-test set** (section 11).
5. **Strict mode and play log** (section 9).
6. **Run the play test.** Tune thresholds from the results.
7. **Full bank build and ladder mapping** (sections 7 and 8).

Saves survive bank rebuilds as today: only ponds not yet cleared are re-dealt.

---

## 11. The play test

### 11.1 Set

- 7×7 only, so board size does not interfere.
- 5 ponds of rank 1, 10 of rank 2 (5 where the hardest trick is Pairs, 5 Short check),
  5 of rank 3, 5 of rank 4. Total 25.
- Inside each rank, pick ponds spread from low D to high D.
- Shuffle the order for each player. 3 to 5 players, not all from the team.
- First pass in free mode. Second pass in strict mode only if the lifts warning shows.

### 11.2 Numbers per play

| Number | Formula |
|---|---|
| Time per pad | (end − start) ÷ P |
| Pause | gap between one tap and the next |
| Long pauses | count of pauses longer than 3 × that player's median pause |
| Lifts | count of `lift` taps |

### 11.3 Checks

| Check | Compare | Passes if |
|---|---|---|
| 1. Rank order | Median time per pad of each rank | Each rank is at least 20 % above the rank below |
| 2. Density | Inside one rank: pond's D against pond's median time per pad | Rank correlation ≥ 0.5 |
| 3. Thinking moves | All 25 ponds: pond's L against pond's average long pauses | Rank correlation ≥ 0.5 |
| 4. Fun zone | Ratings on rank 2 and rank 3 ponds | At least 60 % are "good" |

**Rank correlation (Spearman).** Order the ponds by the first number and give positions
1..n. Do the same by the second number. For each pond take the difference of its two
positions, squared. Result = 1 − (6 × sum) ÷ (n × (n² − 1)). Ties share the average
position.

Run check 2 on rank 2, which has 10 ponds. On ranks with 5 ponds, treat the result as a
lead only.

### 11.4 What the results decide

| Result | Action |
|---|---|
| Checks 1–3 pass | Lock rank and D. Go to the full build. |
| Check 1 fails between two ranks | Those two ranks do not differ for players. Merge them or revisit the trick. |
| Check 2 fails | D does not measure thinking. Do not gate on it yet. |
| Check 3 fails | The solver's thinking moves are not the player's. Revisit the solver before any lock. |
| Many lifts, few long pauses on ranks 3–4 | Players test on the board. Rerun in strict mode. |
| Pairs ponds and Short check ponds differ clearly in time per pad | Split rank 2 into two ranks. |
| Checks pass | Replace the 1, 2, 3, 4 points with the measured median pause per trick. |

---

## 12. Acceptance tests

- Every pond in the current banks solves to its stored route with the fixed solver.
- `classify` gives the same result on every run for the same pond.
- No bank entry fails its own class gates when re-checked.
- Rank 1 entries have no stuck moments.
- With the pre-pad down, every entry that offers one still meets the P gate.
- Tier H holds 30 % of each class (rounded).
- Strict mode off: play is identical to today.
- Strict mode on: a pad off the route costs exactly one heart and leaves an ✕; an ✕ never
  costs a heart.
- A play log exports and contains every tap with a time.

## 13. Open items

- Thresholds are provisional until the play test.
- Whether strict mode becomes the default is decided by the play test.
- The yield of 8×8 Think ahead ponds at D ≥ 25 % is unknown. Today's late 8×8 ponds sit at
  11–13 %, because they were chosen by locked share and not by logic. Check this first in
  the yield pilot.
