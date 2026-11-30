# Review of the v4 difficulty spec

*Written 2026-11-16. Reviews "Pond difficulty v4: implementation spec" (Downloads, "Puzzle Design
Difficulty Balance (1).md") against `PARAMETERS.md`, `DIFFICULTY_CRITERIA.md` (v1 and v3),
`src/lateRules.js`, `src/ladder.js` and `tools/lib/grade.mjs`. Nothing has been changed yet.*

The question asked: is v4 missing something critical? Not something redefined or done another
way, but a factor that was worth keeping and is now left out entirely.

## Short answer

Cutting the gates to R, P and D is reasonable. Dropping S, L and W as gates is safe, because v3
had already made them report-only. D also covers part of what B did: one big breakthrough means
few thinking moves, so D stays low.

But a few things that protected real properties are gone with nothing to replace them. Five are
critical and six are smaller.

---

## The 5 big problems

### 1. More locks make a pond look harder

- **What's wrong:** D is thinking moves divided by pads to find. Each lock leaves fewer pads to
  find, so D goes up and the pond scores as harder. But more locks make it easier for the player.
- **Why it matters:** The builder chooses locks until the one-route proof holds, and the old
  builder made easier versions by adding locks. Under v4 the builder is pushed toward giving more
  away. v3 capped locks at 16% for R5 and 25% for R4-H, and the 9×9 standard
  (`src/lateRules.js`, `STANDARD`) uses those caps. v4 removes the cap, so only the P minimum
  stops a heavily locked pond. A Boss pond could be 35% locked and still pass.
- **Fix:** Bring back the limit on locks:

  | Class | Locks at most (share of the route) |
  |---|---|
  | Think ahead | 30% |
  | Work it out | 25% |
  | Work it out, tier H (9×9) | 25% |
  | Boss (9×9) | 16% |

### 2. A pond can be ranked Boss by a move that does nothing

- **What's wrong:** Rank comes from the hardest trick used, even when that trick only finds water
  and nothing follows. The player never feels that move.
- **Why it matters:** v3 had two lines against this: "the hard move must put a pad down"
  (H ≥ 1) and "the top trick is needed more than once" (`top`). v4 drops both and adds nothing.
- **Fix:** Rank counts only moves that place at least one pad. Boss ponds need their Try twice to
  place pads at least twice, so one lucky moment can't make a Boss.

### 3. Easy ponds can come back after pond 51

- **What's wrong:** `src/lateRules.js` says "From pond 51 nothing below R3 is dealt", and v1 banned
  8×8 R1 and R2 outright. In v4 the old R3 slot becomes Think ahead tier H, and Think ahead also
  holds ponds that need only Pairs.
- **Why it matters:** Tier H is "top 30% by Score in this class", which is relative, so it doesn't
  guarantee a Short check. The v1 rule "no zero-stall ponds after pond 9" is also gone, and rank 1
  now has no limits at all.
- **Fix:**
  - From pond 9, no rank 1 ponds: every pond needs at least one thinking move.
  - From pond 51, every pond needs at least a Short check.

### 4. Nobody checks what the player will actually see

- **What's wrong:** `CLAUDE.md` says that before shipping regenerated banks you must compare old
  and new on what the player sees. Neither section 10 (rollout) nor section 12 (acceptance tests)
  mentions it. Rerunning the flow check and the ladder simulation is also missing.
- **Why it matters:** v4 removes the upper limits on P that the flow check's "no cliffs" fix and
  the 23–27 band relied on, so ponds could suddenly get very long.
- **Fix:** Add one step before shipping:
  1. Copy the old banks to `legacy/`.
  2. Make a table, old vs new: pads to find, locked share, patch sizes, two-cell patches, route
     length.
  3. Rerun the flow check (`tools/flow/`) and the ladder simulation (`tools/sim_ladder.mjs`).
  4. Put back the 9×9 upper limits: 28–31 pads for Work it out tier H, 32–40 for Boss.

### 5. Check 3 of the play test can pass by accident

- **What's wrong:** Check 3 compares L with average long pauses across all 25 ponds. Long ponds
  have more thinking moves. Long ponds also have more long pauses. So the two numbers match even
  if thinking moves mean nothing.
- **Why it matters:** Separating thinking from length is the whole point of v4.
- **Fix:** Compare thinking per pad (D) with long pauses per pad. Dividing by pads takes length
  out of both sides. Or compare L with long pauses only among ponds with similar P.

---

## The 6 smaller ones

### 6. Free hops are ignored

- **What's wrong:** A two-cell patch on the route is a free hop. The game only allows 2 per pond,
  and 9 on the big 9×9 ponds (`MAX_FORCED` and `STANDARD_MAX_FORCED`, used at `src/ladder.js:415`).
  v4 doesn't mention them, so the builder doesn't know about the limit.
- **Why it matters:** The builder makes ponds the game then skips. If every pond in a pool is over
  the limit, `pool()` uses the unfiltered list and deals them anyway. Free hops also count in P
  even though the player gets them free, which skews D.
- **Fix:** The builder rejects any pond over the limit, using the same numbers as the game.

### 7. A pond with its pre-pad down can become too easy

- **What's wrong:** After a lost pond, a boss or a step down, the game hands over a few pads to
  help. v4 only checks the count of pads left. The pond might then need no thinking at all.
- **Fix:** Bring back v1 rule 4. With the pre-pad down, the pond must still pass the rank one
  step easier: a Boss must still pass as Work it out, and a Work it out must still pass as
  Think ahead.

### 8. A turned board can score differently

- **What's wrong:** The game shows each pond turned or flipped 8 ways. The solver reads the board
  top-left to bottom-right, so a turned board can give a different L, and occasionally a
  different rank.
- **Why it matters:** The D minimums are tight enough that a pond can pass one way and fail
  another. The acceptance test only checks that the same pond gives the same result each run.
- **Fix:** Check all 8 ways. Keep the pond only if every way passes.

### 9. The play test throws away useful data

- **What's wrong:** Width (W, how many ways forward), needle moments (N, only one way forward) and
  the one-big-moment measure (B) are no longer measured, because the options pass no longer runs.
- **Why it matters:** These were never proven, so dropping them as gates is fine. But the play
  test is the one chance to find out whether they matter.
- **Fix:** Measure them only for the 25 play-test ponds, which takes seconds. If one of them
  predicts pauses better than D, add it back.

### 10. The new "H" mark clashes with the old one

- **What's wrong:** The game already reads the `h` field as "R4-H". The 8×8 R4 Daily lists exclude
  it (`src/ladder.js:1012`, `1017`), and `pool()` filters tiers by it. Putting H on every class
  will quietly change the Daily and those pools.
- **Also:** On 9×9 Work it out, only the top 30% (tier H) is dealt to normal ponds. The rest is
  used only by HARD ponds, so most of that bank is wasted.
- **Fix:** Store the new tier in a new field and update the game code on purpose. Build only as
  many 9×9 Work it out ponds as the game uses, or use the non-H ones for HARD.

### 11. Some pond types have no new name

- **What's wrong:** Section 7 maps normal, HARD and Super Hard ponds. It leaves out Daily, specials,
  variety ponds and golden fish, which also choose classes by the old names.
- **Fix:** Give each one a row in the same mapping table. For example, the Daily up to pond 100
  becomes Think ahead tier H on 8×8, and later Work it out on 8×8.

---

## All fixes in one list

| # | Add to v4 |
|---|---|
| 1 | Lock limit per class: 30 / 25 / 25 / 16% |
| 2 | Rank from pad-placing moves only; Boss needs Try twice to place pads twice |
| 3 | No rank 1 from pond 9; at least a Short check from pond 51 |
| 4 | Old-vs-new player-visible diff, flow check and ladder sim before shipping; 9×9 P upper limits back |
| 5 | Play-test check 3 uses D vs long pauses per pad |
| 6 | Builder enforces the two-cell patch limit (2, or 9 on the 9×9 standard) |
| 7 | With the pre-pad down, the pond passes the rank one step easier |
| 8 | Classify all 8 orientations; all must pass |
| 9 | Measure W, N and B on the 25 play-test ponds |
| 10 | New field for the new tier; update the ladder code that reads `h` |
| 11 | Map Daily, specials, variety ponds and golden fish |
