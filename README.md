# Domino Path — Frog Pond

A grid logic puzzle, themed as a frog crossing a pond on lilypads. React + Vite.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
npm run preview  # serve the built bundle at http://localhost:4173
```

## Deploy it

The build is a fully static, self-contained bundle (no backend, no network at
runtime) with a **relative base** (`vite.config.js` → `base: './'`), so it runs
from a domain root or any sub-path unchanged.

- **Vercel** (configured — `.vercel/` is present): `vercel` / `vercel --prod`, or
  push to the connected git branch. Framework preset **Vite**, build `npm run
  build`, output `dist/`.
- **Any static host** (Netlify, GitHub Pages, S3/CloudFront, nginx): serve the
  contents of `dist/`. No SPA rewrite is required — the app is a single page with
  no client-side routes.

### Installable, offline PWA

`vite-plugin-pwa` (Workbox) generates a service worker that precaches the whole
app shell, so once loaded every pond plays **fully offline**, and the game is
**installable** (Add to Home Screen) as a standalone app. Icons, the web
manifest, favicon, `robots.txt` and the social share image live in `public/`;
the manifest and SW registration are injected into `index.html` at build time.
The SW uses `registerType: 'autoUpdate'` — a new deploy refreshes clients on
their next visit. (Service workers only run over HTTPS or `localhost`.)

To regenerate the icon set from `public/favicon.svg` (needs ImageMagick):

```bash
magick -density 600 public/favicon.svg -resize 512x512 public/pwa-512.png
# …and the 192 / 180 / maskable / .ico sizes likewise
```

## The rules

A coloured **reed patch** holds at most one **hop** — two lilypads orthogonally
adjacent. The pads make a **route** from the frog to the flower, and no four pads
may form a **2×2 square**.

Each pond has **one flower**, on the goal pad. **Reaching it wins the pond**: a
route of pads from the frog to the flower, with no rule broken, crosses it —
patches the route does not pass through may stay empty. The patch rule is a
limit (never three pads in a patch, never two that do not touch), and a tap that
would break it is refused.

Some locked pads are clues left from the old proof placement
(`tools/lib/pins.mjs`); nothing has to be joined to them.

## Progression & collection

Beyond the puzzle there's a light, fully client-side meta layer (localStorage, no
accounts):

- **Daily Pond** — a date-seeded pond everyone gets the same of, with a day
  **streak** (and best streak) tracked in `meta.js`.
- **Stars** — every solve is graded 1–3 (three stars = no hint, no wrong taps),
  slammed in one at a time on the pond-cleared screen and totalled on Stats.
- **Pond cleared** — a full-screen celebration rather than a card: the frog leaps
  in, lands on a lilypad hard enough to shake the screen, and the title, stars and
  run badges resolve outward from the impact. The timeline is one object
  (`WIN_BEATS` in `Game.jsx`) passed to CSS as custom properties, so the sounds
  and the animation delays cannot drift apart.
- **Stats** — ponds crossed, furthest pond, three-star count, stars, streaks, biggest combo, and
  per-arc progress bars (`Stats.jsx`).
- **Achievements** — milestone badges (crossings, perfect solves, streaks, HARD/
  SPECIAL clears, a ×5 combo) that pop a toast on unlock (`ACHIEVEMENTS` in `meta.js`).
- **Collection** — **frogs** bought with coins on the **Customize** screen, each once its
  milestone pond is crossed (`cosmetics.js`; the equipped frog is a `skin-*` class on
  `<html>`). Pond themes were removed on 2026-11-19: every screen paints its own
  background, so a theme changed nothing a player could see.

`meta.js` is the store for all of the above; `progress.js` stays the tiny
solved/last store. The home hub (Stats / Customize / Daily) lives on the roadmap.

## The level ladder (Meowdoku's system)

> **[PROGRESSION.md](PROGRESSION.md)** explains this whole system in detail — the
> five variables, the selection pipeline, the DDA, the banks, the plateau and the
> measurements that show it behaves as intended. Start there if you want the why.

There is no fixed level list. Progression and difficulty follow **Meowdoku's**
main-level system (its control strategy, from the recovered game), mapped onto
our board sizes. All of it is in `src/ladder.js`; every number there is
Meowdoku's.

- **Endless, linear.** Pond L is resolved the first time it is opened and keeps
  that board for good (retries and replays show the same one).
- **Board size** follows Meowdoku's fixed cycle: ponds 1–10 use
  `[4,5,6,6,8,6,7,8,9,7]`, then every ten ponds `[8,10,10,9,10,10,9,10,10,10]`.
  Since 2026-11-28 our ponds 1–10 are the gentle opening instead: all R1, on
  `4 5 5 5 5 5 6 6 5 6`, lightest boards first (`ladder.js` `OPENING_SIZES`).
  Their everyday 10×10 is our 7×7, their one-smaller 8/9 is our 6×6, and their
  oversized 12 is our 8×8 (late Daily only). Their 11×11 **Super Hard** is our
  **9×9** — bigger than their 12×12 maps to, on purpose: a Domino board yields
  fewer solver steps per cell (one hop per patch), so 8×8 could not carry the
  spike their Super Hard is supposed to be.
- **Technique rank R1–R5** (`tools/lib/grade.mjs`): the hardest technique a
  simplest-first solver needs — Basics (no 2×2, a hop must reach out), Pairs (two
  patches at once, one step of consequence), Short check (a supposition that breaks
  within three steps), Try it (follow a supposition all the way), Try twice.
- **Difficulty strategy 1–7** (rank + tier N/H) per player. Ponds 1–5 are R1;
  the cap is R2 to pond 20, R3 to 50 and R4 after, and from a cap of 3 the rank is
  drawn by Meowdoku's weights: **30 / 70** R2/R3 at a cap of 3, and **20 / 30 / 50**
  R2/R3/R4 at a cap of 4 — which from pond 52 never changes again, all the way to
  2000. That weighting is the plateau: half of every normal pond from there on is
  R4, because R4 is where the step count jumps while R2 and R3 sit close together.
  From pond 51 the floor is R2.
- **DDA** from pond 6: up one after 2 clean wins (1 from pond 51); down after
  **two in a row** — two ponds that needed a retry, or two that were failed
  outright. A win is *clean* with no hint, power-up, restart or fail. The first
  pond of each day is dealt one notch easier, and costs nothing.

  The asymmetry is the whole design: one clean win promotes, but it takes two bad
  ponds in a row to demote. Because normal ponds are capped at R4 anyway, that
  means **almost everybody meets the same ponds** — what varies between a strong
  and a weak player is how often they fail them, not what they face. Simulated on
  the teardown's own archetypes, the rank mix on normal ponds comes out 20/30/50,
  16/32/51 and 22/32/45 for strong, average and weak.
- **HARD** ponds: every pond from 21 with a number ending in 0 is R5.
- **SUPER HARD** ponds: every pond from 35 with a number ending in 5, forced to
  the biggest board and taken **in order** from a dedicated bank — no rank draw
  and no DDA, so the nth Super Hard is the same board for everyone.
- **VARIETY** ponds: from pond 11, every third eligible pond, alternating flavour
  in blocks of six. Two flavours, standing in for Meowdoku's SP_TT and
  LinkedIn-style banks: **shaped** (a silhouette — heart, star, leaf, crescent,
  fish, diamond — carved into small patches, shown by shading the water, because
  the patch borders cannot carry it without wrecking the difficulty) and **open
  water** (far fewer, far larger patches). The three-pond cooldown locks into the
  ten-pond cycle on its own, which is what puts these on the ponds ending 1, 4
  and 7.
- **The pre-pad** (their "pre-cat"): after a HARD or Super Hard pond, on a run of
  fails, or just after a demotion, the pond opens with one hop already down — on
  the patch the easy techniques cannot settle, so what it removes is the hardest
  *opening* move. Never announced.
- **Golden fish**: every fourth win from pond 51 offers a bonus pond with one
  heart and five times the league points, declinable (two refusals in a row and
  it stops asking for a while).
- **SPECIAL** ponds 10, 20 … 100, 55, 62, 75, 123, 200, 250, 314, 456 get a fixed
  curated board, as in Meowdoku.
- **Banks + cursor.** Each (size, rank, tier) bank is walked in order by a
  persistent cursor; at the end it starts over under the next of the 8 board
  symmetries. A board seen in the last 100 ponds is skipped while there is another.
- **Daily Pond** opens at pond 21, and is fixed by the date: 7×7 R3 to pond 100,
  R4 to 200, then 8×8 R4.

Over 2000 ponds that comes out at **1003 normal, 596 variety, 195 Super Hard, 188
HARD and 18 special** — Meowdoku's own counts exactly — and every ten ponds has
the same shape: variety on X1, X4 and X7, Super Hard on X5, HARD on X0, normal
everywhere else. Tension and release, repeating forever.

`node tools/sim_ladder.mjs 2000` plays the ladder as three kinds of player and
checks all of that, plus the rank mix, the pre-pad rate, the golden-fish cadence
and that no board repeats within 100 ponds.

### The league

`src/league.js` is Meowdoku's 24-hour leaderboard: 50 entries, the player and 49
opponents worked out on the device with no network call. Points are the hearts you
finish with times a win-streak multiplier (×1 to ×5), times five on a golden fish.
Four mechanisms keep the race close — opponents pace towards a target over the 24
hours, the leaders *stalk* the player's score after they score, the places around
them are *boosted* by a share of what they gained, and an overtake guard holds
everyone off for 5–30 seconds so the player sees themselves on top first. Between
periods it rubber-bands: finish 1st and the table comes back 30–70 % stronger,
finish below 30th and 20–40 % weaker. Ten star tiers, and stars drain while you
are away.

Two things are deliberately **not** Meowdoku's. Their opponents carry realistic
human names so the table reads as other people; ours are pond creatures and the
screen says outright that nobody else is in there. And their "you beat 89.4 % of
players" is a formula over your solve time plus random noise with no players in
it at all; ours compares your solve to your own previous solves, or says nothing.
Both are flagged as dark patterns by the teardown this was built from, and the
race works just as well without them.

Every bank board is **machine-proven** (`node tools/build_banks.mjs --verify`):
one solution, all three rules, proven pins, and graded at the rank it is filed
under. A build takes hours and checkpoints to `tools/.bank-progress.json` every
60 boards, so an interrupted run resumes instead of starting over (`--fresh` to
force a clean start).

Saves survive a rebuild. A ladder save records which banks it was dealt from, and
the assignment map, the cursors and the recent list all point into those banks by
POSITION — so a rebuild would silently re-point them and a pond already cleared
would open on a different board. On a signature mismatch the ladder drops exactly
those three and keeps everything about the player: strategy, streaks, the
golden-fish counter. Cleared ponds live in `progress.js` and are never touched.

A 3-slide **tutorial** demonstrates the three rules — one per slide — playing
each out automatically with a guiding hand pointer (no tasks to complete). It
runs automatically on first visit.

## Source layout

```
src/
  engine.js        pure rules engine (no React) — the single source of truth
  ladder.js        the level ladder — Meowdoku's size cycle, ranks, DDA, cursors
  bank.js          GENERATED — the puzzle banks (tools/build_banks.mjs)
  league.js        the 24-hour league — 49 on-device opponents, stars, tiers
  beats.js         the words and thresholds that make difficulty FELT
  art.jsx          inline-SVG cast — frog face, hero frog, flower, lilypad,
                   dragonfly, grade star, X mark, guiding hand
  Board.jsx        the grid renderer (shared by game, tutorial and rule popups)
  Game.jsx         play screen, win state, progress (localStorage)
  Roadmap.jsx      the winding level-select trail
  RuleCards.jsx    the 3-rule strip during play + the tap-to-play rule popups
  useRuleDemo.jsx  the looping guiding-hand demo (tutorial + rule popups)
  Rich.jsx         tiny **bold** / *emphasis* inline formatter
  Tutorial.jsx     3-slide auto-playing rule demonstration
  tutorialData.js  the 3 demo boards + hand-motion scripts
  powerups.js      lives + the three assists, and the daily-reward cycle
  progress.js      solved/last-played store (localStorage)
  feedback.js      Web Audio sound engine + haptics
  lilies.js        the one flower, and the proof pins shown as locked pads
  Splash.jsx       the opening tap-to-begin card
  App.jsx          splash / roadmap / tutorial / game shell
  ErrorBoundary.jsx friendly full-screen fallback if anything throws
  main.jsx         React entry — mounts App inside the error boundary
