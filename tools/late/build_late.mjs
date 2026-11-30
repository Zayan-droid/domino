/* Domino Path — build the late banks (ponds from 51 on): src/lateBank.js.
   -----------------------------------------------------------------------------
   Run:  node tools/late/build_late.mjs            build (all cores, resumes)
         node tools/late/build_late.mjs --fresh    ignore the checkpoint
         node tools/late/build_late.mjs --sample 10  ~10 per bank, to
                                         tools/late/.late-sample.js, timed

   Ranks and floors are src/lateRules.js: a late pond's rank is how much of its
   route is already locked, and every pond must leave enough pads to find.

   For every board:
     1. lay a long route first and build the patches round it
        (tools/lib/routefirst.mjs), so the pads cover far more of the board than
        the patch-first banks do;
     2. lock route cells until the pond has one route (tools/lib/pins.mjs);
     3. CLIMB toward fewer locked pads: move one off-route cell into a
        neighbouring patch, re-choose the locks, keep the move when it needs no
        more of them. The route never moves, so every patch on it keeps its full
        hop. Fewer locks = a harder rank;
     4. file it under the hardest (size, rank) that still has room. An easier
        rank is the same board with route cells added as locked pads, which
        never breaks the one-route proof (locking a pad only removes routes).

   A board appears in one bank only. Entries carry the bank.js fields the ladder
   reads (g a p s f w r id pc z, h = R4-H), x = locked share in thousandths, and
   are sorted most-locked first, so a bank gets harder as its cursor walks it. */

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { rng, makeRouteFirstBoard } from '../lib/gen.mjs';
import { nbrIdx, components, puzzleId } from '../lib/board.mjs';
import { chooseLocked } from '../lib/pins.mjs';
import { provesOneRoute } from '../lib/route.mjs';
import { prePad } from '../lib/grade.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rules = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);
const { rankOfShare, shareBand, R4H_SHARE, floorPads, LATE_FROM } = rules;

const SAMPLE = (() => { const i = process.argv.indexOf('--sample'); return i > 0 ? +(process.argv[i + 1] ?? 10) : 0; })();
const OUT = SAMPLE ? resolve(HERE, '.late-sample.js') : resolve(HERE, '../../src/lateBank.js');
const CKPT = resolve(HERE, SAMPLE ? '.late-sample-progress.json' : '.late-progress.json');

/* Boards per bank, for the deliveries from pond 51 (the cursor reuses a bank
   under 8 symmetries). From 51 every board is one size up (Zayan, 2026-11-11:
   on his recorded play only the bigger boards reached 1.5 minutes): 8×8 is the
   everyday board and carries the weight and the Daily; 7×7 the breathers and the
   variety slots; 9×9 the HARD ponds and Super Hard, R5 only. The 9×9 boards are
   split between the two when written: SUPER_COUNT to the Super Hard schedule,
   the rest to the HARD bank. "4H" is R4 at R4H_SHARE or less. */
const SUPER_COUNT = 275;
const TARGET = {
  7: { 3: 250, 4: 300, '4H': 250, 5: 200 },
  8: { 3: 250, 4: 300, '4H': 250, 5: 300 },
  9: { 5: SUPER_COUNT + 200 },
};
const scaled = SAMPLE
  ? Object.fromEntries(Object.entries(TARGET).map(([n, t]) => [n, Object.fromEntries(Object.keys(t).map((k) => [k, SAMPLE]))]))
  : TARGET;

/* Route-first settings per size: route cells, size of a patch the route uses,
   size of one it skips. Patches stay at 3+ cells so no hop is handed over by a
   two-cell patch. */
const GEN = {
  6: { len: [14, 16], grow: [3, 5], idle: [3, 5] },
  7: { len: [20, 22], grow: [4, 6], idle: [3, 6] },
  8: { len: [26, 30], grow: [4, 6], idle: [3, 6] },
  9: { len: [32, 38], grow: [4, 6], idle: [3, 6] },
};
const MIN_PATCH = 3, MAX_PATCH = 8;
const CLIMB_MOVES = 160, STALE = 60;
/* Proof work per climb step, and wall time per climb. A full-budget proof can take
   seconds on a long route, and a climb asks for one at every step; a step whose
   proof runs out simply does not count. Every kept pond is re-proved at full
   budget by tools/late/verify_late.mjs. */
const CLIMB_BUDGET = 250_000, CLIMB_MS = 4000;
const MAX_TWO_CELL = 2;      // ladder.js MAX_FORCED
// the loosest floor any late pond meets (pond 51); the ladder re-checks per stretch
const minFind = (n) => floorPads(n, LATE_FROM);

