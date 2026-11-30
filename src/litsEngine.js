/* Domino Path — the LITS lab engine (?lab=lits).
   -----------------------------------------------------------------------------
   The rules of LITS, the classic region-shading logic puzzle:

     1  Every region holds exactly ONE tetromino: four of its cells shaded,
        joined edge to edge.
     2  All shaded cells form one group, joined edge to edge.
     3  No 2×2 block is ever fully shaded.
     4  Two tetrominoes of the same shape — L, I, T or S, counting rotations and
        mirror images as the same — never touch along an edge.

   One file, two users: the play screen (src/LitsGame.jsx) calls `check` on the
   player's grid, and the level builder (tools/lits/build_lits.mjs, in Node)
   uses the solver, the uniqueness counter and the grader below.

   Grading follows tools/lib/grade.mjs's scale — the HARDEST technique a
   simplest-first solver needs:

     R1  Basics       Fit (a tetromino must avoid known blanks and cover known
                      shading in its region), Cover (a cell in every remaining
                      tetromino of its region is shaded, in none is blank),
                      Square (no tetromino that closes a 2×2), Shape (no
                      tetromino touching a shaded cell of a region whose every
                      option is that same shape), Reach (no tetromino that would
                      cut the shading apart or wall a region off).
     R2  Pairs        suppose a cell shaded or blank; one sweep of R1 breaks it
     R3  Short check  the same, within three sweeps
     R4  Try it       the same, R1 followed all the way
     R5  Try twice    the same, one supposition deeper

   `steps[k]` counts the deductions each technique made. */

export const SHAPES = ['L', 'I', 'T', 'S'];

const BASE = {
  L: [[0, 0], [1, 0], [2, 0], [2, 1]],
  I: [[0, 0], [0, 1], [0, 2], [0, 3]],
  T: [[0, 0], [0, 1], [0, 2], [1, 1]],
  S: [[0, 1], [0, 2], [1, 0], [1, 1]],
};

