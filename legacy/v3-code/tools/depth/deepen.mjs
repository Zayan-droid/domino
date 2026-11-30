/* Depth-targeted 7×7 ponds, today's rules — measure only, writes nothing to src/.
   usage: node tools/depth/deepen.mjs [minutes=8] [out.json] [setting=0]

   long_routes.mjs showed deep ponds exist under today's rules but random boards
   almost never are one: about 1 in 2,000 has three or more hard steps that put
   pads down. So this goes looking for them:

     1. seed  a route-first board (routefirst.mjs) that already grades R3+ with
              at least one hard pad-placing step
     2. climb move one off-route cell into a neighbouring patch, re-choose the
              pins (tools/lib/pins.mjs, so the pond keeps exactly one route),
              re-trace, and keep the move when the score does not drop
     3. keep  the best board each climb reached

   A move never touches the route: its cells stay in their patches, so every
   patch on the route still holds its full hop, the route stays induced, and
   patches the route skips stay legal. Every board kept has passed the same proof
   the banks use.

   The score asks for what the depth trace says today's ponds lack: hard steps
   that end with pads placed, no single step placing most of the pads, and few
   pins. "deep" = at least 4 such steps, no step placing more than 35 % of the
   pads, at most 4 pins. */

import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { rng } from '../lib/gen.mjs';
import { nbrIdx, components } from '../lib/board.mjs';
import { chooseLocked } from '../lib/pins.mjs';
import { provesOneRoute } from '../lib/route.mjs';
import { trace, summarize, median } from './trace.mjs';
import { snake, carve } from './routefirst.mjs';

const SETTINGS = [
  { name: 'L20 g4-6 i3-6', n: 7, len: 20, grow: [4, 6], idle: [3, 6] },
  { name: 'L24 g3-5 i2-5', n: 7, len: 24, grow: [3, 5], idle: [2, 5] },
];
const MAX_PATCH = 8;
const CLIMB_MOVES = 400;      // moves per climb at most
const STALE = 120;            // give up after this many moves without a new best

export const isDeep = (s, pins) => s.hardPadWaves >= 4 && s.biggestShare <= 0.35 && pins <= 4;

function score(s, pins) {
  return 10 * s.hardPadWaves + 2 * s.padWaves - 20 * s.biggestShare - 3 * Math.max(0, pins - 2)
    + (s.rank >= 4 ? 4 : 0) + (s.rank === 5 ? 2 : 0);
}

const toCells = (n, flat) => flat.map((i) => [(i / n) | 0, i % n]);

/** A board from patch owners + route: pins chosen, traced, scored. null if it fails. */
function evaluate(n, owner, route, R, oldPins) {
  const regions = [];
  owner.forEach((p, i) => { (regions[p] ||= []).push([(i / n) | 0, i % n]); });
  const start = toCells(n, [route[0]])[0], goal = toCells(n, [route[route.length - 1]])[0];
  const base = { n, regions, solution: toCells(n, route), start, goal, anchors: [start, goal] };
  const tries = [];
  // the old pins, if they still make the route the only one, and a fresh choice
  if (oldPins && provesOneRoute(base, [...base.anchors, ...oldPins], [...route].sort((a, b) => a - b)) === true) tries.push(oldPins);
  const got = chooseLocked(base, R);
  if (got) tries.push(got.pins);
  let best = null;
  for (const pins of tries) {
    const level = { ...base, lilies: pins };
    const tr = trace(level);
    if (!tr) continue;
    const s = summarize(tr);
    const np = pins.length - 1;
    const sc = score(s, np);
    if (!best || sc > best.score) best = { level, pins, np, s, score: sc };
  }
  return best;
}

/** Move off-route cell c into patch q, if both patches stay connected and in size. */
function tryMove(n, nb, owner, onRoute, c, q) {
  const p = owner[c];
  if (p === q || onRoute[c]) return false;
  const pCells = [], qSize = owner.filter((o) => o === q).length;
  owner.forEach((o, i) => { if (o === p && i !== c) pCells.push(i); });
  if (pCells.length < 2 || qSize >= MAX_PATCH) return false;
  if (components(n, pCells, nb).length !== 1) return false;
  owner[c] = q;
  return true;
}

function seedBoard(S, R) {
  for (let k = 0; k < 400; k++) {
    const route = snake(S.n, R, S.len);
    if (!route) continue;
    const regions = carve(S.n, R, route, S.grow, S.idle);
    if (!regions) continue;
    const owner = new Array(S.n * S.n).fill(-1);
    regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * S.n + c] = i; }));
    const ev = evaluate(S.n, owner, route, R, null);
    if (ev && ev.s.rank >= 3 && ev.s.hardPadWaves >= 1) return { route, owner, ev, seedTries: k + 1 };
  }
  return null;
}

