/* Domino Path — the v4 difficulty criteria: the one place a pond is judged.
   -----------------------------------------------------------------------------
   DIFFICULTY_V4.md (2026-11-16): the v4 spec plus the fixes from its review
   (V4_SPEC_REVIEW.md). The solver has three jobs: prove one route (the builders
   and verifiers do that with tools/lib/route.mjs), give the pond a rank, and
   reject ponds that are too mechanical.

   Every number comes from the depth trace (tools/depth/trace.mjs) of the pond as
   dealt: frog, flower and locked pads, no pre-pad. A THINKING MOVE is a stuck
   moment whose trick and Basics cascade put at least one pad down.

     P      pads to find: route cells − locked cells
     L      thinking moves
     D      L ÷ P, the gate against "long but mechanical"
     R      rank, from the hardest trick among THINKING moves (review fix 2: a
            trick that only finds water does not set the rank). 1 See it (never
            stuck), 2 Think ahead (Pairs, Short check), 3 Work it out (Try it),
            4 Boss (Try twice)
     Score  Pairs 1 · Short check 2 · Try it 3 · Try twice 4, over thinking moves;
            orders a class and picks its tier H (top 30 %)

   The gates (judge):
     rank   the pond is filed under the rank it gets; rank 1 has no stuck moment;
            a pond stuck only on water-finding moves has no rank and is rejected
     D      at least D_MIN for its rank
     P      at least V4_P_MIN for its size (9×9 Boss 32); 9×9 Work it out at most
            31, Boss at most 40 (review fix 4); 10×10 (the tester set only) Work it
            out 35–38, Boss 39–46 (V4_P_RANGE_10)
     G      locked share at most V4_G_MAX for its rank, from pond 51 only (fix 1)
     late   from pond 51 the hardest thinking move is at least a Short check (fix 3)
     boss   a Boss needs Try twice on at least two thinking moves (fix 2)
     forced at most TWO_CELL_MAX two-cell patches, as the ladder deals (fix 6)
   classify() also judges the pond under all 8 board symmetries, because the
   solver reads cells in order and the ladder deals every turn (fix 8): it
   passes only if every orientation gets the same rank and passes.

   The ladder-facing numbers (P, G) live in src/lateRules.js so a pond is judged
   the same when it is built and when it is dealt. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { trace, summarize } from '../depth/trace.mjs';
import { transformLevel } from './board.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rules = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);
const { V4_G_MAX, v4PadRange, STANDARD_SIZE, STANDARD_MAX_FORCED } = rules;

export const VERSION = 'v4 2026-11-16';
export const RANK_NAMES = { 1: 'See it', 2: 'Think ahead', 3: 'Work it out', 4: 'Boss' };
/* Boss D lowered 40 % → 30 % and "Try twice on two moves" dropped (2026-11-16, the
   spec's fallback, approved by Zayan): measured on today's 250 9×9 R5 / Super Hard
   ponds under all 8 turns, Try twice twice passed 1 at any D; once, 2 at 40 %, 9 at
   35 %, 15 at 30 %. Recorded in DIFFICULTY_V4.md section 5. */
export const D_MIN = { 2: 0.25, 3: 0.35, 4: 0.30 };
export const POINTS = { 2: 1, 3: 2, 4: 3, 5: 4 };
export const H_SHARE = 0.30;
export const BOSS_TOP = 1;            // Try twice thinking moves a Boss needs (was 2, see D_MIN)
export const LATE_MIN_TRICK = 3;      // from pond 51: at least a Short check
export const G_FROM_POND = 51;
/** Two-cell patches, at most: the ladder's caps (src/ladder.js MAX_FORCED, and the standard's on 9×9;
    the developer-mode 10×10 set keeps the standard's). */
export const TWO_CELL_MAX = (n, late) => (late && n >= STANDARD_SIZE ? STANDARD_MAX_FORCED : 2);

/** Trick 0 (never stuck) / 2–5 → rank 1–4. */
export const rankOfTrick = (t) => (t >= 5 ? 4 : t === 4 ? 3 : t >= 2 ? 2 : 1);

/** A bank entry (bank.js / lateBank.js fields) as the level trace.mjs reads. */
export function levelOf(n, e) {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
}

/** Two-cell patches of a level (the free hops the ladder caps). */
export const twoCellOf = (level) => level.regions.filter((reg) => reg.length === 2).length;

/** Every v4 number from a trace. W, N and B (study only) need a trace with options. */
export function fromTrace(tr) {
  const think = tr.waves.filter((w) => w.pads > 0);
  const tPad = think.reduce((a, w) => Math.max(a, w.t), 0);
  const tAll = tr.waves.reduce((a, w) => Math.max(a, w.t), 0);
  const S = tr.waves.length;
  const L = think.length;
  const P = tr.toFind;
  const opts = tr.waves.map((w) => w.opts);
  const withOpts = S > 0 && opts.every((o) => o != null);
  return {
    // no rank when the solver got stuck but no move ever placed a pad
    R: S === 0 ? 1 : L ? rankOfTrick(tPad) : null,
    tPad, tAll, S, L, P,
    D: P > 0 ? L / P : 0,
    score: think.reduce((a, w) => a + POINTS[w.t], 0),
    top: think.filter((w) => w.t === tPad).length,
    G: tr.given / tr.routeLen,
    B: summarize(tr).biggestShare,
    W: withOpts ? opts.reduce((a, b) => a + b, 0) / opts.length : null,
    N: withOpts ? opts.filter((o) => o === 1).length : null,
  };
}

