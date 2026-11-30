/* Domino Path — the guided opening, and when it ends.
   -----------------------------------------------------------------------------
   The first ponds are played WITH the player, not just in front of them. The
   guide (guide.js) always knows the next tile and why; this file decides how
   loudly it says so, pond by pond, and keeps the one number that says when it
   can stop: READINESS.

   How loud, by pond (the floor — a struggling player gets one step more):

     lead   ponds 1–2   the hand is on the next tile from the start, the rest of
                        the pond is dimmed, and the reason is under the board.
                        A wrong move is not available. (Meowdoku's tutorial: a
                        finger, a mask, only the target cell live.)
     show   ponds 3–5   the player leads. A short pause lights the patch and
                        says what to look for; a longer one brings the hand.
     nudge  ponds 6–10  the same, after longer pauses.
     watch  11 on       only when properly stuck — for as long as the player is
                        not READY.

   A slip (a rule-breaking tap) skips the wait: the guide answers it at once.

   READINESS is measured on the ponds the guide actually watched. Each cleared
   pond scores how much help it took:

     1    no tile shown, no "Show me", at most one nudge and one slip
     0.5  no tile shown and no "Show me" — the nudges and a few slips were enough
     0    the hand had to show the tile, or the pond was failed

   The player is READY once they have cleared pond GUIDE_MIN (10) and their last
   READY_WINDOW guided ponds average READY_SCORE or better. Until then the guide
   keeps watching, past pond 10 and as far as it takes. Once ready it stays
   ready: it is a graduation, not a mood.

   Everything is localStorage, like progress.js. */

const STORE = 'dominopath.guide.v1';

/** The guided ponds always include 1 to this one, whatever the player does. */
export const GUIDE_MIN = 10;
/** How many recent guided ponds readiness looks at, and the average it needs. */
export const READY_WINDOW = 4;
export const READY_SCORE = 0.75;
/** At least this many scored ponds before anyone is called ready. */
const READY_MIN_PONDS = 3;

/* ------------------------------------------------------------- timings
   Every number the guide waits on, in ms, in one place.

   `look` is the pause (no change to the board) before the patch is lit and the
   guide says what to look for; `show` is the pause before the hand goes on the
   tile. Both are measured on a 5×5 pond and grow with the board (PER_SIZE per
   row above 5): a 7×7 pond simply takes longer to read, and a nudge that
   arrives while the player is still reading is nagging, not help. For the same
   reason the first move of a pond gets READ_GRACE on top — the pond is new,
   and its opening line is still on screen (INTRO_MS).

   For comparison, Meowdoku's only idle prompt waits 20 s (base_game_page.gd
   _idle_hint_delay) and only pulses the hint button. `watch` is that, plus the
   hand if the player is still stuck after the same again. */
export const LEVELS = {
  lead: { name: 'lead', look: 0, show: 0, dim: true },
  show: { name: 'show', look: 4000, show: 8000 },
  nudge: { name: 'nudge', look: 8000, show: 16000 },
  watch: { name: 'watch', look: 20000, show: 40000 },
};
const ORDER = ['watch', 'nudge', 'show', 'lead'];

/** Extra wait per board row above 5 (a 7×7 pond adds two of these). */
const PER_SIZE = { look: 1000, show: 2000 };
/** Extra wait before the first move of a pond: reading time. */
const READ_GRACE = 3000;
/** How long a pond's opening line stays up. */
export const INTRO_MS = 4200;
/* After a slip the guide answers once the rule line under the board has been
   read — never later than this, whatever the level. */
const SLIP = { look: 2400, show: 4500 };
/** On the lead ponds, the hand waits this long after a pad lands before moving
    on, so the pad's arrival (and the praise) is seen first. */
export const LEAD_STEP_MS = 550;

/**
 * The two pauses for this moment of this pond: { look, show } in ms.
 * `n` is the board size, `moved` whether the player has touched the pond yet,
 * `slip` whether the last tap broke a rule.
 */
export function pauses(cfg, { n = 5, moved = true, slip = false } = {}) {
  const extra = Math.max(0, n - 5);
  let look = cfg.look + extra * PER_SIZE.look + (moved ? 0 : READ_GRACE);
  let show = cfg.show + extra * PER_SIZE.show + (moved ? 0 : READ_GRACE);
  // a slip is answered within a breath on every level but `watch`, which only
  // lights the patch sooner — someone that far along can take it from there
  if (slip) {
    look = Math.min(look, SLIP.look);
    if (cfg.name !== 'watch') show = Math.min(show, SLIP.show);
  }
  return { look, show };
}

