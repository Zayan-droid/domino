/* Domino Path — board primitives shared by the Node level tools.
   -----------------------------------------------------------------------------
   A Node port of the parts of dominogen.py the bank builder needs (Python cannot
   run on this machine), plus the two things Meowdoku's level system leans on that
   the old pipeline never had: the 8 board symmetries, and a puzzle ID that is the
   same for every symmetric copy of a board (so a rotated board is recognised as
   one the player has already seen).

   Cells are [r, c] pairs everywhere a level object is concerned, matching
   the game's level objects. Internally the solver uses flat indices r*n + c for speed. */

import { createHash } from 'node:crypto';

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const key = (r, c) => r + ',' + c;

/** Orthogonal neighbours of flat cell i on an n×n board. */
export function nbrIdx(n) {
  const out = [];
  for (let i = 0; i < n * n; i++) {
    const r = (i / n) | 0, c = i % n, a = [];
    if (r > 0) a.push(i - n);
    if (r < n - 1) a.push(i + n);
    if (c > 0) a.push(i - 1);
    if (c < n - 1) a.push(i + 1);
    out.push(a);
  }
  return out;
}

/** Every hop (touching pair) inside a region that keeps the anchors it holds. */
export function regionHops(n, region, anchorSet) {
  const cells = new Set(region.map(([r, c]) => r * n + c));
  const fixed = [...cells].filter((i) => anchorSet.has(i));
  const out = [];
  for (const i of cells) {
    const r = (i / n) | 0, c = i % n;
    if (c < n - 1 && cells.has(i + 1)) out.push([i, i + 1]);
    if (r < n - 1 && cells.has(i + n)) out.push([i, i + n]);
  }
  if (fixed.length > 2) return [];
  return out.filter((d) => fixed.every((a) => d[0] === a || d[1] === a));
}

/** Would adding `added` to `on` close a 2×2 block? `on` is a Uint8Array. */
export function closesSquare(n, on, added) {
  for (const i of added) {
    const r = (i / n) | 0, c = i % n;
    for (let r0 = r - 1; r0 <= r; r0++) {
      for (let c0 = c - 1; c0 <= c; c0++) {
        if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
        const q = [r0 * n + c0, r0 * n + c0 + 1, (r0 + 1) * n + c0, (r0 + 1) * n + c0 + 1];
        if (q.every((x) => on[x] || added.includes(x))) return true;
      }
    }
  }
  return false;
}

/** Connected components of a set of flat cells. */
export function components(n, cells, nb = nbrIdx(n)) {
  const set = new Set(cells), seen = new Set(), out = [];
  for (const s of set) {
    if (seen.has(s)) continue;
    const comp = [s];
    seen.add(s);
    for (let k = 0; k < comp.length; k++) {
      for (const x of nb[comp[k]]) if (set.has(x) && !seen.has(x)) { seen.add(x); comp.push(x); }
    }
    out.push(comp);
  }
  return out;
}

/**
 * Up to `limit` full solutions (arrays of flat cells) given the anchors. Same
 * search as dominogen.solve: one hop per region in a spatially contiguous order,
 * no 2×2, and a connectivity prune — a finished island that can no longer touch
 * any unassigned cell is a dead end. `budget` caps the node count so a
 * pathological board fails fast instead of hanging (returns null when hit).
 */
export function solve(level, { limit = 2, budget = 4_000_000 } = {}) {
  const { n, regions } = level;
  const nb = nbrIdx(n);
  const anchorSet = new Set(level.anchors.map(([r, c]) => r * n + c));
  const cands = regions.map((reg) => regionHops(n, reg, anchorSet));
  if (cands.some((c) => !c.length)) return [];

  const owner = new Int16Array(n * n);
  regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));

  // contiguous order, fewest options first
  const k = regions.length;
  const adj = regions.map(() => new Set());
  for (let i = 0; i < n * n; i++) for (const x of nb[i]) if (owner[x] !== owner[i]) adj[owner[i]].add(owner[x]);
  let start = 0;
  for (let i = 1; i < k; i++) if (cands[i].length < cands[start].length) start = i;
  const order = [start], seen = new Set([start]);
  while (order.length < k) {
    let pool = new Set();
    for (const i of order) for (const j of adj[i]) if (!seen.has(j)) pool.add(j);
    if (!pool.size) pool = new Set([...Array(k).keys()].filter((j) => !seen.has(j)));
    let best = null;
    for (const j of pool) if (best == null || cands[j].length < cands[best].length || (cands[j].length === cands[best].length && j < best)) best = j;
    order.push(best);
    seen.add(best);
  }
  // unassigned[d] = 1 for cells of regions order[d..]
  const pos = new Int16Array(k);
  order.forEach((ri, d) => { pos[ri] = d; });

  const on = new Uint8Array(n * n);
  const placed = [];
  const sols = [];
  let nodes = 0;
  let blown = false;

  const islandsOk = (depth, more) => {
    const comps = components(n, placed, nb);
    if (!more) return comps.length === 1;
    for (const comp of comps) {
      let touches = false;
      for (const cell of comp) {
        for (const x of nb[cell]) if (pos[owner[x]] > depth) { touches = true; break; }
        if (touches) break;
      }
      if (!touches) return false;
    }
    return true;
  };

  const rec = (depth) => {
    if (sols.length >= limit || blown) return;
    if (++nodes > budget) { blown = true; return; }
    if (depth === k) { sols.push([...placed].sort((a, b) => a - b)); return; }
    const more = depth + 1 < k;
    for (const d of cands[order[depth]]) {
      if (closesSquare(n, on, d)) continue;
      on[d[0]] = on[d[1]] = 1;
      placed.push(d[0], d[1]);
      if (islandsOk(depth, more)) rec(depth + 1);
      placed.length -= 2;
      on[d[0]] = on[d[1]] = 0;
      if (sols.length >= limit || blown) return;
    }
  };
  rec(0);
  return blown ? null : sols;
}

