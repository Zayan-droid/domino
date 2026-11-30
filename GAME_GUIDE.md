# Domino Path — the whole game in one page

*Written 2026-11-16 from the code as it is now (live since the 2026-11-12 deploy). The
difficulty system is explained in `PARAMETERS.md`, the solvers in `GRADER_TRACER_LOGIC.md`.*

## What it is

A grid logic puzzle themed as a **frog crossing a pond on lilypads**. The pond is a square
grid split into coloured **reed patches**. You place lilypads to build a path from the
**frog** to the **flower**.

It is an endless ladder of ponds, with no fixed level list: each pond number is dealt a
board when it is first opened, and keeps it. Built with React + Vite. It installs as an app
(PWA), plays fully offline, and keeps all saves on the device, with no accounts.

## The rules

1. **One hop per patch.** A patch holds at most **two pads, and they must touch**. A tap that
   would put a third pad in a patch, or two that don't touch, is refused.
2. **One route.** The pads make a single connected route from the frog to the flower.
3. **No 2×2 block.** Four pads may never form a 2×2 square.

**You win when a legal route of pads joins the frog to the flower.** Patches the route doesn't
pass through may stay empty. Every patch the route *does* use takes a full hop (2 pads).

**Locked pads** are already placed at the start. They are clues, and the route may cross them
for free. The game never says the route must pass through them, and nothing has to be joined to
them to win. (In every banked pond they do all lie on the one answer route, because the bank
tools choose them from route cells, but the player is not told this and the grader does not
assume it.) Every pond in the banks has **exactly one** possible route, proven by the bank tools.

## Controls

| Action | Result |
|---|---|
| Tap on water | Places a pad |
| Tap on a pad or ✕ | Clears it |
| Double tap (within 0.35 s) | Places a ✕ ("this is water") |
| Drag | Paints ✕ over every cell crossed; starting on a ✕ wipes them |
| Right-click / long-press / shift-click | ✕ (or clears one) |

A pad that would break a rule is held for the double-tap window, so someone double-tapping for
a ✕ is never charged for it.

## Hearts and failing

- **Ponds 1–8 cannot be lost.** A rule-breaking tap is refused and explained, but no hearts
  are shown and none are spent.
