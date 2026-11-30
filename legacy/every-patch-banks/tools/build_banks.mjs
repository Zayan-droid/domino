/* Domino Path — build the puzzle banks the Meowdoku-style ladder draws from.
   -----------------------------------------------------------------------------
   Run:  node tools/build_banks.mjs           build src/bank.js  (hours, all cores)
         node tools/build_banks.mjs --verify  re-prove every shipped entry
         node tools/build_banks.mjs --only 9,shape   build just those sources
         node tools/build_banks.mjs --fresh   ignore the checkpoint and restart

   The build takes hours and only writes src/bank.js at the very END, so losing
   the process used to lose everything. It now checkpoints what it has kept to
   tools/.bank-progress.json every so often and picks up from there, skipping the
   sources it already finished. Boards already proven stay proven — nothing in a
   checkpoint is re-derived, only re-filed.

   Meowdoku does not ship a level list. Each level number picks a board SIZE from
   a fixed cycle and a technique RANK (R1–R5) from the player's difficulty state,
   then takes the next puzzle from the bank for that (size, rank, tier) — see
   src/ladder.js. This tool fills those banks. There are four of them:

     BANK          the everyday (size, rank) pools
     SPECIAL_BANK  the 18 curated level numbers
     SUPER_BANK    the Super Hard schedule: one flat list, walked in order
     VARIETY_BANK  the two variety flavours, keyed "<flavour>_<size>_<rank>"

   For every source board (the graded pool in tools/pool, and freshly generated
   boards where a size runs thin):
     1. prove it has one solution;
     2. choose its pins — the proof cells that make "flower open + every locked pad
        joined" equal "every patch fed" (tools/lib/pins.mjs);
     3. grade it with the technique ladder (tools/lib/grade.mjs), and walk it DOWN
        the ranks by adding solution cells as anchors one at a time, cheapest
        first — the same board at fewer clues is a harder rank;
     4. work out its pre-pad (the hop the easy techniques cannot reach) and how
        many of its patches are forced by shape alone;
     5. file it under ONE (size, rank) whose bank still has room. A board appears
        in one bank only: Meowdoku's puzzle ID is the region map, so two clue
        counts of one board are one puzzle.
   Adding anchors never breaks steps 1–2: a solution cell keeps the solution
   unique, and more pads down only removes boards from the proof's search.

   Within a bank, entries are sorted by rating (the cursor walks them in order,
   so a bank gets harder as it is used), and the top 30% of R4/R5 are tier H. */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { solve, verifySolution, puzzleId, key } from './lib/board.mjs';
import { grade, prePad } from './lib/grade.mjs';
import { chooseLilies, starve, shapeErrors } from './lib/pins.mjs';
import { makeBoard, rng, randomPartition, maskedPartition, shapeMask, SHAPE_NAMES } from './lib/gen.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../src/bank.js');
const CKPT = resolve(HERE, '.bank-progress.json');

/* How often to write the checkpoint. Every 60 kept boards is a few seconds of
   JSON against the minutes each board costs to prove, so the trade is heavily
   one-sided. */
const CKPT_EVERY = 60;

/* How many boards each bank holds. The cursor walks a bank, then walks it again
   under the next of 8 symmetries, so 100 boards serve 800 deliveries. Sized from
   how the ladder uses each over 2000 levels (src/ladder.js): 1003 normal ponds at
   the everyday size, 188 HARD (everyday size at R5), 596 variety and 195 Super
   Hard. 7_4 is the busiest pool in the game, so it gets Meowdoku's own 514. */
const TARGET = {
  4: { 1: 15, 2: 8 },
  5: { 1: 40, 2: 40, 3: 15 },
  6: { 1: 50, 2: 120, 3: 150, 4: 200, 5: 40 },
  7: { 1: 40, 2: 200, 3: 300, 4: 514, 5: 200 },
  8: { 3: 60, 4: 120, 5: 40 },
};

/* The Super Hard schedule, with Meowdoku's own composition: 275 boards, 7 at R4
   and 268 at R5 (bankDataSuperHard.json), all on the biggest board. It ships as
   one flat rating-sorted list because the schedule walks it straight through —
   the nth Super Hard is the same board for every player. */
const SUPER_TARGET = { 9: { 4: 7, 5: 268 } };

