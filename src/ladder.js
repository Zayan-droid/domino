/* Domino Path — the level ladder, modelled on Meowdoku's main-level system.
   -----------------------------------------------------------------------------
   There is no fixed level list. Like Meowdoku's control strategy, every level
   number L resolves, the first time it is opened, to a puzzle drawn from a bank:

     size     a fixed cycle by level number (SIZES_1_10 / SIZES_11_PLUS — their
              exact numbers, carried onto our 4–8 boards by SIZE_MAP)
     rank     the technique tier R1–R5 (tools/lib/grade.mjs). Comes from the
              player's DDA "strategy" 1–7 (rank + tier N/H), capped by level and
              drawn uniformly from 2..cap once the cap reaches 3
     hard     L ≥ 30 and L % 10 == 0 is forced to R5 (R4 before 51; see RARER BOSSES)
     special  18 fixed level numbers get a fixed curated board instead
     entry    a persistent sequential cursor per (size, rank, tier); when a bank
              runs out it starts over under the next of the 8 board symmetries

   …and the DDA moves the strategy: up after clean wins (2 below L51, 1 after),
   down after fails (1 below L21, 2 after), down after two retried levels in a
   row, and down after a win that needed a retry or a revive. One easier draw is
   handed out on the first level of each day. Every constant below is Meowdoku's
   own, from the recovered code (D:\research2\analysis\LEVEL_SYSTEM.md and the
   files it cites); only the board sizes are mapped onto ours.

   A level, once resolved, keeps its puzzle forever (`assigned`), so retrying or
   replaying it from the map always shows the same board — Meowdoku keeps the
   retry puzzle the same way. All state is localStorage, like progress.js.

   FROM POND 51 (2026-11-11) the boards come from the late banks instead
   (src/lateBank.js, tools/late/build_late.mjs), ranked by how much of the route is
   already locked, and every pond must pass a difficulty floor (src/lateRules.js):
   R3 or harder and enough pads to find. The difficulty adjustment, the easier
   first pond of the day, the pre-pad and the bank fallback all work as before but
   only ever choose among ponds that pass it. Ponds 1–50 are unchanged.
   Since 2026-11-12 R5 and R4-H are THE STANDARD instead (lateRules.js,
   tools/late/build_standard.mjs): measured against the experiment's hardest
   ponds, and always dealt on 9×9. */

import * as banks from './bank.js';
import { LATE_BANK as LATE_BANK_BY_SIZE, LATE_SUPER } from './lateBank.js';
import { LATE_FROM, lateSize, passesFloor, lateMix, drawClass, sizeForClass, STANDARD_SIZE, STANDARD_MAX_FORCED, tierOf } from './lateRules.js';
import { DEV_MODE } from './devmode.js';
import { OPENING } from './openingBank.js';

const BANK = banks.BANK;
const SPECIAL_BANK = banks.SPECIAL_BANK;
/* The Super Hard schedule and the two variety banks are built by the same tool
   but take hours to generate, so the ladder treats them as optional: an absent
   bank falls back to the ordinary (size, rank) draw and the pond still plays.
   The level object says which one actually served it (superHard / variety). */
const SUPER_BANK = banks.SUPER_BANK ?? [];
const VARIETY_BANK = banks.VARIETY_BANK ?? {};
/* The late banks, keyed "L<size>_<rank>" so their keys and cursors can never
   collide with the main banks'. */
const LATE = Object.fromEntries(Object.entries(LATE_BANK_BY_SIZE).map(([k, v]) => ['L' + k, v]));

/* THE OPENING (Zayan, 2026-11-28): ponds 1–25 are fixed boards, the same for
   every player, dealt before any bank — 3×3 for 1–3, 4×4 for 4–8, 5×5 for 9–15,
   6×6 for 16–22 and 7×7 for 23–25, See it through 10, Think ahead from 11, the
   first R3 on 21 (src/openingBank.js, written by tools/build/install_opening.mjs).
   Their boards are taken out of the banks, so the ladder never deals them again,
   and no special or variety pond falls among them. */
export const FIXED_TO = OPENING.length;
const OPENING_IDS = new Set(OPENING.map((e) => e.id));

const STORE = 'dominopath.ladder.v1';

/* ------------------------------------------------- which banks this save knows
   Three things in the saved state point INTO the banks by position: the
   assignment map (which board each pond was dealt), the per-bank cursors, and
   the recent list. Rebuilding the banks re-points every one of them — a pond
   already cleared would open on a different board, and a cursor would resume
   partway through a bank it has never walked.

   Rebuilding is a normal thing to do here (tools/build_banks.mjs), so rather
   than hope nobody notices, the ladder fingerprints the banks it was saved
   against and drops just the references when that changes. The difficulty state
   is the player's, not the bank's, so it survives untouched.

   The fingerprint reads each bank's length and its first and last puzzle ID,
   which is enough to catch a rebuild without walking thousands of entries at
   every page load. */
function bankSignature() {
  let h = 2166136261;
  const eat = (str) => {
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  };
  const ends = (list) => `${list.length}:${list[0]?.id ?? ''}:${list[list.length - 1]?.id ?? ''}`;
  for (const [tag, bank] of [['b', BANK], ['s', SPECIAL_BANK], ['v', VARIETY_BANK]]) {
    for (const k of Object.keys(bank).sort()) eat(`${tag}/${k}/${ends(bank[k])}`);
  }
  eat(`u/${ends(SUPER_BANK)}`);
  // where the late game starts: moving it re-deals like a bank change (51 → 35, 2026-11-18)
  eat(`from/${LATE_FROM}`);
  // the opening's boards (a new opening re-deals the ponds not yet cleared)
  eat(`o/${ends(OPENING)}`);
  for (const k of Object.keys(LATE).sort()) eat(`l/${k}/${ends(LATE[k])}`);
  eat(`ls/${ends(LATE_SUPER)}`);
  return (h >>> 0).toString(36);
}

export const BANK_SIG = bankSignature();

/* ------------------------------------------------------------------- sizes
   Meowdoku's cycle (size_modifier.gd), verbatim. Their boards run 4–12 with 10
   the everyday size, 11 for Super Hard and 12 for the late Daily; ours run 4–9
   with 7 the everyday size. SIZE_MAP keeps that shape: their everyday 10 is our
   7, the one-smaller breathers (8, 9) are 6, and their 12 is our 8.

   Their 11 is our 9, one MORE than their 12 maps to, and that inversion is
   deliberate. Difficulty is felt as solver steps, and a Domino board yields
   fewer steps per cell than a Meowdoku one (one hop per patch, patches of 2–6
   cells): their Super Hard lands at 46 steps against 17 for a normal level,
   nearly 3x, while our 8×8 at R5 reaches only ~22 against 14 — a bump, not a
   boss. 9×9 is the smallest board that carries the spike. */
const SIZES_1_10 = [4, 5, 6, 6, 8, 6, 7, 8, 9, 7];
const SIZES_11_PLUS = [8, 10, 10, 9, 10, 10, 9, 10, 10, 10];
const SIZE_MAP = { 4: 4, 5: 5, 6: 5, 7: 6, 8: 6, 9: 6, 10: 7, 11: 9, 12: 8 };

