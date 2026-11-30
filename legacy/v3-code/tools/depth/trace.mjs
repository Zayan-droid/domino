/* Domino Path — depth trace: the grader's solve, step by step.
   -----------------------------------------------------------------------------
   tools/lib/grade.mjs ranks a pond by the hardest technique it needs anywhere.
   This replays the same solve (same techniques, same order) and records how it
   got there, so we can see whether a pond is a LOOP of deductions or one hard
   step followed by a cascade:

     opening   what Basics settle before the solver first gets stuck
     waves     each time Basics stall: which technique (2 Pairs, 3 Short check,
               4 Try it, 5 Try twice) unstuck it, and how many pads that one
               step plus its Basics cascade put down
     chained   a wave is chained when its deduction was NOT available at the
               previous stall, i.e. it needed what the previous wave settled
     how       for every cell, what settled it: a basic rule, a wave, or the
               final "done" sweep (the route is complete, so the rest is water
               nobody had to think about)

   Measure only: nothing here feeds the banks. */

import { internals } from '../lib/grade.mjs';

const { setup, settle, lookahead, BASIC, PAD, WATER, UNKNOWN, ONE_STEP, QUICK } = internals;
const BASIC_NAMES = ['cap', 'square', 'reach', 'done'];

const solved = (st) => !st.includes(UNKNOWN);

/** Run Basics to a fixpoint, labelling each cell with the rule that settled it. */
function settleTrace(g, st, how, wave) {
  for (;;) {
    let progressed = false;
    for (let i = 0; i < BASIC.length; i++) {
      const before = st.slice();
      const r = BASIC[i](g, st);
      if (r < 0) return false;
      if (r > 0) {
        for (let c = 0; c < g.N; c++) if (before[c] !== st[c]) how[c] = { by: BASIC_NAMES[i], wave };
        progressed = true;
        break;
      }
    }
    if (!progressed) return true;
  }
}

/** Does supposing cell c = v break the pond within technique t's reach? */
function refutes(g, S, c, v, t) {
  const trial = S.slice();
  trial[c] = v;
  if (t === 2) return !settle(g, trial, null, ONE_STEP);
  if (t === 3) return !settle(g, trial, null, QUICK);
  let broke = !settle(g, trial);
  if (t === 5) {
    while (!broke && !solved(trial)) {
      const r = lookahead(g, trial, 1);
      if (r === 0) break;
      if (!settle(g, trial)) broke = true;
    }
  }
  return broke;
}

/** The first cell technique t settles at state S (grade.mjs's order), or null. */
function firstStep(g, S, t) {
  for (let c = 0; c < g.N; c++) {
    if (S[c] !== UNKNOWN) continue;
    for (const v of [PAD, WATER]) if (refutes(g, S, c, v, t)) return { c, v: v === PAD ? WATER : PAD, bad: v };
  }
  return null;
}

/** How many cells technique t could settle at state S (the player's choice of next move). */
function options(g, S, t) {
  let k = 0;
  for (let c = 0; c < g.N; c++) {
    if (S[c] !== UNKNOWN) continue;
    if (refutes(g, S, c, PAD, t) || refutes(g, S, c, WATER, t)) k++;
  }
  return k;
}

const countNew = (g, before, after, v) => {
  let k = 0;
  for (let c = 0; c < g.N; c++) if (before[c] === UNKNOWN && after[c] === v && !g.locked[c]) k++;
  return k;
};

/**
 * Trace a level ({ n, regions, anchors, lilies, solution, start, goal }).
 * Returns null when the solve stalls past R5, contradicts or misses the route.
 * `withOptions` also counts, at each stall, how many cells the winning technique
 * could have settled (slower).
 */