/* The two variety banks, at the size the variety slots land on. Their rank mix
   is bankDataSP_TT's own (27/81/84/229/11 of 432, so roughly 6/19/19/53/3 %),
   scaled to 201 for the shape bank and to 169 — the size of their LinkedIn-style
   bank — for the open-water one. R4 dominating is the point: a variety pond is a
   change of scenery, not a change of difficulty. */
const VARIETY_TARGET = {
  shape: { 6: { 1: 13, 2: 37, 3: 39, 4: 106, 5: 6 } },
  open: { 6: { 1: 10, 2: 32, 3: 32, 4: 89, 5: 6 } },
};

/* Meowdoku's special levels, mapped onto our sizes (see SPECIAL in ladder.js). The
   builder keeps a separate small bank of the right (size, rank) for them. */
const SPECIAL_NEED = { 6: { 2: 3, 3: 2, 4: 13 } };

const MIN_TO_FIND = (n) => n;          // a pond must leave at least n pads to find
const TIMEOUT_MS = { 4: 20e3, 5: 40e3, 6: 60e3, 7: 90e3, 8: 90e3, 9: 300e3 };

/* The rank walk tries each remaining solution cell as the next anchor and keeps
   the cheapest. On a 9×9 that is ~40 grades per rank step and four steps, which
   is minutes per board; sampling keeps the walk honest (it still takes the
   cheapest of what it looked at) at a fraction of the cost. */
const WALK_SAMPLE = 8;

/* ------------------------------------------------------------------ worker */

/* The patch-size ranges below are measured, not chosen. Hardness in this game
   comes from patch COUNT as much as from patch size: a board carved into very
   large patches has few of them, the route and the 2×2 rule pin everything at
   once, and it grades R1 however big the board is. Swept over 6×6, 7×7 and 9×9,
   the ranges that actually reach R4 and R5 are:

     6×6 3–6   ~7 patches, ~9 steps, 11 % R4+     the everyday small board
     7×7 3–7   ~8 patches, ~14 steps, 23 % R4+    the everyday board and HARD
     6×6 4–8   ~5 patches, ~8 steps,  4 % R4+     open water: visibly fewer,
                                                  bigger patches than normal
     6×6 shape 2–4 inside / 3–6 outside           ~8 patches, ~9 steps, 10 % R4+

   Anchor pruning (dropping clues the proof does not need, which makes a board
   as hard as it can be) was measured too: it buys about 3 points of R4+ for
   roughly 3x the generation cost, so generating 3x more boards is the better
   trade and it is not used. */

/** The partition a generated source asks for, rebuilt worker-side from its opts. */
function partitionFor(opts) {
  if (opts?.shape) {
    // a silhouette in small patches, the water round it in slightly larger ones:
    // the small-against-large contrast is what makes the shape read, and keeping
    // the outside moderate is what keeps the board deducible
    const name = opts.shape;
    const inside = opts.inside ?? [2, 4];
    const outside = opts.outside ?? [3, 6];
    // maskedPartition hands the silhouette back with the regions; it is stashed
    // on the function so the worker can read it off the board that came out
    const fn = (n, R) => {
      const got = maskedPartition(n, R, shapeMask(n, name), inside, outside);
      fn.mask = got ? got.mask : null;
      return got ? got.regions : null;
    };
    return fn;
  }
  if (opts?.open) {
    // one hop in a wide stretch of water: fewer patches, many hops each
    const [lo, hi] = opts.range ?? [4, 8];
    return (n, R) => randomPartition(n, R, lo, hi);
  }
  if (opts?.range) {
    const [lo, hi] = opts.range;
    return (n, R) => randomPartition(n, R, lo, hi);
  }
  return null;
}

