# Domino Path — gameplay-depth critique: what was true, what was wrong

*6 November 2026. An outside critique said Domino Path copied Meowdoku's level progression
without its gameplay depth. Each claim below was checked against the code and measured on the
generated puzzle banks, not taken on trust.*

---

## 1. Verdict in one paragraph

The critique was **mostly right about the core problem and wrong about two specifics.**
- **Right:** under the current win rule ("reach the lotus") a pond needs much less work than the
  board was built and graded for, and some ponds can be won in 1–2 pads.
- **Wrong:** we do already have ✕ elimination marks, and typical ponds are not trivially short.
  The median 7×7 still needs 7 placed pads.
- **Worse than the critique said:** the 9×9 Super Hard ponds lose the most.

---

## 2. The critique's claims, one by one

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 1 | The win rule was changed to "reach the lotus", even with patches left empty | **True** | Changed 6 Nov at our request: `bloomState` in `src/engine.js` = lotus reached + no rule broken |
| 2 | 613 of 876 boards could be completed with patches empty | **True** | Measured on the earlier 876-board bank (section 4 of the work log) |
| 3 | R1–R5 difficulty still assumes every patch is solved | **True** | `tools/lib/grade.mjs` grades the full board; the ranks don't account for the shorter path win |
| 4 | Minimum placement actions are "potentially very few" | **Partly true** | Typical ponds need 5–10 pads, but about 8% can be won with ≤2 pads and some with 1 (section 3) |
| 5 | Domino Path has "no comparable elimination mechanic" (no ✕) | **False** | A single tap on an empty tile places an ✕; a double tap places a pad (`tap()` in `src/Game.jsx`) |
| 6 | Swipe-to-cross, undo and auto-✕ are missing | **True** | No drag/swipe code anywhere, no undo, the game never marks cells itself |
| 7 | Pre-placed pads may make puzzles too easy | **Partly true** | About 8 of a pond's ~19 solution cells start as pads, and the "pre-pad" mercy adds a hop after hard ponds. They are part of why some ponds are short. |
| 8 | If several routes win, ✕ marks become cosmetic | **Mostly false for our boards** | The cheapest route is usually the only one (section 3). The point is right in principle; our boards are just more constrained than assumed. |
| 9 | Meowdoku: one cat per row/column/region, tap = ✕, double tap = cat | **True** | Matches the Meowdoku capture (`D:\Downloads_Archive\meowdoku.mp4`): "Tap empty cells to exclude them", "Double-tap to place a cat" |
| 10 | Meowdoku has swipe-to-cross; LinkedIn Queens has optional auto-✕; a Play Store review complained about free pre-placed cats | **Not verified** | No source for these in our data. They're plausible but unchecked. |

---

## 3. Measurements

**What "pads" means:** only the lilypads the player must place themselves (option B). Pads already on
the board (locked pads and clues) cost nothing. ✕ marks, empty cells and mistakes are not counted.
Each pad is a double tap, so taps are at least 2× these numbers.

### 3.1 Exact minimum pads to reach the lotus (patch rule and 2×2 rule enforced)

| Board | Boards measured | Median pads to lotus | Range (p10–p90) | Lowest | Won with ≤2 pads | Won with ≤4 pads | Full-board solve (median) | Share of the full work |
|---|---|---|---|---|---|---|---|---|
| 5×5 | 11 | 5 | 4–9 | 1 | 1 | 2 | 8 | — |
| 6×6 | 65 | 7 | 2–10 | 1 | 7 (11%) | 15 (23%) | 10 | — |
| 7×7 | 191 | 7 | 3–12 | 1 | 14 (7%) | 42 (22%) | 12 | — |
| 8×8 | 32 | 10 | 4–14 | 1 | 1 | 5 | 15 | — |
| **9×9 (Super Hard)** | **141** | **8** | **3–15** | **2** | **7 (5%)** | **36 (26%)** | **15** | **46%** |
| Sizes 5–8 together | 299 | — | — | — | — | — | — | **70%** |

- A pond under the lotus rule takes about **70%** of a full-board solve on sizes 5–8.
- On **9×9 it takes only 46%**. A bigger board leaves more room to route around patches, so the
  Super Hard ponds, scheduled as the difficulty spikes, lose the most.