/* THE GENTLE OPENING (Zayan, 2026-11-28: "further decrease the difficulty of
   the initial 10 levels"). Ponds 1–10 are all R1 (resolveStrategy,
   NO_SEE_IT_FROM; 9 and 10 were R2, 10 a 6×6 special), on these sizes rather
   than the cycle's 4 5 5 5 6 5 6 6 6 6: pond 5 and pond 9, where the hearts
   arrive, are 5×5, and pond 10 is the first bigger pond again before R2 starts
   on 11. Each pond takes the lightest boards in its bank first (lightestFirst).
   Since THE OPENING (later the same day) ponds 1–25 are fixed boards, so these
   sizes and the lightest-first walk only serve if the opening is ever shorter;
   the R1-until-10 and no-R1-from-11 rules hold in the opening as built. */
export const OPENING_TO = 10;
const OPENING_SIZES = [4, 5, 5, 5, 5, 5, 6, 6, 5, 6];

export function meowSize(L) {
  if (L < 1) return 0;
  if (L <= 10) return SIZES_1_10[L - 1];
  return SIZES_11_PLUS[(L - 11) % 10];
}
/** Board size for level L. Super Hard overrides the cycle, as their 11×11 does. */
export function sizeAt(L) {
  if (L >= 1 && L <= FIXED_TO) return OPENING[L - 1].n;
  // from LATE_FROM (35) every board is one size up, HARD and Super Hard on 9×9 (lateRules.js);
  // from BREATHER_8_FROM (35) the 7×7 breathers are 8×8 too, so no pond drops two sizes from a 9×9
  // (NO CLIFFS, see CLASS_PICK)
  if (L >= LATE_FROM) {
    const n = lateSize(SIZE_MAP[meowSize(L)], (isSuperHard(L) || isHard(L)) && !isSpecial(L));
    return L >= BREATHER_8_FROM && n === 7 ? 8 : n;
  }
  if (L >= 1 && L <= OPENING_TO) return OPENING_SIZES[L - 1];
  if (isSuperHard(L) && !isSpecial(L)) return SIZE_MAP[11];
  const n = SIZE_MAP[meowSize(L)];
  // the run-in: no 6×6 breathers just before the late game, so the step into its 8×8 is one size
  return L >= RUN_IN_FROM && n === 6 ? 7 : n;
}

/* --------------------------------------------------------- strategy / rank
   level_data.gd + level_selection_strategy.gd. */
export const strategyToRank = (s) => (s === 5 ? 4 : s === 6 || s === 7 ? 5 : s);
export const strategyToTier = (s) => (s === 5 || s === 7 ? 'H' : 'N');

export function maxStrategyAt(L) {
  if (L >= 201) return 6;
  if (L >= 101) return 5;
  if (L >= LATE_FROM) return 4;
  if (L >= 21) return 3;
  return 2;
}
export const minStrategyAt = (L) => (maxStrategyAt(L) >= 5 ? 2 : 1);

/* From pond 11 no pond is rank 1 (DIFFICULTY_V4.md, review fix 3): a pond that needs
   no thinking at all belongs to the opening (ponds 1–10) only. It was pond 9, the
   end of the no-fail ponds, until THE GENTLE OPENING (2026-11-28). */
export const NO_SEE_IT_FROM = OPENING_TO + 1;

/** Levels 1–10 are R1 outright (THE GENTLE OPENING); from 51 the strategy is at least 2. */
function resolveStrategy(L, cur) {
  if (L <= OPENING_TO) return 1;
  if (L >= LATE_FROM) return Math.max(cur, 2);
  return cur;
}

/* RARER BOSSES (Zayan, 2026-11-12: "make the hard and super hard levels a little
   more rare", then "super hard are more in number than the normal hard", then
   "hard is being introduced later in the game while super hard is in the
   earliest stages"). Meowdoku puts a HARD on every X0 from 21 — but its curated
   specials took 30…100, so its first real HARD was 110 — and a Super Hard on
   every X5 from 35. Here HARD comes FIRST: every X0 from 30, the specials there
   are gone, and before pond 51 a HARD is R4 (what those specials were), R5 after.
   Super Hard starts at 125, after about ten HARDs. From then on every stretch of
   ten ponds (the map's arcs) has exactly ONE boss, in a three-stretch rhythm:
   HARD, HARD, then Super Hard — Super Hard is the rarer one, half the rate of
   HARD, the climax of every thirty ponds. HARD on 30, 40 … 120, 140, 150, 170 …;
   Super Hard on 125, 155, 185 … A skipped slot is an ordinary pond. */
const stretchOf = (L) => Math.floor((L - 1) / 10);
const SUPER_STRETCH = 0;   // stretch % 3 that holds the Super Hard; the other two hold a HARD
const HARD_FIRST = 30;

/** From this pond the late 7×7 breathers are dealt on 8×8 (NO CLIFFS). */
/** From this pond the early 6×6 breathers are dealt on 7×7, so pond 34 → 35 is 7×7 → 8×8, not 6×6 → 8×8
    (Zayan, 2026-11-18). The last stretch of ten before the late game. */
export const RUN_IN_FROM = LATE_FROM - 4;   // 31
export const BREATHER_8_FROM = LATE_FROM;   // was 101, then 51; 51 halved the falls in 51–100 (Zayan, 2026-11-12)

export const isHard = (L) => L >= HARD_FIRST && L % 10 === 0
  && !(L >= SUPER_FIRST && stretchOf(L) % 3 === SUPER_STRETCH);

/* special_provider.gd: these level numbers always get one fixed curated board.
   Ranks are those of the boards Meowdoku puts there; sizes go through SIZE_MAP
   (their specials are mostly 9×9 — one under their everyday size — so ours are
   6×6). Meowdoku's specials on 30, 40 … 100 and 200 are gone: those are HARD
   ponds here (RARER BOSSES). The one on 10 is gone too (an R2 board in the R1
   opening, THE GENTLE OPENING), and the one on 20 (THE OPENING covers 1–25), so
   55 is the first. */
const SPECIAL_LEVELS = {
  55: [7, 4], 62: [8, 3], 75: [9, 4],
  123: [9, 4], 250: [7, 4], 314: [9, 3], 456: [9, 4],
};
export const isSpecial = (L) => L in SPECIAL_LEVELS;

/* --------------------------------------------------- SUPER HARD ponds
   core/super_hard_schedule.gd + context/super_hard_modifier.gd. Every level from
   35 on whose number ends in 5 is Super Hard in every third stretch of ten ponds
   (see RARER BOSSES above): the board is forced to the biggest
   size and the puzzle comes from a dedicated bank taken IN ORDER — no rank draw,
   no DDA, the same nth Super Hard for everyone. It is the only level type whose
   difficulty the player cannot influence, which is what makes it the boss. */
