/* Domino Path — technique-rank grader, modelled on Meowdoku's.
   -----------------------------------------------------------------------------
   Meowdoku grades a puzzle by the HARDEST technique a simplest-first solver needs
   (`r`, 1..5), how many steps each technique took (`r1`..`r5`, `steps` = their
   sum) and a `rating` ≈ 1000·(2^(r−1) − 1) plus an offset inside the rank. Its
   whole progression — banks, the difficulty ladder, the DDA — is keyed on `r`.
   This file gives our puzzle the same scale.

   The solver keeps, per reed patch, the hops still possible, and always applies
   the EASIEST technique that removes one before trying a harder one:

     R1  Basics     Square — a hop that would close a 2×2 with pads already
                    certain; Reach — a hop with nothing outside its patch it could
                    ever join, and a clump of certain pads with exactly one way
                    out takes it
     R2  Pairs      one step of consequence: suppose a hop and see the very next
                    deduction break the pond; and two patches at once: a hop that leaves a neighbouring patch no
                    hop without a 2×2; a clump whose every exit is in one patch;
                    and one route — a hop outside the only stretch of water that
                    can hold every patch is out
     R3  Short check  suppose a hop and see the pond break within QUICK easy
                    deductions
     R4  Try it     suppose a hop, follow R1–R2 as far as they go, drop it if the
                    pond breaks
     R5  Try twice  the same, one supposition deeper

   A patch whose hop is already fixed by the pads given (anchors and the proof's
   pins) costs nothing — like Meowdoku's prefilled cells.

   `steps[k]` counts patches whose options technique k narrowed. A pond is rank r
   when Rr was the hardest technique it needed. */

import { nbrIdx, regionHops, closesSquare, components } from './board.mjs';

export const TECHNIQUES = ['Basics', 'Pairs', 'Short check', 'Try it', 'Try twice'];

function setup(level) {
  const { n, regions } = level;
  const anchorSet = new Set(level.anchors.map(([r, c]) => r * n + c));
  for (const [r, c] of level.lilies ?? []) anchorSet.add(r * n + c);
  const owner = new Int16Array(n * n);
  regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  return {
    n, k: regions.length, nb: nbrIdx(n), owner,
    cands: regions.map((reg) => regionHops(n, reg, anchorSet)),
  };
}

const clone = (cands) => cands.map((c) => c.slice());

/** Certain pads (in every option of their patch) and possible pads (in any). */
function knowledge(g, cands) {
  const known = new Uint8Array(g.n * g.n);
  const possible = new Uint8Array(g.n * g.n);
  for (const cl of cands) {
    if (!cl.length) continue;
    for (const d of cl) { possible[d[0]] = 1; possible[d[1]] = 1; }
    for (const x of cl[0]) if (cl.every((d) => d[0] === x || d[1] === x)) known[x] = 1;
  }
  return { known, possible };
}

/* Each technique returns: -1 contradiction, else how many patches it narrowed.
   They mutate `cands`. */

function tSquare(g, cands) {
  const { known } = knowledge(g, cands);
  let hit = 0;
  for (let i = 0; i < g.k; i++) {
    const cl = cands[i];
    const keep = cl.filter((d) => {
      const on = known.slice();
      on[d[0]] = 0; on[d[1]] = 0;   // the hop's own cells are not "already certain"
      return !closesSquare(g.n, on, d);
    });
    if (keep.length !== cl.length) { cands[i] = keep; hit++; if (!keep.length) return -1; }
  }
  return hit;
}

