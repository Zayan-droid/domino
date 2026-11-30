/* Domino Path — technique-rank grader, LAB COPY (tools/lab).
   A copy of tools/lib/grade.mjs with two additions for the lab prototype:

     dry cells   `level.dry` — cells of the patches the route does not cross.
                 They are water from the first frame and belong to no patch.
     Hop         (opts.hop) the lab rule "every patch holds exactly one hop" as
                 a Basics deduction: a patch with one certain pad needs a second
                 pad touching it; a patch with none needs two touching cells
                 still open. A cell no hop could use is water, a cell every hop
                 needs is a pad, a patch that cannot hold a hop breaks the pond.

   With no dry cells and hop off it is the shipped grader, cell for cell
   (tools/lab/build_lab.mjs checks that against the bank's own ranks). The bank
   build keeps using tools/lib/grade.mjs; nothing there was changed.

   ---- the original header follows ----
   -----------------------------------------------------------------------------
   Meowdoku grades a puzzle by the HARDEST technique a simplest-first solver needs
   (`r`, 1..5), how many steps each technique took (`r1`..`r5`, `steps` = their
   sum) and a `rating` ≈ 1000·(2^(r−1) − 1) plus an offset inside the rank. Its
   whole progression — banks, the difficulty ladder, the DDA — is keyed on `r`.
   This file gives our puzzle the same scale.

   The puzzle is the one-route pond (tools/lib/route.mjs): every winning pad set
   contains one minimal route, and that route is the answer. The solver keeps a
   state per cell — PAD (on the route), WATER (not on it) or unknown — with every
   locked pad a pad from the start, and always applies the EASIEST technique that
   settles a cell before trying a harder one:

     R1  Basics     Cap — a cell is water if a pad there would put a third pad in
                    its patch, or a second one not touching the first; once a
                    patch holds a certain pad, its cells not touching that pad are
                    water. Square — a cell is water if a pad there closes a 2×2
                    with certain pads. Reach — a cell is water if no frog-to-
                    flower path through non-water cells can use it, and a pad if
                    every such path passes through it. Done — once the certain
                    pads join frog to flower, the route is found and every other
                    cell is water.
     R2  Pairs      suppose a pad, or water, and see the very next basic
                    deduction break the pond
     R3  Short check  the same, within QUICK easy deductions
     R4  Try it     suppose a pad or water, follow R1 as far as it goes, drop the
                    supposition if the pond breaks
     R5  Try twice  the same, one supposition deeper

   "Breaks" means: a patch over its cap, a 2×2 of pads, frog and flower cut
   apart, or an unlocked pad that no frog-to-flower route can use (in a minimal
   route every unlocked pad is needed). Locked pads are pads, crossed for free,
   but nothing says they lie on the route — that is not a rule the player knows.

   `steps[k]` counts the patches in which technique k settled a cell. A pond is
   rank r when Rr was the hardest technique it needed. */

import { nbrIdx } from '../lib/board.mjs';

export const TECHNIQUES = ['Basics', 'Pairs', 'Short check', 'Try it', 'Try twice'];

const PAD = 1, WATER = 0, UNKNOWN = -1;

function setup(level, hop = false) {
  const { n, regions } = level;
  const N = n * n;
  const nb = nbrIdx(n);
  const owner = new Int16Array(N).fill(-1);
  regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  const locked = new Uint8Array(N);
  for (const [r, c] of [...level.anchors, ...(level.lilies ?? []), level.start, level.goal]) locked[r * n + c] = 1;
  const quads = [];
  for (let i = 0; i < N; i++) {
    const r = (i / n) | 0, c = i % n, qs = [];
    for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
      const q = r0 * n + c0;
      qs.push([q, q + 1, q + n, q + n + 1]);
    }
    quads.push(qs);
  }
  const st = new Int8Array(N).fill(UNKNOWN);
  for (let i = 0; i < N; i++) if (locked[i]) st[i] = PAD;
  for (const [r, c] of level.dry ?? []) st[r * n + c] = WATER;
  return {
    hop,
    n, N, nb, owner, quads, locked,
    patches: regions.map((reg) => reg.map(([r, c]) => r * n + c)),
    frog: level.start[0] * n + level.start[1],
    flower: level.goal[0] * n + level.goal[1],
    st,
  };
}

/* Each technique takes the state, returns -1 for a contradiction, else how many
   patches it settled a cell in. They mutate `st`. */

const settleCells = (g, st, cells, v) => {
  const touched = new Set();
  for (const c of cells) { st[c] = v; touched.add(g.owner[c]); }
  return touched.size;
};

