import { useState, useMemo, useEffect, useRef } from 'react';
import { Hand } from './art.jsx';
import { EMPTY, FILL, key, makeBoard, analyze } from './engine.js';

// demo timing (ms)
const MOVE = 520;     // hand glides to the next cell
const TAP_DOWN = 170; // hand press
const TAP_GAP = 200;  // the finger lifting off before it moves on
const LOOP_PAUSE = 1200;

/**
 * Plays a rule demo on a loop: a guiding hand lays pads on a small board until
 * the rule shows itself, then it starts over. Shared by the 3-slide tutorial and
 * the rule popups on the play screen, so both demonstrate a rule identically.
 *
 * Returns the live board plus everything <Board> needs to draw it. The loop is a
 * self-contained cancelable sequence keyed to `slide`, so switching slides (or
 * unmounting — closing a popup) tears down every pending timer.
 */
export default function useRuleDemo(slide) {
  const [board, setBoard] = useState(() => makeBoard(slide.board));
  const [hand, setHand] = useState(null);   // { r, c } or null
  const [tapping, setTapping] = useState(false);
  const [ripple, setRipple] = useState(null);
  const nonce = useRef(0);

  const report = useMemo(() => analyze(slide.board, board), [slide.board, board]);

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    const wait = (ms) => new Promise((res) => { timers.push(setTimeout(res, ms)); });

    const apply = (r, c) => setBoard((b) => {
      const cp = b.map((row) => row.slice());
      // the pond's own tap: water takes a pad, a pad lifts off
      const ns = cp[r][c] === EMPTY ? FILL : EMPTY;
      cp[r][c] = ns;
      if (ns === FILL) {
        nonce.current += 1;
        setRipple({ k: key(r, c), nonce: nonce.current });
      }
      return cp;
    });

    async function place(r, c, taps) {
      setHand({ r, c });
      await wait(MOVE);
      for (let t = 0; t < taps && !cancelled; t++) {
        setTapping(true);
        await wait(TAP_DOWN);
        if (cancelled) return;
        apply(r, c);
        setTapping(false);
        await wait(TAP_GAP);
      }
    }

    async function run() {
      while (!cancelled) {
        setBoard(makeBoard(slide.board));
        setHand(null);
        setRipple(null);
        await wait(420);
        for (const mv of slide.script) {
          if (cancelled) return;
          if (mv.hold) { await wait(mv.hold); continue; }
          await place(mv.r, mv.c, mv.taps ?? 1);
        }
        await wait(LOOP_PAUSE);
      }
    }

    run();
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [slide]);

  const n = slide.board.n;
  const overlay = hand ? (
    <div
      className={`handcursor ${tapping ? 'handcursor--tap' : ''}`}
      style={{
        left: `${((hand.c + 0.5) / n) * 100}%`,
        top: `${((hand.r + 0.5) / n) * 100}%`,
        // on the wrapper, so the fingertip-aiming translate(-32%) has the hand's
        // own width to resolve against — see the note in Tutorial.jsx
        width: `${110 / n}%`,
      }}
      aria-hidden="true"
    >
      <Hand className="handcursor__art" />
    </div>
  ) : null;

  return { board, report, ripple, overlay };
}