function tReach(g, cands) {
  if (g.k === 1) return 0;
  let { known, possible } = knowledge(g, cands);
  let hit = 0;
  for (let i = 0; i < g.k; i++) {
    const cl = cands[i];
    const keep = cl.filter((d) => d.some((cell) => g.nb[cell].some((x) => possible[x] && g.owner[x] !== i)));
    if (keep.length !== cl.length) { cands[i] = keep; hit++; if (!keep.length) return -1; }
  }
  if (hit) return hit;

  // a clump of certain pads with one way out must take it
  ({ known, possible } = knowledge(g, cands));
  const knownCells = [];
  for (let x = 0; x < g.n * g.n; x++) if (known[x]) knownCells.push(x);
  const fixedRegions = cands.filter((cl) => cl.length === 1).length;
  for (const comp of components(g.n, knownCells, g.nb)) {
    const inComp = new Set(comp);
    // if this clump already holds every patch's hop, it needs no exit
    const covered = new Set(comp.map((x) => g.owner[x]));
    if (covered.size === g.k && fixedRegions === g.k) continue;
    const exits = new Set();
    for (const x of comp) for (const y of g.nb[x]) if (possible[y] && !inComp.has(y)) exits.add(y);
    if (exits.size === 0) return -1;
    if (exits.size === 1) {
      const [y] = exits;
      if (known[y]) continue;
      const ri = g.owner[y];
      const keep = cands[ri].filter((d) => d[0] === y || d[1] === y);
      if (keep.length !== cands[ri].length) {
        cands[ri] = keep;
        if (!keep.length) return -1;
        return 1;
      }
    }
  }
  return 0;
}

function tRoute(g, cands) {
  const { possible } = knowledge(g, cands);
  const cells = [];
  for (let x = 0; x < g.n * g.n; x++) if (possible[x]) cells.push(x);
  const comps = components(g.n, cells, g.nb);
  if (comps.length <= 1) return 0;
  const viable = comps.filter((cp) => {
    const s = new Set(cp);
    return cands.every((cl) => cl.some((d) => s.has(d[0]) && s.has(d[1])));
  });
  if (!viable.length) return -1;
  if (viable.length > 1) return 0;
  const host = new Set(viable[0]);
  let hit = 0;
  for (let i = 0; i < g.k; i++) {
    const keep = cands[i].filter((d) => host.has(d[0]) && host.has(d[1]));
    if (keep.length !== cands[i].length) { cands[i] = keep; hit++; if (!keep.length) return -1; }
  }
  return hit;
}

/* R3 — reasoning across two patches at once (plus the global route test):
   a hop that leaves some neighbouring patch no hop at all without a 2×2, and a
   clump of certain pads whose every way out runs through one patch, which must
   then put its hop against the clump. */
function tPairs(g, cands) {
  const route = tRoute(g, cands);
  if (route !== 0) return route;

  const { known, possible } = knowledge(g, cands);
  for (let i = 0; i < g.k; i++) {
    if (cands[i].length <= 1) continue;
    const keep = cands[i].filter((d) => {
      const on = known.slice();
      on[d[0]] = 1; on[d[1]] = 1;
      for (let j = 0; j < g.k; j++) {
        if (j === i || cands[j].length <= 1) continue;
        // only patches the hop can actually crowd
        const near = cands[j].some((e) => e.some((x) => d.some((y) => Math.abs(((x / g.n) | 0) - ((y / g.n) | 0)) <= 1 && Math.abs((x % g.n) - (y % g.n)) <= 1)));
        if (!near) continue;
        const ok = cands[j].some((e) => {
          const on2 = on.slice();
          on2[e[0]] = 0; on2[e[1]] = 0;
          return !closesSquare(g.n, on2, e);
        });
        if (!ok) return false;
      }
      return true;
    });
    if (keep.length !== cands[i].length) { cands[i] = keep; return keep.length ? 1 : -1; }
  }

  const knownCells = [];
  for (let x = 0; x < g.n * g.n; x++) if (known[x]) knownCells.push(x);
  for (const comp of components(g.n, knownCells, g.nb)) {
    const inComp = new Set(comp);
    if (new Set(comp.map((x) => g.owner[x])).size === g.k) continue;
    const exits = new Set();
    for (const x of comp) for (const y of g.nb[x]) if (possible[y] && !inComp.has(y)) exits.add(y);
    const owners = new Set([...exits].map((y) => g.owner[y]));
    if (owners.size !== 1) continue;
    const [j] = owners;
    const keep = cands[j].filter((d) => d.some((x) => exits.has(x)));
    if (keep.length !== cands[j].length) { cands[j] = keep; return keep.length ? 1 : -1; }
  }
  return 0;
}

const BASIC = [tSquare, tReach, tPairs];
const RANK_OF = [0, 0, 1];   // Square and Reach are both R1; Pairs is R2

/** Run R1..R3 to a fixpoint. `steps` (optional) collects counts. false = broken.
    `cap` limits how many narrowings it may make — the "short check" of R3. */
