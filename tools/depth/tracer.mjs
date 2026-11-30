/* Domino Path — a trace-and-test player, as seen in Zayan's recorded play
   (2026-11-11). Measure only.
   -----------------------------------------------------------------------------
   People don't solve these ponds cell by cell the way tools/lib/grade.mjs does.
   They lay a route that looks right, see where it stops working, lift pads back
   to the last point that still made sense, and try again. A pad costs nothing
   unless it breaks a rule, so the board is scratch paper. What makes a pond slow
   for them is how many routes look worth trying and how far a wrong one gets
   before it visibly fails.

   This player does exactly that, from one end of the route:
     - it lays pads one at a time, a full hop per patch (as the tutorial
       teaches), never re-entering a patch it has left, never letting a pad touch
       the route anywhere but at its tip;
     - it walks onto locked pads for free and treats them as stops the route
       must make;
     - at every step it prefers the move that heads most directly for its aim:
       with aim 'end' (the default, which is how Zayan played pond 2) the far
       end itself, picking up locked pads only when they lie on the way; with
       aim 'stop' the nearest locked pad it has not reached yet;
     - with `look` on, it also refuses a pad after which the far end or a
       locked pad visibly cannot be reached any more (a quick glance, not a
       proof);
     - when it is stuck, it lifts pads back to the last choice and takes the
       next-best move there.

   Effort = pads laid + pads lifted before it lands the answer. Tie-breaks
   between equally direct moves are random, so a pond is played `runs` times and
   averaged: one person's lucky first guess is not the pond's difficulty. */

import { nbrIdx } from '../lib/board.mjs';
import { rng } from '../lib/gen.mjs';

/** Breadth-first distance from `src` over cells `open(x)` allows (Infinity elsewhere). */
function distances(N, nb, srcs, open) {
  const d = new Float64Array(N).fill(Infinity);
  const q = [];
  for (const s of srcs) { d[s] = 0; q.push(s); }
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    for (const v of nb[u]) if (d[v] === Infinity && open(v)) { d[v] = d[u] + 1; q.push(v); }
  }
  return d;
}

/**
 * Play one pond once. level: { n, regions, start, goal, anchors, lilies }.
 * from: 'frog' | 'flower' — which end the route is laid from.
 * Returns { laid, lifted, effort, tries, longestWrong, solved }.
 */
export function playOnce(level, { from = 'frog', look = true, aim = 'end', seed = 1, cap = 200_000 } = {}) {
  const { n } = level;
  const N = n * n;
  const nb = nbrIdx(n);
  const R = rng(seed);
  const owner = new Int16Array(N);
  level.regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  const frog = level.start[0] * n + level.start[1];
  const flower = level.goal[0] * n + level.goal[1];
  const [startCell, endCell] = from === 'frog' ? [frog, flower] : [flower, frog];
  const locked = new Uint8Array(N);
  for (const [r, c] of [...level.anchors, ...(level.lilies ?? []), level.start, level.goal]) locked[r * n + c] = 1;
  const stops = [];
  for (let i = 0; i < N; i++) if (locked[i] && i !== startCell) stops.push(i);

  const on = new Uint8Array(N);
  const inPatch = new Uint8Array(level.regions.length);   // route cells per patch
  const closed = new Uint8Array(level.regions.length);    // left after a full hop
  const path = [startCell];
  on[startCell] = 1; inPatch[owner[startCell]] = 1;

  let laid = 0, lifted = 0, tries = 0, longestWrong = 0, wrongNow = 0, steps = 0;

  const legal = (x, tail) => {
    if (on[x]) return false;
    const p = owner[x], tp = owner[tail];
    if (inPatch[tp] === 1) { if (p !== tp) return false; }      // finish the hop first
    else if (inPatch[p] > 0 || closed[p]) return false;          // a fresh patch only
    for (const y of nb[x]) if (on[y] && y !== tail) return false; // touch the tip only
    if (x === endCell && inPatch[p] !== 1) return false;          // the far end closes a hop
    return true;
  };

  /* Can the tip still reach every stop not yet made? A glance: through cells
     that are not on the route and not in a patch the route has used up. */
  const looksAlive = (tail) => {
    const open = (v) => !on[v] && !closed[owner[v]] && !(inPatch[owner[v]] >= 2);
    const d = distances(N, nb, [tail], open);
    for (const s of stops) if (!on[s] && d[s] === Infinity) return false;
    return true;
  };

  const target = () => {
    if (aim === 'end') return [endCell];
    const left = stops.filter((s) => !on[s] && s !== endCell);
    return left.length ? left : [endCell];
  };

  const rec = () => {
    if (++steps > cap) return false;
    const tail = path[path.length - 1];
    if (tail === endCell) return stops.every((s) => on[s]);
    // a locked pad touching the tip must be taken now, or it ends up beside the route
    let cand = nb[tail].filter((x) => legal(x, tail));
    const forced = cand.filter((x) => locked[x]);
    if (forced.length) cand = forced;
    const open = (v) => !on[v] && !closed[owner[v]];
    const d = distances(N, nb, target(), open);
    const order = cand.map((x) => ({ x, k: d[x] + R.next() * 0.5 })).sort((a, b) => a.k - b.k).map((o) => o.x);
    for (const x of order) {
      // lay it
      on[x] = 1; path.push(x);
      const p = owner[x], tp = owner[tail];
      const leftPatch = inPatch[tp] >= 2 ? tp : -1;
      if (leftPatch >= 0) closed[leftPatch] = 1;
      inPatch[p]++;
      if (!locked[x]) { laid++; wrongNow++; }
      if (!look || looksAlive(x)) {
        if (rec()) return true;
      }
      // lift it
      inPatch[p]--;
      if (leftPatch >= 0) closed[leftPatch] = 0;
      path.pop(); on[x] = 0;
      if (!locked[x]) { lifted++; longestWrong = Math.max(longestWrong, wrongNow); wrongNow--; }
      if (steps > cap) return false;
    }
    tries++;
    return false;
  };

  const solved = rec();
  return { laid, lifted, effort: laid + lifted, tries, longestWrong, solved };
}

/** Average over `runs` random tie-breaks, from each end; a person picks the easier end. */
export function play(level, { runs = 25, look = true, aim = 'end' } = {}) {
  const ends = {};
  for (const from of ['frog', 'flower']) {
    const xs = [];
    for (let s = 1; s <= runs; s++) xs.push(playOnce(level, { from, look, aim, seed: s * 7919 }));
    const avg = (k) => xs.reduce((a, x) => a + x[k], 0) / xs.length;
    ends[from] = { effort: avg('effort'), lifted: avg('lifted'), tries: avg('tries'), longestWrong: avg('longestWrong'), solved: xs.every((x) => x.solved) };
  }
  const easier = ends.frog.effort <= ends.flower.effort ? 'frog' : 'flower';
  return { ...ends[easier], from: easier, frog: ends.frog, flower: ends.flower };
}
