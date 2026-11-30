# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Domino Path ("Frog Pond") is a grid logic puzzle: build one route of lilypads from the frog to
the flower across coloured reed patches. It is a React 18 + Vite static app (installable PWA,
fully offline, all saves in localStorage), with an endless level ladder ported from Meowdoku.
The game in one page is `GAME_GUIDE.md`; the progression system in depth is `PROGRESSION.md`.

## Commands

```bash
npm run dev        # http://localhost:5173 (.claude/launch.json: "domino-dev"; "domino-dev-alt" on 5191)
npm run build      # dist/
npm run preview    # serve the build on 4173
```

There is no test runner, linter or package script for the tools. Everything under `tools/` is
plain Node ESM, run directly:

```bash
node tools/build_banks.mjs --verify            # re-prove every pond in src/bank.js (~15 s)
node tools/late/verify_late.mjs                # re-prove src/lateBank.js
node tools/sim_ladder.mjs 2000                 # play the ladder as 3 player types; counts, mix, repeats
node tools/flow/flow_sim.mjs 300 600 out.json  # "too-easy pond" flow check, then:
node tools/flow/easing_tests.mjs out.json
node tools/check_routes.mjs [count] [seed] [--file bank.js]   # one-route cross-check
node tools/test/route_acceptance.mjs           # route-proof acceptance test
node tools/colours/check_tints.mjs             # patch palette check
node tools/test/ad_policy.mjs                  # the interstitial rules (src/adPolicy.js), case by case
node tools/test/praise_policy.mjs              # when the pond praises a move (src/praise.js), case by case
node tools/build/install_opening.mjs [--dry]   # rebuild + re-prove the fixed opening (ponds 1–25) into src/openingBank.js
node tools/audio/build-foley-v1.mjs [--ship]   # foley options + auditions.html (tools/audio/foley-v1/); --ship writes the picked ones to public/sfx/foley/
node tools/audio/check-effects.mjs             # every fx hook plays its approved file (dev server + playwright-core)
node tools/build/v4_report.mjs [--sample k]    # today's banks under the v4 criteria
node tools/test/v4_acceptance.mjs <file>       # v4 acceptance tests on a .out json or bank file
node tools/playtest/pick_v4_set.mjs            # rebuild the 25-pond v4 play-test set
node tools/playtest/fetch_logs.mjs [--inbox]   # tester telemetry (Vercel Blob or the dev inbox) → .data/logs.json
node tools/playtest/replay.mjs                 # label every move / stuck moment with the solver
node tools/playtest/analyze.mjs                # the play-test report (tools/playtest/TELEMETRY.md)
node tools/cast/cut-art.mjs <in> <out.webp> [--size=512] [--margin=0.08] [--keep-canvas] [--dy=0]  # cut generated art off white (needs playwright-core); --keep-canvas keeps animation frames registered
node tools/cast/cut-sheet.mjs <sheet> <outDir> <rows> <name,...> [--size=256] [--tight]  # cut a sprite sheet into one file per item
node tools/cast/recolour-frames.mjs [--only=name]  # painted button/panel frames → the candy palette (ART_DIRECTION.md)
node tools/cast/bake-shadow.mjs <in.webp> <out.webp> [--ref=44] [--dy=2] [--blur=2]  # paint a CSS drop-shadow into art (the board's pad-shadow.webp)
```

Bank builds are long, multi-worker, and resume from a checkpoint (`--fresh` restarts,
`--sample k` does a timed trial): `tools/build_banks.mjs` (ponds 1–50), `tools/late/build_late.mjs`
and `tools/late/build_standard.mjs` (ponds 51+) are the old builders; `tools/build/build.mjs
--recipe <name> [--ranks 3,4]` is the v4 one (see below). The code before v4 is in `legacy/v3-code/`.

**Python does not run on this machine.** `tools/*.py` and `dominogen.py` are legacy; new
tooling goes in Node under `tools/`.

