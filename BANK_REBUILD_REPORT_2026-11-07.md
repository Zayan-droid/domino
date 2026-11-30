# Domino Path: Why the Puzzle-Bank Rebuild Took Hours, Not Days

**Date:** 2026-11-07
**Status:** Done and verified. Deployed for testing on 2026-11-07 (https://domino-path.vercel.app). Rebuilt the same day for full hops and redeployed; see section 7.
**Follows:** `BANK_REBUILD_PROPOSAL_2026-11-06.md`

---

## Summary

On 2026-11-06 we estimated **2–3 days of work plus about 1½ days of build time** to rebuild the puzzle banks for the current rules. The rebuild was finished on the morning of **2026-11-07**:

| | Estimated | Actual |
|---|---|---|
| Code changes (proof, generator, locked pads, grader, game fixes) | 2–3 days | about 15 minutes |
| Full bank build (2,815 ponds) | about 1½ days | **168 seconds** |
| Proving every pond (`--verify`) | not estimated | 14 seconds |
| Independent second check of every pond | not estimated | 3.4 seconds |
| Review, simulation and in-game play-check | about ½ day | about 1 hour |

The speed-up is real, and the checks are not weaker. We changed the question being asked, and the new question is far easier for a computer to answer. Two separate checking methods confirm the result. Both were also run on the old banks and correctly fail them.

---

## 1. Why the estimate was 2–3 days

The estimate was reasonable for what we knew then:

- **The last build took about 1½ days.** We assumed the new build would cost about the same, since it does the same job: generate boards, prove each has one answer, grade it.
- **The new proof had never been timed.** The proposal flagged this as its first risk ("Proving 'one route' on 9×9 boards may take longer than the old proof") and asked for a timed sample before the full build.
- **Engineering time** was estimated as for a developer writing and testing each part by hand.

The sample was built and timed first, as planned. It showed that the build would take minutes, not days.

---

## 2. Why the build is so much faster

### The old question was expensive

Under the old rule, *every patch had to hold a hop*. To keep a pond, the old builder had to prove two things:

1. There is exactly **one way to fill the whole pond**. Every patch on the board was considered, and each patch can be filled several ways. On a 9×9 board that is roughly 30–40 patches, so the number of combinations is enormous. The search was capped at 4 million steps per board.
2. There is **no board where every locked pad is joined to the frog but some patch is still empty**. This is a second search over every legal full board, repeated many times while the locked pads were being chosen.

Each board cost **seconds to minutes**. The old builder allowed up to 5 minutes per board before giving up, and most candidate boards failed. That is where the 1½ days went.

### The new question is cheap

Under the current rule, a pond is won by any legal route from the frog to the flower, and patches may stay empty. To keep a pond, the new builder only has to prove one thing:

> **There is no second route.**

That is a much smaller search:

- **A route is a thin path, not a full board.** A minimal route never touches itself except where it steps forward, and never comes back into a patch it has left. This rules out almost every arrangement immediately.
- **The search stops at two routes.** It never needs to list them all; finding a second route is enough to reject the board.
- **Hopeless branches are dropped early.** As soon as the flower can no longer be reached, the search abandons that branch.
- **Locked pads do most of the work.** A locked pad uses up its patch and blocks the squares around it, which removes most alternatives before the search starts.

**Example:** the first Super Hard pond in the old banks. The new proof finds all three of its routes, and shows it must be rejected, in **23 search steps**. The old full-board proof could use millions of steps on a board of that size.

### Boards are now cheap to make, so rare ones are found by volume

- **Old:** a usable board was rare, and each attempt cost seconds to minutes to prove.
- **New:** the generator draws one route on a random board, then locks route cells until the proof passes. One attempt takes a few milliseconds.

So the builder can simply try many boards. Finding the 268 hardest (R5) Super Hard ponds took about 66,000 attempts and about 12 minutes of computer time. Split across 12 processor cores, that is about one minute of waiting.

### The difficulty grader is fast too

The grader's core question is: which cells could the route use, and which must it use? A standard graph method answers it in one pass over the board. Grading a pond many times, which the difficulty walk does, therefore stays cheap.

### Where the time went (full build)

| Board source | Boards kept | Attempts | Computer time per kept board |
|---|---|---|---|
| 4×4 | 23 | 163 | 0.02 s |
| 5×5 | 95 | 6,275 | 0.11 s |
| 6×6 | 578 | 58,871 | 0.18 s |
| 7×7 | 1,254 | 60,396 | 0.33 s |
| 8×8 | 220 | 7,600 | 0.64 s |
| 9×9 Super Hard | 275 | 66,100 | 2.73 s |
| Variety: shape | 201 | 22,339 | 0.30 s |
| Variety: open water | 169 | 77,231 | 0.33 s |

That is about 26 minutes of computer time in total, and **168 seconds** of real time across 12 cores.

---

## 3. Why the code changes took minutes, not days

The 2–3 day estimate assumed a developer writing and debugging each part by hand. The work was done by an AI coding session that had all of this to start from:

- the full specification;
- the old builder as a template;
- the existing Meowdoku teardown.

It produced the following parts:

1. **The route proof.** A new file, `tools/lib/route.mjs`.
2. **Its acceptance test.** The old first Super Hard pond must fail the proof with exactly 3 routes, of 9, 7 and 7 pads. It does.
3. **A new board generator.** It lays a single route, and patches the route skips stay empty.
4. **A new locked-pad chooser.** It locks route cells, one at a time, until no other route exists.
5. **The R1–R5 grader, rebuilt for the route rule.** The five tiers, the step counting and the rating formula are unchanged.
6. **Three small game fixes:**
   - the tap grade is measured against the route;
   - Reveal-a-Hop follows the route;
   - two tutorial lines are reworded.

A second session then reviewed this work, built a timed sample, ran the full build and every check, and played the game. That took about an hour.

**The speed of the code work is not what makes the result trustworthy.** The checks in the next section are.

---

## 4. How we know the result is correct

Every pond in the new banks has been checked in four independent ways:

| Check | What it proves | Result |
|---|---|---|
| **Builder proof** (`--verify`) | Each pond has exactly one route. The route obeys all three rules. Every locked pad lies on it. It is still the only route when the helper pad ("pre-pad") is placed. It grades at the difficulty it is filed under. | **2,815 / 2,815 pass** |
| **Independent check** (`check_routes.mjs`) | A second method with no logic in common with the builder. For each route cell, it asks whether *any* legal path from frog to flower avoids that cell. | **2,815 / 2,815 pass** |
| **Same check on the old banks** | Shows the check can catch shortcuts. | **37 of 40 old ponds fail**, as expected |
| **Progression simulation** (2,000 ponds) | The ladder still reproduces Meowdoku's numbers. | Matches; see below |

**Simulation results** (2,000 ponds, simulated players):

| Measure | Ours | Meowdoku |
|---|---|---|
| Normal / variety / Super Hard / HARD / special | 1003 / 596 / 195 / 188 / 18 | 1003 / 596 / 195 / 188 / 18 |
| Medium-difficulty mix (R2 / R3 / R4), average player | 20 / 31 / 48 % | 20 / 30 / 50 % |
| Golden-fish bonus ponds | 487 | about 487 |
| Average difficulty after pond ~100 | flat | flat |
| Same board repeated within 100 ponds | 0 | 0 |

**Every bank reached its target.** None came up short, including the rare hardest banks we expected to struggle with (6×6, 7×7 and 9×9 at R5, and open water at R5).

**In-game play-check** (phone-sized screen, no errors in the browser console):

- **Ponds won:** one pond of each board size the progression deals (4×4, 5×5, 6×6, 7×7) and a shape pond. The 8×8 board appears only in the late Daily Pond, so it was not played.
- **Super Hard:** a shortcut attempt (4 pads instead of the 20 the route needs) cannot win. Its pads are refused as rule-breaking.
- **Reveal-a-Hop** delivers the next part of the route.
- **Tap grade:** exact play scores **PERFECT**, and one extra pad scores **"Top 5%"**.
- **Old saves:** a save made on the old banks still loads. Board assignments are reset, and the player's progress is kept.

---

## 5. What this means for players

- **The game plays exactly as before.** The rules and the win condition did not change.
- **Every pond has exactly one answer.** There are no shortcut wins.
- **Difficulty labels mean what they say.** R1–R5, HARD and Super Hard now measure deductions the player actually has to make.
- **Hints and the Reveal-a-Hop power-up** always point at the player's real route.
- **The progression is unchanged:** Meowdoku's ladder, difficulty adjustment and pond mix.

---

## 6. What is left

1. **Testing on the live site.** The new banks were deployed on 2026-11-07 for the team to test.
2. **Before public release, set `UNLOCK_ALL` to `false`** in `src/ladder.js`. It is still on for testing, so every pond and the Daily are open.
3. **The old system is kept, not deleted.** The old banks and builder are in `legacy/every-patch-banks/` and can be re-run for comparison.

---

## 7. Correction after the first deploy: full hops

Testing the live build found a problem the checks above were not designed to catch. In the first build, a route could use **one pad** in a patch, where the old banks always used a full pair. The checks prove that each pond is legal and has exactly one answer. They do not compare what the answer *looks like* with the old banks.

- **The figures:** 2,338 of the 2,815 ponds (83%) had a patch like this. The old banks had none.
- **Why it matters:** the game teaches that "lilypads go down in pairs". When a locked pad sat alone in its patch, it looked like half a hop. A player who finished that hop closed a 2×2 square, and the pond then felt impossible to solve. This happened on pond 11.
- **The fix:** every patch on the route now takes a full hop of two pads, the frog's and the flower's patches included, as in the old banks. The builder, `--verify` and the independent check all enforce this.
- **The rebuild:** **107 seconds**, with every bank at target. `--verify` passes 2,815 of 2,815, and so does the independent check, which now also tests for full hops. The progression simulation is unchanged: 1003 / 596 / 195 / 188 / 18, a 20 / 31 / 48 % rank mix, and 487 golden-fish ponds. Pond 11 was replayed and won with a PERFECT grade.
- **One difference from the old banks remains, by design:** routes are about a third shorter. On 7×7, for example, a route is 12.7 pads against 19.3, because the current rule lets a route skip patches.

**Process change:** before any future bank deploy, we will also compare the shape of the answers with the previous version (pads per patch, route length, locked pads), not only prove that each pond is correct.

---

## 8. Lesson for future estimates

The 1½-day build time came from the old proof, and the old proof came from the old rule. When the rule changed, the expensive part of the work disappeared. The estimate carried over the old cost because the new proof hadn't been measured yet.

Building and timing a small sample before estimating a long job caught this. We should keep doing that.
