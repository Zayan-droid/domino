# Domino Path: Rebuilding the Puzzle Banks for the Current Rules

**Date:** 2026-11-06
**Status:** Decision made, not started
**Decision:** Rebuild the banks so every pond has exactly one route, keeping the full Meowdoku difficulty system (R1–R5) unchanged.

---

## Summary

Domino Path's win rule changed on 2026-11-04. Reaching the flower by any legal route now wins, and reed patches the route skips may stay empty. The gameplay is right and stays as it is.

The puzzle banks were built for the older rule, which said *every patch must hold a hop*. As a result, ponds can now be won by shortcuts their builder never knew about, and the difficulty labels (R1–R5, HARD, Super Hard) no longer match how the ponds actually play.

We will rebuild the banks under the current rule. Each pond gets **exactly one winning route**. That keeps Meowdoku's technique-based difficulty system meaningful without changing how the game plays.

**Estimate:** 2–3 days of work, plus one full bank build. The last build took about a day and a half.

---

## 1. Where things stand

**Gameplay (correct, unchanged)**

Players lay lilypads under three rules:

1. **One hop per patch:** a reed patch holds at most two touching pads.
2. **One unbroken route:** the pads join the frog to the flower.
3. **Never a 2×2:** no four pads in a square.

Reaching the flower by a legal route wins. Patches the route doesn't use can stay empty.

**Progression (correct, unchanged)**

Progression is a port of Meowdoku's level system. Each pond number picks a board size and a difficulty rank (R1–R5), then draws the next board from a pre-built bank for that size and rank. There are 2,443 ponds across the everyday, special, Super Hard and variety banks.

**Bank building (out of date)**

The tool that builds the banks still assumes the old rule in every step:

| Step | What it assumes today |
|---|---|
| Uniqueness check | A pond is kept only if there is exactly one way to put a hop in **every** patch |
| Locked pads (clues) | Chosen so that joining them all means every patch is filled. The game no longer checks this. |
| Difficulty grader (R1–R5) | Every technique starts from "this patch must get its hop somewhere" |
| Ratings, HARD tier, bank order, pre-pad hint | All derived from that grader |

---

## 2. The problem

The banks rate one puzzle, every patch filled, while players solve a different one: reach the flower.

**Worked example: the first Super Hard pond (9×9).** Under the current rule it has three winning routes:

| Route | Pads placed | Notes |
|---|---|---|
| Intended answer | 9 | The only one that fills every patch |
| Shortcut A | 7 | Leaves two patches with one pad each |
| Shortcut B | 7 | Skips one patch entirely |

Both shortcuts avoid the part of the board that needs real deduction. A "Super Hard" pond can be won in 7 pads with little thought.

**This follows from how the banks were made, so it isn't a one-off.** Any pond whose intended answer has a side branch can be won more cheaply by leaving the branch out. Branches are the usual case. *We have proven this on the example pond and reasoned it for the rest. The exact number of affected ponds has not been measured.*

**Effects on players**

- **Difficulty labels are unreliable.** R1–R5, HARD and Super Hard measure deductions a player is not required to make.
- **Bank order is noise.** Banks are sorted to get harder as they are played, but that sort uses the old rating.
- **Some hints point at pads the player's route doesn't need.** This affects the pre-pad and the Reveal-a-Hop power-up.
- **Short wins get no grade.** The tap grade expects the full intended pad count, so a shortcut win is not graded at all.

---

## 3. Options considered

### Option 1: one route per pond (chosen)

Every pond is built so that **every winning board contains the same route**. There is no second route and no shortcut.

- **Gameplay is unchanged.** Players still place pads freely under the three rules, extra pads are allowed, and empty patches are fine.
- **Meowdoku's system is kept exactly.** R1–R5 rank a pond by the hardest technique needed to find its answer. That only works when there is one answer, which is how Meowdoku's own puzzles are built.
- The ladder, banks, ratings, HARD, Super Hard, variety and pre-pad all keep their meaning.

### Option 2: several routes allowed, ranked by search effort (rejected)

Ponds keep several routes. Difficulty is measured as how hard it is to *find* one: route length, number of routes, and dead ends met by a simulated player. That score is then cut into five bands labelled R1–R5.

- It keeps Meowdoku's structure but not its meaning.
- The bands would need manual tuning by playing, and nothing would prove an "R5" is hard.
- Shortcut wins remain part of the game.

**Why Option 1:** it is the only option that keeps the Meowdoku difficulty system exact. It also removes the shortcut problem at the source, and players see no change in how the game plays.

---

## 4. What changes

All changes are in the offline bank-building tools, plus two small fixes in the game.

| Part | Today | After the rebuild |
|---|---|---|
| Uniqueness check | Exactly one way to fill every patch | Exactly one route from frog to flower |
| Locked pads (clues) | Chosen to force every patch filled | Chosen to rule out every other route |
| Difficulty grader | Same five tiers (R1–R5), techniques based on "every patch needs a hop" | Same five tiers and rating scale, techniques based on "the route must get through" |
| Board generator | Places a hop in every patch | Lays one route; patches it skips stay empty |
| Tap grade (game) | Measured against the full every-patch answer | Measured against the route |
| Reveal-a-Hop power-up (game) | Fills the first unfinished patch | Fills the next patch on the route |

**Unchanged:** the three rules, the win check, the ladder and its schedule, bank sizes, Super Hard, variety ponds, the daily pond, hearts and the rest of the meta layer.

How the five tiers read under the current rule:

- **R1 Basics:** a cell is water if a pad there would make a 2×2, overfill its patch, or lead nowhere.
- **R2 Pairs:** one step of consequence.
- **R3 Short check:** suppose a pad and see the pond break within a few easy steps.
- **R4 and R5 Try it:** suppose a pad and follow the easier techniques until it breaks. This is the same lookahead method used today.

---

## 5. Plan and timeline

| Step | Work | Estimate |
|---|---|---|
| 1 | New uniqueness check: exactly one route | ~½ day |
| 2 | Locked-pad chooser that rules out other routes | ~½ day |
| 3 | Grader techniques rewritten for the route rule; same tiers and rating scale | ~½–1 day |
| 4 | Generator lays a route instead of filling every patch | ~½ day |
| 5 | Game fixes: tap grade, Reveal-a-Hop, pre-pad from the route | ~½ day |
| 6 | Full bank build, then verification: every pond proven to have one route, rank as filed, ladder mix matches Meowdoku's | one build run (last one ≈ 1½ days) + ~½ day checks |

**Total: about 2–3 days of work plus one build run.**

---

## 6. What we get

- **The game plays as it does today.** No change for players.
- **Every pond has exactly one answer under the rules players are taught.** This is proven by an automated check before release.
- **Difficulty labels mean what they say.** R1–R5, HARD and Super Hard reflect the deductions a player actually has to make, and banks really get harder as they are played.
- **No shortcut wins**, so tap grades and scores are fair.
- **Hints and the Reveal-a-Hop power-up always help the player's real route.**

---

## 7. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Proving "one route" on 9×9 boards may take longer than the old proof | Longer build | Measure on a sample first; the build already saves progress and resumes |
| Hard ponds (R5, Super Hard) may be rarer under the new rule | Some banks could come up short | Generate more boards for those sizes; the builder reports any bank under target |
| Ruling out other routes may need more locked pads, which makes ponds easier | Ponds drift down a rank | Ponds are filed by their measured rank, so the ladder still gets the right mix |
| Players mid-progress get different boards at the same pond number | Minor | Same situation as the last rebuild; check that saved progress still loads cleanly before release |