export const SUPER_FIRST = 125;   // Meowdoku: 35; here after the first HARDs (RARER BOSSES)
export const isSuperHard = (L) => L >= SUPER_FIRST && L % 10 === 5 && stretchOf(L) % 3 === SUPER_STRETCH;
/** 125 -> 0, 135 -> 1 … position in the Super Hard schedule (skipped slots leave gaps). */
export const superIndex = (L) => Math.floor((L - SUPER_FIRST) / 10);

/* ------------------------------------------------------ VARIETY ponds
   nl_12100_strategy.gd: ALT_FIRST_TARGET_LEVEL 11, ALT_COOLDOWN_LEVELS 3,
   ALT_BLOCK_SIZE 6. From level 11, a level becomes a variety level when it is
   eligible — not HARD, not Super Hard, not a fixed special — and at least 3
   levels have passed since the last one. The flavour alternates in blocks of 6.

   The cooldown locking into the ten-level cycle is what puts these on the levels
   ending in 1, 4 and 7: the ineligible X0 and X5 push the counter back into
   phase every decade. Nobody chose those positions; they fall out of the rule.

   Meowdoku draws from two banks here (SP_TT special-shape boards and the
   LinkedIn-style bank); ours are the same two ideas as Domino boards:
     shape  a silhouette carved into small patches with large patches around it,
            so the pond reads as drawn rather than dealt
     open   the whole pond in large patches: few patches, many hops each, so the
            deductions come from the route and the 2×2 rule, not from cramping */
export const ALT_FIRST = 11;
export const ALT_COOLDOWN = 3;
export const ALT_BLOCK = 6;
export const VARIETY_FLAVOURS = ['shape', 'open'];

/* Walked once and cached. The walk only ever extends forwards and every test in
   it is a pure function of the level number, so the answer for a given L never
   depends on the order the map happened to ask in. */
const alt = { upto: ALT_FIRST - 1, last: -Infinity, ord: 0, at: new Map() };

/** { ord, flavour } when L is a variety level, else null. */
export function varietyAt(L) {
  if (L < ALT_FIRST || L <= FIXED_TO) return null;
  while (alt.upto < L) {
    const x = ++alt.upto;
    if (x <= FIXED_TO || isSpecial(x) || isSuperHard(x) || isHard(x)) continue;
    if (x - alt.last < ALT_COOLDOWN) continue;
    alt.last = x;
    alt.at.set(x, alt.ord++);
  }
  const ord = alt.at.get(L);
  if (ord === undefined) return null;
  return { ord, flavour: VARIETY_FLAVOURS[Math.floor(ord / ALT_BLOCK) % VARIETY_FLAVOURS.length] };
}

/**
 * What kind of level L is, in the order the selector resolves them. A fixed
 * special board beats everything — which is why 250 is a curated board and not
 * HARD. Meowdoku's own counts over 2000 levels are 18 special, 195 Super Hard,
 * 188 HARD, 596 variety, 1003 normal; ours have fewer bosses and specials on
 * purpose (RARER BOSSES).
 */
export function levelKind(L) {
  if (L <= FIXED_TO) return 'normal';
  if (isSpecial(L)) return 'special';
  if (isSuperHard(L)) return 'super';
  if (isHard(L)) return 'hard';
  if (varietyAt(L)) return 'variety';
  return 'normal';
}

/* --------------------------------------------------------------- the arcs
   Cosmetic stretches of water on the map. Ten ponds each, so every stretch from
   the third on ends on its HARD (or special) pond — Meowdoku's ten-level beat. */
export const ARCS = [
  { name: 'Still shallows', blurb: 'learn the ropes' },
  { name: 'Reed margins', blurb: 'the pond opens up' },
  { name: 'Duckweed drift', blurb: 'pads within easy reach' },
  { name: 'Lily flats', blurb: 'find the long line' },
  { name: 'Willow shade', blurb: 'the pond starts to think' },
  { name: 'Open pond', blurb: 'no more hand-holding' },
  { name: 'Tangled reeds', blurb: 'the trail starts to fork' },
  { name: "Heron's crossing", blurb: 'pick the line and commit' },
  { name: 'Slack pools', blurb: 'nothing moves until you do' },
  { name: 'Deep channels', blurb: 'big boards, longer routes' },
  { name: 'The narrows', blurb: 'every pad has to be earned' },
  { name: 'Otter runs', blurb: 'the route doubles back' },
  { name: 'Peat shallows', blurb: 'dark pools, clear logic' },
  { name: 'Far pools', blurb: 'read the whole pond' },
  { name: 'Drowned meadow', blurb: 'every patch argues' },
  { name: 'Sunken hollows', blurb: 'deep deduction' },
  { name: 'The cold deep', blurb: 'no easy pads left' },
  { name: 'The source', blurb: 'everything you know' },
];
export const ARC_LEN = 10;

/* Every pond (and the Daily) open to play, whatever the player has cleared, and
   the tester buttons on Home — in developer mode only (devmode.js: seven taps on
   Home's scene). The DDA still only reads first clears, so jumping ahead does
   not move the difficulty. */
export const UNLOCK_ALL = DEV_MODE;
/* The testers' strip on the play screen (src/TesterMetrics.jsx): the pond's rank,
   tier, rating and the live DDA state. Developer mode only, like UNLOCK_ALL. */
export const TESTER_METRICS = DEV_MODE;
export const UNLOCKED_CHART = 500;   // ponds the map charts while everything is open
export const arcOf = (L) => Math.floor((L - 1) / ARC_LEN);
/** Name of an arc; the list repeats past the 18th stretch, numbered. */
export function arcName(a) {
  const base = ARCS[a % ARCS.length];
  const lap = Math.floor(a / ARCS.length);
  return lap ? { ...base, name: `${base.name} ${['', 'II', 'III', 'IV', 'V'][lap] ?? lap + 1}` } : base;
}

/** What the map needs to know about level L without resolving its puzzle. */
export function ladderInfo(L) {
  const kind = levelKind(L);
  // from pond 51 a variety slot is a plain late pond (no shaped or open-water boards at the late sizes), so it carries no flavour badge
  const v = kind === 'variety' && L < LATE_FROM ? varietyAt(L) : null;
  return {
    L, n: kind === 'special' ? SIZE_MAP[SPECIAL_LEVELS[L][0]] : sizeAt(L), arc: arcOf(L),
    kind,
    special: kind === 'special',
    hard: kind === 'hard',
    superHard: kind === 'super',
    variety: v ? v.flavour : null,
    tier: kind === 'special' ? 'SPECIAL' : kind === 'super' ? 'SUPER HARD' : kind === 'hard' ? 'HARD' : null,
    tierClass: kind === 'special' ? 'peak'
      : kind === 'super' ? 'super'
      : kind === 'hard' ? 'hard'
      : v ? 'variety' : '',   // the flavour is on .variety, not in this token
  };
}

/* ------------------------------------------------------------------ state */