function ladderOf(board, { walk = true } = {}) {
  const sols = solve(board, { limit: 2 });
  if (!sols || sols.length !== 1) return null;
  const solKeys = new Set(board.solution.map(([r, c]) => r * board.n + c));
  if (sols[0].length !== solKeys.size || sols[0].some((x) => !solKeys.has(x))) return null;
  if (!verifySolution(board, board.solution)) return null;

  let lilies = board.lilies;
  if (!lilies) {
    const res = chooseLilies(board);
    if (!res.proven || shapeErrors(board, res.lilies).length) return null;
    lilies = res.lilies.map((k) => k.split(',').map(Number));
  }
  let cur = { ...board, lilies };
  let g = grade(cur);
  if (!g) return null;
  const out = [];
  const keep = (lv, gr) => { if (gr.toFind >= MIN_TO_FIND(lv.n)) out.push({ anchors: lv.anchors, grade: gr }); };
  keep(cur, g);
  const R = rng(board.n * 7919 + out.length + 1);
  while (walk && g.r > 1) {
    const given = new Set([...cur.anchors, ...cur.lilies].map(([r, c]) => key(r, c)));
    const free = cur.solution.filter(([r, c]) => !given.has(key(r, c)));
    if (!free.length) break;
    const look = free.length > WALK_SAMPLE ? R.shuffle(free.slice()).slice(0, WALK_SAMPLE) : free;
    let best = null;
    for (const cell of look) {
      const lv = { ...cur, anchors: [...cur.anchors, cell] };
      const gr = grade(lv);
      if (!gr) continue;
      if (!best || gr.r < best.g.r || (gr.r === best.g.r && gr.rating < best.g.rating)) best = { lv, g: gr };
    }
    if (!best) break;
    const dropped = best.g.r < g.r;
    cur = best.lv; g = best.g;
    if (dropped) keep(cur, g);
  }
  return { lilies, ladder: out, id: puzzleId(board) };
}

function verifyEntry(lv) {
  const sols = solve(lv, { limit: 2 });
  if (!sols || sols.length !== 1) return 'not unique';
  if (!verifySolution(lv, lv.solution)) return 'solution breaks a rule';
  const lil = lv.lilies.map(([r, c]) => key(r, c));
  const wrong = shapeErrors(lv, lil);
  if (wrong.length) return wrong.join('; ');
  if (starve(lv, lil).bad !== false) return 'a patch can be left short behind a finished route';
  const g = grade(lv);
  if (!g || g.r !== lv.r) return `grades R${g?.r} not R${lv.r}`;
  return null;
}

if (!isMainThread) {
  parentPort.on('message', (task) => {
    let result = null;
    try {
      if (task.kind === 'gen') {
        const R = rng(task.seed);
        const partition = partitionFor(task.opts);
        const tries = task.opts?.tries ?? 400;
        for (let i = 0; i < tries && !result; i++) {
          const b = makeBoard(task.n, R, { ...task.opts, partition });
          const lad = b && ladderOf(b, { walk: task.walk !== false });
          if (lad) result = { board: { ...b, mask: partition?.mask ?? null }, ...lad };
        }
      } else if (task.kind === 'board') {
        const res = ladderOf(task.board, { walk: task.walk !== false });
        result = res && { board: task.board, ...res };
      } else if (task.kind === 'verify') {
        result = verifyEntry(task.level);
      }
    } catch (e) {
      result = task.kind === 'verify' ? `threw: ${e.message}` : null;
    }
    parentPort.postMessage({ id: task.id, result });
  });
}

/* --------------------------------------------------------------- the pool */

function runPool(tasks, onDone, { workers = Math.max(2, cpus().length - 2), wanted = () => true } = {}) {
  return new Promise((done) => {
    let next = 0, active = 0;
    const self = fileURLToPath(import.meta.url);
    const spawn = () => {
      const w = new Worker(self);
      w.busy = null;
      w.on('message', ({ id, result }) => {
        clearTimeout(w.timer);
        const task = w.busy; w.busy = null; active--;
        onDone(task, result);
        feed(w);
      });
      /* A worker that dies on load used to vanish here: every task came back null,
         the build reported "0 kept, N dropped, 0s" and nothing said why. */
      w.on('error', (e) => { console.error('worker error:', e && e.message ? e.message : e); });
      return w;
    };
    const feed = (w) => {
      while (next < tasks.length && !wanted(tasks[next])) next++;
      if (next >= tasks.length) {
        w.terminate();
        if (active === 0 && pool.every((x) => !x.busy)) done();
        return;
      }
      const task = tasks[next++];
      w.busy = task; active++;
      w.timer = setTimeout(() => {
        // a board whose proof will not finish: drop it, replace the worker
        const i = pool.indexOf(w);
        w.terminate();
        active--;
        onDone(task, null, true);
        pool[i] = spawn();
        feed(pool[i]);
      }, TIMEOUT_MS[task.n] ?? 120e3);
      w.postMessage(task);
    };
    const pool = Array.from({ length: workers }, spawn);
    pool.forEach(feed);
  });
}

