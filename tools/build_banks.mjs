/* Domino Path — build the puzzle banks the Meowdoku-style ladder draws from.
   -----------------------------------------------------------------------------
   Run:  node tools/build_banks.mjs           build src/bank.js  (all cores)
         node tools/build_banks.mjs --verify  re-prove every shipped entry
         node tools/build_banks.mjs --only 9,shape   build just those sources
         node tools/build_banks.mjs --fresh   ignore the checkpoint and restart
         node tools/build_banks.mjs --sample 20      a trial build: about 20
                                              boards per size, written to
                                              tools/.bank-sample.js, timed

   The build checkpoints what it has kept to tools/.bank-progress.json every so
   often and picks up from there, skipping the sources it already finished.
   Boards already proven stay proven — nothing in a checkpoint is re-derived,
   only re-filed.

   Meowdoku does not ship a level list. Each level number picks a board SIZE from
   a fixed cycle and a technique RANK (R1–R5) from the player's difficulty state,
   then takes the next puzzle from the bank for that (size, rank, tier) — see
   src/ladder.js. This tool fills those banks. There are four of them:

     BANK          the everyday (size, rank) pools
     SPECIAL_BANK  the 18 curated level numbers
     SUPER_BANK    the Super Hard schedule: one flat list, walked in order
     VARIETY_BANK  the two variety flavours, keyed "<flavour>_<size>_<rank>"

   ONE ROUTE PER POND. The shipped rule wins a pond when a legal set of pads joins
   frog to flower; patches the route skips may stay empty. Every pond here has
   exactly one minimal winning set — its stored route — so every winning board
   contains it, and Meowdoku's technique ranks measure the one answer there is.
   (The banks before 2026-11-07 were built for the old "every patch holds a hop"
   rule and had shortcut wins; they are kept in legacy/every-patch-banks/.)

   For every source board:
     1. lay a route on a random partition (tools/lib/gen.mjs) and lock route
        cells until the proof says it is the only route (tools/lib/pins.mjs,
        tools/lib/route.mjs);
     2. grade it with the technique ladder (tools/lib/grade.mjs), and walk it DOWN
        the ranks by adding route cells as anchors one at a time, cheapest first
        — the same board at fewer clues is a harder rank;
     3. work out its pre-pad (the route cells the easy techniques cannot reach)
        and how many of its patches the route fills by shape alone;
     4. file it under ONE (size, rank) whose bank still has room — the hardest
        it reaches, since hard boards are the rare ones. A board appears in one
        bank only: Meowdoku's puzzle ID is the region map, so two clue counts of
        one board are one puzzle.
   Adding route cells as anchors never breaks step 1: locking a pad only removes
   winning sets, and the route is still one of them.

   Within a bank, entries are sorted by rating (the cursor walks them in order,
   so a bank gets harder as it is used), and the top 30% of R4/R5 are tier H.

   With --only, the banks of the sources that did not run are kept from the
   current src/bank.js as they are. Ponds from 51 on are dealt from the late
   banks instead (tools/late/build_late.mjs, src/lateBank.js). */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { puzzleId, key, nbrIdx, components } from './lib/board.mjs';
import { grade, prePad } from './lib/grade.mjs';
import { provesOneRoute } from './lib/route.mjs';
import { lockedErrors } from './lib/pins.mjs';
import { classify, prePadHolds } from './lib/criteria.mjs';
import { makeBoard, rng, randomPartition, maskedPartition, shapeMask, SHAPE_NAMES } from './lib/gen.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SAMPLE = (() => {
  const i = process.argv.indexOf('--sample');
  return i > 0 ? +(process.argv[i + 1] ?? 20) : 0;
})();
const OUT = SAMPLE ? resolve(HERE, '.bank-sample.js') : resolve(HERE, '../src/bank.js');
const CKPT = resolve(HERE, SAMPLE ? '.bank-sample-progress.json' : '.bank-progress.json');