/** Cap: at most two pads per patch, and two must touch. */
function tCap(g, st) {
  const water = [];
  for (const cells of g.patches) {
    const pads = cells.filter((c) => st[c] === PAD);
    if (pads.length > 2) return -1;
    if (pads.length === 2 && !g.nb[pads[0]].includes(pads[1])) return -1;
    if (!pads.length) continue;
    for (const c of cells) {
      if (st[c] !== UNKNOWN) continue;
      if (pads.length === 2 || !g.nb[c].includes(pads[0])) water.push(c);
    }
  }
  return water.length ? settleCells(g, st, water, WATER) : 0;
}

/** Hop (lab rule): every patch holds exactly one hop — two pads that touch. */
function tHop(g, st) {
  if (!g.hop) return 0;
  const water = [], pad = [];
  for (const cells of g.patches) {
    const pads = cells.filter((c) => st[c] === PAD);
    if (pads.length >= 2) continue;                 // Cap looks after a full patch
    const mine = new Set(cells);
    const open = (c) => mine.has(c) && st[c] !== WATER;
    if (pads.length === 1) {
      const mates = g.nb[pads[0]].filter(open);
      if (!mates.length) return -1;
      if (mates.length === 1 && st[mates[0]] === UNKNOWN) pad.push(mates[0]);
      continue;
    }
    // no pad yet: which touching pairs of open cells could be the hop?
    const pairs = [];
    for (const c of cells) {
      if (st[c] === WATER) continue;
      for (const x of g.nb[c]) if (x > c && open(x)) pairs.push([c, x]);
    }
    if (!pairs.length) return -1;
    const inPair = new Set(pairs.flat());
    for (const c of cells) if (st[c] === UNKNOWN && !inPair.has(c)) water.push(c);
    for (const c of pairs[0]) if (pairs.every((p) => p.includes(c))) pad.push(c);
  }
  let hit = 0;
  if (water.length) hit += settleCells(g, st, water, WATER);
  if (pad.length) hit += settleCells(g, st, pad, PAD);
  return hit;
}

/** Square: a pad that would close a 2×2 with certain pads is water. */
function tSquare(g, st) {
  const water = [];
  for (let c = 0; c < g.N; c++) {
    if (st[c] === PAD) {
      for (const q of g.quads[c]) if (q[0] === c && q.every((x) => st[x] === PAD)) return -1;
      continue;
    }
    if (st[c] !== UNKNOWN) continue;
    if (g.quads[c].some((q) => q.every((x) => x === c || st[x] === PAD))) water.push(c);
  }
  return water.length ? settleCells(g, st, water, WATER) : 0;
}

/**
 * Which non-water cells some simple frog-to-flower path through non-water cells
 * can use, and which ones every such path must pass through. Biconnected blocks
 * (Tarjan) give both exactly: the usable cells are those of the blocks on the
 * frog-to-flower path of the block-cut tree, and the forced ones are the cut
 * vertices on that path. Returns null when frog and flower are cut apart.
 */
function routeCells(g, st) {
  const { N, nb, frog, flower } = g;
  const open = (x) => st[x] !== WATER;
  const disc = new Int32Array(N).fill(-1), low = new Int32Array(N);
  const blocks = [];          // each a list of cells
  const edgeStack = [];
  let time = 0;
  // iterative Tarjan from the frog
  const parent = new Int32Array(N).fill(-1);
  const it = new Int32Array(N);
  const stack = [frog];
  disc[frog] = low[frog] = time++;
  while (stack.length) {
    const v = stack[stack.length - 1];
    if (it[v] < nb[v].length) {
      const w = nb[v][it[v]++];
      if (!open(w)) continue;
      if (disc[w] < 0) {
        parent[w] = v;
        disc[w] = low[w] = time++;
        edgeStack.push(v, w);
        stack.push(w);
      } else if (w !== parent[v] && disc[w] < disc[v]) {
        edgeStack.push(v, w);
        if (disc[w] < low[v]) low[v] = disc[w];
      }
    } else {
      stack.pop();
      const p = parent[v];
      if (p < 0) continue;
      if (low[v] < low[p]) low[p] = low[v];
      if (low[v] >= disc[p]) {
        const set = new Set();
        while (edgeStack.length) {
          const b = edgeStack.pop(), a = edgeStack.pop();
          set.add(a); set.add(b);
          if (a === p && b === v) break;
        }
        blocks.push([...set]);
      }
    }
  }
  if (disc[flower] < 0) return null;
  if (frog === flower) return { usable: new Set([frog]), forced: new Set([frog]) };

  // block-cut tree: path from frog to flower
  const blocksOf = new Map();
  blocks.forEach((b, i) => { for (const x of b) { if (!blocksOf.has(x)) blocksOf.set(x, []); blocksOf.get(x).push(i); } });
  // BFS over (cell nodes, block nodes): node ids cells 0..N-1, blocks N..
  const prev = new Map();
  const q = [frog];
  prev.set(frog, -1);
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    if (u === flower) break;
    const nexts = u < N ? (blocksOf.get(u) ?? []).map((b) => N + b) : blocks[u - N];
    for (const v of nexts) if (!prev.has(v)) { prev.set(v, u); q.push(v); }
  }
  const usable = new Set(), forced = new Set();
  for (let u = flower; u !== -1; u = prev.get(u)) {
    if (u < N) forced.add(u);
    else for (const x of blocks[u - N]) usable.add(x);
  }
  return { usable, forced };
}

