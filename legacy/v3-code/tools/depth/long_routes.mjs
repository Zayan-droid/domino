/* Feasibility test: long routes on 7×7, today's rules — measure only.
   usage: node tools/depth/long_routes.mjs [seconds per setting=120] [out.json] [settings, e.g. 3,4]

   Today's generator (tools/lib/gen.mjs) carves the patches first and then looks
   for a route across them, which keeps routes at 1.1–1.6 cells per patch: 10–14
   cells on 7×7. This turns it round. ROUTE FIRST: lay a long induced route on the
   empty board, make each of its hops the seed of a patch, grow those patches
   with off-route cells (so a hop has more than one way to lie), and carve what is
   left into patches the route skips. Then the same pin chooser and proof as the
   banks (tools/lib/pins.mjs, route.mjs) make the route the pond's only route, and
   the same grader plus the depth trace measure it.

   The rules are untouched: a patch the route skips may stay empty, every patch on
   the route holds a full hop, one route, no 2×2. */

import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { rng } from '../lib/gen.mjs';
import { snake, carve } from './routefirst.mjs';
import { chooseLocked } from '../lib/pins.mjs';
import { grade } from '../lib/grade.mjs';
import { trace, summarize, median } from './trace.mjs';

/* What to try. len = route cells; grow = total size of a patch the route uses;
   idle = size of a patch it skips. */
export const SETTINGS = [
  { name: 'L16 g3-5 i2-5', n: 7, len: 16, grow: [3, 5], idle: [2, 5] },
  { name: 'L20 g3-5 i2-5', n: 7, len: 20, grow: [3, 5], idle: [2, 5] },
  { name: 'L24 g3-5 i2-5', n: 7, len: 24, grow: [3, 5], idle: [2, 5] },
  { name: 'L20 g3-4 i2-4', n: 7, len: 20, grow: [3, 4], idle: [2, 4] },
  { name: 'L24 g3-4 i2-4', n: 7, len: 24, grow: [3, 4], idle: [2, 4] },
  { name: 'L20 g4-6 i3-6', n: 7, len: 20, grow: [4, 6], idle: [3, 6] },
];

function attempt(S, seed) {
  const R = rng(seed);
  const t0 = Date.now();
  const out = { seed, stage: 'route' };
  const route = snake(S.n, R, S.len);
  if (!route) return { ...out, ms: Date.now() - t0 };
  out.stage = 'carve';
  const regions = carve(S.n, R, route, S.grow, S.idle);
  if (!regions) return { ...out, ms: Date.now() - t0 };
  const n = S.n;
  const cell = (i) => [(i / n) | 0, i % n];
  const start = cell(route[0]), goal = cell(route[route.length - 1]);
  const base = { n, regions, solution: route.map(cell), start, goal, anchors: [start, goal] };
  out.stage = 'pins';
  const got = chooseLocked(base, R);
  if (!got) return { ...out, ms: Date.now() - t0 };
  const level = { ...base, lilies: got.pins };
  out.stage = 'grade';
  const gr = grade(level);
  const tr = gr ? trace(level) : null;
  if (!tr) return { ...out, ms: Date.now() - t0 };
  const sum = summarize(tr);
  // keep the board only when it is worth looking at; a run makes 100k+ of them
  const keep = gr.r >= 4 && sum.hardPadWaves >= 3;
  return { ...out, stage: 'ok', ms: Date.now() - t0, r: gr.r, pins: got.pins.length - 1, s: sum, ...(keep ? { level: { n, g: regions, s: route, f: route[0], w: route[route.length - 1], p: got.pins } } : {}) };
}

if (!isMainThread) {
  const { S, seed0, step, until } = workerData;
  for (let seed = seed0; Date.now() < until; seed += step) parentPort.postMessage(attempt(S, seed));
} else {
  const secs = Number(process.argv[2] ?? 120);
  const outFile = process.argv[3];
  const W = Math.max(2, cpus().length - 2);
  const all = {};
  const pick = process.argv[4] ? process.argv[4].split(',').map(Number) : null;
  for (const S of SETTINGS.filter((_, i) => !pick || pick.includes(i))) {
    const until = Date.now() + secs * 1000;
    const res = [];
    await Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, bad) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { S, seed0: 1000 + i, step: W, until } });
      w.on('message', (m) => res.push(m));
      w.on('error', bad);
      w.on('exit', ok);
    })));
    all[S.name] = res.filter((m) => m.level);
    report(S, res);
  }
  if (outFile) writeFileSync(outFile, JSON.stringify(all));
}

function report(S, res) {
  const by = (st) => res.filter((m) => m.stage === st).length;
  const ok = res.filter((m) => m.stage === 'ok');
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const pct = (x) => Math.round(100 * x) + '%';
  const ranks = [1, 2, 3, 4, 5].map((r) => ok.filter((m) => m.r === r).length);
  console.log(`\n== ${S.name}: ${res.length} tries, no route ${by('route')}, carve failed ${by('carve')}, no unique pins ${by('pins')}, grade stalled ${by('grade')}, OK ${ok.length}  (${(avg(res.map((m) => m.ms))).toFixed(0)} ms/try)`);
  if (!ok.length) return;
  console.log(`   ranks R1..R5: ${ranks.join(' / ')}`);
  for (const r of [1, 2, 3, 4, 5]) {
    const g = ok.filter((m) => m.r === r).map((m) => ({ ...m.s, pins: m.pins }));
    if (!g.length) continue;
    console.log(`   R${r} (${g.length}): pins ${avg(g.map((s) => s.pins)).toFixed(1)}  toFind ${avg(g.map((s) => s.toFind)).toFixed(1)} (${pct(avg(g.map((s) => s.findCov)))} of board, route ${pct(avg(g.map((s) => s.routeCov)))})  ` +
      `padWaves ${avg(g.map((s) => s.padWaves)).toFixed(1)}  hardPadWaves ${avg(g.map((s) => s.hardPadWaves)).toFixed(1)} (max ${Math.max(...g.map((s) => s.hardPadWaves))})  ` +
      `biggest ${pct(avg(g.map((s) => s.biggestShare)))}  opening ${pct(avg(g.map((s) => s.openShare)))}  chained ${pct(avg(g.map((s) => s.chained ?? 0)))}  patchUse ${pct(avg(g.map((s) => s.patchUse)))}`);
  }
  const top = ok.filter((m) => m.r >= 4).map((m) => m.s.hardPadWaves);
  if (top.length) console.log(`   R4-5 ponds with >=3 / >=5 hard pad waves: ${top.filter((x) => x >= 3).length} / ${top.filter((x) => x >= 5).length}`);
}
