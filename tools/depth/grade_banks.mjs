/* Depth trace over today's banks — measure only, writes nothing to src/.
   usage: node tools/depth/grade_banks.mjs [perKey=30] [out.json]

   Takes up to perKey ponds from every main, Super Hard and variety bank (evenly
   spread by rating), traces each one as the player meets it (anchors + locked
   pads, no pre-pad) and prints one row per bank. With out.json it also writes
   every pond's numbers. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { trace, summarize, median } from './trace.mjs';

/** A bank entry as a level (same as decode() in build_banks.mjs). */
function decode(n, e) {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
}

const HERE = dirname(fileURLToPath(import.meta.url));

if (!isMainThread) {
  for (const job of workerData) {
    const lv = decode(job.n, job.e);
    const t0 = Date.now();
    const tr = trace(lv);
    parentPort.postMessage({ key: job.key, n: job.n, r: job.e.r, ms: Date.now() - t0, s: tr ? summarize(tr) : null, waves: tr?.waves.map((w) => w.t) });
  }
} else {
  const perKey = Number(process.argv[2] ?? 30);
  const out = process.argv[3];
  const { BANK, SUPER_BANK, VARIETY_BANK } = await import(pathToFileURL(resolve(HERE, '../../src/bank.js')));

  const spread = (xs, k) => (xs.length <= k ? xs : Array.from({ length: k }, (_, i) => xs[Math.floor((i * xs.length) / k)]));
  const jobs = [];
  for (const [key, list] of Object.entries(BANK)) for (const e of spread(list, perKey)) jobs.push({ key, n: Number(key.split('_')[0]), e });
  const superByRank = {};
  for (const e of SUPER_BANK) (superByRank[e.r] ||= []).push(e);
  for (const [r, list] of Object.entries(superByRank)) for (const e of spread(list, perKey)) jobs.push({ key: `super9_${r}`, n: e.n ?? 9, e });
  for (const [key, list] of Object.entries(VARIETY_BANK)) for (const e of spread(list, Math.ceil(perKey / 2))) jobs.push({ key: 'v_' + key, n: Number(key.split('_')[1]), e });

  const W = Math.max(2, cpus().length - 2);
  const chunks = Array.from({ length: W }, () => []);
  jobs.forEach((j, i) => chunks[i % W].push(j));
  const results = [];
  const t0 = Date.now();
  await Promise.all(chunks.map((c) => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: c });
    w.on('message', (m) => results.push(m));
    w.on('error', bad);
    w.on('exit', ok);
  })));

  const groups = new Map();
  for (const m of results) {
    if (!groups.has(m.key)) groups.set(m.key, []);
    groups.get(m.key).push(m);
  }
  const pct = (x) => (x == null ? '  -' : String(Math.round(100 * x)).padStart(3) + '%');
  const num = (x, d = 1) => x.toFixed(d).padStart(5);
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
  console.log(`traced ${results.length} ponds in ${((Date.now() - t0) / 1000).toFixed(1)} s on ${W} workers`);
  console.log('bank        ponds  rankOK  waves  hard  hard(max)  chained  openPads%  medPads  biggest%  route%  find%  doneSwept%  patchUse%  given  padWaves  hardPadWaves  pads<-hard%');
  const order = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const key of order) {
    const ms = groups.get(key);
    const ok = ms.filter((m) => m.s);
    const S = ok.map((m) => m.s);
    const rankOK = ok.filter((m) => m.s.rank === m.r).length;
    const ch = S.map((s) => s.chained).filter((x) => x != null);
    console.log(
      key.padEnd(12) + String(ms.length).padStart(5) + String(rankOK).padStart(8) +
      num(avg(S.map((s) => s.waves))) + num(avg(S.map((s) => s.hard))) + String(Math.max(0, ...S.map((s) => s.hard))).padStart(11) +
      pct(avg(ch)).padStart(9) + pct(avg(S.map((s) => s.openShare))).padStart(11) + num(median(S.map((s) => s.medPads))).padStart(9) +
      pct(avg(S.map((s) => s.biggestShare))).padStart(10) + pct(avg(S.map((s) => s.routeCov))).padStart(8) + pct(avg(S.map((s) => s.findCov))).padStart(7) +
      pct(avg(S.map((s) => s.doneSwept))).padStart(12) + pct(avg(S.map((s) => s.patchUse))).padStart(11) + num(avg(S.map((s) => s.given))).padStart(7) + num(avg(S.map((s) => s.padWaves))).padStart(10) + num(avg(S.map((s) => s.hardPadWaves))).padStart(14) + pct(avg(S.map((s) => (s.padsBy[2] + s.padsBy[3] + s.padsBy[4]) / (s.toFind || 1)))).padStart(13),
    );
  }
  if (out) writeFileSync(out, JSON.stringify(results));
}