/** Reach: water if no route can use it, pad if every route needs it. */
function tReach(g, st) {
  const rc = routeCells(g, st);
  if (!rc) return -1;
  const water = [], pad = [];
  for (let c = 0; c < g.N; c++) {
    if (st[c] === WATER) continue;
    if (!rc.usable.has(c)) {
      if (st[c] === PAD && !g.locked[c]) return -1;   // a pad the route cannot use
      if (st[c] === UNKNOWN) water.push(c);
    } else if (rc.forced.has(c) && st[c] === UNKNOWN) pad.push(c);
  }
  let hit = 0;
  if (water.length) hit += settleCells(g, st, water, WATER);
  if (pad.length) hit += settleCells(g, st, pad, PAD);
  return hit;
}

/** Done: certain pads that join frog to flower ARE the route. */
function tDone(g, st) {
  const { N, nb, frog, flower } = g;
  const seen = new Uint8Array(N);
  const q = [frog];
  seen[frog] = 1;
  for (let h = 0; h < q.length; h++) for (const x of nb[q[h]]) if (st[x] === PAD && !seen[x]) { seen[x] = 1; q.push(x); }
  if (!seen[flower]) return 0;
  // every unlocked pad must be needed, or this was not a minimal route
  const rc = routeCells(g, st.map((v) => (v === PAD ? PAD : WATER)));
  for (let c = 0; c < N; c++) if (st[c] === PAD && !g.locked[c] && !rc.forced.has(c)) return -1;
  const water = [];
  for (let c = 0; c < N; c++) if (st[c] === UNKNOWN) water.push(c);
  return water.length ? settleCells(g, st, water, WATER) : 0;
}

const BASIC = [tCap, tSquare, tHop, tReach, tDone];

/** Is the pond visibly broken as it stands? Every technique checks its own rule
    before it deduces anything, so running each on a copy and watching for a
    contradiction is that test, with no deduction counted. */
function broken(g, st) {
  return BASIC.some((t) => t(g, st.slice()) < 0);
}

/** Run R1 to a fixpoint. `steps` (optional) collects counts. false = broken.
    `cap` limits how many settlings it may make — the "short check" of R2/R3:
    after the last one allowed, the pond is only looked at, not reasoned about. */
function settle(g, st, steps, cap = Infinity) {
  for (let made = 0; ;) {
    if (made >= cap) return !broken(g, st);
    let progressed = false;
    for (const t of BASIC) {
      const r = t(g, st);
      if (r < 0) return false;
      if (r > 0) { if (steps) steps[0] += r; made += r; progressed = true; break; }
    }
    if (!progressed) return true;
  }
}

/* How far a "short check" may follow consequences before it stops being one:
   suppose a cell, and see the pond break within this many easy deductions. One
   consequence is R2; a short chain is R3. */
const ONE_STEP = 1;
const QUICK = 3;

const unknownCells = (g, st) => {
  const out = [];
  for (let c = 0; c < g.N; c++) if (st[c] === UNKNOWN) out.push(c);
  return out;
};

/** Suppose a pad, then water, on each open cell; follow at most `cap` easy
    deductions; settle the cell the other way if the pond breaks. */
function quickCheck(g, st, cap) {
  for (const c of unknownCells(g, st)) {
    for (const v of [PAD, WATER]) {
      const trial = st.slice();
      trial[c] = v;
      if (!settle(g, trial, null, cap)) {
        st[c] = v === PAD ? WATER : PAD;
        return 1;
      }
    }
  }
  return 0;
}

const solved = (st) => !st.includes(UNKNOWN);

