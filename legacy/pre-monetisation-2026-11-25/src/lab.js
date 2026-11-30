/* Domino Path — the LAB: a prototype of "no free guesses", behind ?lab=1.
   -----------------------------------------------------------------------------
   Not part of the game. It has its own ponds (labBank.js, built by
   tools/lab/build_lab.mjs), its own screen (LabGame.jsx) and its own save key;
   it never reads or writes the ladder, the wallet, the league or the stats.
   App.jsx reads the flag and loads all of this only when it is set.

   What it tries, on the same ponds, switchable:

     NEW RULES
       1  Every patch is on the route. A patch the route never crosses is
          blanked to dry ground, so "every patch holds one hop" is true and
          reaching the flower is the same thing as filling every patch.
       2  A retreat costs a heart. No legal pad is ever refused. Lifting pads is
          a retreat: one heart, however many come off before the next pad goes
          down. A pad lifted within a second of landing is a slip and is free.
     TODAY'S RULES
       The pond as it ships: idle patches back, lifting free.

   The warm-up section (5×5) never costs a heart under either rule set. */

import { LAB_BANK } from './labBank.js';

/** How long after landing a pad can still be lifted for free. */
export const GRACE_MS = 1000;
export const LAB_HEARTS = 3;

export const SECTIONS = [
  { id: 'warm', title: 'Warm-up · 5×5', note: 'Learn the rule. Nothing costs a heart here.' },
  { id: 'six', title: '6×6', note: 'Bank ranks 2 to 5, two of each, from the middle of each bank.' },
  { id: 'seven', title: '7×7', note: 'Bank ranks 2 to 5, two of each, from the middle of each bank.' },
  { id: 'eight', title: '8×8', note: 'Bank rank 5, from the middle of the bank.' },
  { id: 'super', title: 'Super Hard · 9×9', note: 'From the middle of the Super Hard bank.' },
  {
    id: 'hard',
    title: 'Hardest under the new rule',
    note: 'Picked, not mid-bank: the only four ponds in the banks that still grade rank 4 or 5 once idle patches are gone.',
  },
];

export const LAB_PONDS = LAB_BANK;

/** Does this pond charge hearts? The warm-up never does. */
export const isSafe = (entry) => entry.section === 'warm';

/**
 * A lab entry as a playable level under one rule set ('new' | 'today').
 * Under the new rules the idle patches are left out of `regions`, so their
 * cells belong to no patch: the board draws them as dry ground and nothing can
 * be placed there.
 */
export function labLevel(e, rules) {
  const n = e.n;
  const cell = (i) => [(i / n) | 0, i % n];
  const patches = [];
  [...e.g].forEach((ch, i) => { (patches[parseInt(ch, 36)] ||= []).push(i); });
  const blank = rules === 'new';
  const dry = new Set(blank ? e.dry : []);
  const locked = [...new Set([...e.a, ...(blank ? e.pl : e.p), e.f, e.w])];
  return {
    n,
    regions: patches.filter((cells) => !dry.has(cells[0])).map((cells) => cells.map(cell)),
    anchors: locked.map(cell),
    lilies: (blank ? e.pl : e.p).map(cell),
    solution: e.s.map(cell),
    start: cell(e.f),
    goal: cell(e.w),
    dry: [...dry].map(cell),
    puzzleId: e.id,
  };
}

/** 3 stars for a clean crossing, one fewer per heart it cost (or would have). */
export const labStars = (charged) => (charged <= 0 ? 3 : charged === 1 ? 2 : 1);

/* ------------------------------------------------------------------ the save
   { rules, results: { [pond id]: { new: {...}, today: {...} } } }
   per rule set: wins, restarts, fails, stars (best), time (best, s), last (the
   last crossing's numbers). */

const KEY = 'dominopath.lab.v1';

export function loadLab() {
  try {
    const got = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (got && typeof got === 'object') {
      return { rules: got.rules === 'today' ? 'today' : 'new', results: got.results || {} };
    }
  } catch { /* private mode, or a save from another shape */ }
  return { rules: 'new', results: {} };
}

function saveLab(store) {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode */ }
  return store;
}

export function saveRules(store, rules) {
  return saveLab({ ...store, rules });
}

/** Add to a pond's tally under one rule set. `what`: 'restart' | 'fail' | a win's numbers. */
export function noteLab(store, id, rules, what) {
  const pond = { ...(store.results[id] || {}) };
  const was = pond[rules] || { wins: 0, restarts: 0, fails: 0, stars: 0, time: null, last: null };
  let now = was;
  if (what === 'restart') now = { ...was, restarts: was.restarts + 1 };
  else if (what === 'fail') now = { ...was, fails: was.fails + 1 };
  else {
    now = {
      ...was,
      wins: was.wins + 1,
      stars: Math.max(was.stars, what.stars),
      time: was.time == null ? what.time : Math.min(was.time, what.time),
      last: what,
    };
  }
  pond[rules] = now;
  return saveLab({ ...store, results: { ...store.results, [id]: pond } });
}

export function clearLab(store) {
  return saveLab({ rules: store.rules, results: {} });
}
