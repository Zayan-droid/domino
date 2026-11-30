/* Player progress — shared by the roadmap and the game so both read/write the
   same store. Kept tiny and dependency-free. */

const STORE = 'dominopath.progress.v1';

export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return { done: [], last: 0 };
    const p = JSON.parse(raw);
    return {
      done: Array.isArray(p.done) ? p.done : [],
      last: p.last | 0,
    };
  } catch {
    return { done: [], last: 0 };
  }
}

export function saveProgress(p) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

/** Mark a level solved and remember it as the most recent. Returns the new state. */
export function markSolved(idx, prev = loadProgress()) {
  const done = prev.done.includes(idx) ? prev.done : [...prev.done, idx];
  const next = { done, last: idx };
  saveProgress(next);
  return next;
}

/** The furthest-reached level: the first one not yet solved (or the last). */
export function frontier(total, prev = loadProgress()) {
  const done = new Set(prev.done);
  for (let i = 0; i < total; i++) if (!done.has(i)) return i;
  return total - 1;
}

/* ---------------------------------------------------------- the return trip
 * Set by the pond as it records a win, read ONCE by the map on the way back so
 * it can bloom the pad that was just cleared and hop the frog onto the next
 * one. Deliberately not persisted: reopening the app should not replay a
 * celebration for something you finished yesterday.
 */
let justSolved = null;

export function noteJustSolved(i) { justSolved = i; }

/* Reading is PURE and clearing is explicit, deliberately. A read-and-clear
 * getter looks tidier, but the map reads this from a useState initialiser and
 * StrictMode runs those twice — the first call would swallow the signal and the
 * second would return null, so the celebration only ever played in production.
 * App clears it on the way out of the map instead. */
export function readJustSolved() { return justSolved; }

export function clearJustSolved() { justSolved = null; }
