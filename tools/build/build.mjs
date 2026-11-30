/* Domino Path — the bank builder: one entry point, one recipe per run (v4).
   -----------------------------------------------------------------------------
   Run:  node tools/build/build.mjs --recipe late8              build (all cores, resumes)
         node tools/build/build.mjs --recipe late8 --fresh      ignore the checkpoint
         node tools/build/build.mjs --recipe late8 --sample 10  pilot: ~10 per class, timed
         node tools/build/build.mjs --recipe early7 --ranks 4   only some ranks of the recipe

   DIFFICULTY_V4.md. Recipes are tools/build/recipes.mjs; the criteria are
   tools/lib/criteria.mjs. (The v3 builder is in legacy/v3-code/tools/build/.)

   For every task (one seed, one target rank):
     1. seed a board: route first (recipe.setting) or patches first
        (recipe.partition), with the pins the one-route proof needs;
     2. CLIMB toward the rank (tools/lib/climb.mjs): move one off-route cell into a
        neighbouring patch, strip every pin the proof can spare, keep the move when
        the board is no further from passing. The score is how far short the board
        is on every v4 gate, with pads to find as the tie-break;
     3. classify the result in full — all 8 board symmetries — and keep it only
        when it passes every gate at exactly the rank it climbed for and has no
        more two-cell patches than the recipe allows;
     4. the pre-pad (grade.mjs prePad) is stored only when, with it down, the pond
        still passes the rank one step easier (criteria.mjs prePadHolds).
   When a class is full it is sorted by Score, lowest first (ties: fewer pads to
   find), and its top 30 % is marked tier H (`th: 1`); then each pond is filed
   under its slot (recipe.slot). Results are filed in SEED ORDER whatever order the
   workers finish in, so the same recipe gives the same bank on any machine.

   It writes tools/build/.out/<recipe>.json (or <recipe>.sample.json): the entries
   per bank key, in the bank.js / lateBank.js shape, plus the build's statistics.
   It never writes src/: putting a recipe's output into the game is a separate,
   reviewed step (copy the old bank to legacy/, run tools/depth/bank_diff.mjs). */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, renameSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { RECIPES } from './recipes.mjs';
import { climb } from '../lib/climb.mjs';
import { fromTrace, classify, distance, prePadHolds, markTiers, VERSION } from '../lib/criteria.mjs';
import { trace } from '../depth/trace.mjs';
import { makeBoard, makeRouteFirstBoard, randomPartition } from '../lib/gen.mjs';
import { puzzleId, transformLevel } from '../lib/board.mjs';
import { levelOf } from '../lib/criteria.mjs';
import { prePad } from '../lib/grade.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };

/* ------------------------------------------------------------------ worker */

const cellsOf = (n, flat) => flat.map((i) => [(i / n) | 0, i % n]);

/** The climber's level ({ n, g, route, p }) as the level the solver and the proof read. */
function levelFrom(lv) {
  const { n, g, route, p } = lv;
  const sorted = [...route].sort((a, b) => a - b);
  const [start, goal] = cellsOf(n, [route[0], route[route.length - 1]]);
  return { n, regions: g.map((reg) => cellsOf(n, reg)), solution: cellsOf(n, sorted), start, goal, anchors: [start, goal], lilies: cellsOf(n, p) };
}

/* Seed boards from the pre-v4 banks (legacy/v3-code/src, which never change):
   for Work it out and Boss most climbs start from a pond that already needs the
   trick, turned one of the 8 ways, and the climber works on D, locks and turns
   from there (recipe.seedFrom). Loaded once per worker. */
const LEGACY = resolve(HERE, '../../legacy/v3-code/src');
const legacyBanks = {};
async function loadLegacy() {
  if (legacyBanks.bank) return;
  legacyBanks.bank = (await import(pathToFileURL(resolve(LEGACY, 'bank.js')).href)).BANK;
  const late = await import(pathToFileURL(resolve(LEGACY, 'lateBank.js')).href);
  legacyBanks.lateBank = late.LATE_BANK;
  legacyBanks.lateSuper = { all: late.LATE_SUPER };
}
const legacyPool = (from) => from.flatMap(([file, key]) => legacyBanks[file]?.[key] ?? []);

