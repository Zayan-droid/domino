/* Domino Path — the v3 builder: one entry point, one recipe per run.
   -----------------------------------------------------------------------------
   Run:  node tools/build/build.mjs --recipe late8              build (all cores, resumes)
         node tools/build/build.mjs --recipe late8 --fresh      ignore the checkpoint
         node tools/build/build.mjs --recipe late8 --sample 10  pilot: ~10 per class, timed

   BUILDER_V3_PLAN.md. Recipes are tools/build/recipes.mjs; the criteria are
   tools/lib/criteria.mjs (DIFFICULTY_CRITERIA.md v3, trimmed).

   For every task (one seed, one target class):
     1. seed a board: route first (recipe.setting) or patches first
        (recipe.partition), with the pins the one-route proof needs;
     2. CLIMB toward the class's v3 row (tools/lib/climb.mjs): move one off-route
        cell into a neighbouring patch, strip every pin the proof can spare, keep
        the move when the board is no further from the row. The score is how far
        short the board is on every gate line, scaled so lines weigh alike, with
        pads to find as the tie-break. The climb stops when nothing is short;
     3. judge the result in full, N included (it needs the slow trace), and keep
        it only when it passes every gate line of its class, has no more two-cell
        patches than the recipe allows, (ponds 1–50) grades at exactly its class,
        and with its pre-pad down still passes the class one step easier (depth
        lines only; DIFFICULTY_CRITERIA.md rule 4).
   A board is filed only under the class it climbed for, and results are filed
   in SEED ORDER whatever order the workers finish in, so the same recipe gives
   the same bank on any machine (build_banks.mjs files as workers finish, which is
   why its banks cannot be rebuilt byte for byte).

   It writes tools/build/.out/<recipe>.json (or <recipe>.sample.json): the entries
   per bank key, in the bank.js / lateBank.js shape, plus the build's statistics.
   It never writes src/: putting a recipe's output into the game is a separate,
   reviewed step (BUILDER_V3_PLAN.md, steps 3–5). */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, renameSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { RECIPES, CLASS_BELOW } from './recipes.mjs';
import { climb } from '../lib/climb.mjs';
import { measure, fromTrace, judge, distance, V3, VERSION } from '../lib/criteria.mjs';
import { trace } from '../depth/trace.mjs';
import { makeBoard, randomPartition } from '../lib/gen.mjs';
import { puzzleId } from '../lib/board.mjs';
import { grade, prePad } from '../lib/grade.mjs';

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

function runTask({ recipe: name, seed, cls }) {
  const rc = RECIPES[name];
  const { n, late } = rc;
  const row = V3[n][cls];
  const overshoot = (m) => (rc.exactRank && m.R > row.R ? (m.R - row.R) / 0.5 : 0);
  const gradeFn = (level) => {
    const tr = trace(level);
    if (!tr) return null;
    const m = fromTrace(tr);
    return { r: m.R, top: m.top, hard: m.H, steps: [], m };
  };
  const scoreFn = (c) => {
    c.gr.dist = distance(c.gr.m, n, cls, { late }) - overshoot(c.gr.m);
    return c.gr.dist + 0.001 * c.toFind;
  };
  const seedBoard = rc.partition
    ? (size, R) => makeBoard(size, R, { partition: (s, R2) => randomPartition(s, R2, rc.partition[0], rc.partition[1]) })
    : undefined;
  const res = climb(n, seed, {
    setting: rc.setting, minPatch: rc.minPatch, gradeFn, scoreFn, done: (b) => b.gr.dist === 0,
    ...(seedBoard ? { seedBoard } : {}),
  });
  const out = { seed, cls, ms: res.ms, moves: res.moves ?? 0 };
  if (res.failed) return { ...out, why: ['no board'] };

  const level = levelFrom(res.level);
  const m = measure(level, { withN: true });
  if (!m) return { ...out, why: ['solve'] };
  const why = judge(m, n, cls, { late }).failed;
  if (rc.exactRank && m.R !== row.R) why.push('rank');
  const twoCell = res.level.g.filter((reg) => reg.length === 2).length;
  if (twoCell > rc.maxTwoCell) why.push('two-cell');
  const pc = prePad(level);
  const below = CLASS_BELOW[cls];
  if (!why.length && pc && below && V3[n][below]) {
    const m2 = measure({ ...level, lilies: [...level.lilies, ...cellsOf(n, pc)] }, { withN: false });
    const j = m2 && judge(m2, n, below, { late }).failed.filter((x) => x !== 'P');
    if (!j || j.length) why.push('pre-pad');
  }
  out.m = m;
  if (why.length) return { ...out, why };
  return { ...out, why: [], entry: encode(rc, cls, level, res.level, m, pc, twoCell) };
}

function encode(rc, cls, level, lv, m, pc, twoCell) {
  const { n, g, route, p } = lv;
  const owner = new Array(n * n);
  g.forEach((reg, i) => reg.forEach((x) => { owner[x] = i; }));
  const on = new Set(route);
  const z = g.filter((reg) => reg.length === 2 && reg.every((x) => on.has(x))).length;
  const e = {
    g: owner.map((x) => x.toString(36)).join(''),
    a: [route[0], route[route.length - 1]].sort((a, b) => a - b),
    p,
    s: [...route].sort((a, b) => a - b),
    f: route[0],
    w: route[route.length - 1],
    r: V3[n][cls].R,
    q: m.R,
    id: puzzleId(level),
    ...(cls === 'R4H' ? { h: 1 } : {}),
    ...(pc ? { pc } : {}),
    ...(z ? { z } : {}),
    v: m.wL,
  };
  if (rc.late) e.x = Math.round(m.G * 1000);
  else { const gr = grade(level); e.x = gr.rating; e.k = gr.steps; }
  e.twoCell = twoCell;
  return e;
}

if (!isMainThread) {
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
  const want = SAMPLE ? Object.fromEntries(Object.keys(rc.classes).map((c) => [c, SAMPLE])) : rc.classes;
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
      + `${cpuPer ? cpuPer.toFixed(1) + ' s cpu per kept' : 'none kept'}  ≈ ${perHour}/h  | median wL ${med('v')}  | climbs that failed, by line: ${why || '—'}`);
    report[c] = { want: want[c], kept: s.kept, climbs: s.climbs, cpuSecPerKept: cpuPer, perHour, why: s.why };
  }

  // entries per bank key, sorted easiest first (by weighted L), as the cursor walks them
  const entries = {};
  for (const c of Object.keys(want)) {
    const k = rc.bank[c];
    (entries[k] ||= []).push(...state.kept[c]);
  }
  for (const list of Object.values(entries)) list.sort((a, b) => a.v - b.v);
  writeFileSync(OUT, JSON.stringify({ recipe: name, n: rc.n, criteria: VERSION, built: new Date().toISOString(), workers: W, minutes: +mins.toFixed(1), report, bankFile: rc.bank.file, entries }));
  console.log(`wrote ${OUT}`);
  if (!SAMPLE) try { rmSync(CKPT, { force: true }); } catch { /* gone */ }
}

if (isMainThread && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
