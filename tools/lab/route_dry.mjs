/* Domino Path — the one-route proof, LAB COPY (tools/lab).
   A copy of tools/lib/route.mjs with one addition: `dry` cells, which no pad may
   ever sit on (the lab prototype blanks the patches the route does not cross).
   The bank build keeps using tools/lib/route.mjs; nothing there was changed.

   ---- the original header follows ----
   -----------------------------------------------------------------------------
   The shipped rule: a pond is won when the pads join the frog to the flower,
   with no patch holding more than two pads (two must touch) and no 2×2 anywhere.
   Patches the route skips may stay empty, and locked pads are already down.

   A pond has ONE ROUTE when every legal pad set that joins frog to flower (with
   the locked pads down) contains the stored route. Removing a pad never breaks a
   rule, so every winning set contains a MINIMAL winning set, and the property is
   the same as: the stored route is the only minimal winning set.

   Locked pads are all cells of the board fixed as pads. Joined locked pads form
   "locked clumps" that a route crosses for free. In a minimal winning set every
   free (unlocked) pad is a cut vertex between frog and flower, so its free pads
   come in one order f1..fk along every route, and:

     f1 touches the frog's clump;
     f(i+1) touches f(i) or a clump that f(i) was first to join;
     f(i+1) touches nothing joined before f(i) (else f(i) could be lifted);
     the walk ends the moment the flower's clump joins.

   Every minimal winning set is exactly one such walk, and every such walk is a
   minimal winning set, so a depth-first search over these walks enumerates them
   with no duplicates and no minimality check afterwards. Minimal routes are
   therefore induced (no two non-consecutive pads touch) and never re-enter a
   patch they have left; both fall out of the third condition.

   The search is pruned by legality (caps and 2×2 against every pad already down
   — removing pads never breaks a rule, so an illegal prefix has no legal
   completion) and by reach: the flower must still be reachable through cells the
   walk could legally use. A node budget caps the work; running out returns null,
   which every caller treats as a failure, never as a pass. */

import { nbrIdx } from '../lib/board.mjs';

const geo = new Map();
/** Neighbours and the 2×2 squares each cell belongs to, per board size. */
function geometry(n) {
  if (geo.has(n)) return geo.get(n);
  const nb = nbrIdx(n);
  const quads = [];
  for (let i = 0; i < n * n; i++) {
    const r = (i / n) | 0, c = i % n, qs = [];
    for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
      const q = r0 * n + c0;
      qs.push([q, q + 1, q + n, q + n + 1]);
    }
    quads.push(qs);
  }
  const g = { nb, quads };
  geo.set(n, g);
  return g;
}

/**
 * Every minimal winning pad set, or the first `limit` of them.
 *
 * level: { n, regions, start, goal } with cells as [r, c];
 * locked: [r, c] cells that are pads from the first frame (anchors, pins, pre-pad;
 *         frog and flower are added whatever is passed).
 *
 * Returns { routes, nodes } — each route a sorted array of flat cells, locked
 * pads included — or null when the budget ran out before the search finished.
 * An illegal locked set (a patch over its cap, a locked 2×2) has no winning set
 * at all and comes back with routes = [].
 */