/** Suppose each open cell both ways in turn; settle the ones that break. */
function lookahead(g, st, depth) {
  for (const c of unknownCells(g, st)) {
    for (const v of [PAD, WATER]) {
      const trial = st.slice();
      trial[c] = v;
      let broke = !settle(g, trial);
      // one level deeper: keep narrowing the supposed pond until it breaks or stalls
      while (!broke && depth > 1 && !solved(trial)) {
        const r = lookahead(g, trial, depth - 1);
        if (r < 0) { broke = true; break; }
        if (r === 0) break;
        if (!settle(g, trial)) broke = true;
      }
      if (broke) {
        st[c] = v === PAD ? WATER : PAD;
        return 1;   // one settling at a time, then back to the easy techniques
      }
    }
  }
  return 0;
}

const routeOf = (level) => new Set(level.solution.map(([r, c]) => r * level.n + c));

/**
 * Grade a level (anchors + `lilies` pins count as given pads).
 * Returns { r, steps: [r1..r5], total, rating, given, toFind } or null when the
 * techniques stall (the pond needs more than R5), contradict (not solvable), or
 * land on anything but the stored route.
 */
export function grade(level, { hop = false } = {}) {
  const g = setup(level, hop);
  const st = g.st;
  const steps = [0, 0, 0, 0, 0];

  for (;;) {
    if (!settle(g, st, steps)) return null;
    if (solved(st)) break;
    let r = quickCheck(g, st, ONE_STEP);
    if (r > 0) { steps[1] += r; continue; }
    r = quickCheck(g, st, QUICK);
    if (r > 0) { steps[2] += r; continue; }
    r = lookahead(g, st, 1);
    if (r > 0) { steps[3] += r; continue; }
    r = lookahead(g, st, 2);
    if (r > 0) { steps[4] += r; continue; }
    return null;
  }
  const route = routeOf(level);
  for (let c = 0; c < g.N; c++) if ((st[c] === PAD) !== route.has(c)) return null;

  let r = 1;
  for (let t = 4; t >= 0; t--) if (steps[t] > 0) { r = t + 1; break; }
  let given = 0;
  for (let c = 0; c < g.N; c++) if (g.locked[c]) given++;
  const toFind = route.size - given;
  const total = steps.reduce((a, b) => a + b, 0);
  return { r, steps, total, rating: rating(r, steps, toFind, level.n), given, toFind };
}

/**
 * Meowdoku's scale: 1000·(2^(r−1) − 1) for the rank, plus an offset inside it
 * that grows with how often the top technique was needed and how much is left to
 * find. r1 carries the offset alone (Meowdoku leaves r1 unrated; a number keeps
 * the bank sortable).
 */
export function rating(r, steps, toFind, n) {
  const base = 1000 * (2 ** (r - 1) - 1);
  const top = steps[r - 1] ?? 0;
  const span = 1000 * 2 ** (r - 1) * 0.6;   // stays inside the rank's band
  const raw = top * 9 + toFind * 3 + n * 4 + (steps.slice(0, r - 1).reduce((a, b) => a + b, 0)) * 2;
  return Math.round(base + Math.min(span, raw * (r >= 3 ? 2 ** (r - 2) : 1)));
}

/* ===========================================================================
   THE PRE-PAD — Meowdoku's "pre-cat", in Domino's terms.
   ---------------------------------------------------------------------------
   core/pre_cat_decider.gd quietly places one cat for the player "on a cell whose
   deduction needs technique rank ≥ 3 on an empty board" — it removes the pond's
   hardest opening move without announcing itself. Ours does the same thing: run
   the easy techniques (R1 Basics and R2 Pairs) to a standstill, then hand over
   the route's cells in the first patch along the route they could not settle —
   one cell or two, however many the route uses there.

   Computed once, at bank-build time, and stored on the entry (`pc`), because the
   lookahead it stands in for is far too slow to run on a phone at level start. */

/** Route cells (flat) R1–R2 cannot reach, in one patch, or null when they solve it. */
export function prePad(level) {
  const g = setup(level);
  const st = g.st;
  for (;;) {
    if (!settle(g, st, null)) return null;
    if (solved(st)) return null;
    if (!quickCheck(g, st, ONE_STEP)) break;
  }
  const route = routeOf(level);
  for (const c of routeOrder(level)) {
    if (st[c] !== UNKNOWN) continue;
    const p = g.owner[c];
    return g.patches[p].filter((x) => route.has(x) && !g.locked[x]).sort((a, b) => a - b);
  }
  return null;
}

/** The route's cells (flat), frog first, in the order the frog crosses them. */
export function routeOrder(level) {
  const n = level.n;
  const route = routeOf(level);
  const nb = nbrIdx(n);
  const frog = level.start[0] * n + level.start[1];
  const out = [frog], seen = new Set([frog]);
  for (let h = 0; h < out.length; h++) for (const x of nb[out[h]]) if (route.has(x) && !seen.has(x)) { seen.add(x); out.push(x); }
  return out;
}