- **From pond 9:** each pond starts with **3 hearts**. A rule-breaking tap costs one. At zero
  the pond fails. A rewarded ad **refills every heart** and play goes on from the same board,
  as often as the player likes (Meowdoku's rule, 2026-11-25); or the pond restarts.
- A **golden fish** pond has **1 heart** (a revive gives back that one).

## Power-ups (the tray under the pond)

| Power-up | What it does | First given |
|---|---|---|
| **Reveal a Hop** | A dragonfly lays the route's pads in the next unfinished patch along the route | pond 7 |
| **Second Chance** | Raises a shield: the next rule-breaking tap costs no heart | pond 9 |
| **Extra Life** | A fairy gives back a lost heart | pond 11 |

- Each one is given free **3 times**, on the pond that teaches it.
- After that, earn them three ways:
  - **coins:** 50 each;
  - **a rewarded ad;**
  - **the Daily streak:** every 7th day opens a gift of two of each (four of each with an ad).

## Stars and coins

- **1–3 stars** per solve; 3 stars = no hint and no wrong taps.
- **Coins** on the first clear only: 5 / 10 / 15 for 1 / 2 / 3 stars.

## Ads and the no-ads subscription (`MONETISATION_PLAN.md`)

Built 2026-11-25 on Meowdoku's model; in the app, Google's test ads until the AdMob account exists.

- **Rewarded ads, always the player's choice:**
  - a revive (all hearts back);
  - +1 of a power-up when the tray is out of it;
  - doubling the Daily's day-7 gift;
  - doubling a league prize;
  - doubling a landmark chest;
  - saving a streak after exactly one missed day (streak of 2 or more).
  - A reward that goes missing (the ad closed without paying) is handed over on Home later,
    within Meowdoku's limits.
- **Interstitials, only as a pond starts:**
  - never before pond 11, while the guided opening is still running, or in the first session;
  - never on a session's first pond, a golden fish, or a tester set;
  - at least 120 s apart in the first two days, 90 s to day 7, then 60 s, counting from any
    ad;
  - an 80 % chance after the player chose a rewarded ad that session.
  - Web players never get one.
- **Landmark chests** on the first clear of ponds 25, 50, 100, 200, 300, 500, 800, 1000, 1500,
  2000, then every 1000: two power-ups of different kinds.
- **No-ads subscription** ($3.99 a week, $7.99 a month, $34.99 a year):
  - no interstitials, and one of each power-up every day on Home;
  - rewarded ads stay;
  - offered from Home's settings, and once a day in place of a session's third interstitial.
- **Reminders** (app only, asked after the first Daily win): 12:00, 20:00, and 19:00 when a
  streak is waiting. **Review card** once, after a 3-star win from pond 15.

## Kinds of pond

| Kind | When | What's special |
|---|---|---|
| **Normal** | most ponds | Size from the cycle, class drawn by the difficulty system |
| **Variety** | from pond 11, about every third eligible pond (ponds ending 1, 4, 7) | Two flavours, alternating in blocks of six: **shaped** (a silhouette — heart, star, leaf, crescent, fish, diamond — in small patches) and **open water** (few, large patches) |
| **HARD** | ponds ending in 0, from 30 | A boss: R4 on 7×7 before pond 35, R5 on 9×9 after |
| **Super Hard** | ending in 5, from 125, one stretch in three | The biggest boss, 9×9 R5, taken in order from its own bank: the same board for every player |
| **Special** | ponds 10, 20, 55, 62, 75, 123, 250, 314, 456 | A fixed, hand-picked board |
| **Golden fish** | every 4th win from pond 35 | An optional bonus pond: 1 heart, 5× league points. Can be declined |
| **Daily Pond** | unlocks at pond 21 | Same board for everyone that day, with a day streak |

Each stretch of ten ponds has at most **one boss**, in the rhythm HARD, HARD, Super Hard.

## Board sizes

- **Ponds 1–25 (the opening, fixed boards, the same for everyone):** 3×3 for 1–3, 4×4 for 4–8, 5×5 for 9–15, 6×6 for 16–22, 7×7 for 23–25.
- **Ponds 26–34:** mostly **7×7**, with 6×6 breathers until pond 30; 31–34 are all 7×7, so the step into pond 35 is one size. Pond 35 is never 9×9 (its class is capped at R4).
- **Pond 35 on:** one size up:
  - everyday ponds and breathers are **8×8**;
  - HARD, Super Hard, R5 and R4-H are **9×9**.

## Difficulty

**Six classes: R1, R2, R3, R4, R4-H, R5** (details in `PARAMETERS.md`).

| Ponds | Classes |
|---|---|
| 1–25 | the fixed opening: R1 to pond 10, R2 from 11, R3 on 21, 24 and 25 |
| 26–34 | caps up to R3; the one HARD (pond 30) is R4 |
| 35+ | a mix of R3 / R4 / R4-H / R5; R4-H and R5 take more of the mix at pond 101 and again at 201 |

**The difficulty adjuster** (it counts from pond 6 and deals from pond 11):
- **Up** a step after **2 clean wins** in a row (1 from pond 35). A clean win uses no hint,
  power-up or restart, and no fail.
- **Down** a step after **two bad ponds in a row** (two that needed a retry, or two failed).
- The **first pond of each day** is one class easier.
- **No cliffs:** from pond 35, a pond is never more than one class easier than the last one.

**The pre-pad:** after a boss, a run of fails or a step down, the pond quietly opens with one
hop already placed: the hardest *opening* move. It is never announced.

**From pond 35** every pond must also leave a minimum number of pads to find (e.g. 15–17 on
8×8, rising later in the game).

## The league

A 24-hour leaderboard of 50: you and 49 on-device pond creatures (no network; the screen says
nobody else is in there).
- **Points** = hearts left × win-streak multiplier (×1 to ×5), × 5 on a golden fish.
- The table is tuned to stay close. Finishing 1st makes the next one tougher; finishing low
  makes it easier.
- Ten star tiers. Stars drain while you're away.

## Around the game

- **Home / Roadmap:** the winding trail of ponds, with the frog on the current one.
- **Guided opening (from 2026-11-18):** ponds 1–2 the hand shows every tile with its reason;
  ponds 3–10 a pause lights the patch, a longer one brings the hand. There is no button to ask
  for it (Show me was removed 2026-11-23). It keeps watching past pond 10 until the player is
  *ready* (`src/guidance.js`).
- **Tutorial:** on first visit, four rules, each taught once: a flash card that plays the rule,
  then a 3×3 pond where the hand breaks it (the pad sinks), the game crosses out the tiles the
  rule rules out, and the player finishes the pond. The last pond leads straight into Pond 1
  (`src/tutorialLessons.js`). The rules can be replayed from How to Play.
- **Pond cleared:** the frog hops the route pad by pad, then a full-screen celebration with stars.
- **Stats:**
  - ponds crossed, furthest pond, stars, three-star count;
  - streaks, best combo;
  - progress per stretch.
- **Achievements:** milestone badges with a pop-up when unlocked.
- **Customize:** the frog cast, one frog at a time with ‹ › arrows and one button: Equip for a
  frog you own, Unlock to buy one with coins (10 per milestone pond: Boris 50 … Nova 2,300),
  possible only once its milestone pond is crossed. Pip is free. (Pond themes were removed on
  2026-11-19: every screen paints its own background, so a theme changed nothing visible.)
- **Sound and haptics:** a Web Audio sound engine.

## Behind the scenes

- **Banks:** every pond comes from pre-built banks (`src/bank.js` for ponds 1–34,
  `src/lateBank.js` from 35), each pond proven to have exactly one route.
- **The cursor** walks each bank in order. When a bank runs out, it starts again rotated or
  mirrored (8 ways), so 100 boards serve 800 ponds. No board repeats within 100 ponds.
- **Saves** survive bank rebuilds. A changed bank only re-deals the ponds you haven't
  cleared yet; your progress and stats are kept.
- **Tester switches are still on** in the live build: everything unlocked, the tester map,
  and the Playtest and Hardest buttons on Home.
- **Not live yet:** the v3 difficulty criteria and builder (`BUILDER_V3_PLAN.md`). The pilot
  has run; the full build is waiting.