function climb(S, seed) {
  const R = rng(seed);
  const t0 = Date.now();
  const sd = seedBoard(S, R);
  if (!sd) return { seed, ms: Date.now() - t0, failed: true };
  const { n } = S;
  const nb = nbrIdx(n);
  const onRoute = new Uint8Array(n * n);
  for (const x of sd.route) onRoute[x] = 1;
  let owner = sd.owner.slice(), cur = sd.ev, best = sd.ev;
  let stale = 0, moves = 0;
  for (; moves < CLIMB_MOVES && stale < STALE; moves++) {
    const c = R.int(0, n * n - 1);
    if (onRoute[c]) { stale++; continue; }
    const qs = [...new Set(nb[c].map((x) => owner[x]))].filter((q) => q !== owner[c]);
    if (!qs.length) { stale++; continue; }
    const next = owner.slice();
    if (!tryMove(n, nb, next, onRoute, c, R.pick(qs))) { stale++; continue; }
    const ev = evaluate(n, next, sd.route, R, cur.pins);
    if (!ev || ev.score < cur.score) { stale++; continue; }
    owner = next; cur = ev;
    if (ev.score > best.score) { best = ev; stale = 0; } else stale++;
  }
  const lv = best.level;
  const flat = (cells) => cells.map(([r, c]) => r * n + c);
  return {
    seed, ms: Date.now() - t0, moves,
    before: { s: sd.ev.s, pins: sd.ev.np, score: sd.ev.score },
    after: { s: best.s, pins: best.np, score: best.score },
    deep: isDeep(best.s, best.np),
    level: { n, g: lv.regions.map(flat), s: sd.route, f: sd.route[0], w: sd.route[sd.route.length - 1], p: flat(best.pins) },
  };
}

if (!isMainThread) {
  const { S, seed0, step, until } = workerData;
  for (let seed = seed0; Date.now() < until; seed += step) parentPort.postMessage(climb(S, seed));
} else {
  const mins = Number(process.argv[2] ?? 8);
  const outFile = process.argv[3];
  const S = SETTINGS[Number(process.argv[4] ?? 0)];
  const W = Math.max(2, cpus().length - 2);
  const t0 = Date.now(), until = t0 + mins * 60e3;
  const res = [];
  await Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { S, seed0: 5000 + i, step: W, until } });
    w.on('message', (m) => res.push(m));
    w.on('error', bad);
    w.on('exit', ok);
  })));
  report(S, res, (Date.now() - t0) / 60e3, W);
  if (outFile) writeFileSync(outFile, JSON.stringify(res.filter((m) => !m.failed)));
}

function report(S, res, mins, W) {
  const ok = res.filter((m) => !m.failed);
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const pct = (x) => Math.round(100 * x) + '%';
  const line = (label, xs) => {
    const s = xs.map((x) => x.s);
    console.log(`  ${label.padEnd(7)} rank ${avg(s.map((v) => v.rank)).toFixed(2)}  R5 ${s.filter((v) => v.rank === 5).length}  ` +
      `hard pad steps ${avg(s.map((v) => v.hardPadWaves)).toFixed(2)} (median ${median(s.map((v) => v.hardPadWaves))}, max ${Math.max(...s.map((v) => v.hardPadWaves))})  ` +
      `pad steps ${avg(s.map((v) => v.padWaves)).toFixed(1)}  biggest step ${pct(avg(s.map((v) => v.biggestShare)))}  ` +
      `pins ${avg(xs.map((x) => x.pins)).toFixed(1)}  find ${pct(avg(s.map((v) => v.findCov)))}  patches used ${pct(avg(s.map((v) => v.patchUse)))}  chained ${pct(avg(s.map((v) => v.chained ?? 0)))}`);
  };
  console.log(`== ${S.name}: ${res.length} climbs (${res.length - ok.length} found no seed) in ${mins.toFixed(1)} min on ${W} workers, ${(avg(ok.map((m) => m.ms)) / 1000).toFixed(1)} s and ${avg(ok.map((m) => m.moves)).toFixed(0)} moves per climb`);
  if (!ok.length) return;
  line('seed', ok.map((m) => m.before));
  line('climbed', ok.map((m) => m.after));
  const hist = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ok.filter((m) => (k < 7 ? m.after.s.hardPadWaves === k : m.after.s.hardPadWaves >= 7)).length);
  console.log(`  climbed: hard pad steps 0..6/7+: ${hist.join(' / ')}`);
  const deep = ok.filter((m) => m.deep);
  const perHour = (k) => Math.round((k / mins) * 60);
  console.log(`  DEEP (>=4 hard pad steps, biggest <=35%, pins <=4): ${deep.length} = ${perHour(deep.length)}/hour on this machine`);
  const d3 = ok.filter((m) => m.after.s.hardPadWaves >= 3 && m.after.s.biggestShare <= 0.4 && m.after.pins <= 5).length;
  console.log(`  >=3 hard pad steps, biggest <=40%, pins <=5: ${d3} = ${perHour(d3)}/hour`);
  if (deep.length) line('deep', deep.map((m) => m.after));
}