/* ---------------------------------------------------------------- encoding */

const flat = (n, cells) => cells.map(([r, c]) => r * n + c).sort((a, b) => a - b);

/** Patches of exactly two cells: their hop is forced, so they are free pads. */
function forcedCount(board) {
  return board.regions.filter((reg) => reg.length === 2).length;
}

function encode(board, variant, lilies, id) {
  const { n } = board;
  const owner = new Array(n * n);
  board.regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  const g = variant.grade;
  // the pre-pad is read off THIS clue count, not the board's hardest version
  const pc = prePad({ ...board, anchors: variant.anchors, lilies });
  const z = forcedCount(board);
  /* The silhouette, one character per cell in the same order as g. The patch
     sizes either side of it are close enough that its border is lost among all
     the others, and making the contrast big enough to SEE costs most of the
     difficulty — so the pond draws the shape in the water from this instead. */
  const sm = board.mask ? (() => {
    const set = new Set(board.mask);
    return Array.from({ length: n * n }, (_, i) => (set.has(i) ? '1' : '0')).join('');
  })() : null;
  return {
    g: owner.map((x) => x.toString(36)).join(''),
    a: flat(n, variant.anchors),
    p: flat(n, lilies),
    s: flat(n, board.solution),
    f: board.start[0] * n + board.start[1],
    w: board.goal[0] * n + board.goal[1],
    r: g.r,
    x: g.rating,
    k: g.steps,
    id,
    ...(pc ? { pc } : {}),
    ...(z ? { z } : {}),
    ...(sm ? { sm } : {}),
  };
}

export function decode(n, e) {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { const id = parseInt(ch, 36); (regions[id] ||= []).push(cell(i)); });
  return {
    n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell),
    start: cell(e.f), goal: cell(e.w), r: e.r,
  };
}

/* -------------------------------------------------------------------- main */

/* Where a finished board may be filed. A source can only reach the stores its
   own shape belongs to: a silhouette board is no use in the everyday bank, and
   an everyday board cannot stand in for one. */
const STORES = {
  main: TARGET,
  special: SPECIAL_NEED,
  super: SUPER_TARGET,
  shape: VARIETY_TARGET.shape,
  open: VARIETY_TARGET.open,
};