const BLANK = () => ({
  v: 1,
  bank: BANK_SIG,     // the banks this save was dealt from
  strategy: 1,          // current_strategy
  cleanWins: 0,         // consecutive_clean_wins
  fails: 0,             // consecutive_fails
  retryLevels: 0,       // consecutive_retry_levels
  retryStrategy: 0,     // _retry_tracking_strategy
  pendingDemote: false, // _dda_pending_demote
  lastCls: null,        // the class of the last late pond dealt (NO CLIFFS)
  lastDemote: 0,        // the level a demotion last landed on (a pre-pad trigger)
  winsToFish: 0,        // wins since the last golden-fish pond
  fishDue: false,       // a golden-fish pond is waiting to be offered
  fishSkips: 0,         // golden-fish ponds skipped in a row
  cur: null,            // flags of the level in play: { L, dirty, retried, revived, demoted, dfe }
  dfeDate: null,        // daily_first_easy_date
  cursors: {},          // main_bank_progress: "n_r[_H]" -> { i, t }
  recent: [],           // recent_puzzles: [{ id, L }], newest last, ≤ 100
  assigned: {},          // L -> { b, k, i, t, r, tier, s }
});

export function loadLadder() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return BLANK();
    const st = { ...BLANK(), ...JSON.parse(raw) };
    if (st.bank !== BANK_SIG) {
      // the banks were rebuilt under this save: everything that points into them
      // is stale, everything about the player is not
      st.bank = BANK_SIG;
      st.assigned = {};
      st.cursors = {};
      st.recent = [];
    }
    return st;
  } catch {
    return BLANK();
  }
}
function saveLadder(st) {
  try { localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* private mode */ }
}

const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

/** The per-level flags, reset whenever play moves to a different level. */
function flagsFor(st, L) {
  if (!st.cur || st.cur.L !== L) st.cur = { L, dirty: false, retried: false, revived: false, demoted: false, dfe: false };
  return st.cur;
}

/* --------------------------------------------------------------- the banks */

/* A bank key is "<size>_<rank>" for the main banks and "<flavour>_<size>_<rank>"
   for the two variety banks; the cursor store is keyed the same way (plus "_H"
   for tier H), so a save written before the variety banks existed keeps every
   cursor it had. The Super Hard schedule is a flat list with no key at all. */
const mainKey = (n, r) => n + '_' + r;
const varietyKey = (flavour, n, r) => flavour + '_' + n + '_' + r;
const isVarietyKey = (k) => VARIETY_FLAVOURS.some((f) => k.startsWith(f + '_'));
const lateKey = (n, r) => 'L' + n + '_' + r;
const isLateKey = (k) => k.startsWith('L');
const bankFor = (k) => (isLateKey(k) ? LATE : isVarietyKey(k) ? VARIETY_BANK : BANK);
/** Board size a bank key is for. */
const sizeOfKey = (k) => {
  const parts = k.replace(/^L/, '').split('_');
  return Number(isVarietyKey(k) ? parts[1] : parts[0]);
};
const cursorKey = (k, tier) => k + (tier === 'H' ? '_H' : '');

/* cursor/main_bank_cursor.gd skips a puzzle with "more than 2 single-cell
   regions" as too easy: a one-cell region has nowhere for its cat to go but the
   one cell, so it is a placement the player gets for free. Our free placement is
   a patch of exactly TWO cells — the only hop it can hold is the whole patch, so
   it is read off the board rather than deduced. Same rule, same number. */
export const MAX_FORCED = 2;

const forcedCache = new WeakMap();

/** How many patches of this board have their hop forced by shape alone. */
export function forcedPatches(e) {
  if (e.z !== undefined) return e.z;
  let z = forcedCache.get(e);
  if (z === undefined) {
    const count = new Map();
    for (const ch of e.g) count.set(ch, (count.get(ch) ?? 0) + 1);
    z = 0;
    for (const v of count.values()) if (v === 2) z++;
    forcedCache.set(e, z);
  }
  return z;
}

/**
 * Index list into bank k, filtered by tier ('' = any) and by the free-placement
 * rule. If the filter would leave nothing the unfiltered list comes back instead:
 * an empty pool makes the level unplayable, which is worse than an easy board.
 * From pond 51 the difficulty floor is a hard filter: a board under it is never
 * in the pool, so an empty pool sends the draw on to another bank instead.
 */
function pool(k, tier, L = 0) {
  const list = bankFor(k)[k] ?? [];
  const n = sizeOfKey(k);
  const floored = L >= LATE_FROM;
  const idx = [];
  const loose = [];
  // the standard's 9×9 R5 / R4-H banks allow as many free hops as the ponds
  // that set the standard (lateRules.js STANDARD_MAX_FORCED)
  const cap = isLateKey(k) && n === STANDARD_SIZE ? STANDARD_MAX_FORCED : MAX_FORCED;
  list.forEach((e, at) => {
    if (OPENING_IDS.has(e.id)) return;   // dealt once, in the opening
    if (tier && tier !== tierOf(e)) return;
    if (floored && !passesFloor(e, n, L)) return;
    loose.push(at);
    if (forcedPatches(e) <= cap) idx.push(at);
  });
  return idx.length ? idx : loose;
}

/* THE GENTLE OPENING walks a bank lightest board first: fewest pads left to find,
   then the shortest route. A bank's cursor order is its v4 score, and every R1
   pond scores 0, so among the opening's boards that order was only the
   generator's. No R1 bank is drawn from pond 11 on, so this reorders nothing
   the rest of the ladder sees. */
const weightCache = new Map();

function lightestFirst(k, idx) {
  let w = weightCache.get(k);
  if (!w) {
    w = (bankFor(k)[k] ?? []).map((e) => {
      const locked = new Set([...e.a, ...e.p, e.f, e.w]);
      return [e.s.length - locked.size, e.s.length];
    });
    weightCache.set(k, w);
  }
  return [...idx].sort((a, b) => w[a][0] - w[b][0] || w[a][1] - w[b][1] || a - b);
}

const RECENT_MAX = 100;

/**
 * Take the next entry from a bank: a persistent cursor that walks the bank in
 * order and, at the end, starts again under the next symmetry. A board seen
 * within the last 100 levels is skipped while the cursor has others to offer
 * (puzzle_deduplicator.gd), then taken anyway.
 *
 * "limit" caps how far down the bank the cursor may reach. The banks are sorted
 * by rating, so a limit is a difficulty ceiling (see HARD_RATING_CEILING).
 */
function draw(st, k, tier, L, limit = 0, ns = '') {
  let idx = pool(k, tier, L);
  if (!idx.length) return null;
  if (L <= OPENING_TO) idx = lightestFirst(k, idx);
  if (limit > 0) idx = idx.slice(0, Math.max(1, Math.ceil(idx.length * limit)));
  const ck = cursorKey(k, tier) + ns;
  const cur = st.cursors[ck] ?? { i: 0, t: 0 };
  if (cur.i >= idx.length) cur.i = 0;
  const recent = new Set(st.recent.filter((x) => x.L !== L).map((x) => x.id));
  const budget = Math.min(idx.length, st.recent.length + 1);
  const list = bankFor(k)[k];
  let pick = null;
  for (let tries = 0; tries < budget; tries++) {
    const at = { i: idx[cur.i], t: cur.t };
    cur.i += 1;
    if (cur.i >= idx.length) { cur.i = 0; cur.t = (cur.t + 1) % 8; }
    pick = at;
    if (!recent.has(list[at.i].id)) break;
  }
  st.cursors[ck] = cur;
  return { k, i: pick.i, t: pick.t };
}