/* How often to write the checkpoint, by count and by time. */
const CKPT_EVERY = 60;
const CKPT_MS = 120e3;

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
const TIMEOUT_MS = { 4: 60e3, 5: 60e3, 6: 120e3, 7: 180e3, 8: 180e3, 9: 300e3 };

/* The rank walk tries each remaining route cell as the next anchor and keeps the
   cheapest. Sampling keeps the walk honest (it still takes the cheapest of what
   it looked at) at a fraction of the cost. */
const WALK_SAMPLE = 8;

/* ------------------------------------------------------------------ worker */

/* The patch-size ranges below are measured, not chosen, for the one-route rule
   (2026-11-07, tools/lib/gen.mjs at 1.1–1.6 route cells per patch unless noted).
   A route takes at most two cells of a patch, so the patch COUNT caps how long
   the route can be and how many ways round there are; the proof then locks
   route cells until only one way is left. Boards per 1000 generation attempts
   that grade at each rank with at least n pads left to find:

                               R1     R2     R3    R4    R5   ms/try  pins
     4×4 2–4                  168     52     0     0     0     0.1    2.5
     5×5 2–5                  187    110   2.5   1.0     0     0.3    3.4
     6×6 3–6                  127    209  18.5   4.5   0.5     0.4    2.9
     7×7 3–7                   94    302    28  15.5   1.0     0.9    3.6
     8×8 3–8                   67    314    51    23   5.5     2.0    4.2
     9×9 2–6  (1.4–1.9/patch)  50    167    21    12   4.0     6.1   12.4
     9×9 3–7  (1.4–1.9/patch)  34    180    38    31   2.0     3.6    6.5
     6×6 shape 2–4 in / 3–6 out 164  171    11   5.0   0.7     0.8
     6×6 open 4–8              61    121   8.0   1.3     0     0.2

   Smaller patches mean more patches, a longer route and more locked pads; larger
   ones mean fewer of each and an easier pond. R5 is rare everywhere, but a try
   costs milliseconds, so the build generates until the banks are full rather
   than budgeting attempts. */

/** The partition a generated source asks for, rebuilt worker-side from its opts. */
function partitionFor(opts) {
  if (opts?.shape) {
    // a silhouette in small patches, the water round it in slightly larger ones;
    // maskedPartition hands the silhouette back with the regions, stashed on the
    // function so the worker can read it off the board that came out
    const name = opts.shape;
    const inside = opts.inside ?? [2, 4];
    const outside = opts.outside ?? [3, 6];
    const fn = (n, R) => {
      const got = maskedPartition(n, R, shapeMask(n, name), inside, outside);
      fn.mask = got ? got.mask : null;
      return got ? got.regions : null;
    };
    return fn;
  }
  if (opts?.range) {
    const [lo, hi] = opts.range;
    return (n, R) => randomPartition(n, R, lo, hi);
  }
  return null;
}

const lockedOf = (lv) => [...lv.anchors, ...lv.lilies];

