# Flow check — does the ladder ever drop a player onto a far-too-easy pond?

2026-11-12. Local build: R5 / R4-H standard, rarer bosses (HARD from 30, Super Hard from 125), 24-colour palette.
Nothing here is deployed, and nothing in the game was changed by this check.

## How it was checked

| Part | Tool | What it does |
|---|---|---|
| Simulation | `tools/flow/flow_sim.mjs` | 300 players (100 strong / average / weak) × 600 ponds, plus 30 × 2,000. Drives the real `src/ladder.js` the way `Game.jsx` does, over simulated days (fake clock), with the Daily and golden fish. |
| Scripted tests | `tools/flow/easing_tests.mjs` | 17 exact-situation tests of every easing path, plus 3 checks on every pond the simulation dealt (180,000). |
| Bank audit | (one-off) | Pads-to-find range of every late bank. |
| Parity | browser | Same seeded 160-pond run in the real app and in Node: 160 / 160 identical; pond 137 opened in the game screen shows the predicted board. |

**Difficulty** = pads left to find as the player meets the pond (locked pads and pre-pad subtracted) — the only measure that tracked recorded solve times.
**Level** = median difficulty of the player's last 10 ponds.
**Fall** = a pond under 60 % of the level. **Dip** = under 75 %. **Easy streak** = 3 dips in a row.

Player behaviour (fail / power-up chance growing with pond size, 4–20 ponds a day) is an assumption; the ladder rules are real.

## Findings

### 1. Falls are frequent from pond 101 — and structural

| Players | Ponds | Level | Falls | Dips |
|---|---|---|---|---|
| strong | 51–100 | ~18 pads | 2.9 % | 12.2 % |
| strong | 101–200 | ~24 | **14.8 %** | 29.3 % |
| strong | 201+ | ~29 | **11.9 %** | 29.1 % |
| average | 201+ | ~28 | **9.4 %** | 28.4 % |
| weak | 201+ | ~19 | 1.9 % | 13.2 % |

Unchanged at pond 2,000 (strong 12.2 % falls). Easy streaks over 600 ponds: 916 (strong), 825 (average), 192 (weak).

**Every fall is a step down from a 9×9 to a smaller board.** Since today's standard the late banks form two groups with nothing between:

| Bank | Pads to find |
|---|---|
| 7×7 R3 | 13–15 |
| 7×7 R4 | 16 |
| 8×8 R3 | 17–21 |
| 8×8 R4 | 19–22 |
| *(nothing)* | *23–27* |
| 9×9 R4-H | 28–31 |
| 9×9 R5, Super Hard | 32–38 |

Each normal pond draws its class independently, so play jumps between the groups. Worst case seen: R5 9×9 (37), R5 (37), then R3 7×7 (13) — 36 % of the level.

What shaped the falls (several can apply to one):

| Share of falls | Cause |
|---|---|
| 100 % | smaller board |
| 60 % | the class drawn at random |
| 25 % | the difficulty adjustment sitting below its ceiling |
| 25 % | right after a boss |
| 17 % | the first pond of the day |
| 4 % | pre-pad |
| 4 % | a slot a boss used to hold |
| 1 % | special pond |

### 2. Bug — a step down before a boss is not deferred

`noteWin` sets `pendingDemote` for a boss next and then applies it in the same call. The difficulty drops on the pond before the boss instead of after it.

Bosses ignore the difficulty setting, but the step down makes the boss eligible for a "demoted" pre-pad: **1,693 of 17,400 boss ponds (9.7 %)** were eased that way. The rule's own comment forbids it ("a demotion must never be the thing that eases a boss").

### 3. Everything else checked out

- The difficulty adjustment steps up and down as specified; replays don't move it.
- The daily easing fires once a day on the first ordinary pond, never on a boss.
- A pre-pad is never handed over without one of its three reasons.
- From pond 51, no pond, special, Daily or golden fish is under the floor.
- R5 and R4-H are always 9×9; HARD 30/40/50 are 7×7 R4; Super Hard starts at 125.
- No pond came back without a board (180,000 + 60,000).
- The bank never fell back to another class.
- Daily median is 96 % of the player's level; golden fish median is 100 % (2.4 % under 60 %).

## Fix options, measured

Each was applied to a copy of `src/` and re-simulated. Strong players; falls / dips.

