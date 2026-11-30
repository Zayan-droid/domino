/* The dry-run engine must solve exactly like the real grader.
   Run:  node tools/tracer-player/test/parity.mjs [--frames]

   For every pond in data/ponds.js, engine/dryrun.js and tools/lib/grade.mjs must
   agree on the rank, the steps per technique, and whether the pond solves to its
   stored route. --frames also prints how many moves each class records. Exits 1
   on any mismatch. */

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
await import(pathToFileURL(resolve(HERE, '../engine/dryrun.js')).href);
await import(pathToFileURL(resolve(HERE, '../data/ponds.js')).href);
const { grade } = await import(pathToFileURL(resolve(HERE, '../../lib/grade.mjs')).href);
const { run } = globalThis.DryRun;

const levelOf = (e) => {
  const n = e.n, cell = (i) => [(i / n) | 0, i % n], regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
};

const t0 = Date.now();
let total = 0, bad = 0;
const frames = {};
for (const cls of globalThis.POND_CLASSES) {
  for (const p of cls.ponds) {
    total++;
    const want = grade(levelOf(p));   // null = stalls past R5, contradicts or misses the route
    const got = run(p);
    const same = want
      ? got.matches && got.r === want.r && got.steps.join() === want.steps.join()
      : !got.matches;
    if (!same) {
      bad++;
      console.log(`MISMATCH ${cls.id} bank #${p.i}: grade R${want?.r} [${want?.steps}]  dry run R${got.r} [${got.steps}] ${got.status}`);
    }
    (frames[cls.id] ||= []).push(got.F.length);
  }
}
if (process.argv.includes('--frames')) {
  for (const [k, v] of Object.entries(frames)) {
    v.sort((a, b) => a - b);
    console.log(`  ${k.padEnd(6)} moves: median ${v[v.length >> 1]}, max ${v[v.length - 1]}`);
  }
}
console.log(`${total} ponds, ${bad} mismatches (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(bad ? 1 : 0);
