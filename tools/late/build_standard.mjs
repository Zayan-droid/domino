/* Domino Path — build the R5 and R4-H banks to THE STANDARD (src/lateRules.js).
   -----------------------------------------------------------------------------
   Run:  node tools/late/build_standard.mjs            build (all cores, resumes)
         node tools/late/build_standard.mjs --fresh    ignore the checkpoint
         node tools/late/build_standard.mjs --sample 10  ~10 per bank, timed,
                                         to tools/late/.standard-sample.js

   Zayan (2026-11-12) set the experiment's two "hardest ponds" as the bar: every
   R5 close to them, R4-H a little short, both on 9×9. Boards come from the
   experiment's own climber (tools/experiment/hardest.mjs): a long route-first
   9×9 board, every pin the one-route proof can spare stripped, off-route cells
   moved between patches toward a harder grade. A climb stops the moment its
   board meets the R5 standard; one that ends short of it is filed R4-H when it
   meets that standard, and dropped otherwise.

   It rewrites src/lateBank.js in place, keeping the R3 and R4 banks:
     9_5         R5, for HARD ponds and for normal ponds that draw R5
     LATE_SUPER  R5, the Super Hard schedule
     9_4         R4-H (h = 1)
   and removes what the standard replaces: 7_5, 8_5, and the R4-H entries of
   7_4 and 8_4 (R5 and R4-H are dealt on 9×9 only now). */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { puzzleId } from '../lib/board.mjs';
import { prePad } from '../lib/grade.mjs';
import { climb } from '../experiment/hardest.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rules = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);
const { STANDARD, STANDARD_SIZE, standardClass } = rules;

const SAMPLE = (() => { const i = process.argv.indexOf('--sample'); return i > 0 ? +(process.argv[i + 1] ?? 10) : 0; })();
const BANK_FILE = resolve(HERE, '../../src/lateBank.js');
const OUT = SAMPLE ? resolve(HERE, '.standard-sample.js') : BANK_FILE;
const CKPT = resolve(HERE, SAMPLE ? '.standard-sample-progress.json' : '.standard-progress.json');

/* Boards per bank. The cursor reuses a bank under 8 symmetries, and the Super
   Hard schedule walks LATE_SUPER in order, so 200 covers 2,000 ponds before a
   board comes back turned. */
const TARGET = SAMPLE ? { R5: 2 * SAMPLE, R4H: SAMPLE } : { R5: 500, R4H: 300 };
const SUPER_EVERY = 3;       // every third R5 board goes to the Super Hard schedule

const n = STANDARD_SIZE;
const SETTING = { len: [36, 44], grow: [4, 6], idle: [3, 6] };
const MIN_PATCH = 2;         // a move may leave a 2-cell patch; at most MAX_TWO_CELL survive
const MAX_TWO_CELL = rules.STANDARD_MAX_FORCED;   // as the standard ponds, not ladder.js MAX_FORCED

/* the climber's result as a bank-entry-shaped object, enough for standardClass */
const asEntry = (m) => ({ s: m.level.route, a: [m.level.route[0], m.level.route[m.level.route.length - 1]], p: m.level.p, f: m.level.route[0], w: m.level.route[m.level.route.length - 1] });
const meetsR5 = (best) => best.gr.r >= STANDARD.R5.tech
  && best.toFind >= STANDARD.R5.find[0] && best.toFind <= STANDARD.R5.find[1]
  && (best.level.solution.length - best.toFind) / best.level.solution.length <= STANDARD.R5.maxShare + 1e-9;

if (!isMainThread) {
  parentPort.on('message', (task) => {
    const t0 = Date.now();
    let m = null;
    try { m = climb(n, task.seed, { setting: SETTING, minPatch: MIN_PATCH, maxRank: 5, done: meetsR5 }); } catch { m = null; }
    parentPort.postMessage({ id: task.id, m: m && !m.failed ? m : null, ms: Date.now() - t0 });
  });
}

function encode(m, cls) {
  const { g, route, p } = m.level;
  const owner = new Array(n * n);
  g.forEach((reg, i) => reg.forEach((x) => { owner[x] = i; }));
  const cell = (i) => [(i / n) | 0, i % n];
  const sorted = [...route].sort((a, b) => a - b);
  const level = {
    n, regions: g.map((reg) => reg.map(cell)), solution: sorted.map(cell),
    start: cell(route[0]), goal: cell(route[route.length - 1]), lilies: p.map(cell),
  };
  level.anchors = [level.start, level.goal];
  const pc = prePad(level);
  const on = new Set(route);
  const z = g.filter((reg) => reg.length === 2 && reg.every((x) => on.has(x))).length;
  const e = {
    g: owner.map((x) => x.toString(36)).join(''),
    a: [route[0], route[route.length - 1]].sort((a, b) => a - b),
    p,
    s: sorted,
    f: route[0],
    w: route[route.length - 1],
    r: cls === 'R5' ? 5 : 4,
    q: m.r,
    id: puzzleId(level),
    ...(cls === 'R4H' ? { h: 1 } : {}),
    ...(pc ? { pc } : {}),
    ...(z ? { z } : {}),
  };
  e.x = Math.round(rules.lockedShare(e) * 1000);
  return e;
}