Git since 2026-11-30: `main` on https://github.com/Zayan-droid/domino (a **public** repository).
Other games' files stay out of it for good (`.gitignore`): `meowdoku_assets/`, `meodoku level
decode/`, `art_reference/`, `tools/audio/meowdoku-local/`; so do tester play logs
(`tools/playtest/.inbox/`, `.data/`), `.agent-logs/` and local settings. Never add them.

Deploy is Vercel: `vercel --prod --yes --archive=tgz` from the repo root. **Ask before
deploying.**

The Android app (Capacitor 7, `android/`, `capacitor.config.json`, appId
`com.enablers.dominopath`): `npm run build`, `npx cap sync android`, then in `android/`
`gradlew.bat assembleRelease` with `JAVA_HOME` = Android Studio's `jbr` → 
`android/app/build/outputs/apk/release/app-release.apk` (release, signed with the local debug
key, for sideloading). Ship release, never debug (`PERFORMANCE.md`, "The Android project").
Bump `versionCode`/`versionName` in `android/app/build.gradle` for every APK handed out (1 / 1.0.0
was the first; 1.0.2 / 3 the same day; 1.2.0 / 5 on 2026-11-26 brought the foley sounds; 1.3.0 / 6 the same evening the daily streak page, the crystal ball and the frog cast art; 1.4.0 / 7 on 2026-11-28 the rule-board tutorial, the guided ponds' patch glow and the all-R1 ponds 1–10; 1.5.0 / 8 the same evening the rule-card tutorial, one glowing patch and a lighter dim, the tap-free streak page with its gift flash card, and the fixed opening ponds 1–25). Meowdoku's sounds live in `tools/audio/meowdoku-local/` and only
`npm run dev` plays them; never move them back into `public/`. Launcher icons:
`node tools/cast/launcher-icons.mjs`.

## Architecture

### Game (src/)

- `engine.js` — the pure rules engine (no React, no DOM): `analyze`, `placementBreaksRule`
  (refuses a third or non-touching pad in a patch), `bloomState` (the win test: frog reaches the
  flower with no rule broken; empty patches are fine), `routePath`, `hintCell`. Cell values are
  `EMPTY`/`MARK`(✕)/`FILL`(pad).
- `boardInput.js` — the gesture recogniser (tap = pad, double tap / drag / long-press = ✕),
  shared by the game and the tutorial. Testers can swap it (tap = ✕, double tap / long-press
  = pad; `playlog.js` `swappedControls`, a Home tester button and the in-pond tester bar);
  the tutorial always uses the standard controls.
- `ladder.js` — resolves a pond number to a board. There is **no level list**: pond L is dealt
  from a bank the first time it opens and is remembered. Size comes from a fixed 10-pond cycle
  mapped through `SIZE_MAP`; class from a per-player difficulty strategy with Meowdoku's DDA;
  HARD/Super Hard/special/variety/golden-fish/Daily scheduling all live here. A cursor walks
  each bank in order, then again under the next of 8 symmetries. Saves carry `BANK_SIG`; a bank
  change re-deals only uncleared ponds. `UNLOCK_ALL` and `TESTER_METRICS` (tester switches)
  are here too, both set by developer mode (`devmode.js`). **The opening** (2026-11-28,
  Zayan): ponds 1–25 are FIXED boards, the same for every player, dealt before any bank
  (`FIXED_TO`, `src/openingBank.js` — GENERATED by `tools/build/install_opening.mjs`, whose
  `CURVE` is the design): 3×3 for 1–3, 4×4 for 4–8, 5×5 for 9–15, 6×6 for 16–22, 7×7 for
  23–25; R1 to 10, R2 from 11, R3 on 21, 24, 25. The 3×3s come from an exhaustive search (none
  the tutorial showed); the rest are taken from the banks lightest first and then skipped by
  every draw, so no opening board is dealt again. No special or variety pond falls in 1–25
  (variety starts at 26). The earlier gentle-opening rules (`OPENING_SIZES`, lightest-first,
  R1 to 10) only matter if the opening is ever shorter. From pond 11 no rank-1 pond is dealt
  (`NO_SEE_IT_FROM`).
- `lateRules.js` — rules for ponds from 35 (`LATE_FROM`; was 51 until 2026-11-18): board one size up, floor on pads to
  find, the class mix (R3/R4/R4-H/R5 weights), the v4 P and locked-share limits, `isV4`/`tierOf`,
  and (old banks only) the locked-share rank and the 9×9 "standard". Shared by the ladder and
  the builders so a pond is judged the same when made and when dealt.
- `bank.js`, `lateBank.js` — **GENERATED, never hand-edit.** Entry fields: `g` patch id per cell
  (base 36), `a` anchors, `p` locked pins (flower first), `s` route, `f`/`w` frog/flower cell,
  `r` rank (the ladder slot), `h` tier H (R4-H, old entries), `pc` pre-pad, `z` two-cell patches
  on the route, `x` rating, locked share or v4 score. v4 entries add `v4: [rank, L, score]` and
  `th` (tier H). Cells are `r*n + c`.
- `Game.jsx` is the play screen (hearts, `SAFE_PONDS` = 8 no-fail opening, power-up tray,
  stars, win sequence with the pond-complete banner `WinBanner.jsx`; tester strict mode and
  the play log via `playlog.js`). `playtest.js` +
  `playtestV4Bank.js` hold the tester play-test sets; `tenBank.js` is the 10×10 R4-H/R5 set
  (the only 10×10 boards: the ladder tops out at 9×9). `powerups.js`, `meta.js` (stars/coins/daily/achievements),
  `league.js` (on-device 24-hour leaderboard; hidden since 2026-11-26 by its `LEAGUE_ON`:
  no Home tab, and the golden fish doesn't mention league points, but it still scores), `cosmetics.js` (the frog cast and prices; a frog is
  bought on Customize with coins once its milestone pond is crossed, owned list in `meta.js`;
  the equipped frog is a `skin-*` class on `<html>`; pond themes were removed 2026-11-19), `toon.css`/`styles.css`, `palette.js`/`tints.js` (12 hues × Soft/Anchor/Strong, 2026-11-25: a board is Anchor, plus Soft past 12 patches, never Strong; never repeated on a board).
- **Mosskip** (species id `classic`, 2026-11-23): `art.jsx` `MossFrog`, frames in `src/assets/mosskip/`
  (prompts `tools/cast/MOSSKIP_BRIEF.md`, sources `tools/cast/mosskip-fuzzy/`). Pad and
  body are separate layers on one canvas, so only the body moves. His eyes come in 8 painted
  directions: `Board.jsx` points them at the flower and glances at each new pad. Never mirror him
  (his markings are one-sided). Fuzzy sprites have native alpha; export with `tools/cast/export-mosskip-fuzzy.mjs` to keep registration. One crescent on viewer-right cheek, matte short plush fur; never vinyl.
- **The goal** (2026-11-26, Zayan): every pond, the tutorial and the rule demos lead to the Dew Pearl
  (`goal-concepts.png` row 2; `GoalAsset.jsx` `GOAL`, Board's default), sleeping blue until the
  route reaches it, then glowing pink. Player text calls it the **crystal ball**; the berry is gone.
- **In-pond praise** (2026-11-25): `praise.js` (pure) decides, `Game.jsx` `notePraise` books
  every move on an active clock (stopped while paused, covered or in the background). Praise
  only for a right pad after a stall (≥ 10/12/15 s by size and ≥ 4× the player's pace), a
  recovered mistake, or a pad only a Try it proves (`guide.js` `moveRank`); at most 2–3 a
  pond, 30–40 s apart, none under 6×6, on the winning pad, after help, or while the coach
  talks. Shown in the strip between board and tray (`.praiseslot`), never over the board.
  No per-patch praise: user-requested; Meowdoku's thumbs-up system is the model.
- **Daily streak** (2026-11-26, Meowdoku's `daily_streak/`): the first win of each day, on a
  ladder pond or the Daily (not a golden fish), keeps it — `meta.js` `checkIn`, `repairStreak`,
  `streakWeek`, stored in `meta.streak` (old saves migrate from `meta.daily`, which now only
  marks the Daily Pond played). `StreakPage.jsx` + `streak.css` is the whole-screen page, opened
  from Home's flame (dim until today's win) and after the day's first win, before the win card
  (revive → the day checks in, `fx.streakDay`). Nothing waits on a tap (2026-11-28, Zayan: "tap
  the fire" was confusing): a new streak's flame lights by itself, and Continue wakes once the
  day has checked in. One missed day on a streak of 2+ can be restored with an ad. Days 1–6 pay
  nothing; Day 7 is Meowdoku's chest (2026-11-26, Zayan): its slot shakes and opens into a flash
  card (`flashcard.css`, shared with the tutorial's rule cards) of two of each power-up
  (`STREAK_CHEST`), Collect or Collect ×2 with an ad, then the day checks in; a repair that
  crosses a Day 7 opens it too. On any other day a tap on the gift slot shows the same card with
  how many days are left, and Got it. Nothing on the page moves once drawn; keep it that way.
- **Sounds** (`SOUND_EFFECTS.md`): every `fx` hook in `feedback.js` plays an approved sound:
  the pad and the fanfare (`public/sfx/approved`, `royal`), the wrong-pad voice in code
  (`refusalSound.js`), and since 2026-11-26 Zayan's picks of original cartoon foley for the
  other 16 hooks (`public/sfx/foley/`, built by `tools/audio/build-foley-v1.mjs`, picks in
  `tools/audio/foley/designs.mjs` `PICKS`). New sounds are auditioned before they are wired;
  no frog voice, croaks or music.
- **Guided opening** (2026-11-18): `guide.js` is a browser port of the grader's simplest-first
  solver run from the player's board — next tile + reason + the water it ruled out (faint ✕).
  The tile's patch glows gold and breathes while the guide speaks, hand tile included, and is
  never dimmed on the lead ponds (`guide.js` `litCells`, `mosskip-layout.css`; 2026-11-28).
  Only ONE patch glows at a time, never the other cells the reason is about, and a dimmed tile
  keeps most of its colour (surface opacity .72, was .45) — Zayan, 2026-11-28.
  `guidance.js` sets how loud it is per pond (lead 1–2: hand + dimmed board; show 3–5; nudge
  6–10; watch after) and keeps READINESS (`dominopath.guide.v1`): guidance runs past pond 10
  until the last 4 guided ponds average ≥ 0.75. Wired in `Game.jsx` (coach line; the "Show me"
  button was removed 2026-11-23 — the guide only steps in when the player pauses).
  This is the user-requested exception to "no hints or glows".
- **Tutorial** (rule cards, 2026-11-28, Zayan): `Tutorial.jsx` plays `tutorialLessons.js` —
  four rules (a hop is two pads side by side, one hop a patch, no 2×2, one route), each taught
  ONCE in under a minute: a flash card (`RuleCard.jsx`: title, one line, a tiny board that plays
  the rule done right on a loop, "Got it"; it flips in over the whole screen and hides the change
  of pond), then a 3×3 pond shown Meowdoku's way: the hand lays the pad that breaks the rule, it
  gets the red picture and sinks, the game crosses out the tiles the rule rules out one by one
  (`cross` steps, Meowdoku's `_g2_auto_mark`), and the player finishes the pond (guide help at the
  `show` timings). The player never breaks a rule on purpose (Zayan chose this over the
  show-then-try version). The route rule's wrong pad is a corner pad: legal, so it never sinks;
  the hand takes it back and the game crosses the tile no way to the ball can use. Every pond has
  Mosskip at (1,0), the crystal ball at (0,2) and the same three colours (`level.tints`,
  honoured by `tints.js`). Every pond and card is proven (each wrong pad breaks only its rule,
  each crossed tile is truly ruled out, one route once the player is let loose, rank 1). Lines
  name patches by colour (`{r,c}` → "gold"). First run: no skip, ends straight into Pond 1 with
  "Great work, you've got the rules!"; replays have the ✕ and a Back button. Re-prove the ponds
  if they change. Older versions in `legacy/pre-rule-boards-tutorial-2026-11-28/` (one pond)
  and `legacy/pre-meowdoku-tutorial-2026-11-26/`. `RuleFx.jsx` draws
  the rule pictures and `CoachBubble.jsx` is the frog-face bubble; both are reused on the guided
  ponds. Styles in `guide.css` + `tutorial-story.css`. `tutorialData.js` keeps only the rule demos.
- `App.jsx` is a screen state machine (splash → tutorial → home → map/game/stats/league/
  customize). `?lab=1` and `?lab=lits` load rule-prototype labs (`LabGame.jsx`, `LitsGame.jsx`)
  that are not part of the game (developer mode only, like `?fresh=1` and `?branch=off`).
- **APK performance** (2026-11-19, `PERFORMANCE.md`): `main.jsx` puts `lite` on `<html>` on touch
  devices and in the Capacitor app (`?lite=1`/`?lite=0` force it); the LITE section at the end of
  `styles.css` caps every decorative `infinite` loop so settled screens run no animation — give
  any new loop a cap there. No `backdrop-filter`, no `filter` in keyframes, move things with
  `transform`. `native.js` detects the app through `window.Capacitor` (no import); Capacitor
  plugins are dynamic imports (`backButton.js`, the iOS taptic path in `feedback.js`).
  Haptics are **Meowdoku's** (2026-11-25, its `vibrate_manager.gd`): every cue is one buzz at
  one level (2 ✕/patch/entry doors, 3 pad/wrong pad, 4 power-up/heart/gift/fail, 5 win), never
  a pattern; other buttons, the win card's stars and the route-joining are still, as there.
  The table is in `feedback.js`. In the APK a level goes to `window.PondHaptics`
  (`android/.../PondHaptics.java`, Meowdoku's `vibrate(ms, amplitude)` and `totalRamMb()`:
  over 3800 MB plays the shorter table); elsewhere `navigator.vibrate(ms)`, and on iOS
  Meowdoku's iOS feedback. Cues together never let a weaker level cut a stronger one. Board sounds are `CUES`, pre-rendered once on an OfflineAudioContext (`fx.warm()`).
  Never give one element two animations on the same property (a loop beside an entrance goes on
  `translate`/`scale`), and never style tiles with `:has()` — Board sets classes (2026-11-25).
  The APK draws under the status and navigation bars on every Android version; keep clear of
  them with `var(--safe-top)` / `var(--safe-bottom)` (set from `PondInsetsPlugin.java`), never
  `env(safe-area-inset-*)` directly (2026-11-25).
- **Monetisation** (2026-11-25, `MONETISATION_PLAN.md`, Meowdoku's model):
  - **Numbers and IDs:** every one is in `monetisation.js`. The account IDs are empty until
    Zayan supplies them; section 0 of the plan lists where each goes. The AdMob app ID is in
    `AndroidManifest.xml`.
  - **Ads:** every ad goes through `ads.js` (AdMob in the app with Google's test units; on the
    web the house promo, `HouseAd.jsx`, mounted in App).
  - **Interstitial rules:** `adPolicy.js`, pure, tested by `tools/test/ad_policy.mjs`. They read
    `session.js` (sessions, the ad clock).
  - **Store:** `purchases.js` (RevenueCat; a pretend store in developer mode), shown by
    `Paywall.jsx`.
  - **Rewards:** `rewards.js` (missed-reward restores, landmark chests, the subscriber gift).
  - **Retention and analytics:** `reminders.js`, `review.js` (+ `PondReviewPlugin.java`),
    `analytics.js` (no backend yet).
  - **Never** show a made-up "original" price, gate the review card behind a star question, or
    glow a power-up to push ads (plan section 12).
- **Developer mode** (`devmode.js`, 2026-11-19): off for players. Seven quick taps on Home's
  pond scene switch it on or off and reload into Home. It is the only way to see the tester
  tools: the Home tester buttons and sheet, the tester map, the playtest sets, the metrics
  strip, the tester bar and end-of-pond questions, the play log and its upload, and the
  address switches.

### Server (api/)

- `api/telemetry.js` — the only server code: tester builds post play records there, stored in
  Vercel Blob (`tools/playtest/TELEMETRY.md`). In `npm run dev` a Vite plugin answers the same
  route into `tools/playtest/.inbox/`. The game itself stays fully offline.

### Level tooling (tools/)

Every banked pond has **exactly one route**: every legal pad set joining frog to flower, with
the locked pads down, contains the stored route. Every patch the route uses takes a full hop
(2 pads).

- `tools/lib/` — shared core:
  - `gen.mjs` — boards: patches-first `makeBoard`, route-first `makeRouteFirstBoard`, seeded `rng`.
  - `route.mjs` — `provesOneRoute`, the one-route proof.
  - `pins.mjs` — `chooseLocked`: locks route cells until the proof holds.
  - `grade.mjs` — the R1–R5 technique grader, `rating`, `prePad`.
  - `climb.mjs` — the board climber: move off-route cells between patches, strip pins, keep
    moves that score no worse.
  - `criteria.mjs` — the v4 difficulty judge (`classify`, all 8 turns); `criteria_v3.mjs` the old one.
- **Grader** (`grade.mjs`): a simplest-first solver. Basics (Cap, Square, Reach, Done) until
  stuck, then Pairs (R2), Short check (R3), Try it (R4) or Try twice (R5), settling one cell
  then returning to Basics. Rank = hardest technique used.
- **Trace** (`tools/depth/trace.mjs`): the same solve, recording each stall. All depth numbers
  (stalls, pad waves, hard pad waves, weighted L, width, needle moments) come from it.
  `tools/depth/tracer.mjs` is a different, guess-and-backtrack player; experiment only.
- **Three generations of builder:**
  - `build_banks.mjs`: patches first, graded by rank, easier versions made by adding locks.
  - `late/build_late.mjs`: route first, ranked by locked share.
  - `late/build_standard.mjs`: 9×9 R4-H/R5 to the standard.
- **v4 builder** `tools/build/build.mjs --recipe early4…early8|late8|standard|ten` (`recipes.mjs`)
  climbs each rank to the v4 gates, marks tier H, and files each pond under its ladder slot. It
  files results in seed order (deterministic) and writes only `tools/build/.out/*.json`, never `src/`.
  `tools/build/install_banks.mjs <out.json…> [--dry]` puts them into `src/` (backup in
  `legacy/pre-v4-banks/`); `tools/depth/bank_diff.mjs old new [keys]` diffs what the player sees.
  Recipe `ten` (10×10, at most 24 patches, `lateRules.js` `V4_P_RANGE_10`) goes to the tester set
  instead: `tools/build/install_ten.mjs` re-proves every pond and writes `src/tenBank.js`.
  The v4 banks for ponds 1–500 are installed (2026-11-17, `DIFFICULTY_V4.md` section 11); late
  7×7, specials, variety and SUPER_BANK are still old banks.
- Docs for the difficulty system: **`DIFFICULTY_V4.md`** (current rules, status, play test),
  `V4_SPEC_REVIEW.md` (why the fixes), `GRADER_TRACER_LOGIC.md` (the solvers). `PARAMETERS.md`
  and `DIFFICULTY_CRITERIA.md` are v3 history.

## Working rules for this project

- **Game rules are settled**: one hop per patch, one route, no 2×2, reaching the flower wins.
  Don't propose new rules or borrow from the lab prototypes. Difficulty comes from the ponds,
  the generator and the grader.
- **Never say "water" to the player** (Zayan, 2026-11-26). A ✕ tile is a **cross** ("put a cross
  on it", "gets a cross"); a tile the route needs "goes through", not "crosses". Pond scenery
  avoids the word too (map stretches, toasts, the WIDE OPEN badge, league names). Code names and
  comments (`WATER` in guide.js, `--water-*` CSS) are not player text and stay.
- When something confuses players, **fix the level data** so the state cannot happen; don't
  add hints or glows.
- **Before shipping regenerated banks**, verify them and also diff what the player sees, old
  vs new: pads to find, locked share, patch sizes, two-cell patches, route length. Proofs alone
  are not enough. Copy the old bank to `legacy/` first.
- Tester tools (the tester map, `UNLOCK_ALL`, playtest/hardest buttons) are opened from Home,
  and only in developer mode. They must never replace the main screen. Anything new that only
  testers or developers should see goes behind `DEV_MODE` too.
- When asked for analysis, answer in prose. Write scripts or instrumentation only when asked.

