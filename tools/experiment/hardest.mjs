/* The hardest pond we can make under today's rules — an experiment, not a bank.
   usage: node tools/experiment/hardest.mjs [minutes=6] [out.json] [n=9]

   "Hard" here is what the recorded playtests (memory: depth measurement) found
   actually slows a person down, plus the solver's own scale on top:
     - the biggest board the game ships (9×9, the Super Hard size)
     - the most pads to find (the only measure that held in two sessions)
     - the fewest locked pads, so nothing sketches the route for you
     - a route that wanders far from the frog–flower line (the slow ponds swung
       round to enter the flower from the far side)
     - the highest solver rank, and past R5 when the board needs it: R6 is
       "Try three times", one supposition deeper than R5. A pond the solver
       cannot finish even there is dropped, so every pond kept has a proof of
       its one route AND a deduction chain that reaches it.

   Steps: seed a long route-first board (routefirst.mjs via makeRouteFirstBoard),
   strip every pin the one-route proof can do without, then climb: move one
   off-route cell into a neighbouring patch, re-strip, keep the move when the
   score does not drop. The route never moves, so every patch it uses keeps its
   full hop and patches it skips stay legal.

   tools/late/build_standard.mjs builds the R5 / R4-H banks with this climber,
   stopping each climb as soon as the board meets the standard (lateRules.js). */

import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { climb, deepGrade, evaluate, strip } from '../lib/climb.mjs';

/* The climber itself lives in tools/lib/climb.mjs (moved 2026-11-13); re-exported here
   so existing imports keep working. */
export { climb, deepGrade, evaluate, strip };

const SCRIPT = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (!SCRIPT) {
  /* imported (tools/late/build_standard.mjs): the climber only */
} else if (!isMainThread) {
  const { n, seed0, step, until } = workerData;
  for (let seed = seed0; Date.now() < until; seed += step) parentPort.postMessage(climb(n, seed));
} else {
  const mins = Number(process.argv[2] ?? 6);
  const outFile = process.argv[3];
  const n = Number(process.argv[4] ?? 9);
  const W = Math.max(2, cpus().length - 2);
  const t0 = Date.now(), until = t0 + mins * 60e3;
  const res = [];
  await Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { n, seed0: 9000 + i, step: W, until } });
    w.on('message', (m) => res.push(m));
    w.on('error', bad);
    w.on('exit', ok);
  })));
  const ok = res.filter((m) => !m.failed).sort((a, b) => b.score - a.score);
  console.log(`${n}×${n}: ${res.length} climbs (${res.length - ok.length} failed) in ${((Date.now() - t0) / 60e3).toFixed(1)} min on ${W} workers`);
  const ranks = [1, 2, 3, 4, 5, 6].map((r) => ok.filter((m) => m.r === r).length);
  console.log(`  rank R1..R6: ${ranks.join(' / ')}`);
  for (const m of ok.slice(0, 8)) {
    console.log(`  score ${m.score}  R${m.r} (top steps ${m.top}, hard ${m.hard})  find ${m.toFind}/${m.len}  pins ${m.pins}  detour ${m.det}  patches ${m.patches}  steps ${m.steps.join(',')}  seed ${m.seed}`);
  }
  if (outFile) writeFileSync(outFile, JSON.stringify(ok));
}
