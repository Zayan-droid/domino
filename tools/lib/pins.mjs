/* Locked pads (pins) for a one-route pond.
   -----------------------------------------------------------------------------
   A freshly laid route is rarely the pond's only route: the frog can usually get
   across some other way. Locked pads are how the pond rules the others out. A pad
   that is already down counts toward its patch's cap and toward the 2×2 rule, so
   a locked pad on one of the stored route's cells kills every other route that
   would need that patch for different pads, or would close a square around it.

   Pins are only ever route cells (a pad off the route would be a pad the answer
   does not contain, and every winning set must contain the locked pads) and never
   the frog's own cell, which is down from the first frame anyway.

   The choice is greedy, as the every-patch chooser was with its witness boards:
   ask the proof (tools/lib/route.mjs) for a handful of the routes that still get
   across, and lock the route cell that kills the most of them. Repeat until the
   proof passes, then drop any pin the proof turns out not to need, newest first,
   so the set left is minimal by inclusion. */

import { minimalRoutes, provesOneRoute } from './route.mjs';
import { nbrIdx } from './board.mjs';

const key = (r, c) => r + ',' + c;

/* How many other routes one greedy round looks at before spending a pin. One is
   enough to make progress; a handful is enough to spend WELL. */
const WITNESSES = 6;
const MAX_ROUNDS = 40;
export const PROOF_BUDGET = 3_000_000;

/** Would locking free cell s next to the pads of `alt` break a rule? */
function kills(level, owner, nb, alt, s) {
  const { n } = level;
  const on = new Set(alt);
  if (on.has(s)) return false;
  const inPatch = alt.filter((x) => owner[x] === owner[s]);
  if (inPatch.length >= 2) return true;
  if (inPatch.length === 1 && !nb[s].includes(inPatch[0])) return true;
  const r = (s / n) | 0, c = s % n;
  for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
    const r0 = r + dr, c0 = c + dc;
    if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
    const q = [r0 * n + c0, r0 * n + c0 + 1, (r0 + 1) * n + c0, (r0 + 1) * n + c0 + 1];
    if (q.every((x) => x === s || on.has(x))) return true;
  }
  return false;
}

/**
 * Lock route cells until the stored route is the pond's only route.
 * level: { n, regions, solution, start, goal, anchors } — anchors already down.
 * Returns { pins: [[r, c]] (the flower first), proven } or null on a pond whose
 * other routes the route's own cells cannot rule out, or whose proof will not
 * finish inside the budget.
 */
export function chooseLocked(level, R, { budget = PROOF_BUDGET } = {}) {
  const { n } = level;
  const owner = new Int16Array(n * n);
  level.regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  const nb = nbrIdx(n);
  const route = level.solution.map(([r, c]) => r * n + c).sort((a, b) => a - b);
  const routeKey = route.join();
  const frog = level.start[0] * n + level.start[1];
  const flower = level.goal[0] * n + level.goal[1];
  const down = new Set([...level.anchors.map(([r, c]) => r * n + c), frog, flower]);
  const pins = [];
  const cell = (i) => [(i / n) | 0, i % n];
  const lockedNow = () => [...down, ...pins].map(cell);

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = minimalRoutes(level, lockedNow(), { limit: WITNESSES + 1, budget });
    if (!res) return null;           // the proof will not finish: not a pond we can ship
    const others = res.routes.filter((r) => r.join() !== routeKey);
    if (!others.length) {
      if (res.routes.length !== 1) return null;   // the stored route is not a winning set
      // drop any pin the proof does not need, newest first
      for (let i = pins.length - 1; i >= 0; i--) {
        const keep = pins.splice(i, 1)[0];
        if (provesOneRoute(level, lockedNow(), route, { budget }) !== true) pins.splice(i, 0, keep);
      }
      return { pins: [cell(flower), ...pins.map(cell)], proven: true };
    }
    const free = route.filter((x) => !down.has(x) && !pins.includes(x));
    if (!free.length) return null;
    let best = [], bestScore = -1;
    for (const s of free) {
      const score = others.filter((alt) => kills(level, owner, nb, alt, s)).length;
      if (score > bestScore) { best = [s]; bestScore = score; } else if (score === bestScore) best.push(s);
    }
    /* No single pin kills any of them: the others only clash with the route when
       two of its pads are down together. Lock a cell the first of them does not
       use, so the next round sees it with that pad down. */
    if (bestScore === 0) {
      best = free.filter((s) => !others[0].includes(s));
      if (!best.length) return null;  // another route contains this one: never unique
    }
    pins.push(R.pick(best));
  }
  return null;
}

/** Everything about a set of locked pads that has to be true before it is proven. */
export function lockedErrors(level, pins) {
  const out = [];
  const route = new Set(level.solution.map(([r, c]) => key(r, c)));
  const ks = pins.map(([r, c]) => key(r, c));
  if (!ks.includes(key(...level.goal))) out.push('the flower is not locked');
  if (ks.includes(key(...level.start))) out.push('a locked pad sits under the frog');
  const stray = [...ks, ...level.anchors.map(([r, c]) => key(r, c))].filter((k) => !route.has(k));
  if (stray.length) out.push(`locked pad off the route: ${stray}`);
  if (new Set(ks).size !== ks.length) out.push('duplicate pin');
  return out;
}
