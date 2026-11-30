/* Domino Path — the board's gesture recogniser.
   -----------------------------------------------------------------------------
   Meowdoku's input model (game/input/board_gesture_recognizer.gd and the
   normal_* operations), turned the right way round for this game. There, the
   frequent action is the ✕ and the rare, costly one is the cat, so a tap leaves
   an ✕ and the cat needs a double tap. Here the pad IS the game — it is what
   every deduction ends in — so it gets the single tap and the ✕ moves to the
   double tap and the drag:

     tap on water          -> a pad, at once
     tap on a ✕ or a pad   -> clears it
     double tap            -> a ✕, whatever the first tap did (it is taken back)
     drag                  -> paints: starting on water it lays ✕ on every cell
                              crossed, starting on a ✕ it wipes them; pads are
                              never touched, and a drag that starts on a pad
                              takes its paint from the first cell that isn't one
     right-click / long-press / shift-click -> ✕ (or clears one)

   Kept from Meowdoku as they are: the 0.35 s window (DEFAULT_DOUBLE_TAP_SEC),
   measured press to press; the second tap acting the instant it lands rather
   than on release; "the first cell decides what the stroke paints"; paint that
   skips cells already in its state; and filling in the cells a fast finger
   jumps over.

   One thing Meowdoku never needs: its first tap is a harmless ✕, ours can be a
   pad that breaks a rule and costs a heart. So a pad that would break a rule is
   HELD for the rest of the window and judged only if no second tap arrives —
   someone double-tapping for a ✕ is never charged for the pad they never meant.
   A pad that is legal goes down at once, and a second tap takes it back.

   Testers can swap the two (swappedControls, playlog.js) back to Meowdoku's
   own way round: tap -> ✕, double tap -> a pad (the first tap's ✕ taken back),
   right-click / long-press / shift-click -> a pad. The drag still paints ✕.
   Nothing is held then: the tap is a harmless ✕ and the pad is meant.

   No React and no DOM, like engine.js: the game and the tutorial each drive one
   through callbacks, so both teach and play exactly the same gesture. */

import { EMPTY, MARK, FILL } from './engine.js';

/** Meowdoku's double-tap window, press to press. */
export const DOUBLE_TAP_MS = 350;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * @param {object} cb
 *   state(r, c)          -> EMPTY | MARK | FILL, as of right now
 *   fixed(r, c)          -> true for cells no gesture may change (locked pads)
 *   skip(r, c)           -> true for cells a drag passes over untouched: the
 *                           fixed ones, plus a rejected pad's red ✕ (Meowdoku's
 *                           paint skips its error cells the same way). Optional;
 *                           defaults to fixed.
 *   breaks(r, c)         -> true if a pad here would break a rule
 *   set(r, c, ns, how)   -> commit a state. how: 'tap' | 'double' | 'paint' |
 *                           'alt' | 'judge' (a held pad, judged at last)
 *   snapshot()           -> opaque state to undo a pad with (score, streak…)
 *   restore(snap)        -> put that state back
 *   swapped()            -> true for the testers' swapped controls. Optional.
 */
export function createBoardInput(cb) {
  const skip = cb.skip ?? cb.fixed;
  const swapped = () => !!cb.swapped?.();
  let win = null;      // the open double-tap window: { r, c, t, kind, snap, timer }
  let stroke = null;   // { target, pending } while a drag paints

  function closeWindow() {
    if (win) clearTimeout(win.timer);
    win = null;
  }

  /** A held pad is judged now — the window lapsed, or play moved elsewhere. */
  function flush() {
    const w = win;
    closeWindow();
    if (w && w.kind === 'held') cb.set(w.r, w.c, FILL, 'judge');
  }

  function open(r, c, t, kind, snap = null) {
    closeWindow();
    const w = { r, c, t, kind, snap, timer: 0 };
    w.timer = setTimeout(() => {
      if (win !== w) return;
      win = null;
      if (w.kind === 'held') cb.set(w.r, w.c, FILL, 'judge');
    }, Math.max(0, DOUBLE_TAP_MS - (now() - t)));
    win = w;
  }

  return {
    /** Finger down. True when it was a second tap (consumed: no tap, no drag). */
    press(r, c) {
      const t = now();
      if (win && win.r === r && win.c === c && t - win.t <= DOUBLE_TAP_MS) {
        const w = win;
        closeWindow();
        // the first tap's pad (or, swapped, its ✕) never happened
        if (w.kind === 'pad' || w.kind === 'mark') cb.restore(w.snap);
        if (!cb.fixed(r, c)) cb.set(r, c, swapped() ? FILL : MARK, 'double');
        return true;
      }
      if (win && (win.r !== r || win.c !== c)) flush();
      return false;
    },

    /** Finger up on the cell it went down on, without dragging. `t` = press time. */
    tap(r, c, t = now()) {
      if (cb.fixed(r, c)) return;
      const cur = cb.state(r, c);
      if (cur === EMPTY && swapped()) {
        const snap = cb.snapshot();
        cb.set(r, c, MARK, 'tap');
        open(r, c, t, 'mark', snap);
        return;
      }
      if (cur === EMPTY) {
        if (cb.breaks(r, c)) { open(r, c, t, 'held'); return; }
        const snap = cb.snapshot();
        cb.set(r, c, FILL, 'tap');
        open(r, c, t, 'pad', snap);
        return;
      }
      cb.set(r, c, EMPTY, 'tap');
      open(r, c, t, 'clear');
    },

    /** The secondary action: a ✕ (swapped: a pad), or clearing one. */
    alt(r, c) {
      flush();
      if (cb.fixed(r, c)) return;
      const other = swapped() ? FILL : MARK;
      cb.set(r, c, cb.state(r, c) === other ? EMPTY : other, 'alt');
    },

    /** A drag has left the cell it started on. */
    strokeStart(r, c) {
      flush();
      const s = cb.state(r, c);
      // a pad, or a cell paint skips (a red ✕), says nothing about what the
      // stroke should paint — the first ordinary cell decides
      stroke = s === FILL || skip(r, c)
        ? { target: null, pending: true }
        : { target: s === EMPTY ? MARK : EMPTY, pending: false };
      this.strokeCell(r, c, false);
    },

    /** One cell under the stroke. `current` = under the finger (not filled in). */
    strokeCell(r, c, current = true) {
      if (!stroke || skip(r, c)) return;
      const s = cb.state(r, c);
      if (s === FILL) return;                  // paint never touches a pad
      if (stroke.pending) {
        stroke.target = s === EMPTY ? MARK : EMPTY;
        stroke.pending = false;
      }
      if (s === stroke.target) return;
      cb.set(r, c, stroke.target, current ? 'paint' : 'paint-mid');
    },

    strokeEnd() { stroke = null; },

    /** Drop everything in flight without judging it (pond change, reset, leaving). */
    cancel() { closeWindow(); stroke = null; },

    /** Judge anything held right now (before the board is read for a power-up…). */
    flush,
  };
}