/* ------------------------------------------------------------------ worker */

const flat = (n, cells) => cells.map(([r, c]) => r * n + c);
const toCell = (n, i) => [(i / n) | 0, i % n];

function regionsOf(n, owner) {
  const regions = [];
  owner.forEach((p, i) => { (regions[p] ||= []).push(toCell(n, i)); });
  return regions.filter(Boolean);
}

/** Locks for this patch map: the old ones if they still prove one route, or a fresh choice; fewer wins. */
function locksFor(n, owner, base, R, oldPins) {
  const level = { ...base, regions: regionsOf(n, owner) };
  const route = flat(n, base.solution).sort((a, b) => a - b);
  let best = null;
  if (oldPins && provesOneRoute(level, [...base.anchors, ...oldPins], route, { budget: CLIMB_BUDGET }) === true) best = oldPins;
  const got = chooseLocked(level, R, { budget: CLIMB_BUDGET });
  if (got && (!best || got.pins.length < best.length)) best = got.pins;
  return best ? { level: { ...level, lilies: best }, pins: best } : null;
}

export function climb(n, seed) {
  const R = rng(seed);
  for (let attempt = 0; attempt < 50; attempt++) {
    const b = makeRouteFirstBoard(n, R, { ...GEN[n], budget: CLIMB_BUDGET });
    if (!b) continue;
    const N = n * n, nb = nbrIdx(n);
    const owner = new Array(N);
    b.regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
    const onRoute = new Uint8Array(N);
    for (const [r, c] of b.solution) onRoute[r * n + c] = 1;
    const base = { n, solution: b.solution, start: b.start, goal: b.goal, anchors: b.anchors };
    let cur = { level: b, pins: b.lilies }, ownerCur = owner;
    let stale = 0;
    const t0 = Date.now();
    for (let m = 0; m < CLIMB_MOVES && stale < STALE && Date.now() - t0 < CLIMB_MS; m++) {
      const c = R.int(0, N - 1);
      if (onRoute[c]) { stale++; continue; }
      const p = ownerCur[c];
      const qs = [...new Set(nb[c].map((x) => ownerCur[x]))].filter((q) => q !== p);
      if (!qs.length) { stale++; continue; }
      const q = R.pick(qs);
      const pCells = [], qSize = ownerCur.filter((o) => o === q).length;
      ownerCur.forEach((o, i) => { if (o === p && i !== c) pCells.push(i); });
      if (pCells.length < MIN_PATCH || qSize >= MAX_PATCH || components(n, pCells, nb).length !== 1) { stale++; continue; }
      const next = ownerCur.slice();
      next[c] = q;
      const got = locksFor(n, next, base, R, cur.pins);
      if (!got || got.pins.length > cur.pins.length) { stale++; continue; }
      if (got.pins.length < cur.pins.length) stale = 0; else stale++;
      cur = got; ownerCur = next;
    }
    // renumber patches 0..k-1 (a move can empty none, but keep ids dense anyway)
    const ids = new Map();
    const dense = ownerCur.map((p) => { if (!ids.has(p)) ids.set(p, ids.size); return ids.get(p); });
    const regions = regionsOf(n, dense);
    const two = regions.filter((r) => r.length === 2).length;
    if (two > MAX_TWO_CELL) continue;
    return { n, regions, solution: b.solution, start: b.start, goal: b.goal, anchors: b.anchors, lilies: cur.pins };
  }
  return null;
}

if (!isMainThread) {
  parentPort.on('message', (task) => {
    const t0 = Date.now();
    let board = null;
    try { board = climb(task.n, task.seed); } catch (e) { board = null; }
    parentPort.postMessage({ id: task.id, n: task.n, board, ms: Date.now() - t0 });
  });
}

/* -------------------------------------------------------------------- main */

const keyOf = (n, r) => `${n}_${r === '4H' ? '4' : r}`;
const lockedCount = (lv) => new Set(flat(lv.n, [...lv.anchors, ...lv.lilies, lv.start, lv.goal])).size;