export function trace(level, { withOptions = false } = {}) {
  const g = setup(level);
  const st = g.st;
  const how = new Array(g.N).fill(null);
  for (let c = 0; c < g.N; c++) if (g.locked[c]) how[c] = { by: 'locked', wave: -1 };

  const start = st.slice();
  if (!settleTrace(g, st, how, 0)) return null;
  const opening = { pads: countNew(g, start, st, PAD), water: countNew(g, start, st, WATER) };

  const waves = [];
  let prevStall = null;
  while (!solved(st)) {
    const S = st.slice();
    let step = null, t;
    for (t = 2; t <= 5; t++) if ((step = firstStep(g, S, t))) break;
    if (!step) return null;
    const chained = prevStall ? !refutes(g, prevStall, step.c, step.bad, t) : null;
    const opts = withOptions ? options(g, S, t) : null;
    const w = waves.length + 1;
    st[step.c] = step.v;
    how[step.c] = { by: 'T' + t, wave: w };
    if (!settleTrace(g, st, how, w)) return null;
    waves.push({ t, cell: step.c, pad: step.v === PAD, pads: countNew(g, S, st, PAD), water: countNew(g, S, st, WATER), chained, opts });
    prevStall = S;
  }

  const route = new Set(level.solution.map(([r, c]) => r * level.n + c));
  for (let c = 0; c < g.N; c++) if ((st[c] === PAD) !== route.has(c)) return null;

  const tally = {}, padTally = {};
  how.forEach((h, c) => {
    tally[h.by] = (tally[h.by] ?? 0) + 1;
    if (st[c] === PAD && !g.locked[c]) padTally[h.by] = (padTally[h.by] ?? 0) + 1;
  });
  // water nobody reasoned about: swept by "done", or cut off by reach before any stall
  const doneSwept = how.filter((h) => h.by === 'done').length;
  const reachOpen = how.filter((h, c) => h.by === 'reach' && h.wave === 0 && st[c] === WATER).length;
  const usedPatches = new Set([...route].map((c) => g.owner[c])).size;
  let given = 0;
  for (let c = 0; c < g.N; c++) if (g.locked[c]) given++;

  return {
    n: level.n,
    N: g.N,
    rank: Math.max(1, ...waves.map((w) => w.t)),
    opening,
    waves,
    tally,
    padTally,
    routeLen: route.size,
    given,
    toFind: route.size - given,
    patches: g.patches.length,
    usedPatches,
    doneSwept,
    reachOpen,
  };
}


/** One-line numbers for a trace: what the report tables are built from. */
export function summarize(tr) {
  const hard = tr.waves.filter((w) => w.t >= 3);
  const later = tr.waves.slice(1);
  const padsPerWave = tr.waves.map((w) => w.pads);
  return {
    rank: tr.rank,
    waves: tr.waves.length,
    hard: hard.length,
    t2: tr.waves.filter((w) => w.t === 2).length,
    chained: later.length ? later.filter((w) => w.chained).length / later.length : null,
    hardChained: hard.filter((w) => w.chained).length,
    openPads: tr.opening.pads,
    openShare: tr.toFind ? tr.opening.pads / tr.toFind : 0,
    medPads: median(padsPerWave),
    maxPads: padsPerWave.length ? Math.max(...padsPerWave) : 0,
    // share of the pads to find that came from the BIGGEST single wave + its cascade
    biggestShare: tr.toFind && padsPerWave.length ? Math.max(...padsPerWave) / tr.toFind : 0,
    routeCov: tr.routeLen / tr.N,
    findCov: tr.toFind / tr.N,
    doneSwept: tr.doneSwept / tr.N,
    reachOpen: tr.reachOpen / tr.N,
    patchUse: tr.usedPatches / tr.patches,
    given: tr.given,
    padTally: tr.padTally,
    // waves that end with a pad placed (a deduction the player acts on), and the hard ones among them
    padWaves: tr.waves.filter((w) => w.pads > 0).length,
    hardPadWaves: hard.filter((w) => w.pads > 0).length,
    // where the pads to find came from: the opening, then waves by technique 2..5
    padsBy: [tr.opening.pads, ...[2, 3, 4, 5].map((t) => tr.waves.filter((w) => w.t === t).reduce((a, w) => a + w.pads, 0))],
    toFind: tr.toFind,
  };
}

export function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