/** Climbs for the deep ranks: longer, and more patient before giving up. */
const CLIMB_LEN = { 3: { moves: 600, stale: 150 }, 4: { moves: 900, stale: 220 } };

function runTask({ recipe: name, seed, cls }) {
  const rc = RECIPES[name];
  const { n, late } = rc;
  const rank = +cls;
  const gradeFn = (level) => {
    const tr = trace(level);
    if (!tr) return null;
    const m = fromTrace(tr);
    return { r: m.R ?? 0, top: m.top, hard: m.L, steps: [], m };
  };
  const scoreFn = (c) => {
    c.gr.dist = distance(c.gr.m, n, rank, { late });
    return c.gr.dist + 0.001 * c.toFind;
  };
  const pool = rc.seedFrom?.[rank] ? legacyPool(rc.seedFrom[rank].from) : [];
  const fromOld = pool.length && (seed % 100) < 100 * rc.seedFrom[rank].share;
  const seedBoard = fromOld
    ? (size, R) => {
      // turning a board sorts its pins; the flower must stay first (the strip keeps pin 0,
      // and every bank keeps the flower among its locked pads)
      const lv = transformLevel(levelOf(n, pool[R.int(0, pool.length - 1)]), R.int(0, 7));
      const isGoal = ([r, c]) => r === lv.goal[0] && c === lv.goal[1];
      return { ...lv, lilies: [lv.goal, ...lv.lilies.filter((p) => !isGoal(p))] };
    }
    : rc.partition
      ? (size, R) => makeBoard(size, R, { partition: (s, R2) => randomPartition(s, R2, rc.partition[0], rc.partition[1]) })
      : rc.maxPatches
        // a climb never adds or removes a patch, so the cap is kept by redrawing the seed board
        ? (size, R) => { const lv = makeRouteFirstBoard(size, R, rc.setting); return lv && lv.regions.length <= rc.maxPatches ? lv : null; }
        : undefined;
  const res = climb(n, seed, {
    setting: rc.setting, minPatch: rc.minPatch, gradeFn, scoreFn, done: (b) => b.gr.dist === 0,
    ...(CLIMB_LEN[rank] ?? {}),
    ...(seedBoard ? { seedBoard } : {}),
  });
  const out = { seed, cls, ms: res.ms, moves: res.moves ?? 0 };
  if (res.failed) return { ...out, why: ['no board'] };

  const level = levelFrom(res.level);
  const c = classify(level, { late });
  const why = [...c.failed];
  if (c.m && c.rank !== rank && !why.includes('rank')) why.push('rank');
  const twoCell = res.level.g.filter((reg) => reg.length === 2).length;
  if (twoCell > rc.maxTwoCell) why.push('two-cell');
  if (rc.maxPatches && res.level.g.length > rc.maxPatches) why.push('patches');
  out.m = c.m;
  if (why.length) return { ...out, why: [...new Set(why)] };
  const pc = prePad(level);
  const keepPc = pc && prePadHolds(level, pc, rank) ? pc : null;
  return { ...out, why: [], entry: encode(rank, level, res.level, c.m, keepPc) };
}

/** A kept pond in the bank entry shape. `r` (its slot) and `th` (tier H) are set when its class is full. */
function encode(rank, level, lv, m, pc) {
  const { n, g, route, p } = lv;
  const owner = new Array(n * n);
  g.forEach((reg, i) => reg.forEach((x) => { owner[x] = i; }));
  const on = new Set(route);
  const z = g.filter((reg) => reg.length === 2 && reg.every((x) => on.has(x))).length;
  return {
    g: owner.map((x) => x.toString(36)).join(''),
    a: [route[0], route[route.length - 1]].sort((a, b) => a - b),
    p,
    s: [...route].sort((a, b) => a - b),
    f: route[0],
    w: route[route.length - 1],
    r: 0,
    v4: [rank, m.L, m.score],
    x: m.score,
    id: puzzleId(level),
    ...(pc ? { pc } : {}),
    ...(z ? { z } : {}),
  };
}