/** The (rank, anchors) variants of a board: its hardest, and easier ones with route cells locked. */
function variantsOf(lv, R) {
  const n = lv.n;
  const len = lv.solution.length;
  const locked0 = lockedCount(lv);
  const out = [];
  const g0 = locked0 / len;
  const r0 = Math.min(5, rankOfShare(g0));
  for (let r = r0; r >= 3; r--) {
    // locked count that puts the share inside rank r's band (R4 split into H / N)
    const bands = r === 4 ? [['4H', 0.22, R4H_SHARE], ['4', R4H_SHARE, 0.28]] : [[String(r), ...shareBand(r)]];
    for (const [slot, lo, hi] of bands) {
      let k = Math.max(locked0, Math.floor(lo * len) + 1);
      while (k / len <= lo + 1e-9) k++;
      if (k / len > hi + 1e-9) continue;
      if (len - k < minFind(n)) continue;
      // lock (k - locked0) more route cells, spread at random
      const lockedSet = new Set(flat(n, [...lv.anchors, ...lv.lilies, lv.start, lv.goal]));
      const free = R.shuffle(flat(n, lv.solution).filter((i) => !lockedSet.has(i)));
      const add = free.slice(0, k - locked0).map((i) => toCell(n, i));
      out.push({ slot, anchors: [...lv.anchors, ...add], share: k / len });
    }
  }
  return out;
}

function encode(lv, v, id) {
  const { n } = lv;
  const owner = new Array(n * n);
  lv.regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  const level = { ...lv, anchors: v.anchors };
  const pc = prePad(level);
  const on = new Set(flat(n, lv.solution));
  const z = lv.regions.filter((reg) => reg.length === 2 && reg.every(([r, c]) => on.has(r * n + c))).length;
  return {
    g: owner.map((x) => x.toString(36)).join(''),
    a: flat(n, v.anchors).sort((a, b) => a - b),
    p: flat(n, lv.lilies),
    s: flat(n, lv.solution).sort((a, b) => a - b),
    f: lv.start[0] * n + lv.start[1],
    w: lv.goal[0] * n + lv.goal[1],
    r: v.slot === '4H' ? 4 : +v.slot,
    x: Math.round(v.share * 1000),
    id,
    ...(v.slot === '4H' ? { h: 1 } : {}),
    ...(pc ? { pc } : {}),
    ...(z ? { z } : {}),
  };
}

function runPool(onDone, nextTask) {
  return new Promise((done) => {
    const W = Math.max(2, cpus().length - 2);
    let live = W, id = 0;
    const self = fileURLToPath(import.meta.url);
    for (let i = 0; i < W; i++) {
      const w = new Worker(self);
      const feed = () => {
        const t = nextTask();
        if (!t) { w.terminate(); if (--live === 0) done(); return; }
        w.postMessage({ ...t, id: id++ });
      };
      w.on('message', (m) => { onDone(m); feed(); });
      w.on('error', (e) => console.error('worker error:', e?.message ?? e));
      feed();
    }
  });
}