public/            favicon, PWA icons + web manifest source, OG image, robots.txt
tools/             bank builder, ladder simulator, Node solver/grader/generator (tools/lib)
legacy/old-230/    the 230 ponds retired on 2026-11-06 and the tools that only served them
legacy/            the previous vanilla-JS "brutalist ink" prototype, archived
```

There is no lives, energy, or star economy — a wrong pad is simply rejected with
a red ✕ and a coaching line, and a pond is either solved or not.

## Rebuilding the banks

Node only (`tools/`): `lib/board.mjs` (solver, symmetries, puzzle ID),
`lib/grade.mjs` (the R1–R5 grader), `lib/pins.mjs` (proof pins), `lib/gen.mjs`
(board generator).

```bash
node tools/build_banks.mjs
```

```bash
node tools/build_banks.mjs --verify
```

The build reads the graded pools in `tools/pool/`, the 230 old ponds and freshly
generated boards; proves each, chooses its pins, grades it and walks it down the
ranks by adding clues, then files each board in ONE bank. Bank sizes are `TARGET`
in the script. It runs on all cores (~10 min).

The Python pool generator below still works where Python is available, and its
`pool/*.json` output is what the bank build reads.

`dominogen.py` holds the solver (cross-checked against a brute-force solver),
the three-rule verifier, and the difficulty grader (a sound constraint
propagator that measures how much of a board falls out by pure logic).
