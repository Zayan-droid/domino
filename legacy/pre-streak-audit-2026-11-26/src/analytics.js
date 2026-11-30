/* Domino Path — player analytics (MONETISATION_PLAN.md, decision 6).
   -----------------------------------------------------------------------------
   One call, track(name, params), at every moment the money side needs to be
   measured: ads offered and watched, interstitials shown or skipped (and why),
   the paywall, purchases, landmark chests, streak repairs, ponds started and
   ended.

   There is no backend yet. The Firebase project (Analytics, then Remote Config
   for tuning monetisation.js) arrives with the accounts; wiring it is this
   file only — send(), below. Until then events go nowhere for players, and to
   the console and the recent list on the tester sheet in developer mode.

   Never put personal data in params: pond numbers, placements, reasons and
   counts only. */

import { DEV_MODE } from './devmode.js';

const recent = [];
const RECENT_MAX = 60;

/* The backend. Firebase Analytics replaces this body; nothing else changes. */
function send(/* name, params */) {}

export function track(name, params = {}) {
  try { send(name, params); } catch { /* analytics must never break play */ }
  if (DEV_MODE) {
    recent.push({ at: Date.now(), name, params });
    if (recent.length > RECENT_MAX) recent.shift();
    try { console.debug('[track]', name, params); } catch { /* no console */ }
  }
}

/** The last few events, newest last (developer mode only). */
export function recentEvents() { return recent.slice(); }