/** Relaxation, as in nl_control_strategy: drop the tier, then lower ranks, then higher. */
function drawRelaxed(st, n, r, tier, L, { flavour = null, limit = 0, ns = '' } = {}) {
  const at = (rr) => (flavour ? varietyKey(flavour, n, rr) : mainKey(n, rr));
  const tries = [[r, tier], [r, '']];
  for (let x = r - 1; x >= (L >= NO_SEE_IT_FROM ? 2 : 1); x--) tries.push([x, '']);
  for (let x = r + 1; x <= 5; x++) tries.push([x, '']);
  for (const [rr, tt] of tries) {
    const got = draw(st, at(rr), tt, L, rr === r ? limit : 0, ns);
    if (got) return got;
  }
  // A variety bank that is not built yet (or is thin at this size) falls back to
  // the ordinary pond for the same size and rank: the pond plays, it just does
  // not get its variety flavour.
  if (flavour) return drawRelaxed(st, n, r, tier, L, { limit, ns });
  // level_selector.gd's last resort: the everyday size at R3
  return draw(st, mainKey(7, 3), '', L, 0, ns);
}

/** Which special-bank entry belongs to special level L (fixed by level order). */
function specialEntry(L) {
  const [ms, r] = SPECIAL_LEVELS[L];
  const k = mainKey(SIZE_MAP[ms], r);
  const list = SPECIAL_BANK[k] ?? [];
  const same = Object.keys(SPECIAL_LEVELS).map(Number).sort((a, b) => a - b)
    .filter((x) => mainKey(SIZE_MAP[SPECIAL_LEVELS[x][0]], SPECIAL_LEVELS[x][1]) === k);
  const at = same.indexOf(L);
  if (!list.length) return null;
  return { b: 'special', k, i: at % list.length, t: Math.floor(at / list.length) % 8 };
}

/**
 * The nth Super Hard board, taken straight down the schedule and wrapped under
 * the next symmetry when the bank runs out. No rank draw and no DDA: everyone
 * meets the same 11th Super Hard, which is what lets it be the benchmark.
 */
function superEntry(L) {
  if (!SUPER_BANK.length) return null;
  const ord = superIndex(L);
  return {
    b: 'super', k: 'super',
    i: ord % SUPER_BANK.length,
    t: Math.floor(ord / SUPER_BANK.length) % 8,
  };
}

/* ------------------------------------------------------------ the rank draw
   level_selection_strategy.gd. The cap comes from the level segment; the rank
   itself is a weighted draw under it. From level 52 the cap is 4 and the mix is
   20 % R2 / 30 % R3 / 50 % R4 — and it never changes again, all the way to 2000.
   That weighting is the whole plateau: half of every normal pond from here on is
   R4, because R4 is where the step count jumps and R2/R3 sit close together. */
const RANK_WEIGHTS = {
  2: [[2, 1]],
  3: [[2, 0.3], [3, 0.7]],
  4: [[2, 0.2], [3, 0.3], [4, 0.5]],
};

function drawStrategy(cap) {
  const table = RANK_WEIGHTS[cap];
  if (!table) return cap;
  let roll = Math.random();
  for (const [sv, w] of table) { roll -= w; if (roll <= 0) return sv; }
  return table[table.length - 1][0];
}

/* ----------------------------------------------------- the v6 rules (off)
   Two easings that belong to variants, not to the base rule set this ladder
   follows (12100: the bundled config puts about 93 % of players in the
   121xx–123xx family, and most of that family builds on 12100). They
   are here, switched off, because they are the two knobs the recovered code
   turns when it wants the late game easier, and leaving them out of the file
   would hide that they exist.

   HARD_NEIGHBOUR_EASING  variants 12106–12108: the pond before and/or after a
     HARD one is drawn a rank lower.
   HARD_RATING_CEILING  core/difficulty_v6_rules.gd: a HARD pond's rating may not
     exceed 15133 (levels 101–200), 15838 (201–400), 16454 (401–600). Those are
     the bottom 1.2 %, 7.8 % and 13.4 % of Meowdoku's R5 band, so ours are stated
     as fractions of OUR R5 bank rather than raw numbers — the bank is sorted by
     rating, so a fraction caps the cursor where a rating would. */
export const HARD_NEIGHBOUR_EASING = false;
export const HARD_RATING_CEILING = false;
const HARD_CEILING_BANDS = [[200, 0.012], [400, 0.078], [600, 0.134]];

function hardCeiling(L) {
  if (!HARD_RATING_CEILING || L < 101) return 0;
  for (const [upto, frac] of HARD_CEILING_BANDS) if (L <= upto) return frac;
  return 0;
}

const nearHard = (L) => isHard(L - 1) || isHard(L + 1);

/**
 * Pick the puzzle for level L — the control strategy's order: special board,
 * Super Hard schedule, HARD rule, strategy draw, daily-first easing, tier
 * fallback, variety swap, then the bank cursor.
 */
function select(st, L) {
  if (L <= FIXED_TO) {
    const e = OPENING[L - 1];
    return { b: 'opening', i: L - 1, t: 0, r: e.r, tier: tierOf(e), s: 0 };
  }
  const n = sizeAt(L);
  const kind = levelKind(L);
  if (L >= LATE_FROM) return selectLate(st, L, n, kind);

  if (kind === 'special') {
    const sp = specialEntry(L);
    if (sp) return { ...sp, r: SPECIAL_LEVELS[L][1], tier: 'N', s: 0 };
  }
  if (kind === 'super') {
    const sh = superEntry(L);
    if (sh) {
      const e = SUPER_BANK[sh.i];
      return { ...sh, r: e.r, tier: tierOf(e), s: 0 };
    }
    // no Super Hard bank built yet: the biggest board at R5 is the nearest thing
    const got = drawRelaxed(st, n, 5, 'N', L);
    if (!got) return null;
    const e = BANK[got.k][got.i];
    return { ...got, b: 'main', r: e.r, tier: tierOf(e), s: 0 };
  }

  let strategy = 0, rank, tier, limit = 0;
  if (kind === 'hard') {
    // before 51 a HARD is R4, the rank of the curated specials it replaced (RARER BOSSES)
    rank = L < LATE_FROM ? 4 : 5; tier = 'N';
    limit = hardCeiling(L);
  } else {
    // strategy_modifier.gd apply_normal
    if (L >= LATE_FROM && st.strategy < 2) st.strategy = 2;
    strategy = resolveStrategy(L, st.strategy);
    strategy = Math.min(strategy, L >= LATE_FROM ? 4 : L >= 21 ? 3 : 2);
    if (strategy >= 3) strategy = drawStrategy(strategy);

    const f = flagsFor(st, L);
    // daily_first_easy_modifier.gd: one notch easier, once a day
    const floorStrategy = L >= NO_SEE_IT_FROM ? 2 : 1;
    if (strategy < floorStrategy) strategy = floorStrategy;
    if (st.dfeDate !== today() && strategy > floorStrategy) {
      strategy -= 1;
      st.dfeDate = today();
      f.dfe = true;
    }
    // variants 12106–12108, off by default
    if (HARD_NEIGHBOUR_EASING && nearHard(L) && strategy > floorStrategy) strategy -= 1;

    rank = strategyToRank(strategy);
    tier = strategyToTier(strategy);
    // tier_fallback_modifier.gd
    if (tier === 'N' && !pool(mainKey(n, rank), 'N').length) tier = '';
  }

  const flavour = kind === 'variety' ? varietyAt(L).flavour : null;
  const got = drawRelaxed(st, n, rank, tier, L, { flavour, limit });
  if (!got) return null;
  const e = bankFor(got.k)[got.k][got.i];
  return {
    ...got,
    b: isVarietyKey(got.k) ? 'variety' : 'main',
    r: e.r, tier: tierOf(e), s: strategy,
  };
}