if (!isMainThread) {
  await loadLegacy();
  parentPort.on('message', (task) => {
    let r;
    try { r = runTask(task); } catch (err) { r = { seed: task.seed, cls: task.cls, ms: 0, moves: 0, why: [`threw: ${err.message}`] }; }
    parentPort.postMessage(r);
  });
}

/* --------------------------------------------------------------------- main */

/** Classes interleaved in proportion to how many of each are wanted. */
function classOrder(want) {
  const cls = Object.keys(want), total = cls.reduce((a, c) => a + want[c], 0);
  const got = Object.fromEntries(cls.map((c) => [c, 0])), out = [];
  for (let j = 0; j < total; j++) {
    const c = cls.reduce((b, x) => (want[x] * (j + 1) / total - got[x] > want[b] * (j + 1) / total - got[b] ? x : b));
    got[c]++; out.push(c);
  }
  return out;
}

async function build() {
  const name = arg('--recipe');
  const rc = RECIPES[name];
  if (!rc) { console.error(`--recipe one of: ${Object.keys(RECIPES).join(', ')}`); process.exit(2); }
  const SAMPLE = +arg('--sample', 0);
  // --ranks 3,4: build only those ranks of the recipe (a pilot or a top-up)
  const only = arg('--ranks', null)?.split(',');
  const classes = Object.fromEntries(Object.entries(rc.classes).filter(([c]) => !only || only.includes(c)));
  const want = SAMPLE ? Object.fromEntries(Object.keys(classes).map((c) => [c, SAMPLE])) : classes;
  const giveUp = Object.fromEntries(Object.keys(want).map((c) => [c, SAMPLE ? 60 * SAMPLE : 400 * want[c]]));
  const seedBase = (81 + Object.keys(RECIPES).indexOf(name)) * 1_000_000;
  const outDir = resolve(HERE, '.out');
  mkdirSync(outDir, { recursive: true });
  const OUT = resolve(outDir, `${name}${SAMPLE ? '.sample' : ''}.json`);
  const CKPT = resolve(outDir, `${name}${SAMPLE ? '.sample' : ''}.progress.json`);
  const order = classOrder(want);
  const t0 = Date.now();

  // processed state: everything below seed `next` has been filed (seed order)
  let state = { next: 0, kept: {}, seen: [], stats: {} };
  if (!process.argv.includes('--fresh')) {
    try { state = JSON.parse(readFileSync(CKPT, 'utf8')); console.log(`resuming ${name}: ${state.next} tasks filed`); } catch { /* fresh */ }
  }
  for (const c of Object.keys(want)) {
    state.kept[c] ||= [];
    state.stats[c] ||= { climbs: 0, ms: 0, kept: 0, why: {} };
  }
  const seen = new Set(state.seen);
  const full = (c) => state.kept[c].length >= want[c];
  const spent = (c) => state.stats[c].climbs >= giveUp[c];
  const open = (c) => !full(c) && !spent(c);
  const done = () => Object.keys(want).every((c) => !open(c));
  const checkpoint = () => {
    state.seen = [...seen];
    writeFileSync(CKPT + '.tmp', JSON.stringify(state));
    renameSync(CKPT + '.tmp', CKPT);
  };

  const buffer = new Map();
  let issued = state.next, lastCk = Date.now(), lastLog = Date.now();
  const file = (r) => {
    const s = state.stats[r.cls];
    if (!open(r.cls)) return;            // filled or given up before this seed's turn
    s.climbs++; s.ms += r.ms;
    if (r.entry && seen.has(r.entry.id)) r.why = ['duplicate'];
    if (r.why.length) { for (const w of r.why) s.why[w] = (s.why[w] ?? 0) + 1; return; }
    seen.add(r.entry.id);
    state.kept[r.cls].push(r.entry);
    s.kept++;
  };
  const log = (force) => {
    if (!force && Date.now() - lastLog < 30e3) return;
    lastLog = Date.now();
    const line = Object.keys(want).map((c) => `${c} ${state.kept[c].length}/${want[c]} (${state.stats[c].climbs} climbs)`).join('  ');
    console.log(`  ${((Date.now() - t0) / 60e3).toFixed(1)} min  ${line}`);
  };

  const W = Math.max(2, cpus().length - 2);
  const nextTask = () => {
    if (done()) return null;
    // a class that is already full or given up (by every seed filed so far) is
    // skipped: its result would be dropped at its turn anyway, so skipping keeps
    // the build deterministic
    for (let guard = 0; guard < order.length; guard++) {
      const seed = issued++;
      const cls = order[seed % order.length];
      if (open(cls)) return { recipe: name, seed: seedBase + seed, idx: seed, cls };
      buffer.set(seed, null);
    }
    return null;
  };
  const drain = () => {
    while (buffer.has(state.next)) {
      const r = buffer.get(state.next);
      buffer.delete(state.next);
      if (r) file(r);
      state.next++;
    }
  };

  await new Promise((finish) => {
    let live = W;
    for (let i = 0; i < W; i++) {
      const w = new Worker(fileURLToPath(import.meta.url));
      const feed = () => {
        const t = nextTask();
        drain();
        if (!t) { w.terminate(); if (--live === 0) finish(); return; }
        w.once('message', (r) => {
          buffer.set(t.idx, r);
          drain();
          log();
          if (Date.now() - lastCk > 120e3) { lastCk = Date.now(); checkpoint(); }
          feed();
        });
        w.postMessage(t);
      };
      w.on('error', (e) => console.error('worker error:', e?.message ?? e));
      feed();
    }
  });
  drain();
  checkpoint();
  log(true);

  // report: per class, kept boards, cpu per kept board, boards per hour on W workers
  const mins = (Date.now() - t0) / 60e3;
  console.log(`\n${name} (${rc.n}×${rc.n}, criteria ${VERSION}) — ${mins.toFixed(1)} min on ${W} workers`);
  const report = {};
  for (const c of Object.keys(want)) {
    const s = state.stats[c], kept = state.kept[c];
    const cpuPer = s.kept ? s.ms / s.kept / 1000 : null;
    const perHour = cpuPer ? Math.round((3600 * W) / cpuPer) : 0;
    const why = Object.entries(s.why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
    const med = (k) => { const xs = kept.map((e) => e[k]).sort((a, b) => a - b); return xs.length ? xs[xs.length >> 1] : '-'; };
    console.log(`  ${c.padEnd(4)} kept ${s.kept}/${want[c]} of ${s.climbs} climbs (${Math.round((100 * s.kept) / Math.max(1, s.climbs))}%)  `
      + `${cpuPer ? cpuPer.toFixed(1) + ' s cpu per kept' : 'none kept'}  ≈ ${perHour}/h  | median score ${med('x')}  | climbs that failed, by line: ${why || '—'}`);
    report[c] = { want: want[c], kept: s.kept, climbs: s.climbs, cpuSecPerKept: cpuPer, perHour, why: s.why };
  }

  // per class: Score order and tier H, then each pond under its slot, in cursor order
  const entries = {};
  for (const c of Object.keys(want)) {
    for (const e of markTiers(state.kept[c])) {
      const [k, slotRank] = rc.slot(+c, e.th ? 'H' : 'N');
      e.r = slotRank;
      if (k === 'super') e.n = rc.n;   // LATE_SUPER entries carry their size
      (entries[k] ||= []).push(e);
    }
  }
  writeFileSync(OUT, JSON.stringify({ recipe: name, n: rc.n, late: rc.late, criteria: VERSION, built: new Date().toISOString(), workers: W, minutes: +mins.toFixed(1), report, bankFile: rc.file, entries }));
  console.log(`wrote ${OUT}`);
  if (!SAMPLE) try { rmSync(CKPT, { force: true }); } catch { /* gone */ }
}

if (isMainThread && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
