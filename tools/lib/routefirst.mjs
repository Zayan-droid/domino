/* Domino Path — route-first boards.
   -----------------------------------------------------------------------------
   gen.mjs's makeBoard carves the patches first and then looks for a route across
   them, which keeps routes at 1.1–1.6 cells per patch (10–14 cells on 7×7, about
   a fifth of the board). This turns it round: lay a long induced route on the
   empty board, make each of its hops the seed of a patch, grow those patches with
   off-route cells (so a hop has more than one way to lie) and carve what is left
   into patches the route skips. Measured on 7×7 (tools/depth/long_routes.mjs,
   2026-11-11): the pads to find go from ~18 % of the board to ~30 %, and the
   route uses ~90 % of the patches instead of ~64 %.

   The route is the same kind gen.mjs lays: induced, a full hop in every patch it
   uses, never re-entering a patch. Locked pads and the one-route proof are
   unchanged (pins.mjs, route.mjs). */

import { partitionCells } from './gen.mjs';
import { nbrIdx, components } from './board.mjs';

/** An induced self-avoiding walk of `len` cells (random DFS with backtracking). */
export function snake(n, R, len, budget = 60_000) {
  const nb = nbrIdx(n);
  const on = new Uint8Array(n * n);
  const path = [];
  let steps = 0;
  const ok = (x, tail) => !on[x] && nb[x].every((y) => !on[y] || y === tail);
  const rec = () => {
    if (path.length === len) return true;
    if (++steps > budget) return false;
    const tail = path[path.length - 1];
    for (const x of R.shuffle(nb[tail].filter((y) => ok(y, tail)))) {
      on[x] = 1; path.push(x);
      if (rec()) return true;
      path.pop(); on[x] = 0;
      if (steps > budget) return false;
    }
    return false;
  };
  const start = R.int(0, n * n - 1);
  on[start] = 1; path.push(start);
  return rec() ? path : null;
}

/** Patches around a route: one per hop, grown with off-route cells, the rest carved. */
export function carve(n, R, route, grow, idle) {
  const nb = nbrIdx(n);
  const owner = new Int16Array(n * n).fill(-1);
  const patches = [];
  for (let i = 0; i < route.length; i += 2) {
    owner[route[i]] = owner[route[i + 1]] = patches.length;
    patches.push({ cells: [route[i], route[i + 1]], target: R.int(grow[0], grow[1]) });
  }
  // grow the route's patches, one random cell at a time
  for (let moved = true; moved;) {
    moved = false;
    for (const p of R.shuffle(patches.map((_, i) => i))) {
      const P = patches[p];
      if (P.cells.length >= P.target) continue;
      const front = [];
      for (const c of P.cells) for (const x of nb[c]) if (owner[x] < 0) front.push(x);
      if (!front.length) continue;
      const x = R.pick(front);
      owner[x] = p; P.cells.push(x);
      moved = true;
    }
  }
  // what is left becomes patches the route skips
  const left = [];
  for (let c = 0; c < n * n; c++) if (owner[c] < 0) left.push(c);
  for (const comp of components(n, left, nb)) {
    if (comp.length < idle[0]) {
      // too small for a patch of its own: hand each cell to a neighbouring patch
      for (let pending = comp.slice(), guard = 0; pending.length && guard < 20; guard++) {
        pending = pending.filter((c) => {
          const j = nb[c].map((x) => owner[x]).find((o) => o >= 0);
          if (j === undefined) return true;
          owner[c] = j; patches[j].cells.push(c);
          return false;
        });
      }
      continue;
    }
    const got = partitionCells(n, R, comp, idle[0], idle[1], nb);
    if (!got) return null;
    for (const reg of got) {
      for (const c of reg) owner[c] = patches.length;
      patches.push({ cells: reg });
    }
  }
  if ([...owner].some((o) => o < 0)) return null;
  return patches.map((p) => p.cells.sort((a, b) => a - b).map((x) => [(x / n) | 0, x % n]));
}