/* ---------------------------------------------------------- from pond 51
   The same order as select(): special board, Super Hard schedule, HARD rule,
   then the mix. A normal or variety slot draws its class from lateMix (R3, R4,
   R4-H, R5); every step the difficulty adjustment sits below this stretch's
   ceiling, and the easier first pond of the day, shifts it one class easier —
   never below R3, which is the floor. A curated special under the floor gives
   its slot to a late pond of the same size.

   NO CLIFFS (Zayan, 2026-11-12, after the flow check in tools/flow/): a normal
   pond is never more than ONE class below the last pond dealt (a boss counts as
   R5), so R5 → R4-H → R4 → R3 is a slope, not a drop from a 9×9 R5 to a 7×7 R3.
   It applies after the easings, so the difficulty adjustment and the easier first
   pond of the day still ease — one step at a time. Measured on 300 simulated
   players: abrupt falls (a pond under 60 % of what the player has just been
   solving) 11.9 % → 7.5 % from pond 201 on its own, 2.1 % with the 8×8 breathers
   (sizeAt). */
/* R4-H takes the whole 9×9 Work it out bank (key 9_4), tier '' — on the old banks
   every 9_4 pond is R4-H anyway, and a v4 9_4 holds nothing else (DIFFICULTY_V4.md,
   section 6). R4 takes the whole 8×8 Work it out bank (8_4) for the same reason; R5
   takes tier N: the Boss tier H is the Super Hard bank. */
const CLASS_PICK = { R3: [3, ''], R4: [4, ''], R4H: [4, ''], R5: [5, 'N'] };
const CLASS_ORDER = ['R3', 'R4', 'R4H', 'R5'];

/** Rank r (tier '' | 'N' | 'H') from the late banks, relaxed but never under the floor. */
function lateDraw(st, n, r, tier, L, { ns = '' } = {}) {
  const tries = [[r, tier], [r, '']];
  for (let x = r - 1; x >= 3; x--) tries.push([x, '']);
  for (let x = r + 1; x <= 5; x++) tries.push([x, '']);
  for (const [rr, tt] of tries) { const got = draw(st, lateKey(n, rr), tt, L, 0, ns); if (got) return got; }
  // nothing of this size passes: the everyday size from 51 does
  return n === 8 ? null : lateDraw(st, 8, r, tier, L, { ns });
}

function selectLate(st, L, n, kind) {
  if (kind === 'special') {
    const sp = specialEntry(L);
    if (sp && passesFloor(SPECIAL_BANK[sp.k][sp.i], sizeOfKey(sp.k), L)) return { ...sp, r: SPECIAL_LEVELS[L][1], tier: 'N', s: 0 };
  }
  if (kind === 'super' && LATE_SUPER.length) {
    st.lastCls = 'R5';
    const ord = superIndex(L);
    return { b: 'lsuper', k: 'lsuper', i: ord % LATE_SUPER.length, t: Math.floor(ord / LATE_SUPER.length) % 8, r: 5, tier: 'N', s: 0 };
  }
  let strategy = 0, cls;
  if (kind === 'hard') {
    cls = 'R5';
  } else {
    if (st.strategy < 2) st.strategy = 2;
    strategy = st.strategy;
    let easier = Math.max(0, maxStrategyAt(L) - strategy);
    const f = flagsFor(st, L);
    // daily_first_easy_modifier.gd: one class easier, once a day
    if (st.dfeDate !== today()) { easier += 1; st.dfeDate = today(); f.dfe = true; }
    cls = drawClass(lateMix(L, easier), Math.random());
    // NO CLIFFS: at most one class below the last pond
    const floorAt = CLASS_ORDER.indexOf(st.lastCls) - 1;
    if (st.lastCls && CLASS_ORDER.indexOf(cls) < floorAt) cls = CLASS_ORDER[floorAt];
    // the first late pond follows a 7×7 (RUN_IN_FROM): R4-H and R5 would make it 9×9, two sizes up
    if (L === LATE_FROM && CLASS_ORDER.indexOf(cls) > CLASS_ORDER.indexOf('R4')) cls = 'R4';
  }
  const [r, tier] = CLASS_PICK[cls];
  st.lastCls = cls;
  // variety slots included: there are no shaped or open-water boards at the late sizes.
  // R5 and R4-H are always 9×9, whatever the slot's size (lateRules.js, the standard).
  const got = lateDraw(st, sizeForClass(cls, n), r, tier, L);
  if (!got) return null;
  const e = bankFor(got.k)[got.k][got.i];
  return { ...got, b: 'late', r: e.r, tier: tierOf(e), s: strategy, cls };
}

/* ------------------------------------------------------------- the boards */

/** A per-cell mask string, turned under symmetry t so it still fits the board. */
function maskUnder(sm, n, t) {
  const out = new Array(n * n).fill('0');
  for (let i = 0; i < sm.length; i++) {
    if (sm[i] !== '1') continue;
    const [r, c] = mapCell(n, t, [(i / n) | 0, i % n]);
    out[r * n + c] = '1';
  }
  return out.join('');
}

function mapCell(n, t, [r, c]) {
  let rr = r, cc = c;
  if (t >= 4) cc = n - 1 - cc;
  for (let k = 0; k < t % 4; k++) [rr, cc] = [cc, n - 1 - rr];
  return [rr, cc];
}

/* -------------------------------------------------------------- the pre-pad
   core/pre_cat_decider.gd + game_page.gd:4856, default on for everyone
   (pre_cat = ALWAYS). One hop is already down when the pond opens — on the patch
   the easy techniques cannot settle, so what it removes is the hardest OPENING
   move. Which board the player gets does not change; only the way in does.

   Three triggers, every one of them a moment the player has just had a hard
   time: the pond before this was HARD or Super Hard, they are on a run of fails,
   or the DDA has just stepped them down. It is never announced — a pad is
   already there, and that is all. The patch it belongs to is worked out at bank
   build time and stored as "pc"; a board the easy techniques fully settle has no
   "pc" at all, which is also how the "this pond is R3+" condition enforces
   itself: there is nothing to pre-place on an easy pond. */