/** Independent check of the three rules on a full solution. */
export function verifySolution(level, cells) {
  const { n } = level;
  const on = new Set(cells.map(([r, c]) => r * n + c));
  for (const reg of level.regions) {
    const inside = reg.filter(([r, c]) => on.has(r * n + c));
    if (inside.length !== 2) return false;
    const [a, b] = inside;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return false;
  }
  if (components(n, [...on]).length !== 1) return false;
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    if ([[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].every(([a, b]) => on.has(a * n + b))) return false;
  }
  return true;
}

/* ------------------------------------------------------------- symmetries
   t = mirror*4 + rot, rot = clockwise quarter turns, mirror = horizontal flip
   applied first — the same numbering Meowdoku uses (level_data.gd). */
export function mapCell(n, t, [r, c]) {
  let rr = r, cc = c;
  if (t >= 4) cc = n - 1 - cc;
  for (let k = 0; k < t % 4; k++) [rr, cc] = [cc, n - 1 - rr];
  return [rr, cc];
}

const sortCells = (cells) => [...cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** The whole level under symmetry t — every cell-bearing field moves together. */
export function transformLevel(level, t) {
  if (!t) return level;
  const m = (cell) => mapCell(level.n, t, cell);
  const out = { ...level };
  out.regions = level.regions.map((reg) => sortCells(reg.map(m)));
  for (const f of ['anchors', 'solution', 'lilies']) if (level[f]) out[f] = sortCells(level[f].map(m));
  for (const f of ['start', 'goal']) if (level[f]) out[f] = m(level[f]);
  return out;
}

/** Region ids per cell, relabelled in first-appearance order. */
function regionString(n, regions) {
  const id = new Array(n * n);
  regions.forEach((reg, i) => reg.forEach(([r, c]) => { id[r * n + c] = i; }));
  const relabel = new Map();
  return id.map((x) => { if (!relabel.has(x)) relabel.set(x, relabel.size); return relabel.get(x); }).join(',');
}

/**
 * Meowdoku's puzzle ID: "<n>_<sha256(min over the 8 symmetries)[:16]>". It reads
 * the region map only, so a board keeps its ID whatever anchors it is dealt and
 * however it is turned — which is what the "seen it recently" check needs.
 */
export function puzzleId(level) {
  let best = null;
  for (let t = 0; t < 8; t++) {
    const s = regionString(level.n, transformLevel({ n: level.n, regions: level.regions }, t).regions);
    if (best == null || s < best) best = s;
  }
  return `${level.n}_${createHash('sha256').update(best).digest('hex').slice(0, 16)}`;
}

/** Cells of the solution with one solution neighbour — the trail's loose ends. */
export function trailEnds(level) {
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  return level.solution.filter(([r, c]) =>
    DIRS.filter(([dr, dc]) => sol.has(key(r + dr, c + dc))).length === 1);
}

/** Frog and flower: the two loose ends furthest apart along the trail. */
export function farthestPair(level) {
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  const ends = trailEnds(level);
  let best = null;
  for (const a of ends) {
    const dist = new Map([[key(...a), 0]]);
    const q = [a];
    for (let i = 0; i < q.length; i++) {
      const [r, c] = q[i];
      for (const [dr, dc] of DIRS) {
        const k = key(r + dr, c + dc);
        if (sol.has(k) && !dist.has(k)) { dist.set(k, dist.get(key(r, c)) + 1); q.push([r + dr, c + dc]); }
      }
    }
    for (const b of ends) {
      const d = dist.get(key(...b));
      if (b !== a && d != null && (!best || d > best[0])) best = [d, a, b];
    }
  }
  if (!best) { const s = sortCells(level.solution); return [s[0], s[s.length - 1]]; }
  return [best[1], best[2]];
}
