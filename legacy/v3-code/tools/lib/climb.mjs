/* Domino Path — the board climber (moved here from tools/experiment/hardest.mjs,
   2026-11-13, unchanged in behaviour, so the v3 builder can share it).
   -----------------------------------------------------------------------------
   Seed a long route-first board (routefirst.mjs via makeRouteFirstBoard), strip
   every pin the one-route proof can do without, then climb: move one off-route
   cell into a neighbouring patch, re-strip, keep the move when the score does not
   drop. The route never moves, so every patch it uses keeps its full hop and
   patches it skips stay legal.

   What "better" means is the caller's: `scoreFn` scores a candidate and `gradeFn`
   grades it. The defaults are the hardest-ponds experiment's own (the deepest
   solver rank, top steps, hard steps, pads to find, detour, fewest pins);
   tools/build/ passes the v3 criteria instead (tools/lib/criteria.mjs). */

import { rng, makeRouteFirstBoard, detour } from './gen.mjs';
import { nbrIdx, components } from './board.mjs';
import { chooseLocked } from './pins.mjs';
import { provesOneRoute } from './route.mjs';
import { internals } from './grade.mjs';

const { setup, settle, lookahead, PAD, WATER, UNKNOWN, ONE_STEP, QUICK } = internals;

export const SETTING = {
  9: { len: [36, 44], grow: [4, 6], idle: [3, 6] },
  10: { len: [44, 54], grow: [4, 6], idle: [3, 6] },
};
const MAX_PATCH = 8;
const CLIMB_MOVES = 300;
const STALE = 80;
const MAX_RANK = 6;           // R6 = Try three times (the default; the bank builder stops at R5)

/* grade.mjs's quickCheck (not in its internals) */
function quickCheck(g, st, cap) {
  for (let c = 0; c < g.N; c++) {
    if (st[c] !== UNKNOWN) continue;
    for (const v of [PAD, WATER]) {
      const trial = st.slice();
      trial[c] = v;
      if (!settle(g, trial, null, cap)) { st[c] = v === PAD ? WATER : PAD; return 1; }
    }
  }
  return 0;
}

/** grade.mjs's grade, up to maxRank: steps[5] counts "Try three times". */
export function deepGrade(level, maxRank = MAX_RANK) {
  const g = setup(level);
  const st = g.st;
  const steps = [0, 0, 0, 0, 0, 0];
  for (;;) {
    if (!settle(g, st, steps)) return null;
    if (!st.includes(UNKNOWN)) break;
    let r = quickCheck(g, st, ONE_STEP);
    if (r > 0) { steps[1] += r; continue; }
    r = quickCheck(g, st, QUICK);
    if (r > 0) { steps[2] += r; continue; }
    let hit = false;
    for (let d = 1; d <= maxRank - 3 && !hit; d++) {
      r = lookahead(g, st, d);
      if (r > 0) { steps[2 + d] += r; hit = true; }
    }
    if (!hit) return null;
  }
  const route = new Set(level.solution.map(([r, c]) => r * level.n + c));
  for (let c = 0; c < g.N; c++) if ((st[c] === PAD) !== route.has(c)) return null;
  let r = 1;
  for (let t = steps.length - 1; t >= 0; t--) if (steps[t] > 0) { r = t + 1; break; }
  return { r, steps, top: steps[r - 1], hard: steps[3] + steps[4] + steps[5] };
}

const toCells = (n, flat) => flat.map((i) => [(i / n) | 0, i % n]);

/** Drop every pin the proof can do without (flower stays: it is pins[0]). */
export function strip(base, pins, sortedRoute) {
  let cur = pins.slice();
  for (let i = cur.length - 1; i >= 1; i--) {
    const without = cur.filter((_, j) => j !== i);
    if (provesOneRoute(base, [...base.anchors, ...without], sortedRoute) === true) cur = without;
  }
  return cur;
}

/** The hardest-ponds experiment's score. */
export const hardestScore = (c) => 1000 * c.gr.r + 40 * c.gr.top + 12 * c.gr.hard + 6 * c.toFind + 15 * c.det - 30 * c.np;

/**
 * Pins, grade and score for one partition. A candidate is
 * { level, pins, gr, toFind, det, np, score }; the best of the old pins (when they
 * still prove one route) and a fresh choice of pins wins.
 */
