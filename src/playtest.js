/* Playtest ponds for testers (src/playtestBank.js, from tools/depth/): a set of
   ponds picked for a check, played with today's rules. Game.jsx plays
   them with `playtest` set. They sit outside the ladder: no progress, no DDA,
   no league, no coins, and they never change what the ladder deals. A power-up
   used on one still comes out of the tray, as on any pond. */

import { PLAYTEST } from './playtestBank.js';
import { EXPERIMENT } from './experimentBank.js';
import { PLAYTEST_V4 } from './playtestV4Bank.js';
import { TEN } from './tenBank.js';

/* The sets a tester can open: 'check' is the playtest set, 'hardest' the
   experiment ponds (tools/experiment/), 'v4' the v4 play test
   (tools/playtest/pick_v4_set.mjs, DIFFICULTY_V4.md), dealt in an order of its
   own for each player so no pond is always met first, 'ten' the 10×10 R4-H and
   R5 ponds (tools/build/install_ten.mjs), R4-H and R5 in turn. */
const SETS = { check: PLAYTEST, hardest: EXPERIMENT, v4: PLAYTEST_V4, ten: TEN };
const SHUFFLED = new Set(['v4']);

// keyed by the set's first pond, so a new playtest set starts from pond 1
const atKey = (set) => 'dominopath.playtest.at.' + (SETS[set][0]?.id ?? '');

/** Where the tester left off in a set, so the button resumes there. */
export function playtestAt(set) {
  try { return Number(localStorage.getItem(atKey(set))) || 0; } catch { return 0; }
}
export function setPlaytestAt(set, i) {
  try { localStorage.setItem(atKey(set), String(i)); } catch { /* private mode */ }
}

export const playtestCount = (set) => SETS[set].length;

/** The order a shuffled set is dealt in for this player: drawn once, then kept. */
function orderOf(set) {
  const n = SETS[set].length;
  const k = 'dominopath.playtest.order.' + (SETS[set][0]?.id ?? '');
  try {
    const got = JSON.parse(localStorage.getItem(k));
    if (Array.isArray(got) && got.length === n) return got;
  } catch { /* none yet, or private mode */ }
  const order = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  try { localStorage.setItem(k, JSON.stringify(order)); } catch { /* private mode: a fresh order each time */ }
  return order;
}

/** Pond i (0-based, wraps) of a set as a playable level, like ladder.js's materialize. */
export function playtestLevel(set, i) {
  const P = SETS[set];
  const at = ((i % P.length) + P.length) % P.length;
  const e = P[SHUFFLED.has(set) ? orderOf(set)[at] : at];
  const n = e.n ?? 7;
  const cell = (x) => [(x / n) | 0, x % n];
  const regions = [];
  [...e.g].forEach((ch, x) => { (regions[parseInt(ch, 36)] ||= []).push(cell(x)); });
  return {
    n,
    regions,
    anchors: e.a.map(cell),
    prePad: null,
    lilies: e.p.map(cell),
    solution: e.s.map(cell),
    start: cell(e.f),
    goal: cell(e.w),
    rank: e.r,
    rating: 0,
    v4: e.v4 ?? null,
    puzzleId: e.id,
    shapeMask: null,
    shape: null,
    arc: 0,
    kind: 'playtest',
    tier: null,
    tierClass: '',
    playtest: { k: e.k, ...e.t },
  };
}