function settle(g, cands, steps, cap = Infinity) {
  for (let made = 0; made < cap;) {
    let progressed = false;
    for (let t = 0; t < BASIC.length; t++) {
      const r = BASIC[t](g, cands);
      if (r < 0) return false;
      if (r > 0) { if (steps) steps[RANK_OF[t]] += r; made += r; progressed = true; break; }
    }
    if (!progressed) return true;
  }
  return true;
}

/* How far a "short check" may follow consequences before it stops being one:
   suppose a hop, and see the pond break within this many easy deductions. One
   consequence is R2 ("then that patch has no room"); a short chain is R3. */
const ONE_STEP = 1;
const QUICK = 3;

/** Suppose a hop, follow at most `cap` easy deductions, drop it if the pond breaks. */
function quickCheck(g, cands, cap) {
  for (let i = 0; i < g.k; i++) {
    if (cands[i].length <= 1) continue;
    const keep = cands[i].filter((d) => {
      const trial = clone(cands);
      trial[i] = [d];
      return settle(g, trial, null, cap);
    });
    if (keep.length !== cands[i].length) { cands[i] = keep; return keep.length ? 1 : -1; }
  }
  return 0;
}

const solved = (cands) => cands.every((cl) => cl.length === 1);

/** Suppose each open hop in turn; drop the ones that break the pond. */
function lookahead(g, cands, depth) {
  let hit = 0;
  for (let i = 0; i < g.k; i++) {
    if (cands[i].length <= 1) continue;
    const keep = cands[i].filter((d) => {
      const trial = clone(cands);
      trial[i] = [d];
      if (!settle(g, trial)) return false;
      // one level deeper: keep narrowing the supposed pond until it breaks or stalls
      while (depth > 1 && !solved(trial)) {
        const r = lookahead(g, trial, depth - 1);
        if (r < 0) return false;
        if (r === 0) break;
        if (!settle(g, trial)) return false;
      }
      return true;
    });
    if (keep.length !== cands[i].length) {
      cands[i] = keep;
      if (!keep.length) return -1;
      return 1 + hit;   // one narrowing at a time, then back to the easy techniques
    }
  }
  return hit;
}

/**
 * Grade a level (anchors + `lilies` pins count as given pads).
 * Returns { r, steps: [r1..r5], total, rating, given, toFind } or null when the
 * techniques stall (the pond needs more than R5) or contradict (not solvable).
 */
export function grade(level) {
  const g = setup(level);
  const cands = g.cands;
  if (cands.some((cl) => !cl.length)) return null;
  const steps = [0, 0, 0, 0, 0];

  for (;;) {
    if (!settle(g, cands, steps)) return null;
    if (solved(cands)) break;
    let r = quickCheck(g, cands, ONE_STEP);
    if (r < 0) return null;
    if (r > 0) { steps[1] += r; continue; }
    r = quickCheck(g, cands, QUICK);
    if (r < 0) return null;
    if (r > 0) { steps[2] += r; continue; }
    r = lookahead(g, cands, 1);
    if (r < 0) return null;
    if (r > 0) { steps[3] += r; continue; }
    r = lookahead(g, cands, 2);
    if (r < 0) return null;
    if (r > 0) { steps[4] += r; continue; }
    return null;
  }

  let r = 1;
  for (let t = 4; t >= 0; t--) if (steps[t] > 0) { r = t + 1; break; }
  const given = new Set([...level.anchors, ...(level.lilies ?? [])].map(([a, b]) => a * level.n + b)).size;
  const toFind = level.solution.length - given;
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
   the hop of the first patch they could not settle.

   Computed once, at bank-build time, and stored on the entry (`pc`), because the
   lookahead it stands in for is far too slow to run on a phone at level start. */

/** The hop (two flat cells) that R1–R2 cannot reach, or null when they solve it. */
export function prePad(level) {
  const g = setup(level);
  const cands = g.cands;
  if (cands.some((cl) => !cl.length)) return null;
  if (!settle(g, cands, null)) return null;

  const sol = new Set(level.solution.map(([r, c]) => r * level.n + c));
  for (let i = 0; i < g.k; i++) {
    if (cands[i].length <= 1) continue;
    // the hop this patch actually takes in the stored solution
    const hop = cands[i].find((d) => sol.has(d[0]) && sol.has(d[1]));
    if (hop) return [hop[0], hop[1]];
  }
  return null;
}