export function evaluate(n, owner, route, R, oldPins, { maxRank = MAX_RANK, gradeFn = null, scoreFn = hardestScore } = {}) {
  const regions = [];
  owner.forEach((p, i) => { (regions[p] ||= []).push([(i / n) | 0, i % n]); });
  const start = toCells(n, [route[0]])[0], goal = toCells(n, [route[route.length - 1]])[0];
  const sorted = [...route].sort((a, b) => a - b);
  const base = { n, regions, solution: toCells(n, sorted), start, goal, anchors: [start, goal] };
  const tries = [];
  if (oldPins && provesOneRoute(base, [...base.anchors, ...oldPins], sorted) === true) tries.push(oldPins);
  const got = chooseLocked(base, R);
  if (got) tries.push(got.pins);
  let best = null;
  for (const raw of tries) {
    const pins = strip(base, raw, sorted);
    const level = { ...base, lilies: pins };
    const gr = gradeFn ? gradeFn(level) : deepGrade(level, maxRank);
    if (!gr) continue;
    const locked = new Set([...base.anchors, ...pins].map(([r, c]) => r * n + c)).size;
    const toFind = route.length - locked;
    const det = detour(n, route, start, goal);
    const cand = { level, pins, gr, toFind, det, np: pins.length - 1 };
    cand.score = scoreFn(cand);
    if (!best || cand.score > best.score) best = cand;
  }
  return best;
}

function tryMove(n, nb, owner, onRoute, c, q, minPatch = 2) {
  const p = owner[c];
  if (p === q || onRoute[c]) return false;
  const pCells = [];
  let qSize = 0;
  owner.forEach((o, i) => { if (o === p && i !== c) pCells.push(i); if (o === q) qSize++; });
  if (pCells.length < minPatch || qSize >= MAX_PATCH) return false;
  if (components(n, pCells, nb).length !== 1) return false;
  owner[c] = q;
  return true;
}

/** The frog-first route of a board makeRouteFirstBoard returned (its solution is sorted). */
function walk(lv) {
  const { n } = lv;
  const on = new Set(lv.solution.map(([r, c]) => r * n + c));
  const nb = nbrIdx(n);
  const out = [lv.start[0] * n + lv.start[1]];
  const seen = new Set(out);
  for (;;) {
    const next = nb[out[out.length - 1]].find((x) => on.has(x) && !seen.has(x));
    if (next === undefined) return out;
    out.push(next); seen.add(next);
  }
}

/**
 * One climb from a fresh seed board. opts: setting (route / patch sizes),
 * minPatch (smallest patch a move may leave), maxRank (how deep the grade goes),
 * done(best) (stop as soon as it says the board is good enough), gradeFn and
 * scoreFn (see evaluate), moves and stale (how long to climb), seedBoard(n, R)
 * (a board with a route to start from; default route-first with `setting`).
 */
export function climb(n, seed, {
  setting = SETTING[n], minPatch = 2, maxRank = MAX_RANK, done = null,
  gradeFn = null, scoreFn = hardestScore, moves: maxMoves = CLIMB_MOVES, stale: maxStale = STALE,
  seedBoard = (size, R) => makeRouteFirstBoard(size, R, setting),
} = {}) {
  const R = rng(seed);
  const t0 = Date.now();
  const ev = (own, pins) => evaluate(n, own, route, R, pins, { maxRank, gradeFn, scoreFn });
  let lv = null;
  for (let k = 0; k < 40 && !lv; k++) lv = seedBoard(n, R);
  if (!lv) return { seed, failed: true, ms: Date.now() - t0 };
  const route = walk(lv);
  const owner = new Array(n * n).fill(-1);
  lv.regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  let cur = ev(owner, lv.lilies);
  if (!cur) return { seed, failed: true, ms: Date.now() - t0 };
  const nb = nbrIdx(n);
  const onRoute = new Uint8Array(n * n);
  for (const x of route) onRoute[x] = 1;
  let own = owner.slice(), best = cur, stale = 0, moves = 0;
  for (; moves < maxMoves && stale < maxStale && !(done && done(best)); moves++) {
    const c = R.int(0, n * n - 1);
    if (onRoute[c]) { stale++; continue; }
    const qs = [...new Set(nb[c].map((x) => own[x]))].filter((q) => q !== own[c]);
    if (!qs.length) { stale++; continue; }
    const next = own.slice();
    if (!tryMove(n, nb, next, onRoute, c, R.pick(qs), minPatch)) { stale++; continue; }
    const e = ev(next, cur.pins);
    if (!e || e.score < cur.score) { stale++; continue; }
    own = next; cur = e;
    if (e.score > best.score) { best = e; stale = 0; } else stale++;
  }
  const flat = (cells) => cells.map(([r, c]) => r * n + c);
  const b = best.level;
  return {
    seed, ms: Date.now() - t0, moves, score: best.score,
    r: best.gr.r, steps: best.gr.steps, top: best.gr.top, hard: best.gr.hard,
    toFind: best.toFind, pins: best.np, det: +best.det.toFixed(2), len: route.length,
    patches: b.regions.length,
    level: { n, g: b.regions.map(flat), route, p: flat(best.pins) },
    ...(gradeFn ? { gr: best.gr } : {}),
  };
}