| Option | 101–200 | 201+ | Change |
|---|---|---|---|
| Today | 14.8 % / 29.3 % | 11.9 % / 29.1 % | — |
| **A** — a normal pond never more than one class below the last pond | 10.8 / 27.7 | 7.5 / 21.6 | ladder.js, a few lines |
| **C** — breather slots 8×8 instead of 7×7 from pond 101 | 9.3 / 24.9 | 2.3 / 27.1 | ladder.js, one line |
| **A + C** | **4.7 / 26.2** | **2.1 / 21.3** | both |
| **B** — fill the 23–27 band: R3/R4 boards for late ponds sized so the classes form one continuous ladder | not measured (needs new boards) | | new banks, ~1–1.5 h incl. a bank build |

- A + C removes most abrupt falls with code changes only.
- Dips stay at about 21–26 %: any 8×8 R3/R4 pond (17–22) is a dip for a player on mostly 9×9s. Only B closes that gap.
- A raises falls a little in 51–100 (5.3 %), because players stay higher there.

**Recommended:** fix the bug, apply A + C now (about 30 minutes with re-checks), then decide on B after a playtest.

## Applied (2026-11-12, Zayan: "fix bug + A + C")

All in `src/ladder.js`; local only, not deployed.

1. **Bug.** `noteWin` applies only a step down deferred by an *earlier* win (`wasPending`), and keeps waiting while the next pond is a boss or special. "Demoted" pre-pads on bosses: 1,693 → **0**.
2. **A — NO CLIFFS.** `st.lastCls`; a normal pond's drawn class is raised to at most one below it (after the easings). A boss counts as R5.
3. **C.** `BREATHER_8_FROM = 101`: late 7×7 breathers are 8×8 from pond 101.

Re-checked after applying:

| Players | 51–100 | 101–200 | 201+ |
|---|---|---|---|
| strong | 5.3 % / 18.2 % | 4.7 / 26.2 | **2.1 / 21.4** (was 11.9 / 29.1) |
| average | 4.2 / 16.9 | 2.8 / 25.0 | **2.2 / 25.0** (was 9.4 / 28.4) |
| weak | 1.2 / 10.3 | 0.5 / 7.6 | 0.1 / 5.5 |

(falls / dips)

- `easing_tests.mjs`: 22 / 22 pass, including new tests for no cliffs and no 7×7 from 101.
- `sim_ladder`: nothing under the floor, no repeats within 100.
- Build passes; pond 101 opens as 8×8 in the browser.

**Then C from pond 51** (Zayan: "yes, from 51"). `BREATHER_8_FROM = 51`, so every late pond is 8×8 or 9×9. A alone had raised strong players' falls in 51–100 from 2.9 % to 5.3 %; this fixes that.

| Players | 51–100 | 101–200 | 201+ |
|---|---|---|---|
| strong | **2.4 % / 14.4 %** | 4.7 / 26.2 | 2.1 / 21.4 |
| average | 1.9 / 12.5 | 2.8 / 24.9 | 1.9 / 24.9 |
| weak | 0.3 / 3.0 | 0.4 / 6.7 | 0.0 / 5.9 |

(falls / dips)

- The worst remaining fall is 50 % of the player's level (an 8×8 R3 after 9×9s); it was 35 %.
- 22 / 22 tests pass; nothing under the floor; no repeats within 100.
- Build passes; pond 51 opens as 8×8 in the browser.
- The late 7×7 banks (7_3, 7_4: 550 boards) are no longer dealt by the ladder.

**Still open:** dips on about a fifth of late ponds for strong and average players. Only option B (boards in the 23–27 band) closes that.

## Caveats

- The player model is an assumption, so the absolute percentages will move with it. The cause ranking and the bank gap are properties of the ladder itself.
- The 60 % / 75 % thresholds are adjustable at the top of `flow_sim.mjs`.
- During the parity check, the browser preview's own ladder and progress saves (`dominopath.ladder.v1`, `dominopath.progress.v1`) were cleared and could not be restored: the backup was held in page memory and lost on a reload. Playtest positions, meta, power-ups and the tutorial flag are untouched. That preview now starts as a new player.

## Re-running

```
node tools/flow/flow_sim.mjs 300 600 out.json
node tools/flow/easing_tests.mjs out.json
```

Set `FLOW_SRC=<copy of src>` to measure a candidate change without touching the game.