async function build() {
  const t0 = Date.now();
  const only = (() => {
    const i = process.argv.indexOf('--only');
    return i > 0 ? new Set(process.argv[i + 1].split(',')) : null;
  })();
  const want = (tag) => !only || only.has(tag);

  const sources = [];
  // The 230 ponds that shipped before the ladder are NOT a source: they were
  // retired on 2026-11-06 and live in legacy/old-230/ for reference only.
  // the graded pool: each distinct board once, at its fewest clues
  for (const n of [5, 6, 7, 8]) {
    if (!want('pool')) break;
    const pool = JSON.parse(readFileSync(resolve(HERE, `pool/p${n}.json`), 'utf8'));
    const best = new Map();
    for (const e of pool) {
      const k = JSON.stringify(e.regions);
      if (!best.has(k) || e.anchors.length < best.get(k).anchors.length) best.set(k, e);
    }
    const R = rng(1000 + n);
    for (const e of R.shuffle([...best.values()])) {
      sources.push({ kind: 'board', dest: ['main', 'special'], n, board: { n, regions: e.regions, anchors: e.anchors, solution: e.solution, start: e.start, goal: e.goal } });
    }
  }
  // fresh boards where the old supply is thin
  if (want('4')) for (let i = 0; i < 80; i++) sources.push({ kind: 'gen', dest: ['main'], n: 4, seed: 4000 + i, opts: { maxSize: 4 } });
  if (want('5')) for (let i = 0; i < 400; i++) sources.push({ kind: 'gen', dest: ['main'], n: 5, seed: 5_000_000 + i, opts: { range: [2, 5] } });
  // 6×6 serves every variety slot that falls back, plus the openers and the
  // breathers; 3–6 is the range that reaches R4 there
  if (want('6')) for (let i = 0; i < 2500; i++) sources.push({ kind: 'gen', dest: ['main', 'special'], n: 6, seed: 6_000_000 + i, opts: { range: [3, 6] } });
  // 7×7 carries the everyday pond AND every HARD pond (R5), and 7_4 alone wants
  // 514 boards: by far the biggest ask in the build. R5 turns up on about 3 % of
  // 7×7 boards at this range, so 200 of them needs a lot of attempts.
  if (want('7')) for (let i = 0; i < 14000; i++) sources.push({ kind: 'gen', dest: ['main', 'special'], n: 7, seed: 7_000_000 + i, opts: { range: [3, 7] } });
  if (want('8')) for (let i = 0; i < 2500; i++) sources.push({ kind: 'gen', dest: ['main'], n: 8, seed: 8_000_000 + i, opts: { range: [3, 8] } });
  /* 9×9 is the Super Hard board. The rank walk is skipped: makeBoard already
     emits the fewest-clue version, which IS the hardest that board can grade,
     and walking it down would only spend minutes per board reaching ranks this
     bank has no use for. Two ranges are mixed because they fail differently —
     2–6 gives the most patches and so the most steps (the spike we are after),
     5–11 gives far fewer boards but a much better chance that one is R5. */
  if (want('9')) {
    for (let i = 0; i < 5000; i++) {
      sources.push({ kind: 'gen', dest: ['super'], n: 9, seed: 9_000_000 + i, walk: false, opts: { range: i % 3 === 0 ? [5, 11] : [2, 6], tries: 25 } });
    }
  }
  // the two variety flavours
  if (want('shape')) {
    for (let i = 0; i < 4000; i++) {
      sources.push({ kind: 'gen', dest: ['shape'], n: 6, seed: 61_000_000 + i, opts: { shape: SHAPE_NAMES[i % SHAPE_NAMES.length], inside: [2, 4], outside: [3, 6] } });
    }
  }
  if (want('open')) for (let i = 0; i < 4000; i++) sources.push({ kind: 'gen', dest: ['open'], n: 6, seed: 62_000_000 + i, opts: { open: true, range: [4, 8] } });
  /* A signature that is stable across runs, so a resumed build knows which
     sources it already finished. The task id is just an array index and would
     shift the moment the source list changed; a generated board is identified by
     its size and seed, which is exactly what determines the board it makes. */
  let boardN = 0;
  sources.forEach((t, i) => {
    t.id = i;
    t.sig = t.kind === 'gen' ? `g${t.n}:${t.seed}` : `b${boardN++}`;
  });

  const banks = {};       // dest -> { "n_r": [{board, variant, lilies, id}] }
  for (const d of Object.keys(STORES)) banks[d] = {};
  const seen = new Set();
  const doneSigs = new Set();

  if (!process.argv.includes('--fresh')) {
    try {
      const saved = JSON.parse(readFileSync(CKPT, 'utf8'));
      for (const d of Object.keys(STORES)) if (saved.banks?.[d]) banks[d] = saved.banks[d];
      for (const id of saved.seen ?? []) seen.add(id);
      for (const sig of saved.done ?? []) doneSigs.add(sig);
      const have = Object.values(banks).reduce((a, b) => a + Object.values(b).reduce((x, y) => x + y.length, 0), 0);
      console.log(`resuming from ${CKPT}: ${have} boards already proven, ${doneSigs.size} sources already run`);
      console.log('  (--fresh to start over)');
    } catch { /* no checkpoint, or an unreadable one: start clean */ }
  }
  const room = (d, n, r) => (STORES[d]?.[n]?.[r] ?? 0) - (banks[d][`${n}_${r}`]?.length ?? 0);
  const destOpen = (d) => Object.keys(STORES[d] ?? {}).some((n) => Object.keys(STORES[d][n]).some((r) => room(d, +n, +r) > 0));
  const taskOpen = (t) => (t.dest ?? ['main']).some(destOpen);

  let sinceCkpt = 0;
  /* Saved by count AND by time: on the slow 9×9 boards 60 keeps can be an hour,
     and a run that died in between used to lose all of it. */
  const CKPT_MS = 120e3;
  let lastCkpt = Date.now();

  const checkpoint = () => {
    try {
      const tmp = CKPT + `.tmp`;
      writeFileSync(tmp, JSON.stringify({ banks, seen: [...seen], done: [...doneSigs] }));
      // written aside and moved into place, so a process killed mid-write
      // cannot leave a half-parsed checkpoint behind
      renameSync(tmp, CKPT);
    } catch (e) {
      console.error('checkpoint failed:', e.message);
    }
  };

  let done = 0, kept = 0, dropped = 0, timeouts = 0;
  /* Printed on EVERY 50th result, kept or dropped. It used to print only after a
     board was filed, so a run where nothing qualified said nothing at all and
     then reported "0 kept, N dropped, 0s" — which is what a broken generator
     looks like, and gives no clue that it is broken. */
  const report = () => {
    if (done % 50 !== 0) return;
    const line = Object.keys(STORES).map((d) => {
      const have = Object.values(banks[d]).reduce((a, b) => a + b.length, 0);
      const need = Object.values(STORES[d]).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0);
      return `${d} ${have}/${need}`;
    }).join(' | ');
    console.log(`  ${done}/${sources.length} kept ${kept} dropped ${dropped} timeouts ${timeouts} ${((Date.now() - t0) / 1000).toFixed(0)}s  ${line}`);
  };
  await runPool(sources, (task, res, timedOut) => {
    done++;
    if (timedOut) timeouts++;
    doneSigs.add(task.sig);
    if (!res || seen.has(res.id)) { dropped++; report(); return; }
    // the (dest, rank) whose bank is emptiest relative to its target, hardest on
    // a tie. "special" is weighted up because there are only 18 of them.
    let pick = null, score = 0;
    for (const v of res.ladder) {
      for (const d of task.dest ?? ['main']) {
        const r = v.grade.r;
        const need = STORES[d]?.[task.n]?.[r] ?? 0;
        if (!need) continue;
        let s = room(d, task.n, r) / need;
        if (d === 'special' && s > 0) s += 1;
        if (s > score || (s === score && s > 0 && r > pick.v.grade.r)) { score = s; pick = { v, d }; }
      }
    }
    if (!pick || score <= 0) { dropped++; report(); return; }
    seen.add(res.id);
    const k = `${task.n}_${pick.v.grade.r}`;
    (banks[pick.d][k] ||= []).push({ board: res.board, variant: pick.v, lilies: res.lilies, id: res.id, shape: task.opts?.shape });
    kept++;
    report();
    if (++sinceCkpt >= CKPT_EVERY || Date.now() - lastCkpt > CKPT_MS) { sinceCkpt = 0; lastCkpt = Date.now(); checkpoint(); }
  }, { wanted: (t) => !doneSigs.has(t.sig) && taskOpen(t) });
  checkpoint();

  /* sort by rating; tier H = top 30% of R4/R5 (the cursor walks a bank in order,
     so rating order means a bank gets harder the more it is used) */
  const shaped = (d) => {
    const out = {};
    for (const [k, list] of Object.entries(banks[d])) {
      const r = +k.split('_')[1];
      list.sort((a, b) => a.variant.grade.rating - b.variant.grade.rating);
      const hFrom = r >= 4 ? Math.ceil(list.length * 0.7) : Infinity;
      out[k] = list.map((e, i) => ({
        ...encode(e.board, e.variant, e.lilies, e.id),
        ...(e.shape ? { sh: SHAPE_NAMES.indexOf(e.shape) + 1 } : {}),
        ...(i >= hFrom ? { h: 1 } : {}),
      }));
    }
    return out;
  };

  const out = shaped('main');
  const sp = shaped('special');
  // the Super Hard schedule is one flat list: R4 first, then R5, each by rating
  const superBy = shaped('super');
  const superList = Object.keys(superBy).sort().flatMap((k) => superBy[k].map((e) => ({ ...e, n: +k.split('_')[0] })));
  // the variety banks share one object, keyed "<flavour>_<size>_<rank>"
  const variety = {};
  for (const f of ['shape', 'open']) {
    for (const [k, list] of Object.entries(shaped(f))) variety[`${f}_${k}`] = list;
  }

  const count = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
  const header = `/* Domino Path — puzzle banks. GENERATED by tools/build_banks.mjs; do not edit.
   BANK and SPECIAL_BANK are keyed "<size>_<rank>"; VARIETY_BANK is keyed
   "<flavour>_<size>_<rank>" (flavour = shape | open); SUPER_BANK is the flat
   Super Hard schedule, walked in order. Each entry: g = patch id per cell (base
   36), a = anchors, p = proof pins (shown as locked pads), s = solution, f/w =
   frog/flower cell, r = technique rank, x = rating, k = steps per technique,
   id = puzzle ID (same for every symmetry), h = tier H, pc = the pre-pad hop,
   z = patches forced by shape, sh = which silhouette and sm = that silhouette
   as one character per cell (variety "shape" only).
   Cells are r*n + c. Sorted by rating within a bank.
   Built ${new Date().toISOString().slice(0, 10)}:
     bank ${JSON.stringify(count(out))}
     special ${JSON.stringify(count(sp))}
     super ${superList.length}
     variety ${JSON.stringify(count(variety))} */\n`;
  writeFileSync(OUT, header
    + `export const BANK = ${JSON.stringify(out)};\n`
    + `export const SPECIAL_BANK = ${JSON.stringify(sp)};\n`
    + `export const SUPER_BANK = ${JSON.stringify(superList)};\n`
    + `export const VARIETY_BANK = ${JSON.stringify(variety)};\n`);
  console.log(`\nwrote ${OUT}`);
  console.log(`  bank    ${JSON.stringify(count(out))}`);
  console.log(`  special ${JSON.stringify(count(sp))}`);
  console.log(`  super   ${superList.length}`);
  console.log(`  variety ${JSON.stringify(count(variety))}`);
  console.log(`  ${kept} kept, ${dropped} dropped, ${timeouts} timeouts, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  // the bank is written; the checkpoint has nothing left to protect
  try { rmSync(CKPT, { force: true }); } catch { /* already gone */ }
  const short = [];
  for (const d of Object.keys(STORES)) {
    for (const n of Object.keys(STORES[d])) {
      for (const r of Object.keys(STORES[d][n])) {
        if (room(d, +n, +r) > 0) short.push(`${d} ${n}_${r} short by ${room(d, +n, +r)}`);
      }
    }
  }
  if (short.length) console.log(`  under target: ${short.join(', ')}`);
}

async function verify() {
  const t0 = Date.now();
  const mod = await import(pathToFileURL(OUT).href + `?t=${Date.now()}`);
  const tasks = [];
  const flatBank = (list) => Object.fromEntries(list.map((e, i) => [`#${i}_${e.n}`, [e]]));
  const banks = [
    ['bank', mod.BANK],
    ['special', mod.SPECIAL_BANK],
    ['super', flatBank(mod.SUPER_BANK ?? [])],
    ['variety', mod.VARIETY_BANK ?? {}],
  ];
  for (const [src, bank] of banks) {
    for (const [k, list] of Object.entries(bank)) {
      // "7_4", "shape_6_4" and "#12_9" all carry the size in a different place
      const nums = k.split('_').map(Number).filter((x) => Number.isFinite(x) && x >= 4 && x <= 12);
      const n = src === 'super' ? list[0].n : nums[0];
      list.forEach((e, i) => tasks.push({ kind: 'verify', n, where: `${src} ${k} #${i}`, level: decode(n, e) }));
    }
  }
  tasks.forEach((t, i) => { t.id = i; });
  let bad = 0;
  await runPool(tasks, (task, res, timedOut) => {
    if (timedOut || res) { bad++; console.log(`${task.where}: ${timedOut ? 'proof timed out' : res}`); }
  });
  console.log(bad === 0
    ? `all ${tasks.length} bank entries proven: unique, rule-valid, pins hold, rank as filed  (${((Date.now() - t0) / 1000).toFixed(0)}s)`
    : `${bad} of ${tasks.length} entries FAILED`);
  process.exit(bad === 0 ? 0 : 1);
}

/* Only when run as a script. Imported from the main thread (a one-off check
   that wants `decode`, say) this used to kick off a full build. */
const RAN_DIRECTLY = isMainThread && process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (RAN_DIRECTLY) {
  if (process.argv[2] === '--verify') await verify();
  else await build();
}
