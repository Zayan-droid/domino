/* Domino Path — the v3 difficulty criteria: the one place a pond is judged.
   -----------------------------------------------------------------------------
   DIFFICULTY_CRITERIA.md v3 (2026-11-13), trimmed. A pond of a given size and
   class must pass every GATE line; S, L and W are measured and reported only.
   G (locked share) is a gate from pond 51 only (`late`). P is the class's range
   where it has one (R4-H, R5), otherwise the floor: the late floor at its highest
   stretch for late ponds (src/lateRules.js floorPads), n pads for ponds 1–50 (as
   tools/build_banks.mjs MIN_TO_FIND).

   Every number comes from the depth trace (tools/depth/trace.mjs) of the pond as
   dealt: frog, flower and locked pads, no pre-pad. N needs the trace's per-stall
   options, which cost about 1 s on a 9×9 pond, so a climb scores without it and
   checks it once at the end (`withN`). */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { trace, summarize } from '../depth/trace.mjs';
import { weightedL } from '../depth/lweighted.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { floorPads } = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);

export const VERSION = 'v3 2026-11-13';
export const GATE = ['R', 'H', 'top', 'wL', 'B', 'N', 'G', 'P'];
export const REPORT_ONLY = ['S', 'L', 'W'];
export const G_FROM_POND = 51;

/* DIFFICULTY_CRITERIA.md v3 table. Minimums: R S L H top wL N. Ceilings: Bmax Wmax Gmax. */
export const V3 = {
  6: { R3: { R: 3, S: 7, L: 2, H: 1, top: 1, wL: 6.2, Bmax: 0.55, Wmax: 3.0, N: 1, Gmax: 0.30 },
       R4: { R: 4, S: 8, L: 3, H: 1, top: 2, wL: 7.0, Bmax: 0.50, Wmax: 3.8, N: 1, Gmax: 0.25 } },
  7: { R3: { R: 3, S: 10, L: 2, H: 1, top: 1, wL: 7.0, Bmax: 0.55, Wmax: 4.4, N: 1, Gmax: 0.30 },
       R4: { R: 4, S: 12, L: 3, H: 1, top: 2, wL: 8.6, Bmax: 0.50, Wmax: 5.0, N: 2, Gmax: 0.25 } },
  8: { R3: { R: 3, S: 13, L: 3, H: 1, top: 2, wL: 9.5, Bmax: 0.55, Wmax: 5.2, N: 1, Gmax: 0.30 },
       R4: { R: 4, S: 15, L: 4, H: 1, top: 2, wL: 10.8, Bmax: 0.50, Wmax: 5.8, N: 2, Gmax: 0.25 },
       R4H: { R: 4, S: 17, L: 8, H: 2, top: 2, wL: 16.0, Bmax: 0.45, Wmax: 7.5, N: 2, Gmax: 0.25, P: [23, 27] } },
  9: { R3: { R: 3, S: 15, L: 5, H: 1, top: 2, wL: 11.5, Bmax: 0.55, Wmax: 6.2, N: 1, Gmax: 0.30 },
       R4: { R: 4, S: 17, L: 7, H: 2, top: 3, wL: 14.0, Bmax: 0.50, Wmax: 7.0, N: 2, Gmax: 0.25 },
       R4H: { R: 4, S: 20, L: 13, H: 2, top: 3, wL: 23.0, Bmax: 0.45, Wmax: 9.5, N: 2, Gmax: 0.25, P: [28, 31] },
       R5: { R: 5, S: 25, L: 18, H: 3, top: 3, wL: 31.0, Bmax: 0.40, Wmax: 12.0, N: 3, Gmax: 0.16, P: [32, 40] } },
};

/** The pads-to-find range of a class: its own, or [floor, ∞). */
export function padRange(n, cls, late) {
  const row = V3[n]?.[cls];
  if (row?.P) return row.P;
  return [late ? floorPads(n, Infinity) : n, Infinity];
}

/** A bank entry (bank.js / lateBank.js fields) as the level trace.mjs reads. */
export function levelOf(n, e) {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
}

/** Every criteria number from a trace. N and W are null unless the trace has options. */
export function fromTrace(tr) {
  const s = summarize(tr);
  const opts = tr.waves.map((w) => w.opts);
  const withOpts = opts.every((o) => o != null);
  return {
    R: tr.rank, S: tr.waves.length, L: s.padWaves, H: s.hardPadWaves,
    top: tr.waves.filter((w) => w.t === tr.rank).length,
    wL: weightedL(tr).value, B: s.biggestShare,
    W: withOpts ? (opts.length ? opts.reduce((a, b) => a + b, 0) / opts.length : 0) : null,
    N: withOpts ? opts.filter((o) => o === 1).length : null,
    G: tr.given / tr.routeLen, P: tr.toFind,
  };
}

/** Measure a level ({ n, regions, anchors, lilies, solution, start, goal }); null if the solve fails. */
export function measure(level, { withN = true } = {}) {
  const tr = trace(level, { withOptions: withN });
  return tr ? fromTrace(tr) : null;
}

/* How far short of one line a pond is (0 = passes). Units are the line's own. */
const SHORT = {
  R: (m, c) => Math.max(0, c.R - m.R),
  H: (m, c) => Math.max(0, c.H - m.H),
  top: (m, c) => Math.max(0, c.top - m.top),
  wL: (m, c) => Math.max(0, c.wL - m.wL),
  B: (m, c) => Math.max(0, m.B - c.Bmax),
  N: (m, c) => (m.N == null ? 0 : Math.max(0, c.N - m.N)),
  G: (m, c, o) => (o.late ? Math.max(0, m.G - c.Gmax - 1e-9) : 0),
  P: (m, c, o) => Math.max(0, o.pads[0] - m.P, m.P - o.pads[1]),
};

/**
 * Judge measured numbers against size n, class cls. opts.late: the pond is
 * dealt from pond 51 (G is a gate). Returns { ok, failed: [lines], short: {line: amount} }.
 * N is skipped when the numbers have none (measured without options).
 */
export function judge(m, n, cls, { late = false } = {}) {
  const c = V3[n]?.[cls];
  if (!c) throw new Error(`no v3 row for ${n}×${n} ${cls}`);
  const o = { late, pads: padRange(n, cls, late) };
  const short = {};
  for (const line of GATE) { const s = SHORT[line](m, c, o); if (s > 0) short[line] = s; }
  const failed = Object.keys(short);
  return { ok: failed.length === 0, failed, short };
}

/* One unit of shortfall per line, for a climb's score: about one step of the
   line between today's 25th and 75th percentile, so lines weigh alike. */
const SCALE = { R: 0.5, H: 1, top: 1, wL: null, B: 0.1, N: 1, G: 0.05, P: 2 };

/** A single number for a climb: 0 when every gate line passes, below 0 by how far short. */
export function distance(m, n, cls, opts) {
  const { short } = judge(m, n, cls, opts);
  const c = V3[n][cls];
  let d = 0;
  for (const [line, s] of Object.entries(short)) d += s / (SCALE[line] ?? Math.max(1, 0.15 * c.wL));
  return -d;
}
