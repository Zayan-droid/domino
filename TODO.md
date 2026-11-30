# To do

## Rebuild the late everyday banks with a minimum weighted L

*Noted 2026-11-12. Not started: Zayan said "not now".*

**Problem.** From pond 51 the everyday ponds (8×8 R3 and R4) are ranked by how many pads are locked, not by how much thinking they need. Measured with weighted L (`tools/depth/lweighted.mjs`):

| Bank | Ponds | Average weighted L | Score 0 (no thinking at all) | Score under 3 |
|---|---|---|---|---|
| `8_3` (R3) | 250 | 4.5 | 82 (33%) | 146 (58%) |
| `8_4` (R4) | 300 | 3.2 | 85 (28%) | 159 (53%) |

For comparison, ponds 21–50 (7×7 R3) average 6.4, HARD 30–50 average 8.7, and the 9×9 R4-H and R5 average 20.8 and 28.0.

So about 30% of late everyday ponds are solved by the plain rules alone, and R4 comes out shallower than R3. These ponds make up most normal late ponds.

**What to do**
1. Pick a minimum weighted L per class, rising with the class. For example, R3 ≥ 6 (at least ponds 21–50's average) and R4 ≥ 9 (above R3, at least HARD 30–50's level). Confirm the numbers with Zayan first.
2. In `tools/late/build_late.mjs`, keep only boards that meet that class's minimum, or climb toward it like the standard builder does. Rank R3/R4 by locked share AND the weighted-L minimum, so R4 is never shallower than R3.
3. Consider filling the empty 23–27 pads-to-find band at the same time (flow check option B, `tools/flow/FLOW_REPORT.md`). Deeper, slightly bigger everyday ponds would also cut the remaining dips between 8×8 and 9×9.

**Re-checks before shipping**
- `node tools/late/verify_late.mjs`
- `node tools/colours/check_tints.mjs`
- `node tools/flow/flow_sim.mjs 300 600 out.json` and `node tools/flow/easing_tests.mjs out.json` (falls and dips should not get worse)
- `node tools/sim_ladder.mjs 2000` (nothing under the floor, no repeats within 100)
- Re-run `node tools/depth/lweighted.mjs` to confirm the class averages now rise R3 < R4 < R4-H < R5.
- Diff what the player sees (pads to find, patch sizes, two-cell patches) old vs new before deploying.

**Background:** weighted L describes logical depth, not solve time. Against 17 timed ponds it barely tracks Zayan's times, so use it as a floor against no-thinking ponds, not as a difficulty target.

## Minimum difficulty criteria for every grid size and rank

*Noted 2026-11-12. Specification written, nothing implemented.*

`DIFFICULTY_CRITERIA.md` sets the minimum stalls, L, hard pad waves and weighted L, a width
ceiling and a minimum number of needle stalls for every grid size (4×4 to 9×9) and class (R1–R5,
R4-H). It also requires every label to be earned by the solver rank. Implement it together with
the rebuild above: the late 8×8 R3/R4 banks are what it is mainly meant to fix.

## One builder for the v3 criteria

*Planned 2026-11-13: `BUILDER_V3_PLAN.md`. Not started.* One entry point with recipes, which
climbs every R3+ class to the trimmed v3 criteria (`DIFFICULTY_CRITERIA.md`) and adds 8×8 R4-H.
It replaces build_late and build_standard. The first step after the shared parts is a pilot to
measure yield, then report before any long build.