/** Measure a level ({ n, regions, anchors, lilies, solution, start, goal }); null if the solve fails. */
export function measure(level, { withOptions = false } = {}) {
  const tr = trace(level, { withOptions });
  return tr ? fromTrace(tr) : null;
}

/**
 * Judge measured numbers as rank `rank` on n×n. opts.late: dealt from pond 51.
 * opts.twoCell: the board's two-cell patches (skipped when not given).
 * Returns { ok, failed: [lines], short: { line: amount } } — `short` is how far
 * off each failed line is, in the line's own units, for the climber.
 */
export function judge(m, n, rank, { late = false, twoCell = null } = {}) {
  const short = {};
  if (!m) return { ok: false, failed: ['solve'], short: { solve: 1 } };
  if (m.R == null) short.water = 1;
  else if (m.R !== rank) short.rank = Math.abs(rank - m.R);
  if (rank >= 2 && m.D < D_MIN[rank] - 1e-9) short.D = D_MIN[rank] - m.D;
  const [lo, hi] = v4PadRange(n, rank);
  if (m.P < lo || m.P > hi) short.P = Math.max(lo - m.P, m.P - hi);
  if (late && rank >= 2 && m.G > V4_G_MAX[rank] + 1e-9) short.G = m.G - V4_G_MAX[rank];
  if (late && rank >= 2 && m.tPad < LATE_MIN_TRICK) short.late = LATE_MIN_TRICK - m.tPad;
  if (rank === 4 && m.top < BOSS_TOP) short.boss = BOSS_TOP - m.top;
  if (twoCell != null && twoCell > TWO_CELL_MAX(n, late)) short.forced = twoCell - TWO_CELL_MAX(n, late);
  const failed = Object.keys(short);
  return { ok: failed.length === 0, failed, short };
}

/* One unit of shortfall per line, so the climber weighs the lines alike — except
   the depth lines (rank, a Short check from pond 51, no water-only stall), which
   weigh 20–50 times more: a board that never needs the rank's trick cannot be
   fixed by D or locks, so the climber reaches the rank first and tunes the rest
   after (the v4 trial builds stalled on rank 9 tries in 10 with even weights). */
const SCALE = { solve: 1, water: 0.05, rank: 0.02, D: 0.05, P: 2, G: 0.05, late: 0.05, boss: 0.5, forced: 1 };

/** A single number for a climb toward rank `rank`: 0 when every line passes, below 0 by how far short. */
export function distance(m, n, rank, opts) {
  const { short } = judge(m, n, rank, opts);
  let d = 0;
  for (const [line, s] of Object.entries(short)) d += s / SCALE[line];
  return -d;
}

/**
 * The full v4 judgement of a level: measured under all 8 symmetries, filed under
 * the rank of the level as given. ok only if every orientation gets that rank and
 * passes every gate. The numbers kept (`m`) are the weakest orientation's (lowest
 * score, then lowest L), so a stored number never flatters the pond.
 * opts: late, symmetries (default true), withOptions (study numbers W N B).
 */
export function classify(level, { late = false, symmetries = true, withOptions = false } = {}) {
  const n = level.n;
  const twoCell = twoCellOf(level);
  const m0 = measure(level, { withOptions });
  if (!m0) return { ok: false, failed: ['solve'], m: null };
  if (m0.R == null) return { ok: false, failed: ['water'], m: m0 };
  const rank = m0.R;
  let worst = m0;
  const failed = new Set(judge(m0, n, rank, { late, twoCell }).failed);
  if (symmetries) {
    for (let t = 1; t < 8 && !failed.size; t++) {
      const m = measure(transformLevel(level, t), { withOptions: false });
      for (const f of judge(m, n, rank, { late }).failed) failed.add('turn-' + f);
      if (m && (m.score < worst.score || (m.score === worst.score && m.L < worst.L))) worst = { ...m, W: m0.W, N: m0.N, B: m0.B };
    }
  }
  return { ok: failed.size === 0, failed: [...failed], rank, m: worst, twoCell };
}

/**
 * The pre-pad rule (review fix 7): with the pre-pad cells locked too, the pond
 * still passes the rank one step easier (rank and D only) and still leaves the
 * pads its own rank needs. When it does not, the entry simply offers no pre-pad.
 */
export function prePadHolds(level, pc, rank) {
  if (!pc?.length) return false;
  const n = level.n;
  const m = measure({ ...level, lilies: [...level.lilies, ...pc.map((i) => [(i / n) | 0, i % n])] });
  if (!m || m.R == null) return false;
  if (m.P < v4PadRange(n, rank)[0]) return false;
  const below = rank - 1;
  if (below < 2) return true;
  return m.R >= below && m.D >= D_MIN[below] - 1e-9;
}

/** A class in cursor order, Score lowest first (ties: fewer pads to find first),
    with the top H_SHARE marked tier H (`th: 1`). */
export function markTiers(entries, { score = (e) => e.v4[2], pads = rules.padsToFind } = {}) {
  const sorted = [...entries].sort((a, b) => score(a) - score(b) || pads(a) - pads(b));
  const h = Math.round(sorted.length * H_SHARE);
  sorted.forEach((e, i) => { if (i >= sorted.length - h) e.th = 1; else delete e.th; });
  return sorted;
}
