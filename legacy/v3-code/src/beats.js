/* Domino Path — the words and thresholds that make difficulty FELT.
   -----------------------------------------------------------------------------
   The teardown's sharpest finding is that Meowdoku's difficulty plateaus at
   about level 52 and never climbs again — a normal level at 1,800 is
   statistically the same as one at 80. What stops that feeling flat is not the
   puzzles. It is four moments of presentation, and this file is all four:

     before   a HARD pond is labelled HARD, gets its own button styling and its
              own toast, and a Super Hard pond arrives on a visibly bigger board
     going well  three patches in a row starts a voiced ladder that climbs one
              step per patch, from "Nice" to "Breathtaking"
     going badly  a slip draws conflict lines and a frustrated frog; the last
              heart gets a one-time warning
     after    a win is graded against the tap count, and the praise escalates

   None of it changes the board. All of it changes what the board feels like, and
   that is the mechanism the whole plateau rests on.

   Where Meowdoku invents a number to flatter the player, this file does not —
   see league.percentile for the one comparison we actually make. */

/* ------------------------------------------------------------ combo ladder
   combo_voice_config.gd:37-48, verbatim and in their order. It starts at three
   correct patches in a row and climbs one rung per patch after that; a slip
   resets it to nothing. Ten rungs is more than almost anyone will see, which is
   the point — the top of the ladder has to feel like it was earned. */
export const COMBO_WORDS = [
  'Nice', 'Great', 'Perfect', 'Excellent', 'Amazing',
  'Unbelievable', 'Unreal', 'Insane', 'Epic', 'Breathtaking',
];

/** The combo starts speaking at three in a row (COMBO_VOICE_FROM). */
export const COMBO_FROM = 3;

/** The word for a run of n patches, or null while the run is too short. */
export function comboWord(n) {
  if (n < COMBO_FROM) return null;
  return COMBO_WORDS[Math.min(n - COMBO_FROM, COMBO_WORDS.length - 1)];
}

/* --------------------------------------------------------------- the score
   Each correct patch scores 576 + 96 per combo step, capped at 1,440 — so a
   long run is worth two and a half times a cold start, and a slip that resets
   the run costs more than the patch. */
export const SCORE_BASE = 576;
export const SCORE_STEP = 96;
export const SCORE_CAP = 1440;

export function patchScore(comboStep = 0) {
  return Math.min(SCORE_CAP, SCORE_BASE + SCORE_STEP * comboStep);
}

/* --------------------------------------------------------- before the pond
   normal_start_toast / hard_button_config.gd. A pond announces itself before it
   is touched. The Super Hard line leans on the board size, which is the one
   thing the player can see at a glance. */
export const START_TOAST = {
  normal: null,
  variety: {
    shape: 'There’s a shape in this water.',
    open: 'Wide open water — few patches, lots of room.',
  },
  hard: 'HARD pond. Take your time.',
  super: 'SUPER HARD. The biggest pond there is.',
  special: 'A rare pond. This one is hand-picked.',
  fish: 'Golden fish — one heart, five times the points.',
};

/** The line a pond opens with, or null for an ordinary one. */
export function startToast(level) {
  if (!level) return null;
  if (level.fish) return START_TOAST.fish;
  if (level.special) return START_TOAST.special;
  if (level.superHard) return START_TOAST.super;
  if (level.hard) return START_TOAST.hard;
  if (level.variety) return START_TOAST.variety[level.variety] ?? null;
  return START_TOAST.normal;
}

/** The badge a pond carries on the HUD, with the class that styles it. */
export function badgeFor(level) {
  if (!level) return null;
  if (level.fish) return { text: 'GOLDEN FISH', cls: 'fish' };
  if (level.special) return { text: 'SPECIAL', cls: 'peak' };
  if (level.superHard) return { text: 'SUPER HARD', cls: 'super' };
  if (level.hard) return { text: 'HARD', cls: 'hard' };
  if (level.variety === 'shape') return { text: 'SHAPED', cls: 'variety' };
  if (level.variety === 'open') return { text: 'OPEN WATER', cls: 'variety' };
  return null;
}

/* ---------------------------------------------------------- when it goes badly
   game_page.gd:3810-3830. Shown ONCE per attempt, on the last heart, and never
   again — a warning that repeats is just noise, and the player can already see
   the hearts. */
export const LAST_CHANCE = 'One heart left.';

/* error_catface / misplace_reaction = CONFLICT: a slip gets a face, and the
   faces are different so a run of slips does not read as the same beat twice. */
export const SLIP_FACES = ['😾', '🙀', '😿'];
export const slipFace = (n) => SLIP_FACES[Math.min(n, SLIP_FACES.length - 1)];

/* ------------------------------------------------------------ after the pond
   The win toast grades the solve by TAPS — the one thing we can count exactly.
   A pond solved in exactly as many taps as it has pads to find is PERFECT; their
   thresholds are a step above that and a step above again (8×8: 25 / 32 against
   a floor of about 20). Ours are the same shape, expressed as a fraction of the
   minimum so they hold at every board size. */
export const TAP_TIERS = [
  { over: 0, text: 'PERFECT', cls: 'perfect' },
  { over: 0.25, text: 'Top 5% — barely a wasted tap', cls: 'great' },
  { over: 0.6, text: 'Top 10% — tidy work', cls: 'good' },
];

/**
 * Grade a solve on taps. `need` is how many pads the pond left to find, `taps`
 * is how many the player actually spent. Returns null for an ordinary solve —
 * praise that arrives every time stops being praise.
 */
export function tapToast(need, taps) {
  if (!need || !Number.isFinite(taps) || taps < need) return null;
  const over = (taps - need) / need;
  let best = null;
  for (const t of TAP_TIERS) if (over <= t.over) { best = t; break; }
  return best;
}

/* The praise ladder, by how well the pond went. Meowdoku moves through plain →
   perceptive → intelligent → brilliant and keeps separate pools for Hard, Super
   Hard and no-mistake wins, so the same words never cover a scrape and a rout. */
const PRAISE = {
  plain: ['Across.', 'The frog is over.', 'Done.'],
  clean: ['Not a wasted hop.', 'Read it straight through.', 'Clean crossing.'],
  hard: ['That was a HARD pond.', 'Hard water, crossed.'],
  super: ['SUPER HARD. Crossed.', 'The biggest pond there is — crossed.'],
  scrape: ['Close one.', 'Made it, just.'],
};

/** The line the win screen opens with. `pick` keeps it stable for one solve. */
export function winPraise(level, { flawless = false, hearts = 3, pick = 0 } = {}) {
  const pool = level?.superHard ? PRAISE.super
    : level?.hard ? PRAISE.hard
      : hearts <= 1 ? PRAISE.scrape
        : flawless ? PRAISE.clean
          : PRAISE.plain;
  return pool[pick % pool.length];
}