export function minimalRoutes(level, locked, { limit = 2, budget = 2_000_000, dry = null } = {}) {
  const { n, regions } = level;
  const N = n * n;
  const { nb, quads } = geometry(n);
  const owner = new Int16Array(N);
  regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));

  const frog = level.start[0] * n + level.start[1];
  const flower = level.goal[0] * n + level.goal[1];
  const isDry = new Uint8Array(N);
  for (const [r, c] of dry ?? []) isDry[r * n + c] = 1;
  const isLocked = new Uint8Array(N);
  for (const [r, c] of locked) isLocked[r * n + c] = 1;
  isLocked[frog] = 1;
  isLocked[flower] = 1;

  const pad = new Uint8Array(N);       // every pad down: locked + the walk
  const inPatch = new Uint8Array(regions.length);
  for (let i = 0; i < N; i++) if (isLocked[i]) { pad[i] = 1; inPatch[owner[i]]++; }

  // the locked pads must be legal on their own
  for (let p = 0; p < regions.length; p++) {
    const cells = regions[p].map(([r, c]) => r * n + c).filter((i) => pad[i]);
    if (cells.length > 2) return { routes: [], nodes: 0 };
    if (cells.length === 2 && !nb[cells[0]].includes(cells[1])) return { routes: [], nodes: 0 };
  }
  for (let i = 0; i < N; i++) for (const q of quads[i]) if (q.every((x) => pad[x])) return { routes: [], nodes: 0 };

  // locked clumps
  const clump = new Int32Array(N).fill(-1);
  const clumps = [];
  for (let i = 0; i < N; i++) {
    if (!isLocked[i] || clump[i] >= 0) continue;
    const id = clumps.length, cells = [i];
    clump[i] = id;
    for (let k = 0; k < cells.length; k++) {
      for (const x of nb[cells[k]]) if (isLocked[x] && clump[x] < 0) { clump[x] = id; cells.push(x); }
    }
    clumps.push(cells);
  }
  const goalClump = clump[flower];

  /* stamp[i] = the walk step at which cell i joined the frog's island (0 = the
     frog's clump), or -1. Island membership and "joined before step k" are both
     read off it. */
  const stamp = new Int32Array(N).fill(-1);
  const clumpJoined = new Int32Array(clumps.length).fill(-1);
  const joinClump = (id, step) => {
    clumpJoined[id] = step;
    for (const x of clumps[id]) stamp[x] = step;
  };
  joinClump(clump[frog], 0);
  if (clumpJoined[goalClump] >= 0) {
    // the frog's clump already reaches the flower: the locked pads are the route
    const route = [];
    for (let i = 0; i < N; i++) if (isLocked[i]) route.push(i);
    return { routes: [route], nodes: 0 };
  }

  /** Can a pad go on free cell c now? cap (≤2, touching) and no 2×2. */
  const legal = (c) => {
    if (isDry[c]) return false;
    const p = owner[c];
    if (inPatch[p] >= 2) return false;
    if (inPatch[p] === 1) {
      let touch = false;
      for (const x of nb[c]) if (pad[x] && owner[x] === p) { touch = true; break; }
      if (!touch) return false;
    }
    for (const q of quads[c]) {
      let k = 0;
      for (const x of q) if (x === c || pad[x]) k++;
      if (k === 4) return false;
    }
    return true;
  };
  /** Does free cell c touch anything joined before step `before`? */
  const touchesOld = (c, before) => {
    for (const x of nb[c]) if (stamp[x] >= 0 && stamp[x] < before) return true;
    return false;
  };

  const routes = [];
  const walk = [];
  let nodes = 0, blown = false;
  const seen = new Int32Array(N);
  let mark = 0;
  const queue = new Int32Array(N);

  /* Reach: from the cells joined at `step`, through cells a later step could
     legally take (free, legal now, touching nothing joined before `step`) and
     through clumps not yet joined, can the flower be reached? An over-estimate,
     so a "no" is a proof. */
  const canReach = (step) => {
    mark++;
    let head = 0, tail = 0;
    for (let i = 0; i < N; i++) if (stamp[i] === step) { seen[i] = mark; queue[tail++] = i; }
    while (head < tail) {
      const p = queue[head++];
      for (const x of nb[p]) {
        if (seen[x] === mark) continue;
        if (isLocked[x]) {
          if (stamp[x] >= 0) continue;
          if (clump[x] === goalClump) return true;
          seen[x] = mark; queue[tail++] = x;
        } else if (stamp[x] < 0 && legal(x) && !touchesOld(x, step)) {
          seen[x] = mark; queue[tail++] = x;
        }
      }
    }
    return false;
  };

  const rec = (step) => {
    if (blown || routes.length >= limit) return;
    if (++nodes > budget) { blown = true; return; }
    if (!canReach(step)) return;
    // candidates: free cells touching what joined at `step`, touching nothing older
    const cand = [];
    for (let i = 0; i < N; i++) {
      if (stamp[i] !== step) continue;
      for (const x of nb[i]) {
        if (isLocked[x] || stamp[x] >= 0 || cand.includes(x)) continue;
        if (touchesOld(x, step) || !legal(x)) continue;
        cand.push(x);
      }
    }
    for (const c of cand) {
      const next = step + 1;
      pad[c] = 1; inPatch[owner[c]]++;
      stamp[c] = next;
      walk.push(c);
      const joined = [];
      for (const x of nb[c]) {
        if (isLocked[x] && clumpJoined[clump[x]] < 0) { joinClump(clump[x], next); joined.push(clump[x]); }
      }
      if (clumpJoined[goalClump] >= 0) {
        const route = [...walk];
        for (let i = 0; i < N; i++) if (isLocked[i]) route.push(i);
        routes.push(route.sort((a, b) => a - b));
      } else {
        rec(next);
      }
      for (const id of joined) { clumpJoined[id] = -1; for (const x of clumps[id]) stamp[x] = -1; }
      walk.pop();
      stamp[c] = -1;
      pad[c] = 0; inPatch[owner[c]]--;
      if (blown || routes.length >= limit) return;
    }
  };
  rec(0);
  return blown ? null : { routes, nodes };
}

const sameSet = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Prove `route` (flat cells or [r, c], frog and flower included) is the pond's
 * only minimal winning set. true = proven; false = disproven (another route, or
 * the stored one is not a winning set at all); null = the budget ran out.
 */
export function provesOneRoute(level, locked, route, opts = {}) {
  const n = level.n;
  const flat = route.map((x) => (Array.isArray(x) ? x[0] * n + x[1] : x)).sort((a, b) => a - b);
  const res = minimalRoutes(level, locked, { ...opts, limit: 2 });
  if (!res) return null;
  return res.routes.length === 1 && sameSet(res.routes[0], flat);
}