- Method: an exact search on samples (299 boards across sizes 5–8, all 143 Super Hard 9×9; 3
  hit the search's step budget and are excluded).

### 3.2 How many different cheapest routes reach the lotus (7×7 sample, 60 boards)

| Rank | Boards | Exactly one cheapest route | Median cheapest routes | Distinct winning pad sets within +2 pads |
|---|---|---|---|---|
| R2 | 20 | 15 | 1 (p90: 2) | 2 |
| R4 | 40 | 25 | 1 (p90: 3) | 3 |

So the decisions a player makes on the path are mostly **real deductions, not free choices**. The
problem is how *few* there are, not that they're arbitrary.

---

## 4. The Inspect → Eliminate → Commit → Extend loop

| Step | Exists? | Strength | What we found |
|---|---|---|---|
| **Inspect:** find route options | Yes | Medium | Bright patch colours, the rule card always on screen, locked pads as clues. Nothing helps read the route. |
| **Eliminate:** cross dead ends | Yes | **Weak** | One tap = one ✕, one cell at a time, appearing after a 200 ms wait (to tell it from a double tap). The ✕ is only a note; the game never crosses out cells itself. |
| **Commit:** place a hop | Yes | **Strong** | Double tap places a pad. Illegal pads are refused (red ✕, a heart lost, a coach line); a finished patch pops with sound and combo. |
| **Extend route:** find the next move | Partly | **Weak** | Joining two separate groups of pads pulses; the frog looks up once the lotus is reached. Pads joined to the frog look the same as stranded ones. |

**The four checks:**

| Check | Finding |
|---|---|
| **Gesture economy:** cells per gesture | **1, always.** No swipe exists. ✕ = 1 tap, pad = 2 taps, a hop = 4 taps. |
| **Decision economy:** independent decisions | About **7 real placement decisions** on a 7×7 under the lotus rule, mostly forced. A full-board solve would be the grader's 11–19 deductions. |
| **Per-cell feedback while the finger moves** | **No**, because there's no drag. Each tap does get its own feedback: the ✕ draws on, the pad pops, a ripple and a sound. |
| **Progressive solving:** each action informs the next | **Logically yes, visibly barely.** Each pad narrows the options, but the UI doesn't show it: no auto-✕, no lit route, ✕ marks affect nothing. |

---

## 5. Where the critique's recommendation fell short

It recommended **Direction A** (keep "reach the lotus wins", write a route-based grader, regenerate
the boards). It understated how cheap **Direction B** is for us:

- Every bank board still carries its **proven locked pads**, and `tools/build_banks.mjs --verify`
  still proves them. Requiring "lotus reached **and every locked pad joined**" brings back "every
  patch holds its hop" exactly.
- That makes the R1–R5 ranks accurate again, gives ✕ marks real work, and gives the 9×9 Super
  Hard ponds their full 15-pad spike back.

**B's real cost:** the old frustration can come back. A player can link the frog to the lotus and
not have won, because patches are still empty. B only works if the goal is "fill the pond" from the
first second:
- a Meowdoku-style counter ("patches 4/9", like "cats 2/6");
- the lotus stays a bud and blooms only when the last patch is filled, so it's the reward, not the
  target;
- rule text stating the goal up front;
- no glows or nags on empty patches (already rejected).

**A** avoids that frustration entirely, at the cost of a new grader and another long bank build.

---

## 6. Recommended next steps

1. **Pick the win rule.** B (cheap, ranks accurate again) with the counter and the blooming
   lotus, or A (rebuild).
2. **Strengthen Eliminate:** swipe-to-cross and swipe-to-clear, each cell reacting as the finger
   passes; optional auto-✕ of a patch's other cells once it has its hop.
3. **Strengthen Extend:** pads joined to the frog look visibly different from stranded ones. This
   is state on the board, not a hint, but check it against the earlier dislike of glowing hints.
4. **Add undo.**
5. **Under A only:** re-grade ponds against the lotus rule and drop boards that can be won with
   very few pads.

*Measurement scripts are in this session's scratchpad (`minpads.mjs`, `exactmin.mjs`,
`exactmin9.mjs`, `routes.mjs`); nothing in the game was changed during this investigation.*
