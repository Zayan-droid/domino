/* One flower, and the locked pads that used to carry buds.
   -----------------------------------------------------------------------------
   Each pond has exactly ONE flower: the lotus on the goal pad. It opens when the
   route reaches it, and reaching it by a legal route wins the pond — patches the
   route skips may stay empty (engine.js bloomState).

   The cells the pin proof (tools/lib/pins.mjs) once proved for spread-out buds (`level.lilies`)
   are still shown, as plain LOCKED PADS: clues on the board. Nothing has to be
   joined to them.

   Override with ?branch=off to fall back to the plain single-goal rules
   (developer mode only, devmode.js). */

import { key } from './engine.js';
import { DEV_MODE } from './devmode.js';

function bloomsOff() {
  if (!DEV_MODE || typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('branch') === 'off';
  } catch {
    return false;
  }
}

/** Does this pond bloom per lily? Every pond does, unless turned off by URL. */
export function hasBlooms(idx) {
  return !bloomsOff() && idx >= 0;
}

/**
 * The pond's one flower: `[{ kind: 'goal', tip }]`. Only the goal blooms — one
 * lotus per pond, the thing the frog is crossing to.
 */
export function liliesOf(level) {
  return [{ kind: 'goal', tip: key(level.goal[0], level.goal[1]) }];
}

/**
 * The cells the proof pinned — `level.lilies`, written by
 * tools/build_banks.mjs. Shown as locked pads (clues); the win does not need them.
 *
 * Older data has no `lilies` field: fall back to the goal alone.
 */
export function pinsOf(level) {
  return level.lilies ?? [[level.goal[0], level.goal[1]]];
}