export function prePadReason(st, L) {
  const prev = L - 1;
  if (prev >= 1 && (isHard(prev) || isSuperHard(prev))) return 'after-hard';
  if (st.fails >= 1) return 'fail-streak';
  if (st.lastDemote && st.lastDemote >= L - 1) return 'demoted';
  return null;
}

/** A bank entry as a playable level, under symmetry t. */
function materialize(e, n, t, pre = false) {
  const cell = (i) => mapCell(n, t, [(i / n) | 0, i % n]);
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  // The pre-pad joins the anchors, so it arrives on the board already locked —
  // the same standing a prefilled cell has in Meowdoku. It is listed separately
  // as well, so the pond can animate it in (their reveal effect).
  const pad = pre && e.pc ? e.pc.map(cell) : null;
  const anchors = e.a.map(cell);
  return {
    n,
    regions,
    anchors: pad ? [...anchors, ...pad] : anchors,
    prePad: pad,
    lilies: e.p.map(cell),
    solution: e.s.map(cell),
    start: cell(e.f),
    goal: cell(e.w),
    rank: e.r,
    rating: e.x,
    // v4 entries: [rank 1–4, thinking moves, score] (DIFFICULTY_V4.md); null on old banks
    v4: e.v4 ?? null,
    puzzleId: e.id,
    // the silhouette of a shaped variety pond, for the board to shade the water
    shapeMask: e.sm ? maskUnder(e.sm, n, t) : null,
    shape: e.sh ?? null,
  };
}

/* Which bank an assignment points into, and the board size it implies. Saves
   written before the Super Hard and variety banks existed carry "sp" instead of
   "b", so that spelling is still understood. */
function bankEntry(a) {
  const b = a.b ?? (a.sp ? 'special' : 'main');
  if (b === 'super') {
    const e = SUPER_BANK[a.i];
    return e ? { e, n: e.n ?? SIZE_MAP[11] } : null;
  }
  if (b === 'lsuper') {
    const e = LATE_SUPER[a.i];
    return e ? { e, n: e.n ?? SIZE_MAP[11] } : null;
  }
  if (b === 'opening') {
    const e = OPENING[a.i];
    return e ? { e, n: e.n } : null;
  }
  const bank = b === 'special' ? SPECIAL_BANK : b === 'variety' ? VARIETY_BANK : b === 'late' ? LATE : BANK;
  const e = bank[a.k]?.[a.i];
  if (!e) return null;
  return { e, n: sizeOfKey(a.k) };
}

function levelFrom(a, L, pre = false) {
  const got = bankEntry(a);
  if (!got) return null;
  const { e, n } = got;
  return {
    ...materialize(e, n, a.t, pre),
    ...ladderInfo(L),
    n,
    tier2: a.tier,
    strategy: a.s,
    // how the ladder dealt it, for the testers' play log: bank, key, index, the
    // board symmetry t, the late class drawn, and whether it was the easier first
    // pond of the day
    deal: { b: a.b ?? (a.sp ? 'special' : 'main'), k: a.k, i: a.i, t: a.t, cls: a.cls ?? null, s: a.s ?? 0, tier: a.tier ?? null, dfe: dfeOn(L) },
  };
}

/** Was pond L dealt as the easier first pond of the day? (read-only, for the deal note) */
function dfeOn(L) {
  const cur = loadLadder().cur;
  return !!(cur && cur.L === L && cur.dfe);
}

/**
 * The playable puzzle for level L (1-based). Resolved on first call and stored,
 * so this is idempotent: every later call — a retry, a replay from the map, a
 * StrictMode double render — returns the same board.
 */
export function levelAt(L) {
  const st = loadLadder();
  let a = st.assigned[L];
  if (!a || !levelFrom(a, L)) {
    a = select(st, L);
    if (!a) return null;
    st.assigned[L] = a;
    const got = bankEntry(a);
    if (got) st.recent = [...st.recent.filter((x) => x.L !== L), { id: got.e.id, L }].slice(-RECENT_MAX);
    saveLadder(st);
  }
  // The BOARD is fixed for good; the way in is not. The pre-pad is read from the
  // difficulty state every time the pond opens, so a player who comes back to an
  // old pond after a bad run gets the same help there as anywhere else.
  let reason = prePadReason(st, L);
  // from pond 51 the hop is only handed over if the pond still passes the floor with it down
  if (reason && L >= LATE_FROM) {
    const got = bankEntry(a);
    if (!got || !got.e.pc || !passesFloor(got.e, got.n, L, got.e.pc.length)) reason = null;
  }
  const lv = levelFrom(a, L, !!reason);
  return lv && { ...lv, prePadReason: lv.prePad ? reason : null };
}

/* ------------------------------------------------------------------- DDA
   game_state.gd. "Dirty" = anything that makes a win not clean: a hint, a
   power-up, a restart, a fail. */

/** A hint, a power-up or a restart was used on level L. */
export function noteDirty(L) {
  const st = loadLadder();
  flagsFor(st, L).dirty = true;
  saveLadder(st);
}

/** The player spent a revive (continue after running out of hearts) on L. */
export function noteRevive(L) {
  const st = loadLadder();
  const f = flagsFor(st, L);
  f.dirty = true;
  f.revived = true;
  saveLadder(st);
}

/** _apply_level_failed: the hearts ran out on level L. */
export function noteFail(L) {
  const st = loadLadder();
  const f = flagsFor(st, L);
  f.retried = true;
  f.dirty = true;
  if (L >= 6) { st.cleanWins = 0; st.fails += 1; }
  saveLadder(st);
}

/**
 * One step down, deferred past the next pond when that one is HARD, Super Hard
 * or special: a demotion must never be the thing that eases a boss, because the
 * boss is the benchmark the player is measuring themselves against.
 */
function stepDown(st, f, L, min) {
  const next = L + 1;
  if (isHard(next) || isSuperHard(next) || isSpecial(next)) { st.pendingDemote = true; return; }
  st.strategy = Math.max(min, st.strategy - 1);
  f.demoted = true;
}

/**
 * Level L was won. `first` = this is the furthest level, not a replay — the DDA
 * only reads first clears, as Meowdoku (where a won level cannot be replayed).
 * Returns the strategy before and after, for debugging.
 */
