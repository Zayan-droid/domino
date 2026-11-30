# Domino Path — Level Progression & Difficulty

*How a pond is chosen, what makes one harder than another, and why the difficulty
deliberately stops climbing.*

This is the human-readable companion to `src/ladder.js`, `src/bank.js`,
`src/league.js`, `src/beats.js` and `tools/build_banks.mjs`. It explains the
whole system in one place: the variables, the selection pipeline, the adaptive
difficulty, the banks, and the measurements that show it behaves as intended.

The design is a port of **Meowdoku 1.23.0**'s main-level system, taken from a
reverse-engineering teardown of that game (recovered Godot scripts plus 57,983
decoded puzzles). Where this document says "the teardown", that is the source.
Every constant here is theirs unless the text says otherwise.

---

## Contents

1. [The one-paragraph version](#1-the-one-paragraph-version)
2. [The five variables](#2-the-five-variables)
3. [How one pond gets chosen](#3-how-one-pond-gets-chosen)
4. [The five kinds of pond](#4-the-five-kinds-of-pond)
5. [The ten-pond heartbeat](#5-the-ten-pond-heartbeat)
6. [Adaptive difficulty (the DDA)](#6-adaptive-difficulty-the-dda)
7. [Hidden mercy](#7-hidden-mercy)
8. [The banks](#8-the-banks)
9. [The plateau](#9-the-plateau)
10. [Making difficulty *felt*](#10-making-difficulty-felt)
11. [The league](#11-the-league)
12. [Measured conformance](#12-measured-conformance)
13. [Where we deliberately diverge](#13-where-we-deliberately-diverge)
14. [Current status](#14-current-status)
15. [Rebuilding and verifying](#15-rebuilding-and-verifying)

---

## 1. The one-paragraph version

**There is no level list.** Pond number 1,247 does not exist anywhere in the code
until someone opens it. At that moment the game works out what size board that
pond number calls for, what *technique rank* the player's hidden difficulty state
has earned, and then takes the next unused board out of the matching bank. Once
resolved, that pond keeps its board forever.

Difficulty climbs for about fifty ponds and then **stops climbing, permanently**.
From pond 52 to pond 2000 an ordinary pond is the same statistical object. What
stops that feeling flat is rhythm: every block of ten ponds contains one HARD, one
SUPER HARD, three variety ponds and five ordinary ones, so tension and release
repeat forever without the underlying difficulty moving at all.

---

## 2. The five variables

Five numbers describe any board. They are not independent, and knowing how they
relate is most of understanding the system.

### 2.1 `size` — how big the board is (4–9)

The board is `size × size`. It comes from a **fixed cycle keyed to the pond
number** — not from the player, not from the difficulty state. Ponds 1–10 use one
sequence, then every ten ponds repeats another:

| ponds | Meowdoku's cycle | ours (via `SIZE_MAP`) |
|---|---|---|
| 1–10 | 4, 5, 6, 6, 8, 6, 7, 8, 9, 7 | 4, 5, 5, 5, 5, 5, 6, 6, 5, 6 (the gentle opening, `OPENING_SIZES`; was 4, 5, 5, 5, 6, 5, 6, 6, 6, 6 until 2026-11-28) — **now covered by the fixed opening, below** |
| 11+ (repeating) | 8, 10, 10, 9, 10, 10, 9, 10, 10, 10 | 6, 7, 7, 6, 7, 7, 6, 7, 7, 7 |

**The opening (2026-11-28, Zayan).** Ponds 1–25 are not dealt from the cycle or the banks:
they are fixed boards, the same for every player (`src/openingBank.js`, written and re-proved
by `tools/build/install_opening.mjs`):

| ponds | size | rank |
|---|---|---|
| 1–3 | 3×3 | R1 |
| 4–8 | 4×4 | R1 |
| 9–15 | 5×5 | R1 on 9–10, R2 from 11 |
| 16–22 | 6×6 | R2, R3 on 21 |
| 23–25 | 7×7 | R2 on 23, R3 on 24–25 |

Pads to find climb 2, 2, 3, 4 … 8. The cycle above takes over at pond 26.

So **7×7 is the everyday board** and 6×6 is the slightly-smaller breather. Their
10×10 maps to our 7×7, their 8 and 9 both map to our 6×6, their 12×12 to our 8×8
(late Daily only).

**Super Hard overrides the cycle** and forces **9×9**. That is one size *larger*
than their 12×12 maps to, which looks wrong and is deliberate — see
[§4.3](#43-super-hard-ponds).

### 2.2 `r` — the technique rank, R1 to R5

**The hardest kind of thinking the board forces on you.** Not how long it takes —
what *sort* of reasoning you cannot avoid. `tools/lib/grade.mjs` runs a solver
that always tries the easiest technique first; the rank is whichever one it got
stuck needing.

| | name | what it asks of you |
|---|---|---|
| **R1** | Basics | You can *see* it. A hop would close a 2×2, or a patch has nothing to reach out to, so only one option survives. |
| **R2** | Pairs | One step of consequence. "If I put it there, that next patch has nowhere to go." |
| **R3** | Short check | Suppose a hop, follow it about three easy deductions, watch it break. |
| **R4** | Try it | Suppose a hop and follow it *all the way* through the easy techniques before it breaks. |
| **R5** | Try twice | The same, but holding a second supposition inside the first. |

**R is the main dial.** It is what the adaptive difficulty moves, what the banks
are keyed on, and what HARD ponds force to R5.

### 2.3 `steps` — how *many* deductions

The count of moments where a technique narrowed some patch's options. This is the
best proxy for "how long will this take me", and it is what the plateau is
measured in.

Measured medians in the current bank (count in brackets):

| | R1 | R2 | R3 | R4 | R5 |
|---|---|---|---|---|---|
| **4×4** | 2 st (15) | 3 st (4) | — | — | — |
| **5×5** | 3 st (40) | 6 st (40) | 7 st (15) | — | — |
| **6×6** | 6 st (50) | 8 st (100) | 9 st (100) | 11 st (86) | 12 st (3) |
| **7×7** | 9 st (40) | 11 st (80) | 12 st (100) | 14 st (120) | 19 st (23) |
| **8×8** | — | — | 18 st (15) | 19 st (27) | — |

Two things matter here:

- **R2→R3 adds about one step, but R4→R5 on 7×7 adds five.** That jump is why the
  rank draw leans so hard on R4 — R2 and R3 sit close together, and R4 is where it
  starts to bite.
- **Size matters less than rank.** 7×7 at R5 (19 steps) is as heavy as 8×8 at R4
  (19 steps). A bigger board is not automatically a harder one, because a larger
  board carved into the same size patches just has *more* easy patches.

### 2.4 `rating` — one sortable number

A single integer combining rank and position-within-rank:

```
rating = 1000 × (2^(r−1) − 1)  +  an offset inside the band
```

| rank | band starts at |
|---|---|
| R1 | 0 |
| R2 | 1,000 |
| R3 | 3,000 |
| R4 | 7,000 |
| R5 | 15,000 |

The doubling gaps mean bands never overlap — a rating of `7436` reads as "R4, a
little way in" with no ambiguity.

**Its job is ordering.** Each bank is sorted by rating and the cursor walks it
front to back, so **a bank gets harder the more it is used**. That is a slow,
invisible difficulty creep running underneath the flat rank curve.

### 2.5 `tier` N or H — the nasty end of a rank

Within R4 and R5 only, the **top 30% by rating** are flagged tier **H**. It is a
sub-pool for when the game wants "R4, but the hard end of R4" without jumping the
player to R5. Currently 75 of 858 entries.

### 2.6 `strategy` 1–7 — the player's hidden state

The number the adaptive difficulty actually moves. It unpacks into (rank, tier):

| strategy | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| **delivers** | R1 | R2 | R3 | R4 / N | R4 / **H** | R5 / N | R5 / **H** |

**Crucially, ordinary ponds are capped at strategy 4.** Strategies 5, 6 and 7
exist and the player can reach them, but they never reach a normal pond — they are
pure *buffer* that a demotion eats into before the player feels anything.

That cap is why two players with very different hidden strategies (say 5.2 and
5.8) receive **identical ponds**.

---

## 3. How one pond gets chosen

The pipeline, in order. Everything is decided the first time a pond is opened and
then stored, so a retry or a replay always shows the same board.

```
pond number L
     │
 1.  ├─ What KIND of pond is this?  (special > super > hard > variety > normal)
     │
 2.  ├─ What SIZE?   fixed cycle by L, overridden to 9×9 for Super Hard
     │
 3.  ├─ What RANK?
     │     special → fixed by the curated entry
     │     super   → taken in order from the Super Hard schedule, no draw at all
     │     hard    → forced R5
     │     else    → weighted draw under the player's capped strategy
     │
 4.  ├─ Daily-first easing: the first eligible pond each day drops one notch
     │
 5.  ├─ Tier fallback: if the N pool for that (size, rank) is empty, allow any
     │
 6.  └─ Draw from the bank cursor
            ├─ skip boards with more than 2 forced patches (too easy)
            ├─ skip boards seen in the last 100 ponds
            └─ at the end of a bank, start again under the next of 8 symmetries
```

### The weighted rank draw

Once the cap is known, the rank is drawn with Meowdoku's weights:

| cap | R2 | R3 | R4 |
|---|---|---|---|
| 2 | 100% | — | — |
| 3 | 30% | 70% | — |
| **4** | **20%** | **30%** | **50%** |

**From pond 52 the cap is 4 and that 20/30/50 mix never changes again, all the way
to 2000.** This single line is the plateau. Half of every ordinary pond from there
on is R4, because R4 is where the step count jumps.

### The cap by pond number

| ponds | strategy cap | delivered rank ceiling | floor |
|---|---|---|---|
| 1–10 | — | **R1, forced**, lightest boards first (was 1–5 until 2026-11-28) | — |
| 11–20 | 2 | R2 | 2 |
| 21–34 | 3 | R3 | 2 |
| 35–100 | 4 | R4 | 2 |
| 101–200 | 5 *(hidden)* | R4 | 2 |
| 201+ | 6 *(hidden)* | R4 | 2 |

The hidden cap rising at 101 and 201 looks like a long difficulty ramp. It is not:
normal ponds stay capped at 4, so the extra headroom only ever becomes buffer.

---

## 4. The five kinds of pond

Resolved in strict priority order — a curated board beats everything.

### 4.1 SPECIAL ponds (18 of them)

Ponds **10, 20, 30, 40, 50, 55, 60, 62, 70, 75, 80, 90, 100, 123, 200, 250, 314,
456** always serve one hand-picked board. Because special wins the priority
contest, 55 and 75 are curated rather than Super Hard, and 30–100 are curated
rather than HARD. That ordering is exactly what makes the counts come out at
Meowdoku's own.

### 4.2 HARD ponds

**Every pond from 21 whose number ends in 0**, forced to R5. The first real one is
110, because 30 through 100 are all curated specials.

### 4.3 SUPER HARD ponds

**Every pond from 35 whose number ends in 5.** Forced to the biggest board and
taken **in order** from a dedicated schedule — no rank draw, no adaptive
difficulty. The *n*th Super Hard is the same board for every player, which is what
lets it work as a benchmark.

**Why 9×9 and not 8×8.** Difficulty is felt as solver steps. Meowdoku's Super Hard
lands at 46 steps against 17 for a normal level — nearly 3×. A Domino board yields
fewer steps per cell (one hop per patch, patches of 2–6 cells), so our 8×8 at R5
reaches only about 22 steps against 14 for a normal pond. That is a bump, not a
boss. 9×9 is the smallest board that carries the spike.

### 4.4 VARIETY ponds

From pond 11, **every third eligible pond**, with the flavour alternating in
blocks of six. "Eligible" means not HARD, not Super Hard, not special.

The three-pond cooldown **locks into the ten-pond cycle by itself**: the ineligible
X0 and X5 push the counter back into phase every decade, which is what puts
variety ponds on the numbers ending **1, 4 and 7**. Nobody chose those positions;
they fall out of the rule.

Two flavours, standing in for Meowdoku's SP_TT and LinkedIn-style banks:

- **Shaped** — a silhouette (heart, star, leaf, crescent, fish, diamond) carved
  into small patches. The shape is shown by **shading the water**, not by the patch
  borders: making the inside/outside patch contrast big enough to *see* drops 70%
  of boards to R1, so the silhouette is carried as data and drawn behind the grid.
- **Open water** — far fewer, far larger patches. One hop in a wide stretch, so the
  deductions come from the route and the 2×2 rule rather than from cramping.

### 4.5 NORMAL ponds

Everything else — just over half of all ponds.

### Counts over 2000 ponds

| kind | count | share |
|---|---|---|
| normal | 1,003 | 50% |
| variety | 596 | 30% |
| Super Hard | 195 | 10% |
| HARD | 188 | 9% |
| special | 18 | 1% |

These match the teardown **exactly**, which is the strongest single check that the
schedule is right.

---

## 5. The ten-pond heartbeat

From pond 35 on, every block of ten has this shape:

| | X1 | X2 | X3 | X4 | X5 | X6 | X7 | X8 | X9 | X0 |
|---|---|---|---|---|---|---|---|---|---|---|
| **kind** | variety | normal | normal | variety | **SUPER** | normal | variety | normal | normal | **HARD** |
| **size** | 6×6 | 7×7 | 7×7 | 6×6 | **9×9** | 7×7 | 6×6 | 7×7 | 7×7 | 7×7 |

Read it as a difficulty wave: easy-ish opener → two normals → breather → **spike**
→ normal → breather → two normals → **spike**.

**The player is never more than five ponds from either a boss or a breather**, and
every spike is followed by something easier. That loop repeats forever, and it is
what the entire plateau rests on.

---

## 6. Adaptive difficulty (the DDA)

Settled after every first clear. A win is **clean** if it used no hint, no
power-up, no restart and no fail.

| ponds | promote after | demote after | floor |
|---|---|---|---|
| 1–10 | — (R1 forced; the DDA counts from 6 but deals from 11) | — | — |
| 11–20 | 2 clean wins | 1 fail | 2 |
| 21–34 | 2 clean wins | **2 in a row** | 2 |
| 35+ | **1 clean win** | **2 in a row** | 2 |

"**2 in a row**" means either two ponds in a row that were failed outright, or two
ponds in a row that needed a retry.

### The asymmetry is the whole design

From pond 35 one clean win promotes you, but it takes **two bad ponds in a row** to
demote you. Combined with the delivered cap of R4, this means:

> **Almost everybody meets the same ponds.** What varies between a strong player
> and a weak one is how often they *fail* them — not what they face.

That is the explicit design intent in the teardown, and it is where the
monetisation sits: the difference between players shows up in lives lost, revives
watched and hints spent, not in the puzzles.

### A bug we found and fixed

Our first implementation demoted on **every single retry**, not on two in a row.
Instrumenting it showed a weak player retrying 608 ponds over 1,800 and taking
**433 demotions** — essentially one per retry.

The effect was not subtle: struggling players were pulled down to a rank mix of
**50/32/16** against everyone else's 20/30/50. The game was quietly becoming a
different, easier game for the people having the hardest time — the opposite of
the design. A second defect compounded it: the fail counter reset on *every* win,
and since a failed pond is always won on the next attempt, the "two fails in a
row" rule could never trigger at all.

Both are fixed. See [§12](#12-measured-conformance) for the before/after.

### Deferral

A demotion that would land on a HARD, Super Hard or special pond is **held over**
until the pond after it. A demotion must never be the thing that eases a boss,
because the boss is the benchmark the player is measuring themselves against.

---

## 7. Hidden mercy

The real easing is invisible. These systems work only if the player never notices
them — they should feel competent, not helped.

| mechanism | trigger | what it does | visible? |
|---|---|---|---|
| **Pre-pad** | the previous pond was HARD or Super Hard; **or** a run of fails; **or** a demotion just landed | Places one hop already on the board — on the patch the easy techniques *cannot* settle, so it removes the hardest **opening** move | A pad is simply already there |
| **Daily-first easing** | first eligible pond each day | one rank lower, and it costs nothing afterwards | No |
| **Three hearts** | every pond | two mistakes are free; refilled every pond, no energy timer | Yes |
| **Revive** | 0 hearts | a rewarded ad refills; no limit | Yes |
| **Power-ups** | any time | Reveal a Hop, Second Chance, Extra Life | Yes |
| **No-fail opening** | ponds 1–8 | cannot be lost at all; hearts are not even drawn | Yes (by absence) |

The pre-pad is worked out at **bank-build time** and stored on the entry as `pc` —
the lookahead it stands in for is far too slow to run on a phone at pond start. A
board the easy techniques fully settle has no `pc` at all, which is also how the
"only on R3+ ponds" condition enforces itself: there is nothing to pre-place on an
easy pond.

### Two easings that are switched OFF

Both exist in the code with flags, because they are the knobs the recovered code
turns when it wants the late game easier — but they belong to **variant** rule
sets, not to 12100 (the base that the bundled config gives about 93% of players).

- `HARD_NEIGHBOUR_EASING` — the pond before and/or after a HARD one drawn a rank lower.
- `HARD_RATING_CEILING` — a cap on how hard a HARD pond's board may be, rising by
  segment. Stated as a *fraction* of our own R5 bank rather than their raw rating
  numbers, because the bank is sorted by rating so a fraction caps the cursor in
  the same place.

---

## 8. The banks

### Structure

| bank | keyed by | holds |
|---|---|---|
| `BANK` | `"<size>_<rank>"` | the everyday pools |
| `SPECIAL_BANK` | `"<size>_<rank>"` | the 18 curated boards |
| `SUPER_BANK` | *(flat list)* | the Super Hard schedule, walked in order |
| `VARIETY_BANK` | `"<flavour>_<size>_<rank>"` | shaped and open-water boards |

### What each entry stores

| field | meaning |
|---|---|
| `g` | patch id per cell, base 36 |
| `a` | anchors (pads given) |
| `p` | proof pins, shown as locked pads |
| `s` | the solution |
| `f` / `w` | frog cell / flower cell |
| `r` | technique rank |
| `x` | rating |
| `k` | steps per technique |
| `id` | puzzle ID — same for all 8 symmetries |
| `h` | tier H flag |
| `pc` | the pre-pad hop |
| `z` | patches forced by shape |
| `sh` / `sm` | which silhouette, and the silhouette per cell |

### Targets

| bank | target | why |
|---|---|---|
| 7_4 | **514** | the busiest pool in the game — half of every ordinary pond |
| 7_3 | 300 | |
| 7_2 / 7_5 | 200 each | 7_5 serves every HARD pond |
| 6_4 | 200 | |
| 6_3 / 6_2 | 150 / 120 | |
| 8_4 / 8_3 | 120 / 60 | late Daily |
| shaped | 201 | rank mix copied from their SP_TT bank |
| open water | 169 | sized to their LinkedIn-style bank |
| Super Hard | 275 | **copied from Meowdoku and too large — see [§14](#14-current-status)** |

### The cursor, symmetries and dedup

Each `(size, rank, tier)` bank has a **persistent cursor** that walks it in rating
order. At the end it starts again under the **next of 8 board symmetries** (4
rotations × 2 mirrors), so 100 boards serve 800 deliveries and a recycled board
looks new.

A board seen within the **last 100 ponds** is skipped while the cursor has others
to offer. A board with **more than 2 forced patches** is skipped as too easy — a
patch of exactly two cells can hold only one hop, so it is read off the board
rather than deduced. (Meowdoku's equivalent rule skips puzzles with more than 2
single-cell regions.)

### Every board is machine-proven

`node tools/build_banks.mjs --verify` re-proves every shipped entry: exactly one
solution, all three rules satisfied, the proof pins hold, no patch can be starved
behind a finished route, and it grades at the rank it is filed under.

---

## 9. The plateau

This is the most important structural fact in the whole system, and the easiest to
mistake for a bug.

**Difficulty climbs until about pond 52 and then stops, permanently.** Mean
technique rank dealt, per block of 100 ponds:

```
pond    1 → 2.78
pond  101 → 3.40
pond  201 → 3.34      501 → 3.44      1001 → 3.57      1501 → 3.33
pond  301 → 3.36      601 → 3.42      1101 → 3.51      1601 → 3.37
pond  401 → 3.48      701 → 3.29      1201 → 3.51      1701 → 3.49
                      801 → 3.56      1301 → 3.47      1801 → 3.50
                      901 → 3.48      1401 → 3.59      1901 → 3.46
```

Flat as a table from pond 101 onward.

### Why a plateau is the right answer here

These are logic puzzles with a fixed rule set. Past R4 and R5 there is **no harder
technique to teach**, and boards beyond 7×7 get slow to solve on a phone. A rising
curve would mostly shed players. The designers chose a ceiling of roughly three
minutes per pond and spent their effort on **rhythm and meta-game** instead.

So the sense of progress has to come from somewhere other than the puzzles: the
pond number itself, the ten-pond beat, the league, the streak, and the rare
landmark. If the game feels flat, the fix is in those systems — not in making the
puzzles harder.

---

## 10. Making difficulty *felt*

Since actual difficulty is held steady, **perceived** difficulty has to be
produced. Four moments, all in `src/beats.js`:

**Before the pond** — HARD, SUPER HARD, SPECIAL, SHAPED, OPEN WATER and GOLDEN
FISH each get a badge and a start toast. A Super Hard arrives on a visibly bigger
board before you touch it.

**When it goes well** — praise for the moments a player remembers, never for a
routine hop (`src/praise.js`, 2026-11-25; it replaced a per-patch combo ladder
that spoke a dozen times on a 9×9 pond). Four kinds: a **breakthrough** (a right
pad after a stall: at least 10/12/15 s on 6×6/7×7/8×8+ and 4× the player's own
pace), a **eureka** (a breakthrough on a pad only a Try it could prove from the
player's board), a **good catch** (wrong pads the player sat on that long, lifted
unprompted, then a right pad) and a **sharp read** (a Try-it pad found without a
stall; first in a pond only, and only after a quiet pond). At most 2 a pond (3
from 8×8), 30/40 s apart, none under 6×6, none on the winning pad, none after
the guide or Reveal a Hop helped, none while the coach is talking. It hangs in
the strip between the board and the tray, never over a tile. The shape is
Meowdoku's thumbs-up system (`base_game_page.gd:3560-3810`). Test:
`tools/test/praise_policy.mjs`.

Each correct patch also scores `576 + 96 × combo step`, capped at 1,440 — so a long
run is worth two and a half times a cold start, and a slip that resets the run
costs more than the patch did.

**When it goes badly** — a slip draws conflict lines and a frog face; the last
heart gets a **one-time** warning. (Once. The hearts are already on screen; a
warning that repeats is noise.)

**After the win** — the solve is graded on **taps** against the fewest the pond
could have taken: PERFECT, then two tiers above it, and *nothing at all* for an
ordinary solve. Praise that arrives every time stops being praise.

---

## 11. The league

A 24-hour table of 50 entries: the player and **49 opponents worked out on the
device**. No network call anywhere in it.

**Points** = hearts you finish with × win-streak multiplier (×1 up to ×5) × 5 on a
golden fish. A fail resets the multiplier but never the points already banked.

Four mechanisms keep the race close:

- **Pace** — each opponent climbs toward a target across the 24 hours, so the table
  moves even while nobody plays.
- **Stalking** — after you score, the leaders close part of the gap. They can draw
  level but never pass you by chasing; passing has to be earned by their own pace.
- **Boosting** — opponents within 3 places of you (and the top 3 once you are in
  the top 5) gain a share of whatever you just gained.
- **The overtake guard** — nobody passes you for 5–30 seconds after you score, so
  you see yourself on top first.

**Rubber-banding between periods** — finish 1st and the table comes back 30–70%
stronger; finish below 30th and it comes back 20–40% weaker. The ceiling moves to
stay just out of reach, which is exactly why "one more pond" keeps working.

**Ten star tiers** — Tadpole (0), Froglet (10), Reedling (50), Skipper (150), Diver
(300), Treefrog (500), Bullfrog (800), Pondkeeper (1,200), Heron-dodger (1,700),
Pond King (2,500). Stars by finish: 20 / 15 / 10 / 5 / 3 / 1 for 1st, 2nd, 3rd, top
10, top 30, else. **Stars drain 1–20 a day while you are away**, by tier — the only
part of this game's progress that can go backwards.

### Golden fish

Every fourth win from pond 35 offers a bonus pond: **one heart**, five times the
league points, no pond number of its own. Declinable, and two refusals in a row
stop the game asking for a while.

---

## 12. Measured conformance

`node tools/sim_ladder.mjs 2000` plays the ladder as three kinds of player and
checks it against the teardown.

### The schedule

| | ours | teardown |
|---|---|---|
| normal / variety / super / hard / special | 1003 / 596 / 195 / 188 / 18 | 1003 / 596 / 195 / 188 / 18 |
| golden-fish ponds | 487 | ~490 |
| boards repeating within 100 ponds | 0 | 0 |

### The DDA, before and after the fix

Simulated on the teardown's own archetypes (it names them by one number — clean-win
rate at R4):

| player | mean strategy | theirs | rank mix **after** | rank mix **before fix** |
|---|---|---|---|---|
| strong (82%) | **5.99** | 5.99 | **20 / 30 / 50** | 22 / 30 / 47 |
| average (55%) | 5.89 | 5.94 | 16 / 32 / 51 | 21 / 31 / 47 |
| weak (35%) | 5.17 | 5.76 | 22 / 32 / 45 | **50 / 32 / 16** |

Strong lands exactly on both numbers. The headline is the weak player's mix moving
from 50/32/16 to 22/32/45 — from a different, easier game to the same game as
everyone else.

**The remaining gap is cosmetic.** Weak reads 5.17 against their 5.76, but normal
ponds are capped at R4, so any hidden strategy above 4 is pure buffer: **5.17 and
5.76 deliver identical ponds.** The gap lives entirely in a counter the player
cannot experience, and it is sensitive to an invented fail-rate curve rather than
to any rule.

---

## 13. Where we deliberately diverge

Three places where we do not copy Meowdoku, all flagged by the teardown itself as
dark patterns.

| | Meowdoku | Domino Path |
|---|---|---|
| **Leaderboard opponents** | 49 bots, 70% carrying realistic localised human names, presented as other players | 49 bots named after pond creatures, and the screen says outright that nobody else is in there |
| **"You beat X% of players"** | `51 + 48·√((p90 − t)/p90)` plus random noise — a number with no players in it, which can never read below ~51% and is never a whole number so it looks measured | compares your solve to **your own previous solves** of that board size, or says nothing at all |
| **Rate-us prompt** | review gating: 5-star taps go to the store, 1–4 stars to a private form | not implemented |

The race works just as well when the player knows what it is. Both are one-line
reverts if you disagree — see the notes in `src/league.js`.

---

## 14. Current status

**Live and working:**

- the whole schedule, all five pond types, the ten-pond heartbeat
- the 20/30/50 weighted draw and the corrected DDA
- badges, start toasts, in-pond praise (`praise.js`), the last-heart warning, tap grading
- the league, complete
- golden fish, complete
- the save guard: a ladder save fingerprints its banks, and on a rebuild drops only
  the stale board references while keeping the player's difficulty state

**Not live yet — the bank build has not finished:**

- **9×9 Super Hard boards.** Super Hard ponds are correctly scheduled and badged
  but fall back to an ordinary R5 board, so the spike is missing.
- **Shaped and open-water ponds.** Correctly scheduled, but they serve ordinary
  boards, so the flavour is invisible.
- **The pre-pad.** All three triggers fire correctly; there is no `pc` data in the
  installed bank, so nothing is placed.

The installed bank holds **858** entries against a target of ~2,800. A checkpoint
at `tools/.bank-progress.json` holds **2,082 main boards and 20,690 sources
already run**, so resuming costs minutes rather than the hour already spent.

### A known problem with the Super Hard target

The target of **275** was copied from Meowdoku without checking our actual need,
and it is far too large. There are only **195 Super Hard ponds in 2000**, and the
cursor rotates through 8 symmetries — so 25 distinct boards cover every one of them
and 50 cover the first 400 before anything recurs.

This matters because 9×9 R5 boards are **very** expensive to generate: the pass
produced roughly 5 boards in its first half hour, with heavy timeouts. At that rate
275 would take most of a day, for supply nothing needs. **Cut this target before
the next build.**

---

## 15. Rebuilding and verifying

```bash
node tools/build_banks.mjs                 # build src/bank.js (hours, all cores)
```

```bash
node tools/build_banks.mjs --fresh         # ignore the checkpoint, start over
```

```bash
node tools/build_banks.mjs --only 9,shape  # build just those sources
```

```bash
node tools/build_banks.mjs --verify        # re-prove every shipped entry
```

```bash
node tools/sim_ladder.mjs 2000             # play the ladder, check it against the teardown
```

A build **checkpoints every 60 boards** to `tools/.bank-progress.json` and resumes
from it, so an interrupted run costs minutes rather than hours. A successful build
deletes the checkpoint.

### Key files

| file | holds |
|---|---|
| `src/ladder.js` | the whole selection pipeline, the DDA, golden fish, the Daily |
| `src/bank.js` | **generated** — the four puzzle banks |
| `src/league.js` | the 24-hour league |
| `src/beats.js` | the words and thresholds that make difficulty felt |
| `legacy/old-230/levels.js` | the 230 ponds that shipped before the ladder — **retired 2026-11-06**, not in any bank |
| `tools/build_banks.mjs` | the bank builder |
| `tools/lib/grade.mjs` | the technique-rank grader and the rating formula |
| `tools/sim_ladder.mjs` | the conformance check |