function normalize(cells) {
  const r0 = Math.min(...cells.map((c) => c[0]));
  const c0 = Math.min(...cells.map((c) => c[1]));
  return cells.map(([r, c]) => [r - r0, c - c0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
const keyOf = (cells) => cells.map((c) => c.join(',')).join(';');

/** Every orientation of every shape: { shape: 0..3, cells: [[dr, dc] ×4] }. */
export const ORIENTS = [];
const SHAPE_BY_KEY = new Map();
SHAPES.forEach((s, si) => {
  const seen = new Set();
  for (let t = 0; t < 8; t++) {
    const cells = normalize(BASE[s].map(([r, c]) => {
      let [a, b] = t & 4 ? [c, r] : [r, c];
      if (t & 1) a = -a;
      if (t & 2) b = -b;
      return [a, b];
    }));
    const k = keyOf(cells);
    if (seen.has(k)) continue;
    seen.add(k);
    SHAPE_BY_KEY.set(k, si);
    ORIENTS.push({ shape: si, cells });
  }
});

/** The shape (0..3) of four cells given as indices on an n-wide board, or -1. */
export function shapeOf(idx, n) {
  if (idx.length !== 4) return -1;
  const k = keyOf(normalize(idx.map((i) => [(i / n) | 0, i % n])));
  return SHAPE_BY_KEY.has(k) ? SHAPE_BY_KEY.get(k) : -1;
}

export function neighbours(i, n) {
  const r = (i / n) | 0, c = i % n, out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

/** Top-left corners of the 2×2 windows, each as its four cells. */
function windows(n) {
  const w = [];
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const i = r * n + c;
    w.push([i, i + 1, i + n, i + n + 1]);
  }
  return w;
}

/** A level from its stored form: `g` is the region id per cell, base 36. */
export function parseLevel(entry) {
  const n = entry.n;
  const region = [...entry.g].map((ch) => parseInt(ch, 36));
  const regions = [];
  region.forEach((r, i) => { (regions[r] ||= []).push(i); });
  return { n, region, regions };
}

/* ------------------------------------------------------------ the player's grid

   `shaded` is a Set (or array) of cell indices. Returns every broken rule with
   the cells that break it, plus `solved` once all four rules hold. */
export function check(level, shaded) {
  const { n, region, regions } = level;
  const on = new Uint8Array(n * n);
  for (const i of shaded) on[i] = 1;
  const errors = [];

  // rule 1, region by region
  const shapeOfRegion = regions.map((cells) => {
    const s = cells.filter((i) => on[i]);
    if (s.length > 4) errors.push({ rule: 'count', cells: s });
    if (s.length !== 4) return -1;
    const sh = shapeOf(s, n);
    if (sh < 0) errors.push({ rule: 'piece', cells: s });
    return sh;
  });
  const full = shapeOfRegion.every((s) => s >= 0);

  // rule 3
  for (const w of windows(n)) if (w.every((i) => on[i])) errors.push({ rule: 'square', cells: w });

  // rule 4
  for (let i = 0; i < n * n; i++) {
    if (!on[i]) continue;
    for (const j of neighbours(i, n)) {
      if (j < i || !on[j] || region[i] === region[j]) continue;
      const a = shapeOfRegion[region[i]], b = shapeOfRegion[region[j]];
      if (a >= 0 && a === b) {
        errors.push({ rule: 'twins', cells: [...regions[region[i]], ...regions[region[j]]].filter((k) => on[k]) });
      }
    }
  }

  // rule 2 — only meaningful once every region has its piece
  let joined = false;
  const lit = [];
  for (let i = 0; i < n * n; i++) if (on[i]) lit.push(i);
  if (lit.length) {
    const seen = new Uint8Array(n * n);
    const q = [lit[0]];
    seen[lit[0]] = 1;
    while (q.length) {
      const i = q.pop();
      for (const j of neighbours(i, n)) if (on[j] && !seen[j]) { seen[j] = 1; q.push(j); }
    }
    joined = lit.every((i) => seen[i]);
    if (full && !joined) errors.push({ rule: 'split', cells: lit.filter((i) => !seen[i]) });
  }

  return { errors, full, solved: full && joined && errors.length === 0, shapeOfRegion };
}

/* ------------------------------------------------------------------ the solver */

const UNKNOWN = -1, BLANK = 0, SHADE = 1;

/** Precompute every placement of every region. */
export function prepare(level) {
  const { n, region, regions } = level;
  const N = n * n;
  const P = [];               // { reg, shape, cells }
  const byReg = regions.map(() => []);
  regions.forEach((cells, reg) => {
    const seen = new Set();
    for (const anchor of cells) {
      const ar = (anchor / n) | 0, ac = anchor % n;
      for (const o of ORIENTS) {
        const [or, oc] = o.cells[0];
        const idx = [];
        let ok = true;
        for (const [dr, dc] of o.cells) {
          const r = ar + dr - or, c = ac + dc - oc;
          if (r < 0 || c < 0 || r >= n || c >= n || region[r * n + c] !== reg) { ok = false; break; }
          idx.push(r * n + c);
        }
        if (!ok) continue;
        idx.sort((a, b) => a - b);
        const k = idx.join(',');
        if (seen.has(k)) continue;
        seen.add(k);
        byReg[reg].push(P.length);
        P.push({ reg, shape: o.shape, cells: idx });
      }
    }
  });
  const nb = Array.from({ length: N }, (_, i) => neighbours(i, n));
  const win = windows(n);
  const winOf = Array.from({ length: N }, () => []);
  win.forEach((w, wi) => w.forEach((i) => winOf[i].push(wi)));
  for (const p of P) {
    const inP = new Set(p.cells);
    p.out = [...new Set(p.cells.flatMap((i) => nb[i]).filter((j) => region[j] !== p.reg))];
    p.wins = [...new Set(p.cells.flatMap((i) => winOf[i]))].map((wi) => win[wi]);
    p.inP = inP;
  }
  return { n, N, region, regions, P, byReg, nb, win };
}

/* A cell in no region (only while the builder is still handing cells out) is
   blank from the start. */
export function initState(ctx) {
  const S = new Int8Array(ctx.N).fill(UNKNOWN);
  for (let i = 0; i < ctx.N; i++) if (ctx.region[i] < 0) S[i] = BLANK;
  return { S, alive: new Uint8Array(ctx.P.length).fill(1) };
}
const clone = (st) => ({ S: st.S.slice(), alive: st.alive.slice() });

function aliveOf(ctx, st, reg) {
  return ctx.byReg[reg].filter((p) => st.alive[p]);
}

/* Each rule returns true if it changed anything. */

function fit(ctx, st) {
  let ch = false;
  ctx.regions.forEach((cells, reg) => {
    const lit = cells.filter((i) => st.S[i] === SHADE);
    for (const p of ctx.byReg[reg]) {
      if (!st.alive[p]) continue;
      const pl = ctx.P[p];
      if (pl.cells.some((i) => st.S[i] === BLANK) || lit.some((i) => !pl.inP.has(i))) {
        st.alive[p] = 0; ch = true;
      }
    }
  });
  return ch;
}

function cover(ctx, st) {
  let ch = false;
  ctx.regions.forEach((cells, reg) => {
    const al = aliveOf(ctx, st, reg);
    if (!al.length) return;
    const cnt = new Map();
    for (const p of al) for (const i of ctx.P[p].cells) cnt.set(i, (cnt.get(i) || 0) + 1);
    for (const i of cells) {
      if (st.S[i] !== UNKNOWN) continue;
      const k = cnt.get(i) || 0;
      if (k === al.length) { st.S[i] = SHADE; ch = true; }
      else if (k === 0) { st.S[i] = BLANK; ch = true; }
    }
  });
  return ch;
}

function square(ctx, st) {
  let ch = false;
  for (const w of ctx.win) {
    let lit = 0, unk = -1, nu = 0;
    for (const i of w) {
      if (st.S[i] === SHADE) lit++;
      else if (st.S[i] === UNKNOWN) { unk = i; nu++; }
    }
    if (lit === 3 && nu === 1) { st.S[unk] = BLANK; ch = true; }
  }
  for (let p = 0; p < ctx.P.length; p++) {
    if (!st.alive[p]) continue;
    const pl = ctx.P[p];
    if (pl.wins.some((w) => w.every((i) => pl.inP.has(i) || st.S[i] === SHADE))) { st.alive[p] = 0; ch = true; }
  }
  return ch;
}

function shape(ctx, st) {
  let ch = false;
  // the one shape a region can still take, or -1
  const only = ctx.regions.map((_, reg) => {
    let s = -2;
    for (const p of ctx.byReg[reg]) {
      if (!st.alive[p]) continue;
      if (s === -2) s = ctx.P[p].shape;
      else if (s !== ctx.P[p].shape) return -1;
    }
    return s < 0 ? -1 : s;
  });
  for (let p = 0; p < ctx.P.length; p++) {
    if (!st.alive[p]) continue;
    const pl = ctx.P[p];
    if (pl.out.some((j) => st.S[j] === SHADE && only[ctx.region[j]] === pl.shape)) { st.alive[p] = 0; ch = true; }
  }
  return ch;
}

/* With the region's other cells blank and these shaded, can the shading still
   be one group that reaches every region? */
function reachable(ctx, st, reg, pl) {
  const { N, region, nb } = ctx;
  const seen = new Uint8Array(N);
  const q = [pl.cells[0]];
  seen[q[0]] = 1;
  const pass = (j) => (region[j] === reg ? pl.inP.has(j) : st.S[j] !== BLANK);
  while (q.length) {
    const i = q.pop();
    for (const j of nb[i]) if (!seen[j] && pass(j)) { seen[j] = 1; q.push(j); }
  }
  for (let i = 0; i < N; i++) if (st.S[i] === SHADE && region[i] !== reg && !seen[i]) return false;
  for (let r = 0; r < ctx.regions.length; r++) {
    if (r !== reg && !ctx.regions[r].some((i) => seen[i])) return false;
  }
  return true;
}

function reach(ctx, st) {
  let ch = false;
  for (let p = 0; p < ctx.P.length; p++) {
    if (!st.alive[p]) continue;
    const pl = ctx.P[p];
    if (!reachable(ctx, st, pl.reg, pl)) { st.alive[p] = 0; ch = true; }
  }
  return ch;
}

const RULES = [fit, cover, square, shape, reach];

/** One sweep of every basic rule. */
function sweep(ctx, st) {
  let ch = false;
  for (const rule of RULES) if (rule(ctx, st)) ch = true;
  return ch;
}

/** Basic rules until nothing changes (or `max` sweeps). Returns sweeps that changed. */
function settle(ctx, st, max = Infinity) {
  let k = 0;
  while (k < max && !broken(ctx, st) && sweep(ctx, st)) k++;
  return k;
}

/** Is the state impossible? */
export function broken(ctx, st) {
  const { N, n, region, regions, nb } = ctx;
  for (let reg = 0; reg < regions.length; reg++) if (!ctx.byReg[reg].some((p) => st.alive[p])) return true;
  for (const w of ctx.win) if (w.every((i) => st.S[i] === SHADE)) return true;
  // the shading must be able to join up, through cells not known blank
  let start = -1;
  for (let i = 0; i < N; i++) if (st.S[i] === SHADE) { start = i; break; }
  if (start >= 0) {
    const seen = new Uint8Array(N);
    const q = [start];
    seen[start] = 1;
    while (q.length) {
      const i = q.pop();
      for (const j of nb[i]) if (!seen[j] && st.S[j] !== BLANK) { seen[j] = 1; q.push(j); }
    }
    for (let i = 0; i < N; i++) if (st.S[i] === SHADE && !seen[i]) return true;
    for (const cells of regions) if (!cells.some((i) => seen[i])) return true;
  }
  // two settled regions of one shape touching
  const fixed = regions.map((_, reg) => {
    const al = aliveOf(ctx, st, reg);
    return al.length === 1 ? ctx.P[al[0]] : null;
  });
  for (const pl of fixed) {
    if (!pl) continue;
    for (const j of pl.out) {
      const o = fixed[region[j]];
      if (o && o.shape === pl.shape && o.inP.has(j)) return true;
    }
  }
  void n;
  return false;
}

export function solved(ctx, st) {
  return ctx.regions.every((_, reg) => aliveOf(ctx, st, reg).length === 1) && !broken(ctx, st);
}

/** Number of solutions, stopping at `limit`. */
export function countSolutions(ctx, limit = 2, st = initState(ctx)) {
  settle(ctx, st);
  if (broken(ctx, st)) return 0;
  let best = -1, bestN = Infinity;
  for (let reg = 0; reg < ctx.regions.length; reg++) {
    const k = aliveOf(ctx, st, reg).length;
    if (k > 1 && k < bestN) { best = reg; bestN = k; }
  }
  if (best < 0) return solved(ctx, st) ? 1 : 0;
  let total = 0;
  for (const p of aliveOf(ctx, st, best)) {
    const s2 = clone(st);
    for (const q of ctx.byReg[best]) if (q !== p) s2.alive[q] = 0;
    total += countSolutions(ctx, limit - total, s2);
    if (total >= limit) break;
  }
  return total;
}

/** Up to `limit` solutions, each as its sorted shaded cells. */
export function solutions(ctx, limit = 2, st = initState(ctx), out = []) {
  settle(ctx, st);
  if (broken(ctx, st)) return out;
  let best = -1, bestN = Infinity;
  for (let reg = 0; reg < ctx.regions.length; reg++) {
    const k = aliveOf(ctx, st, reg).length;
    if (k > 1 && k < bestN) { best = reg; bestN = k; }
  }
  if (best < 0) {
    if (solved(ctx, st)) {
      out.push(ctx.regions.flatMap((_, reg) => ctx.P[aliveOf(ctx, st, reg)[0]].cells).sort((a, b) => a - b));
    }
    return out;
  }
  for (const p of aliveOf(ctx, st, best)) {
    const s2 = clone(st);
    for (const q of ctx.byReg[best]) if (q !== p) s2.alive[q] = 0;
    solutions(ctx, limit, s2, out);
    if (out.length >= limit) break;
  }
  return out;
}

/** The solution's shaded cells (first one found). */
export function solve(ctx, st = initState(ctx)) {
  settle(ctx, st);
  if (broken(ctx, st)) return null;
  let best = -1, bestN = Infinity;
  for (let reg = 0; reg < ctx.regions.length; reg++) {
    const k = aliveOf(ctx, st, reg).length;
    if (k > 1 && k < bestN) { best = reg; bestN = k; }
  }
  if (best < 0) {
    if (!solved(ctx, st)) return null;
    return ctx.regions.flatMap((_, reg) => ctx.P[aliveOf(ctx, st, reg)[0]].cells).sort((a, b) => a - b);
  }
  for (const p of aliveOf(ctx, st, best)) {
    const s2 = clone(st);
    for (const q of ctx.byReg[best]) if (q !== p) s2.alive[q] = 0;
    const got = solve(ctx, s2);
    if (got) return got;
  }
  return null;
}

/* ------------------------------------------------------------------ the grader */

/* Does supposing cell i = v break the pond, using technique k? */
function refutes(ctx, st, i, v, k) {
  const s2 = clone(st);
  s2.S[i] = v;
  if (k === 2) settle(ctx, s2, 1);
  else if (k === 3) settle(ctx, s2, 3);
  else settle(ctx, s2);
  if (broken(ctx, s2)) return true;
  if (k < 5) return false;
  // try twice: inside the supposition, use R4 until it breaks or stalls
  for (;;) {
    let moved = false;
    for (let j = 0; j < ctx.N; j++) {
      if (s2.S[j] !== UNKNOWN) continue;
      for (const w of [SHADE, BLANK]) {
        if (refutes(ctx, s2, j, w, 4)) {
          s2.S[j] = 1 - w;
          settle(ctx, s2);
          if (broken(ctx, s2)) return true;
          moved = true;
          break;
        }
      }
    }
    if (!moved) return false;
  }
}

/**
 * Grade a level: { rank 1..5 (6 = beyond R5), steps [r1..r5], rating }.
 * The rating follows grade.mjs: 1000·(2^(r−1) − 1) plus the steps at the top rank.
 */
export function grade(level, opts = {}) {
  const maxRank = opts.maxRank ?? 5;
  const ctx = prepare(level);
  const st = initState(ctx);
  const steps = [0, 0, 0, 0, 0];
  let rank = 1;
  for (;;) {
    steps[0] += settle(ctx, st);
    if (broken(ctx, st)) return { rank: 0, steps, rating: 0 };
    if (solved(ctx, st)) break;
    let found = false;
    for (let k = 2; k <= maxRank && !found; k++) {
      for (let i = 0; i < ctx.N && !found; i++) {
        if (st.S[i] !== UNKNOWN) continue;
        for (const v of [SHADE, BLANK]) {
          if (refutes(ctx, st, i, v, k)) {
            st.S[i] = 1 - v;
            steps[k - 1] += 1;
            rank = Math.max(rank, k);
            found = true;
            break;
          }
        }
      }
    }
    if (!found) return { rank: maxRank + 1, steps, rating: Infinity };
  }
  const rating = 1000 * (2 ** (rank - 1) - 1) + steps[rank - 1] * 10 + steps.reduce((a, b) => a + b, 0);
  return { rank, steps, rating };
}
