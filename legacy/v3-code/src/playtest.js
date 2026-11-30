/* Playtest ponds for testers (src/playtestBank.js, from tools/depth/): a set of
   ponds picked for a check, played with today's rules. Game.jsx plays
   them with `playtest` set. They sit outside the ladder: no progress, no DDA,
   no league, no coins, and they never change what the ladder deals. A power-up
   used on one still comes out of the tray, as on any pond. */

import { PLAYTEST } from './playtestBank.js';
import { EXPERIMENT } from './experimentBank.js';

/* The sets a tester can open: 'check' is the playtest set, 'hardest' the
   experiment ponds (tools/experiment/). */
const SETS = { check: PLAYTEST, hardest: EXPERIMENT };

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

/** Pond i (0-based, wraps) of a set as a playable level, like ladder.js's materialize. */
export function playtestLevel(set, i) {
  const P = SETS[set];
  const e = P[((i % P.length) + P.length) % P.length];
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
