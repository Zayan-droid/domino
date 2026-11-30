# Tester telemetry: what is recorded, how it travels, how it is read

*2026-11-16. Developer mode only (`src/devmode.js`: seven quick taps on Home's pond scene, which
sets `UNLOCK_ALL` / `TESTER_METRICS`); real players are never recorded.
Nothing personal beyond the name a tester types.*

```
device (src/playlog.js)  ──queue, retries──▶  POST /api/telemetry (api/telemetry.js)  ──▶  Vercel Blob
                                                                                          │
tools/playtest/fetch_logs.mjs  ◀──────────────────────────────────────────────────────────┘
        │  logs.json
        ▼
tools/playtest/replay.mjs  ──▶  replayed.json (every move and stuck moment labelled by the solver)
        ▼
tools/playtest/analyze.mjs ──▶  the play-test report
```

In `npm run dev` the endpoint is served by a Vite plugin that writes to
`tools/playtest/.inbox/` instead of Blob, so the whole path can be tried locally.

**Strict mode is kept apart.** Records are stored under `telemetry/free/`, `telemetry/strict/`
or `telemetry/mixed/` (mode switched mid-pond), and `analyze.mjs` prints a complete report for
free mode and another for strict mode; mixed plays are in neither. In strict mode a pad off
the answer route is refused, costs a heart and leaves an ✕; ✕ marks are always free.

## Setting it up on Vercel (once)

1. Vercel dashboard → the Domino project → Storage → Create → **Blob** → connect it to the project.
   That sets `BLOB_READ_WRITE_TOKEN` for the function.
2. Deploy (ask first). The function is `api/telemetry.js`; the page posts to `/api/telemetry`.
3. To read the data locally, put the same token in your shell (`vercel env pull`, or copy it
   from the store's page) and run `node tools/playtest/fetch_logs.mjs`.

Records are stored with `access: 'public'` (the only kind @vercel/blob 1.x writes), at paths
made of two random ids, so they can only be found by listing the store with its token. The
upload header `x-tester-key` keeps out stray posts; it is not a secret.

## Running the analysis

```bash
node tools/playtest/fetch_logs.mjs            # Vercel Blob → .data/logs_free.json, logs_strict.json, logs_mixed.json
node tools/playtest/fetch_logs.mjs --inbox    # or the dev server's inbox
node tools/playtest/replay.mjs                # → .data/replayed_free.json + plays_free.csv, and the same for strict
node tools/playtest/analyze.mjs [--all]       # a full report for free mode, then one for strict mode
```

Free and strict are two separate tables at every step: two folders in the store, two log
files, two replays, two spreadsheets (`plays_free.csv`, `plays_strict.csv`, one row per play)
and two reports. Mixed plays (mode switched mid-pond) are kept in their own file and analysed
in neither.

```
```

## Record format (schema 2), one per attempt at a pond

```js
{
  schema: 2,
  id,                       // unique per record (dedupes retried uploads)
  device,                   // anonymous random id, made once per device
  player,                   // tester name as typed, or null
  session: { id, start, pondIndex, sinceStartMs },   // fatigue: ponds before this one, time since session start
  app: { version, bankSig, criteria },               // which build produced the data
  deviceInfo: { kind: 'phone'|'tablet'|'computer', pointer: 'touch'|'mouse', screen: [w, h], dpr, cellPx },
  experience: { frontier, played, tutorialDone, firstPlayDays },
  pond: {
    puzzleId, set,          // set: 'ladder' | 'daily' | 'fish' | playtest set name
    L,                      // ladder pond number or null
    order: { pos, of } | null,   // position in a shuffled play-test set
    attempt,                // 1 = first try at this pond, 2 = after one restart …
    kind,                   // normal | hard | super | special | variety | fish | daily | playtest
    deal: { b, k, i, t, cls, s, tier, dfe } | null,  // ladder: bank, key, index, symmetry t, class, strategy, tier, first-pond-of-day
    prePadReason,           // why a pre-pad was given, or null
    rank, slot, group, tier, P, L4, score,
  },
  board: {                  // EXACTLY as shown: after the symmetry, with pre-pad and pins; cells are r*n+c
    n, regions: [[cell…]…], anchors: [cell…], lilies: [cell…], prePad: [cell…] | null,
    solution: [cell…], start, goal,
  },
  mode: 'free' | 'strict',  // the mode the pond STARTED in (play-screen toggle or tester sheet)
  mixed,                    // true if the mode was switched during the pond: left out of both reports
  modeSwitches: [{ t, to: 'free' | 'strict' }…],
  start, end,               // epoch ms (wall clock), for the date only
  result: 'win' | 'fail' | 'quit',
  heartsLeft, stars,
  taps: [{ t, cell, kind, g?, why?, cells?, id? }],
     // t     ms since start on a monotonic clock (performance.now), never jumps
     // kind  pad | lift | x | clearx | refused | heart | hint | powerup
     // g     gesture: tap | double | drag | long
     // why   refused: 'square' (2×2) | 'count' (patch over its hop) | 'split' (pads not touching) | 'strict'
     // cells hint: the cells it revealed;  id  power-up: shield | life | revive
  away: [[fromT, toT]…],    // app hidden / screen locked, same clock as taps
  messages: [{ t, key }…],  // rule / coach messages the game showed
  pointer: [[t, x, y]…],    // computer only, when the tester switch is on: pointer over the board,
                            // in cell units (x = column + fraction), sampled ≤ 5 times a second
  rating: 'easy' | 'medium' | 'hard' | null,   // the last of the play screen's Easy / Medium / Hard taps
  ratings: [{ t, v }…],     // every rating tap, with its time: did the feeling change mid-pond?
  stuckCell: cell | 'skip' | null,       // "Where were you most stuck?" (after a win)
  guessed: 'yes' | 'no' | 'unsure' | null, // "Did you guess anywhere?"
}
```

## What the replay works out (tools/playtest/replay.mjs)

It rebuilds the board tap by tap. The player's *knowledge* at a moment is their correct marks:
pads on the route and ✕ off it. Wrong marks are tracked separately.

**Every move** (a pad or ✕ that stays):
- right or wrong (wrong pad, or wrong ✕ on a route cell);
- the thinking time before it, with time away removed;
- the technique that proves it from the player's knowledge: Basics (and which rule: Cap, Square,
  Reach, Done), Pairs, Short check, Try it, Try twice, or **unprovable** (held in the head, or a guess);
- depth: the number of easy steps from supposing the opposite to a clash;
- spread: how many cells that clash involved, and how far they lie from the move;
- whether it is provable only if locked pads must lie on the route (the declined fix);
- the ways forward at that moment (cells Basics could settle; if none, cells the easiest trick could);
- whether the board already held a wrong mark.

**Every stuck moment** (thinking time over 3 × the player's median, time away removed):
- real stall (no Basics move available), missed easy move (Basics available, few cells),
  lost (Basics available in 5 or more cells), or stuck on a mistake (a wrong mark on the board);
- how it ended: proven move (and its technique), unprovable move, trial on the board, hint, fail/quit.

**Also:** slips (a mark taken back within 1 s), trials (a pad placed and lifted later, with how
long it stayed and whether it was right), patch timing (first touched, finished, size, two-cell,
on the route), solving direction (frog-first, flower-first, jumping), marking style (✕ per pad to
find), and the solver's own trace on this exact board (stuck moments, L) beside the player's.