async function build() {
  const t0 = Date.now();
  const banks = {};   // "n_slot" -> [{ entry }]
  const seen = new Set();
  let seedNext = 1;
  if (!process.argv.includes('--fresh')) {
    try {
      const saved = JSON.parse(readFileSync(CKPT, 'utf8'));
      Object.assign(banks, saved.banks); saved.seen.forEach((x) => seen.add(x)); seedNext = saved.seedNext;
      console.log(`resuming: ${Object.values(banks).reduce((a, b) => a + b.length, 0)} kept`);
    } catch { /* fresh */ }
  }
  const room = (n, slot) => (scaled[n]?.[slot] ?? 0) - (banks[`${n}_${slot}`]?.length ?? 0);
  const need = (n) => Object.keys(scaled[n]).reduce((a, s) => a + Math.max(0, room(n, s)), 0);
  const sizes = Object.keys(scaled).map(Number);
  let lastCk = Date.now(), done = 0, kept = 0, dropped = 0;
  /* A size whose remaining banks keep turning boards away is given up on and
     reported short: some share bands hold no whole number of locked pads on a
     short route (6×6 R4 at 14 or 16 route cells, for one). */
  const GIVE_UP = 1500;
  const misses = {}, exhausted = new Set();
  const pickR = rng(4242);
  const cpu = {};
  const checkpoint = () => {
    const tmp = CKPT + '.tmp';
    writeFileSync(tmp, JSON.stringify({ banks, seen: [...seen], seedNext }));
    renameSync(tmp, CKPT);
  };
  const status = () => sizes.map((n) => `${n}: ` + Object.keys(scaled[n]).map((s) => `${s} ${banks[`${n}_${s}`]?.length ?? 0}/${scaled[n][s]}`).join(' ')).join(' | ');

  await runPool((m) => {
    done++;
    (cpu[m.n] ||= { ms: 0, kept: 0 }).ms += m.ms;
    if (done % 200 === 0) console.log(`  ${done} boards, kept ${kept}, dropped ${dropped}, ${((Date.now() - t0) / 1000).toFixed(0)}s  ${status()}`);
    const miss = () => {
      dropped++;
      misses[m.n] = (misses[m.n] ?? 0) + 1;
      if (misses[m.n] >= GIVE_UP && !exhausted.has(m.n)) { exhausted.add(m.n); console.log(`  giving up on ${m.n}×${m.n}: ${GIVE_UP} boards in a row fit no bank with room`); }
    };
    const lv = m.board;
    if (!lv) { miss(); return; }
    const id = puzzleId(lv);
    if (seen.has(id)) { miss(); return; }
    const R = rng(m.id * 7919 + 17);
    const vs = variantsOf(lv, R).filter((v) => room(lv.n, v.slot) > 0);
    if (!vs.length) { miss(); return; }
    misses[m.n] = 0;
    const v = vs[0];   // hardest first
    seen.add(id);
    (banks[`${lv.n}_${v.slot}`] ||= []).push(encode(lv, v, id));
    kept++; cpu[lv.n].kept++;
    if (Date.now() - lastCk > 120e3) { lastCk = Date.now(); checkpoint(); }
  }, () => {
    // hand out work to the sizes still short, in proportion to what each still needs
    const open = sizes.filter((x) => need(x) > 0 && !exhausted.has(x));
    if (!open.length) return null;
    let roll = pickR.next() * open.reduce((a, x) => a + need(x), 0);
    let n = open[open.length - 1];
    for (const x of open) { roll -= need(x); if (roll < 0) { n = x; break; } }
    return { n, seed: n * 10_000_000 + seedNext++ };
  });
  checkpoint();

  const LATE_BANK = {};
  for (const [k, list] of Object.entries(banks)) {
    const [n, slot] = k.split('_');
    if (n === '9') continue;
    const key = keyOf(+n, slot);
    (LATE_BANK[key] ||= []).push(...list);
  }
  // 9×9: every other board to the Super Hard schedule until it has SUPER_COUNT, the rest are HARD
  const nines = [...(banks['9_5'] ?? [])];
  const superList = [], hardList = [];
  nines.forEach((e, i) => ((i % 2 === 0 && superList.length < SUPER_COUNT) || hardList.length >= nines.length - SUPER_COUNT ? superList : hardList).push(e));
  if (hardList.length) LATE_BANK['9_5'] = hardList;
  for (const list of Object.values(LATE_BANK)) list.sort((a, b) => b.x - a.x);
  const LATE_SUPER = superList.sort((a, b) => b.x - a.x).map((e) => ({ ...e, n: 9 }));
  const count = Object.fromEntries(Object.entries(LATE_BANK).map(([k, v]) => [k, `${v.length} (${v.filter((e) => e.h).length} H)`]));
  writeFileSync(OUT, `/* Domino Path — late banks, ponds from ${LATE_FROM} on. GENERATED by tools/late/build_late.mjs; do not edit.
   Every pond has exactly ONE route (tools/lib/route.mjs). Ranked by locked share
   (src/lateRules.js): r = rank, h = R4-H, x = locked share in thousandths.
   Same fields as bank.js otherwise. Sorted most-locked first in each bank.
   Built ${new Date().toISOString().slice(0, 10)}: ${JSON.stringify(count)}, super ${LATE_SUPER.length} */
export const LATE_BANK = ${JSON.stringify(LATE_BANK)};
export const LATE_SUPER = ${JSON.stringify(LATE_SUPER)};
`);
  console.log(`\nwrote ${OUT}\n  ${JSON.stringify(count)}  super ${LATE_SUPER.length}`);
  console.log(`  ${kept} kept, ${dropped} dropped, ${((Date.now() - t0) / 1000).toFixed(0)}s wall`);
  for (const [n, c] of Object.entries(cpu)) console.log(`  ${n}×${n}: ${c.kept} kept, ${(c.ms / Math.max(1, c.kept) / 1000).toFixed(1)}s cpu per kept board`);
  const short = [];
  for (const n of sizes) for (const s of Object.keys(scaled[n])) if (room(n, s) > 0) short.push(`${n}_${s} short ${room(n, s)}`);
  if (short.length) console.log('  under target: ' + short.join(', '));
  try { rmSync(CKPT, { force: true }); } catch { /* gone */ }
}

/* Only when run as a script, so the climber can be imported and timed. */
if (isMainThread && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
