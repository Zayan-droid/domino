/* Domino Path — when the pond praises a move, and when it keeps quiet.
   -----------------------------------------------------------------------------
   Praise used to arrive on every finished patch, which on a 9×9 pond is a
   dozen times, most of them for hops that took no thought. Praise that
   arrives every time stops being praise. Now it comes for the moments the
   player will remember having, and nothing else:

     breakthrough  the player had been stuck, and the pad that ended it is
                   right. "Stuck" is measured the way the play-test replay
                   measures it (tools/playtest/replay.mjs, a pause well over
                   the player's own pace) with a floor in seconds, since a
                   fast player's 3 s pause is not a stall.
     eureka        a breakthrough whose pad the Basics could not reach from
                   the board as the player had it: it took a Try-it read
                   (guide.js moveRank). The biggest words are kept for this.
     good catch    the player had wrong pads down long enough to be stuck on
                   them (the replay's "stuck on a mistake"), lifted them on
                   their own, and the next pad is right. The tester at pond
                   38 sat 34 s on three wrong pads, cleared them and finished.
     sharp read    a deep pad found without a stall. The rarest by rank (1 of
                   258 right pads in the tester plays needed a Try it from the
                   player's board) but the easiest to land by luck, so it gets
                   the least room: the pond's first praise only, and only
                   after a pond with none.

   This is Meowdoku's thumbs-up system cut to our ponds: its "like" needs
   30–40 s since the last correct cat, at most 2–3 a level, none under 6×6
   and never on the winning cat; its trumpet is for cells only a chain could
   prove (base_game_page.gd:3560-3810). Our pads come about four times as often
   as its cats, so the stall here is scaled to the player's pace rather than
   copied in seconds. The tester plays (tools/playtest/.inbox, 2026-11-25)
   agree with the shape: on 6×6 and 7×7 ponds the thinking is done before the
   first tap and the pads then come fast, so praise there is rare; the real
   stalls, 18–28 s mid-pond, are on 8×8 and up.

   Every praise needs a right pad (on the route — every pond has exactly one)
   on a clean board (no pad off the route, no ✕ on it), no help since the last
   right pad (the guide's hand, Reveal a Hop), nothing else talking under the
   board, and not the pad that wins (the win card speaks for that).

   Pure, like adPolicy.js, and tested the same way: tools/test/praise_policy.mjs. */

/* ------------------------------------------------------------------- numbers */

/** No praise below this board size: the opening ponds have the coach. */
export const MIN_SIZE = 6;

/** A stall is at least this long (ms of active play), by board size… */
export const stallFloorMs = (n) => (n <= 6 ? 10000 : n === 7 ? 12000 : 15000);
/** …and at least this many times the player's pace (the median time between
    their right pads). Meowdoku's 30–40 s sits at about 4× its players' pace. */
export const STALL_X = 4;

/** A sharp read is a deep pad laid after at least this much thought, so a
    quick tap that happens to land on one is not taken for a read. */
export const READ_MS = 1500;

/** At most this many in one pond (Meowdoku: 2 up to 7×7, 3 from 8×8). */
export const perPond = (n) => (n >= 8 ? 3 : 2);
/** And at least this long between two in one pond (Meowdoku's intervals). */
export const gapMs = (n) => (n >= 8 ? 40000 : 30000);

/** On screen this long; the stylesheet's praise-slot animation matches it. */
export const SHOW_MS = 1900;

/* ------------------------------------------------------------------- words
   Short enough for one row of candy letters (WinBanner.jsx breaks a word over
   twelve letters onto two, and the strip under the board has room for one).
   Each says what the player did, not how good they are. */
export const WORDS = {
  eureka: ['Brilliant!', 'What a find!', 'Pure genius!'],
  stall: ['Cracked it!', 'There it is!', 'You got it!'],
  fix: ['Good catch!', 'Nice save!', 'Fixed it!'],
  read: ['Sharp eye!', 'Clever hop!', 'Well spotted'],
};

/** The pause that counts as stuck, for this board and this player. */
export const stallMs = (n, paceMs) => Math.max(stallFloorMs(n), STALL_X * paceMs);

/**
 * Is this move worth praising, and as what? Returns 'eureka' | 'fix' |
 * 'stall' | 'read', or null. Every input is about the moment the pad landed:
 *
 *   right, clean   the pad is on the route; the board held no wrong mark
 *   last           this pad completes the route (the win)
 *   helped         the guide or Reveal a Hop helped since the last right pad
 *   busy           a coach line, lesson or rule picture is up
 *   n              board size
 *   sinceRightMs   active play since the last right pad (or the first move)
 *   thinkMs        active play since the move before this one
 *   rank           guide.js moveRank: 1 Basics, 3 a short check, 4 Try it
 *   retry          the player had a pad on this cell earlier and lifted it
 *   recovered      the player has just lifted wrong pads that sat a stall long
 *   pace           the player's median ms between right pads
 *   count          praise already given this pond
 *   sincePraiseMs  active play since the last one (Infinity if none)
 *   quietBefore    the pond before this one had no praise
 */
export function judge(m) {
  if (!m.right || !m.clean || m.last || m.helped || m.busy) return null;
  if (m.n < MIN_SIZE) return null;
  if (m.count >= perPond(m.n) || m.sincePraiseMs < gapMs(m.n)) return null;
  const stalled = m.sinceRightMs >= stallMs(m.n, m.pace);
  if (stalled && m.rank >= 4) return 'eureka';
  if (m.recovered) return 'fix';
  if (stalled) return 'stall';
  if (m.rank >= 4 && !m.retry && m.thinkMs >= READ_MS && m.count === 0 && m.quietBefore) return 'read';
  return null;
}

