/* Weighted L — every trace parameter has a say in one number (Zayan, 2026-11-12:
   "use all of the other parameters as well in deciding L with proper weightages").
   usage: node tools/depth/lweighted.mjs        (scores the timed ponds and some sample ponds)

   Plain L counts pad waves. Weighted L scores every STEP the tracer takes
   (trace.mjs), adds a bonus for the hardest one, and adjusts for how the work is
   spread:

     step value  = DEPTH[technique] × (it places pads ? 1 : WATER_ONLY)
     peak        = DEPTH[hardest technique used], counted once more
     spread      = SPREAD_TOP − SPREAD_SLOPE × biggest share
     weighted L  = (Σ step values + peak) × spread

   WHY THESE WEIGHTS (Zayan: "use your own intelligence … for now"; the 17 timed
   ponds are too few to fit, so they only nudge):
     DEPTH 1 · 1.6 · 2.2 · 3.0 for T2 · T3 · T4 · T5 — deeper is harder, but less
       than linearly: on the real board a player places and lifts pads for free,
       so "Try it" is mostly done by hand, not in the head. The recorded deep
       ponds, full of T4/T5 steps, went quickly. "Try twice" (nested) is the one
       a board does not do for you, so it keeps the biggest jump.
     WATER_ONLY 0.35 — ruling a cell out matters less than placing a pad: players
       often never mark water, and it does not move the route forward.
     PEAK — the hardest moment is where players stall and what they remember; two
       ponds with the same total but one brutal step should not tie.
     SPREAD ×1.2 … ×0.8 — one breakthrough that cascades through the pond makes
       it collapse once found; spread-out work keeps the player thinking. Gentle,
       so it adjusts the total rather than overrules it.
   So waves (every step), pad waves (full vs ×0.35), hard pad waves and rank (the
   depth weights and the peak) and biggest share (the multiplier) all feed it.
   First version (same day): DEPTH 1·2·3·4, WATER_ONLY 0.5, no peak, ×1.25…×0.75. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { trace, summarize } from './trace.mjs';

export const DEPTH = { 2: 1, 3: 1.6, 4: 2.2, 5: 3 };
export const WATER_ONLY = 0.35;
export const SPREAD_TOP = 1.2, SPREAD_SLOPE = 0.4;

/** Weighted L of a trace (trace.mjs), with its parts. */
export function weightedL(tr) {
  const s = summarize(tr);
  const steps = tr.waves.reduce((a, w) => a + DEPTH[w.t] * (w.pads > 0 ? 1 : WATER_ONLY), 0);
  const peak = tr.waves.length ? DEPTH[Math.max(...tr.waves.map((w) => w.t))] : 0;
  const spread = tr.waves.length ? SPREAD_TOP - SPREAD_SLOPE * s.biggestShare : 1;
  return { value: Math.round((steps + peak) * spread * 10) / 10, steps, peak, spread, s };
}

export const levelOf = (n, e) => {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
};

/* Spearman rank correlation: 1 = orders the ponds exactly as the player's times do, 0 = no relation. */
function spearman(a, b) {
  const rank = (xs) => { const o = xs.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = []; for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const ra = rank(a), rb = rank(b), m = (x) => x.reduce((s, v) => s + v, 0) / x.length, ma = m(ra), mb = m(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return num / Math.sqrt(da * db);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const HERE = dirname(fileURLToPath(import.meta.url));
  const { ponds } = JSON.parse(readFileSync(resolve(HERE, 'timed_ponds.json'), 'utf8'));
  const rows = ponds.map((p) => {
    const tr = trace(levelOf(p.n, p));
    const w = weightedL(tr);
    return { ...p, L: w.s.padWaves, waves: w.s.waves, hard: w.s.hardPadWaves, big: w.s.biggestShare, rank: w.s.rank, find: w.s.toFind, Lw: w.value };
  });
  console.log('TIMED PONDS (seconds = Zayan\'s solve time)');
  console.log('session              pond  size  secs | L  waves hard biggest rank | weighted L | pads to find');
  for (const r of rows) console.log(`${r.session.slice(11).padEnd(20)} ${String(r.pond).padStart(4)}  ${r.n}x${r.n}  ${String(r.sec).padStart(4)} | ${String(r.L).padStart(2)} ${String(r.waves).padStart(5)} ${String(r.hard).padStart(4)} ${String(Math.round(r.big * 100)).padStart(6)}% R${r.rank}  | ${String(r.Lw).padStart(10)} | ${r.find}`);
  const measures = { 'L (pad waves)': 'L', waves: 'waves', 'hard pad waves': 'hard', 'biggest share': 'big', rank: 'rank', 'WEIGHTED L': 'Lw', 'pads to find (not part of L)': 'find' };
  const groups = { 'all 17': rows, 'session 1 (10, all 7×7)': rows.filter((r) => r.session.includes('deep')), 'session 2 (7, mixed sizes)': rows.filter((r) => r.session.includes('route')) };
  console.log('\nHOW WELL EACH ONE ORDERS THE PONDS LIKE THE REAL TIMES (Spearman; 1 = perfect, 0 = none, negative = backwards)');
  console.log('measure'.padEnd(30) + Object.keys(groups).map((g) => g.padStart(28)).join(''));
  for (const [name, k] of Object.entries(measures)) console.log(name.padEnd(30) + Object.values(groups).map((g) => spearman(g.map((r) => r[k]), g.map((r) => r.sec)).toFixed(2).padStart(28)).join(''));

  // every class the game deals, 40 ponds each (spread through the bank)
  const src = (f) => import(pathToFileURL(resolve(HERE, '../../src', f)).href);
  const B = await src('bank.js'), LB = await src('lateBank.js');
  const spreadPick = (xs, k) => (xs.length <= k ? xs : Array.from({ length: k }, (_, i) => xs[Math.floor((i * xs.length) / k)]));
  const classes = [
    ['ponds 1–8        5×5 R1', 5, B.BANK['5_1']], ['ponds 9–20       6×6 R2', 6, B.BANK['6_2']], ['ponds 21–50      7×7 R3', 7, B.BANK['7_3']],
    ['HARD 30–50       7×7 R4', 7, B.BANK['7_4']], ['51+ everyday     8×8 R3', 8, LB.LATE_BANK['8_3']], ['51+ everyday     8×8 R4', 8, LB.LATE_BANK['8_4']],
    ['51+ standard     9×9 R4-H', 9, LB.LATE_BANK['9_4']], ['51+ standard     9×9 R5', 9, LB.LATE_BANK['9_5']], ['125+ Super Hard  9×9 R5', 9, LB.LATE_SUPER],
  ];
  console.log('\nEVERY CLASS THE GAME DEALS (40 ponds each): plain L and weighted L, average [lowest – highest]');
  for (const [name, n, list] of classes) {
    const ws = spreadPick(list, 40).map((e) => weightedL(trace(levelOf(n, e))));
    const v = ws.map((w) => w.value), L = ws.map((w) => w.s.padWaves);
    const avg = (x) => (x.reduce((a, b) => a + b, 0) / x.length).toFixed(1);
    console.log(`  ${name.padEnd(26)} L ${avg(L).padStart(4)}   weighted L ${avg(v).padStart(5)}  [${Math.min(...v)} – ${Math.max(...v)}]`);
  }
}