export function noteWin(L, { first = true } = {}) {
  const st = loadLadder();
  const f = flagsFor(st, L);
  const before = st.strategy;
  // a step down deferred by an EARLIER win; one deferred by this win waits for the boss
  const wasPending = st.pendingDemote;
  if (first && L >= 6) {
    const max = maxStrategyAt(L);
    const min = minStrategyAt(L);
    const winThreshold = L >= LATE_FROM ? 1 : 2;
    if (!f.dirty) {
      st.cleanWins += 1;
      if (st.cleanWins >= winThreshold && st.strategy < max) { st.strategy += 1; st.cleanWins = 0; }
    } else {
      st.cleanWins = 0;
    }
    /* "Two fails in a row" counts two PONDS in a row that needed a retry. The
       reset below used to run on every win, which made the rule unreachable: a
       failed pond is always won on the next attempt, so the counter was wiped
       back to zero before it could ever reach two. Only a pond cleared without
       failing breaks the run. */
    const failThreshold = L >= 21 ? 2 : 1;
    if (st.fails >= failThreshold && st.strategy > min && !f.demoted) {
      stepDown(st, f, L, min);
      st.fails = 0;
    } else if (!f.retried) {
      st.fails = 0;
    }

    /* _dda_apply_demote_on_won. The DDA table is explicit for every segment:
       demotion wants "2 fails in a row, OR 2 retried levels in a row". This used
       to ALSO step down on any single retry, which both duplicated the rule
       below and made it unreachable — a first retry demoted outright, so the
       counter never saw a second.

       The cost was not subtle. A struggling player took a demotion on roughly
       every retried pond, which pulled them down to a rank mix of 50/32/16
       against everyone else's 20/30/50 — the game quietly becoming a different,
       easier game for the people having the hardest time. Meowdoku does the
       opposite on purpose: almost everyone meets the same ponds, and what varies
       between players is how often they fail them. */
    /* Only a step down deferred by an earlier win. Checking st.pendingDemote alone
       (until 2026-11-12) applied the one stepDown had just deferred in this very
       call, so the step landed BEFORE the boss and earned it a "demoted" pre-pad —
       the flow check (tools/flow/) found 9.7 % of bosses eased that way. */
    const bossNext = isHard(L + 1) || isSuperHard(L + 1) || isSpecial(L + 1);   // keep waiting past it
    if (!f.dfe && wasPending && st.pendingDemote && !f.demoted && !bossNext) {
      st.strategy = Math.max(min, st.strategy - 1);
      st.pendingDemote = false;
      f.demoted = true;
    }

    if (L >= 21 && !f.dfe) {
      if (f.retried || f.revived) {
        if (st.strategy === st.retryStrategy) {
          st.retryLevels += 1;
          if (st.retryLevels >= 2 && st.strategy > min && !f.demoted) {
            stepDown(st, f, L, min);
            st.retryLevels = 0; st.retryStrategy = 0;
          }
        } else {
          st.retryLevels = 1; st.retryStrategy = st.strategy;
        }
      } else {
        st.retryLevels = 0; st.retryStrategy = 0;
      }
    }

    // a step down is one of the three things that earns the next pond a pre-pad
    if (f.demoted) st.lastDemote = L;

    // golden fish: every fourth win from level 51 (see the section below)
    if (L >= FISH_FROM) {
      st.winsToFish += 1;
      if (st.winsToFish >= FISH_EVERY) { st.winsToFish = 0; st.fishDue = true; }
    }
  }
  st.cur = null;
  saveLadder(st);
  return { before, after: st.strategy };
}

/* ----------------------------------------------------------- golden fish
   From level 51, every fourth win hands over a bonus pond: ONE heart instead of
   three, no level number of its own, and worth five times the league points. It
   is the one place the game puts real stakes on a single move — and because it
   sits outside the ladder, losing it costs nothing but the points.

   Offered on the win screen, where it can also be turned down; two refusals in a
   row and the game stops asking for a while (their skip-suppression variant).
   A revive on a golden fish gives back one heart, not three. */
export const FISH_FROM = LATE_FROM;
export const FISH_EVERY = 4;
export const FISH_POINTS = 5;
export const FISH_HEARTS = 1;
export const FISH_SKIP_SUPPRESS = 2;

/** Is a golden-fish pond waiting to be offered? */
export function goldenFishDue(st = loadLadder()) {
  return !!st.fishDue && st.fishSkips < FISH_SKIP_SUPPRESS;
}

/**
 * The bonus board: the everyday size at the rank the player is currently being
 * dealt, drawn from its own cursor so a bonus pond never costs the main ladder a
 * board. Marked so the pond can show one heart and the 5x badge.
 */
export function goldenFishLevel() {
  const st = loadLadder();
  // fish ponds start at 51, so they take the late banks, the late everyday size
  // and the floor of the furthest pond the player has been dealt
  const L = Math.max(LATE_FROM, ...Object.keys(st.assigned).map(Number));
  const cls = drawClass(lateMix(L, Math.max(0, maxStrategyAt(L) - st.strategy)), Math.random());
  const n = sizeForClass(cls, lateSize(SIZE_MAP[10], false));
  const [rank, tier] = CLASS_PICK[cls];
  const got = lateDraw(st, n, rank, tier, L, { ns: '#fish' });
  if (!got) return null;
  saveLadder(st);
  const e = bankFor(got.k)[got.k][got.i];
  return {
    ...materialize(e, n, got.t),
    n,
    arc: 0,
    kind: 'fish',
    fish: true,
    hearts: FISH_HEARTS,
    points: FISH_POINTS,
    tier: 'GOLDEN FISH',
    tierClass: 'fish',
    special: false, hard: false, superHard: false, variety: null,
    rank: e.r,
  };
}

/** The fish pond was played or turned down. A refusal is counted; playing clears. */
export function clearGoldenFish({ skipped = false } = {}) {
  const st = loadLadder();
  st.fishDue = false;
  st.fishSkips = skipped ? (st.fishSkips || 0) + 1 : 0;
  saveLadder(st);
}

/* ---------------------------------------------------------------- the Daily
   daily_entry_state.gd / daily_game_page.gd: open once the player reaches level
   21; the board is fixed by the date — everyone gets the same one — from the
   everyday size at R3 (to level 100), R4 (to 200), then the big board at R4. */
export const DAILY_UNLOCK = 21;
const DAILY_EPOCH = Date.UTC(2026, 3, 21);   // 2026-04-21, Meowdoku's day 0

export function dailyLevel(frontierL, d = new Date()) {
  let k = frontierL <= 100 ? '7_3' : frontierL <= 200 ? '7_4' : '8_4';
  let list;
  if (frontierL >= LATE_FROM) {
    // past 50 the Daily meets the floor too, from the late banks, on the late everyday size
    k = frontierL <= 100 ? 'L8_3' : 'L8_4';
    list = (LATE[k] ?? []).filter((e) => (k !== 'L8_4' || tierOf(e) !== 'H') && passesFloor(e, sizeOfKey(k), frontierL));
  }
  if (!list?.length) {
    k = k.replace(/^L/, '');
    const all = BANK[k] ?? BANK['7_3'];
    list = k === '8_4' ? all.filter((e) => tierOf(e) !== 'H') : all;
  }
  const day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAILY_EPOCH) / 86400000);
  const virtual = ((day % (list.length * 8)) + list.length * 8) % (list.length * 8);
  const t = Math.floor(virtual / list.length);
  const e = list[virtual % list.length];
  const n = sizeOfKey(k);
  return { ...materialize(e, n, t), n, arc: 0, tier: null, tierClass: '', special: false, hard: false };
}