function ladderOf(board, { walk = true, need = null } = {}) {
  if (provesOneRoute(board, lockedOf(board), board.solution) !== true) return null;
  let cur = board;
  let g = grade(cur);
  if (!g) return null;
  // walking only ever lowers the rank: a board below everything still wanted is done
  if (need && !need.some((r) => r <= g.r)) return null;
  const out = [];
  const keep = (lv, gr) => { if (gr.toFind >= MIN_TO_FIND(lv.n)) out.push({ anchors: lv.anchors, grade: gr }); };
  keep(cur, g);
  const R = rng(board.n * 7919 + board.solution.length);
  while (walk && g.r > 1) {
    const given = new Set(lockedOf(cur).map(([r, c]) => key(r, c)));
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
  if (need && !out.some((v) => need.includes(v.grade.r))) return null;
  return out.length ? { lilies: board.lilies, ladder: out, id: puzzleId(board) } : null;
}

/** The stored route obeys the three rules, puts a full hop in every patch it
    touches, joins frog to flower, and is induced. */
function routeErrors(lv) {
  const { n } = lv;
  const nb = nbrIdx(n);
  const on = new Set(lv.solution.map(([r, c]) => r * n + c));
  for (const reg of lv.regions) {
    const inside = reg.map(([r, c]) => r * n + c).filter((i) => on.has(i));
    if (inside.length > 2) return 'a patch holds three route pads';
    if (inside.length === 1) return 'a patch holds half a hop';
    if (inside.length === 2 && !nb[inside[0]].includes(inside[1])) return 'a patch holds two route pads that do not touch';
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    if ([0, 1, n, n + 1].every((d) => on.has(r * n + c + d))) return 'the route closes a 2×2';
  }
  if (components(n, [...on], nb).length !== 1) return 'the route is in pieces';
  const ends = [...on].filter((i) => nb[i].filter((x) => on.has(x)).length === 1).sort((a, b) => a - b);
  const fw = [lv.start[0] * n + lv.start[1], lv.goal[0] * n + lv.goal[1]].sort((a, b) => a - b);
  if (ends.join() !== fw.join()) return 'the route does not run frog to flower';
  if ([...on].some((i) => nb[i].filter((x) => on.has(x)).length > 2)) return 'the route is not induced';
  return null;
}

/**
 * Everything a shipped entry must be: a rule-valid route, every locked pad on it,
 * proven the pond's only route (with the pre-pad down too, as the ladder deals it
 * after a hard pond), and the rank it is filed under.
 */
function verifyEntry(lv, pc) {
  const bad = routeErrors(lv);
  if (bad) return bad;
  const wrong = lockedErrors(lv, lv.lilies);
  if (wrong.length) return wrong.join('; ');
  const proof = provesOneRoute(lv, lockedOf(lv), lv.solution);
  if (proof !== true) return proof === null ? 'proof ran out of budget' : 'more than one route';
  if (pc) {
    const route = new Set(lv.solution.map(([r, c]) => r * lv.n + c));
    if (pc.some((i) => !route.has(i))) return 'pre-pad off the route';
    const pre = pc.map((i) => [(i / lv.n) | 0, i % lv.n]);
    if (provesOneRoute(lv, [...lockedOf(lv), ...pre], lv.solution) !== true) return 'not one route with the pre-pad down';
  }
  // a v4 entry (DIFFICULTY_V4.md) passes every v4 gate of its rank, under all 8 turns,
  // and keeps its pre-pad only while the pre-pad rule holds
  if (lv.v4) {
    const c = classify(lv, { late: false });
    if (!c.ok) return `fails v4: ${c.failed.join(', ')}`;
    if (c.rank !== lv.v4[0]) return `v4 rank ${c.rank}, filed ${lv.v4[0]}`;
    if (pc && !prePadHolds(lv, pc, lv.v4[0])) return 'pre-pad breaks the rank below';
    return null;
  }
  const g = grade(lv);
  if (!g || g.r !== lv.r) return `grades R${g?.r} not R${lv.r}`;
  return null;
}

if (!isMainThread) {
  parentPort.on('message', (task) => {
    let result = null;
    const t0 = Date.now();
    let tries = 0;
    try {
      if (task.kind === 'gen') {
        const R = rng(task.seed);
        const partition = partitionFor(task.opts);
        const max = task.opts?.tries ?? 2000;
        for (; tries < max && !result; tries++) {
          const b = makeBoard(task.n, R, { partition, ...(task.opts?.perPatch ? { perPatch: task.opts.perPatch } : {}) });
          const lad = b && ladderOf(b, { walk: task.walk !== false, need: task.need });
          if (lad) result = { board: { ...b, mask: partition?.mask ?? null }, ...lad };
        }
      } else if (task.kind === 'verify') {
        result = verifyEntry(task.level, task.pc);
      }
    } catch (e) {
      result = task.kind === 'verify' ? `threw: ${e.message}` : null;
    }
    parentPort.postMessage({ id: task.id, result, ms: Date.now() - t0, tries });
  });
}

/* --------------------------------------------------------------- the pool */

function runPool(tasks, onDone, { workers = Math.max(2, cpus().length - 2), wanted = () => true, prepare = () => {} } = {}) {
  return new Promise((done) => {
    let next = 0, active = 0;
    const self = fileURLToPath(import.meta.url);
    const spawn = () => {
      const w = new Worker(self);
      w.busy = null;
      w.on('message', ({ id, result, ms, tries }) => {
        clearTimeout(w.timer);
        const task = w.busy; w.busy = null; active--;
        onDone(task, result, false, { ms, tries });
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
      prepare(task);
      w.busy = task; active++;
      w.timer = setTimeout(() => {
        // a task that will not finish: drop it, replace the worker
        const i = pool.indexOf(w);
        w.terminate();
        active--;
        onDone(task, null, true, { ms: TIMEOUT_MS[task.n] ?? 120e3, tries: 0 });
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

/** Two-cell patches the route fills: their pads are read off the board, not
    deduced, so they are free placements (MAX_FORCED in ladder.js). */
function forcedCount(board) {
  const on = new Set(board.solution.map(([r, c]) => key(r, c)));
  return board.regions.filter((reg) => reg.length === 2 && reg.every(([r, c]) => on.has(key(r, c)))).length;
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
    start: cell(e.f), goal: cell(e.w), r: e.r, ...(e.v4 ? { v4: e.v4 } : {}),
  };
}

/* -------------------------------------------------------------------- main */

/* Where a finished board may be filed. A source can only reach the stores its
   own shape belongs to: a silhouette board is no use in the everyday bank, and
   an everyday board cannot stand in for one. */
const scaled = (t) => {
  if (!SAMPLE) return t;
  // a trial build: about SAMPLE boards per size, spread over the ranks it has
  const out = {};
  for (const [n, ranks] of Object.entries(t)) {
    const total = Object.values(ranks).reduce((a, b) => a + b, 0);
    out[n] = Object.fromEntries(Object.entries(ranks).map(([r, v]) => [r, Math.max(1, Math.round((v * SAMPLE) / total))]));
  }
  return out;
};
const STORES = {
  main: scaled(TARGET),
  special: SAMPLE ? {} : SPECIAL_NEED,
  super: scaled(SUPER_TARGET),
  shape: scaled(VARIETY_TARGET.shape),
  open: scaled(VARIETY_TARGET.open),
};

/* Generation sources: what to generate for which stores. Each task generates
   until it lands a board whose rank walk reaches a rank still wanted, so the
   count here only has to be generous — the build stops feeding a source once
   every store it can reach is full. */
const SOURCES = [
  { tag: '4', n: 4, dest: ['main'], count: 200, opts: { range: [2, 4] } },
  { tag: '5', n: 5, dest: ['main'], count: 400, opts: { range: [2, 5] } },
  { tag: '6', n: 6, dest: ['main', 'special'], count: 3000, opts: { range: [3, 6] } },
  { tag: '7', n: 7, dest: ['main'], count: 6000, opts: { range: [3, 7] } },
  { tag: '8', n: 8, dest: ['main'], count: 1500, opts: { range: [3, 8] } },
  /* 9×9 is the Super Hard board. The rank walk is skipped: the fewest-clue
     version IS the hardest that board grades, and this bank only wants R4/R5.
     Two ranges are mixed because they fail differently — 3–7 lands R4 most often
     with fewer locked pads, 2–6 lands R5 twice as often. */
  { tag: '9', n: 9, dest: ['super'], count: 3000, walk: false, opts: (i) => ({ range: i % 2 ? [2, 6] : [3, 7], perPatch: [1.4, 1.9], tries: 1000 }) },
  { tag: 'shape', n: 6, dest: ['shape'], count: 3000, opts: (i) => ({ shape: SHAPE_NAMES[i % SHAPE_NAMES.length], inside: [2, 4], outside: [3, 6] }) },
  { tag: 'open', n: 6, dest: ['open'], count: 3000, opts: { range: [4, 8], tries: 6000 } },
];

async function build() {
  const t0 = Date.now();
  const only = (() => {
    const i = process.argv.indexOf('--only');
    return i > 0 ? new Set(process.argv[i + 1].split(',')) : null;
  })();
  const want = (tag) => !only || only.has(tag);

  const sources = [];
  SOURCES.forEach((src, s) => {
    if (!want(src.tag)) return;
    for (let i = 0; i < src.count; i++) {
      sources.push({
        kind: 'gen', dest: src.dest, n: src.n, walk: src.walk,
        seed: (s + 1) * 10_000_000 + src.n * 1_000_000 + i,
        opts: typeof src.opts === 'function' ? src.opts(i) : src.opts,
        tag: src.tag,
      });
    }
  });
  /* A signature that is stable across runs, so a resumed build knows which
     sources it already finished: a generated board is identified by its size
     and seed, which is exactly what determines the board it makes. */
  sources.forEach((t, i) => { t.id = i; t.sig = `g${t.n}:${t.seed}`; });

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
  const needOf = (t) => {
    const ranks = new Set();
    for (const d of t.dest) for (const r of Object.keys(STORES[d]?.[t.n] ?? {})) if (room(d, t.n, +r) > 0) ranks.add(+r);
    return [...ranks].sort();
  };
  const taskOpen = (t) => needOf(t).length > 0;

  let sinceCkpt = 0;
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
  const cost = {};   // per size: worker ms, attempts, boards kept
  const report = (force) => {
    if (!force && done % 50 !== 0) return;
    const line = Object.keys(STORES).map((d) => {
      const have = Object.values(banks[d]).reduce((a, b) => a + b.length, 0);
      const need = Object.values(STORES[d]).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0);
      return `${d} ${have}/${need}`;
    }).join(' | ');
    console.log(`  ${done} tasks, kept ${kept} dropped ${dropped} timeouts ${timeouts} ${((Date.now() - t0) / 1000).toFixed(0)}s  ${line}`);
  };
  await runPool(sources, (task, res, timedOut, info) => {
    done++;
    const c = (cost[task.tag] ||= { ms: 0, tries: 0, kept: 0 });
    c.ms += info.ms; c.tries += info.tries;
    if (timedOut) timeouts++;
    doneSigs.add(task.sig);
    if (!res || seen.has(res.id)) { dropped++; report(); return; }
    // the hardest (dest, rank) with room; "special" first, there are only 18
    let pick = null;
    for (const v of res.ladder) {
      for (const d of task.dest) {
        const r = v.grade.r;
        if (room(d, task.n, r) <= 0) continue;
        const s = (d === 'special' ? 10 : 0) + r;
        if (!pick || s > pick.s) pick = { v, d, s };
      }
    }
    if (!pick) { dropped++; report(); return; }
    seen.add(res.id);
    c.kept++;
    const k = `${task.n}_${pick.v.grade.r}`;
    (banks[pick.d][k] ||= []).push({ board: res.board, variant: pick.v, lilies: res.lilies, id: res.id, shape: task.opts?.shape });
    kept++;
    report();
    if (++sinceCkpt >= CKPT_EVERY || Date.now() - lastCkpt > CKPT_MS) { sinceCkpt = 0; lastCkpt = Date.now(); checkpoint(); }
  }, {
    wanted: (t) => !doneSigs.has(t.sig) && taskOpen(t),
    // the ranks still wanted, read at the moment the task is handed out
    prepare: (t) => { t.need = needOf(t); },
  });
  checkpoint();
  report(true);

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

  const ran = SOURCES.filter((src) => want(src.tag));
  const ranSize = (d) => new Set(ran.filter((src) => src.dest.includes(d)).map((src) => src.n));
  const old = only ? await import(pathToFileURL(resolve(HERE, '../src/bank.js')).href + `?t=${Date.now()}`) : null;
  const keepOld = (bank, sizes, sizeOf) => Object.fromEntries(Object.entries(bank ?? {}).filter(([k]) => !sizes.has(sizeOf(k))));

  const out = { ...(old ? keepOld(old.BANK, ranSize('main'), (k) => +k.split('_')[0]) : {}), ...shaped('main') };
  const sp = old && !ranSize('special').size ? old.SPECIAL_BANK : shaped('special');
  // the Super Hard schedule is one flat list: R4 first, then R5, each by rating
  const superBy = shaped('super');
  const superList = old && !ranSize('super').size ? old.SUPER_BANK
    : Object.keys(superBy).sort().flatMap((k) => superBy[k].map((e) => ({ ...e, n: +k.split('_')[0] })));
  // the variety banks share one object, keyed "<flavour>_<size>_<rank>"
  const variety = {};
  for (const f of ['shape', 'open']) {
    if (old && !ranSize(f).size) {
      for (const [k, list] of Object.entries(old.VARIETY_BANK ?? {})) if (k.startsWith(f + '_')) variety[k] = list;
      continue;
    }
    for (const [k, list] of Object.entries(shaped(f))) variety[`${f}_${k}`] = list;
  }

  const count = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
  const header = `/* Domino Path — puzzle banks. GENERATED by tools/build_banks.mjs; do not edit.
   Every pond has exactly ONE route: the stored route is its only minimal
   winning pad set, proven by tools/lib/route.mjs.
   BANK and SPECIAL_BANK are keyed "<size>_<rank>"; VARIETY_BANK is keyed
   "<flavour>_<size>_<rank>" (flavour = shape | open); SUPER_BANK is the flat
   Super Hard schedule, walked in order. Each entry: g = patch id per cell (base
   36), a = anchors, p = the proof's locked pads (flower first), s = the route,
   f/w = frog/flower cell, r = technique rank, x = rating, k = steps per
   technique, id = puzzle ID (same for every symmetry), h = tier H, pc = the
   pre-pad (the route's cells in one patch), z = two-cell patches the route
   fills, sh = which silhouette and sm = that silhouette as one character per
   cell (variety "shape" only).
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
  console.log(`  ${kept} kept, ${dropped} dropped, ${timeouts} timeouts, ${((Date.now() - t0) / 1000).toFixed(0)}s wall`);
  console.log('  worker time per kept board, by source:');
  for (const [tag, c] of Object.entries(cost)) {
    console.log(`    ${tag.padEnd(6)} ${c.kept} kept, ${c.tries} attempts, ${(c.ms / 1000).toFixed(1)}s cpu, ${c.kept ? (c.ms / c.kept / 1000).toFixed(2) : '-'}s/board`);
  }
  // the bank is written; the checkpoint has nothing left to protect
  try { rmSync(CKPT, { force: true }); } catch { /* already gone */ }
  const short = [];
  for (const d of Object.keys(STORES)) {
    if (only && !ranSize(d).size) continue;
    for (const n of Object.keys(STORES[d])) {
      if (only && !ranSize(d).has(+n)) continue;
      for (const r of Object.keys(STORES[d][n])) {
        if (room(d, +n, +r) > 0) short.push(`${d} ${n}_${r} short by ${room(d, +n, +r)}`);
      }
    }
  }
  if (short.length) console.log(`  under target: ${short.join(', ')}`);
}

async function verify() {
  const t0 = Date.now();
  const file = (() => {
    const i = process.argv.indexOf('--file');
    return i > 0 ? resolve(process.argv[i + 1]) : resolve(HERE, '../src/bank.js');
  })();
  const mod = await import(pathToFileURL(file).href + `?t=${Date.now()}`);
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
      list.forEach((e, i) => tasks.push({ kind: 'verify', n, where: `${src} ${k} #${i}`, level: decode(n, e), pc: e.pc ?? null }));
    }
  }
  tasks.forEach((t, i) => { t.id = i; });
  let bad = 0;
  await runPool(tasks, (task, res, timedOut) => {
    if (timedOut || res) { bad++; console.log(`${task.where}: ${timedOut ? 'proof timed out' : res}`); }
  });
  console.log(bad === 0
    ? `all ${tasks.length} bank entries proven: one route, rule-valid, locked pads on the route, rank as filed  (${((Date.now() - t0) / 1000).toFixed(0)}s)`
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