/** The next word for a kind, never the one this kind used last. */
const turn = { eureka: 0, stall: 0, fix: 0, read: 0 };
export function wordFor(kind) {
  const pool = WORDS[kind];
  const w = pool[turn[kind] % pool.length];
  turn[kind] += 1;
  return w;
}

/* --------------------------------------------------------------------- pace
   The player's median time between right pads, over their last 40, kept
   across ponds and sessions: a stall is judged against how THIS player plays.
   Until there are five, a typical pace stands in (tester median about 3 s). */
const PACE_KEY = 'dominopath.pace.v1';
const PACE_N = 40;
const PACE_MIN = 5;
export const PACE_DEFAULT = 3000;

let paces = null;
function loadPaces() {
  if (paces) return paces;
  try {
    const v = JSON.parse(localStorage.getItem(PACE_KEY));
    paces = Array.isArray(v) ? v.filter((x) => Number.isFinite(x)).slice(-PACE_N) : [];
  } catch { paces = []; }
  return paces;
}

export function notePace(ms) {
  if (!Number.isFinite(ms) || ms < 0) return;
  const p = loadPaces();
  p.push(Math.round(ms));
  if (p.length > PACE_N) p.splice(0, p.length - PACE_N);
  try { localStorage.setItem(PACE_KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

export function pace() {
  const p = loadPaces();
  if (p.length < PACE_MIN) return PACE_DEFAULT;
  const s = [...p].sort((a, b) => a - b);
  return s[s.length >> 1];
}

/* -------------------------------------------------------------------- ponds
   One record per attempt. `quietBefore` reads the attempt before it, which
   is still being written to when the next one starts, so its count is final. */
let lastPond = null;
export function startPond(level) {
  const p = {
    level,
    n: level.n,
    count: 0,
    firstMoveAt: null,   // active-clock ms of the first move (the opening read ends)
    lastMoveAt: null,
    lastRightAt: null,
    lastPraiseAt: null,
    helped: false,
    tried: new Set(),    // cells that held a pad and were lifted
    dirtySince: null,    // when the board last took a wrong mark it still holds
    recovered: false,    // …and the player cleared it after a stall's worth
    quietBefore: !lastPond || lastPond.count === 0,
  };
  lastPond = p;
  return p;
}

/**
 * Book one move into the attempt `p`: any edit that stays on the board, and a
 * refused tap too (it is a move the player made). `mv` is
 *   { at, cell, pad, lifted, onRoute, dirty, pace }
 * — the active-clock time, the cell (r*n+c), whether it laid a pad or took one
 * up, whether the cell is on the route, whether the board now holds a wrong
 * mark, and the player's pace. A right pad returns what judge() needs from the
 * attempt (the caller adds rank, last and busy) plus `paceSample`, the gap
 * since the last right pad for notePace (null for the first). Anything else
 * returns null.
 */
export function onMove(p, mv) {
  const thinkMs = p.lastMoveAt == null ? 0 : mv.at - p.lastMoveAt;
  if (p.firstMoveAt == null) p.firstMoveAt = mv.at;
  p.lastMoveAt = mv.at;
  if (mv.lifted) p.tried.add(mv.cell);
  // a wrong mark went down, or the player has just cleared the last of them:
  // a recovery when it had sat there for a stall's worth of play
  if (mv.dirty && p.dirtySince == null) { p.dirtySince = mv.at; p.recovered = false; }
  else if (!mv.dirty && p.dirtySince != null) {
    p.recovered = mv.at - p.dirtySince >= stallMs(p.n, mv.pace);
    p.dirtySince = null;
  }
  if (!mv.pad || !mv.onRoute) return null;
  const sinceRightMs = mv.at - (p.lastRightAt ?? p.firstMoveAt);
  const paceSample = p.lastRightAt == null ? null : sinceRightMs;
  p.lastRightAt = mv.at;
  const { helped, recovered } = p;
  p.helped = false;
  p.recovered = false;
  return {
    right: true,
    clean: !mv.dirty,
    helped,
    recovered,
    n: p.n,
    sinceRightMs,
    thinkMs,
    retry: p.tried.has(mv.cell),
    pace: mv.pace,
    count: p.count,
    sincePraiseMs: p.lastPraiseAt == null ? Infinity : mv.at - p.lastPraiseAt,
    quietBefore: p.quietBefore,
    paceSample,
  };
}

/** A praise was shown in attempt `p` at active-clock time `at`. */
export function praised(p, at) {
  p.count += 1;
  p.lastPraiseAt = at;
}

/* -------------------------------------------------------------- the clock
   Time that counts: the pond on screen and playable. A pause sheet, an ad, a
   card over the board or the app in the background all stop it, each under
   its own reason, so one ending does not restart the clock under another. */
export function activeClock(now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
  const held = new Set();
  let off = 0;
  let since = null;
  return {
    now: () => now() - off - (since == null ? 0 : now() - since),
    hold(reason, on) {
      if (on) {
        if (!held.size) since = now();
        held.add(reason);
      } else if (held.delete(reason) && !held.size) {
        off += now() - since;
        since = null;
      }
    },
  };
}