function runPool(onDone, nextTask) {
  return new Promise((finish) => {
    const W = Math.max(2, cpus().length - 2);
    let live = W, id = 0;
    for (let i = 0; i < W; i++) {
      const w = new Worker(fileURLToPath(import.meta.url));
      const feed = () => {
        const t = nextTask();
        if (!t) { w.terminate(); if (--live === 0) finish(); return; }
        w.postMessage({ ...t, id: id++ });
      };
      w.on('message', (msg) => { onDone(msg); feed(); });
      w.on('error', (e) => console.error('worker error:', e?.message ?? e));
      feed();
    }
  });
}

async function build() {
  const t0 = Date.now();
  let got = { R5: [], R4H: [] }, seen = new Set(), seedNext = 1;
  if (!process.argv.includes('--fresh')) {
    try {
      const saved = JSON.parse(readFileSync(CKPT, 'utf8'));
      got = saved.got; seen = new Set(saved.seen); seedNext = saved.seedNext;
      console.log(`resuming: R5 ${got.R5.length}, R4-H ${got.R4H.length}`);
    } catch { /* fresh */ }
  }
  const room = (cls) => TARGET[cls] - got[cls].length;
  const checkpoint = () => { writeFileSync(CKPT + '.tmp', JSON.stringify({ got, seen: [...seen], seedNext })); renameSync(CKPT + '.tmp', CKPT); };
  let done = 0, lastCk = Date.now(), cpu = 0;
  const tally = { R5: 0, R4H: 0, short: 0, twoCell: 0, dup: 0, full: 0 };

  await runPool(({ m, ms }) => {
    done++; cpu += ms;
    if (done % 100 === 0) {
      const mins = (Date.now() - t0) / 60e3;
      console.log(`  ${done} climbs, ${mins.toFixed(1)} min: R5 ${got.R5.length}/${TARGET.R5}  R4-H ${got.R4H.length}/${TARGET.R4H}  (short ${tally.short}, 2-cell ${tally.twoCell}, dup ${tally.dup}, full ${tally.full})`);
    }
    if (!m) { tally.short++; return; }
    const cls = standardClass(asEntry(m), n, m.r);
    if (!cls) { tally.short++; return; }
    if (room(cls) <= 0) { tally.full++; return; }
    const e = encode(m, cls);
    if (seen.has(e.id)) { tally.dup++; return; }
    if (m.level.g.filter((reg) => reg.length === 2).length > MAX_TWO_CELL) { tally.twoCell++; return; }
    seen.add(e.id);
    got[cls].push(e);
    tally[cls]++;
    if (Date.now() - lastCk > 120e3) { lastCk = Date.now(); checkpoint(); }
  }, () => (room('R5') > 0 || room('R4H') > 0 ? { seed: 70_000_000 + seedNext++ } : null));
  checkpoint();

  const mins = (Date.now() - t0) / 60e3;
  console.log(`\n${done} climbs in ${mins.toFixed(1)} min, ${(cpu / Math.max(1, done) / 1000).toFixed(1)} s cpu each: R5 ${got.R5.length}, R4-H ${got.R4H.length}`);

  // R5: every SUPER_EVERY-th board to the Super Hard schedule, the rest to 9_5
  const superList = [], hardList = [];
  got.R5.forEach((e, i) => (i % SUPER_EVERY === 0 ? superList : hardList).push(e));
  const byLocked = (a, b) => b.x - a.x;

  const old = await import(pathToFileURL(BANK_FILE).href + `?t=${Date.now()}`);
  const LATE_BANK = {};
  for (const [k, list] of Object.entries(old.LATE_BANK)) {
    if (k === '7_5' || k === '8_5' || k === '9_5') continue;
    LATE_BANK[k] = (k === '7_4' || k === '8_4') ? list.filter((e) => !e.h) : list;
  }
  LATE_BANK['9_5'] = hardList.sort(byLocked);
  LATE_BANK['9_4'] = got.R4H.sort(byLocked);
  const LATE_SUPER = superList.sort(byLocked).map((e) => ({ ...e, n }));
  const count = Object.fromEntries(Object.entries(LATE_BANK).map(([k, v]) => [k, `${v.length} (${v.filter((e) => e.h).length} H)`]));
  writeFileSync(OUT, `/* Domino Path — late banks, ponds from 51 on. GENERATED by tools/late/build_late.mjs
   (R3, R4) and tools/late/build_standard.mjs (R5, R4-H); do not edit.
   Every pond has exactly ONE route (tools/lib/route.mjs). R3 and R4 are ranked by
   locked share; R5 and R4-H (9×9 only) meet THE STANDARD (src/lateRules.js):
   r = rank, h = R4-H, q = solver rank (tools/lib/grade.mjs), x = locked share in
   thousandths. Same fields as bank.js otherwise. Sorted most-locked first.
   Standard banks built ${new Date().toISOString().slice(0, 10)}: ${JSON.stringify(count)}, super ${LATE_SUPER.length} */
export const LATE_BANK = ${JSON.stringify(LATE_BANK)};
export const LATE_SUPER = ${JSON.stringify(LATE_SUPER)};
`);
  console.log(`wrote ${OUT}\n  ${JSON.stringify(count)}  super ${LATE_SUPER.length}`);
  if (room('R5') > 0 || room('R4H') > 0) console.log(`  under target: R5 ${Math.max(0, room('R5'))}, R4-H ${Math.max(0, room('R4H'))}`);
  if (!SAMPLE) try { rmSync(CKPT, { force: true }); } catch { /* gone */ }
}

if (isMainThread && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