/* One idea per pond, said as it opens. Ponds 7 and 9 have their own moments
   already (Reveal a Hop; hearts and Second Chance), so their lines only point
   at the help. */
const INTRO = {
  1: 'Lay pads from Mosskip to the crystal ball. Follow the hand.',
  2: 'Each coloured patch holds one hop: two pads side by side.',
  3: 'Your turn to lead. Pause, and I’ll show you the way.',
  4: 'Look for the tile every way to the crystal ball must go through.',
  5: 'A patch that holds its hop is closed, so Mosskip goes round it.',
  6: 'Four pads in a square sink. Keep the route one pad wide.',
  7: 'Stuck? Pause, and I’ll show you the way.',
  8: 'Double-tap a tile to put a cross ✕ on it: a tile Mosskip won’t use.',
  9: 'I’m still watching. Pause and I’ll help.',
  10: 'A bigger pond. Same rules: take it one hop at a time.',
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && Array.isArray(s.history)) return s;
  } catch { /* private mode or a bad save */ }
  return { history: [], ready: false, readyAt: null };
}
function save(s) {
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* private mode */ }
}

/** Score one pond's worth of help (see the top of the file). */
export function pondScore({ result = 'win', looks = 0, shows = 0, asks = 0, slips = 0 }) {
  if (result !== 'win') return 0;
  if (shows > 0 || asks > 0) return 0;
  if (looks <= 1 && slips <= 1) return 1;
  return slips <= 3 ? 0.5 : 0;
}

/**
 * Where the player stands: `score` is the average of the last READY_WINDOW
 * scored ponds (0–1), `ready` the switch that ends the guided opening.
 */
export function readiness() {
  const s = load();
  const recent = s.history.slice(-READY_WINDOW);
  const score = recent.length ? recent.reduce((a, h) => a + h.score, 0) / recent.length : 0;
  return { score, ready: !!s.ready, readyAt: s.readyAt, ponds: s.history.length };
}

export const isReady = () => !!load().ready;

/**
 * How the guide behaves on pond L (1-based), or null when it stays quiet: the
 * player is ready, or the pond is not on the ladder (pass null).
 */
export function guideFor(L) {
  if (!L || L < 1) return null;
  const s = load();
  if (s.ready) return null;
  let name = L <= 2 ? 'lead' : L <= 5 ? 'show' : L <= GUIDE_MIN ? 'nudge' : 'watch';
  // two ponds in a row that needed the hand: come one step closer
  const last = s.history.slice(-2);
  if (name !== 'lead' && last.length === 2 && last.every((h) => h.score === 0)) {
    name = ORDER[Math.min(ORDER.indexOf(name) + 1, ORDER.indexOf('show'))];
  }
  return { ...LEVELS[name], intro: INTRO[L] ?? null };
}

/**
 * A guided pond ended (`result` 'win' or 'fail'). Records how much help it took
 * and returns { score, ready, justReady } — `justReady` is the pond that
 * graduated the player, worth saying out loud.
 */
export function noteGuidedPond(L, level, stats) {
  const s = load();
  if (s.ready) return { score: null, ready: true, justReady: false };
  // the lead ponds show every tile by design, so they say nothing about the player
  if (level === 'lead') return { score: null, ready: false, justReady: false };
  const score = pondScore(stats);
  s.history = [...s.history, {
    L, score, result: stats.result, looks: stats.looks | 0, shows: stats.shows | 0,
    asks: stats.asks | 0, slips: stats.slips | 0, lifts: stats.lifts | 0, ms: stats.ms ?? null,
  }].slice(-20);
  const recent = s.history.slice(-READY_WINDOW);
  const avg = recent.reduce((a, h) => a + h.score, 0) / recent.length;
  const justReady = stats.result === 'win' && L >= GUIDE_MIN
    && s.history.length >= READY_MIN_PONDS && avg >= READY_SCORE;
  if (justReady) { s.ready = true; s.readyAt = L; }
  save(s);
  return { score, ready: s.ready, justReady };
}

/** Testers: start the guided opening over. */
export function resetGuide() {
  save({ history: [], ready: false, readyAt: null });
}
