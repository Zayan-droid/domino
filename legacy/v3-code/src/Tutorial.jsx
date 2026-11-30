import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Board from './Board.jsx';
import Rich from './Rich.jsx';
import { Hand, FrogHero } from './art.jsx';
import fx from './feedback.js';
import { STEPS } from './tutorialData.js';
import {
  MARK, FILL, key, makeBoard, analyze, placementBreaksRule,
} from './engine.js';
// The same recogniser the pond uses. The whole point of this screen is that the
// gesture learned here is the gesture that works on Pond 1.
import { createBoardInput } from './boardInput.js';

// How long a praise line sits before the next step takes over.
const PRAISE_MS = 1150;

/**
 * The coached first game.
 *
 * The player taps; the coach only narrates. Every step lights the cells that
 * are right and dims the rest, so a wrong move is not available and nothing
 * needs punishing — which is the whole difference between teaching someone and
 * testing them. The closing step of the middle board drops the dimming and
 * lets the player finish the route on their own.
 */
export default function Tutorial({ onDone }) {
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const step = STEPS[i];
  const level = step ? step.board : STEPS[0].board;

  const [board, setBoard] = useState(() => makeBoard(level));
  const [praise, setPraise] = useState(null);   // { text, n }
  const [nudge, setNudge] = useState(null);     // { text, n }
  const [ripple, setRipple] = useState(null);
  const nonce = useRef(0);
  const advancing = useRef(false);

  /* The board as of RIGHT NOW, not as of the last render. A flushed ✕ and the
     tap that flushed it land in the same tick, so reading React state for the
     second one would build it on a board that is already one move stale and
     silently drop the first. */
  const live = useRef(board);
  const commit = useCallback((next) => { live.current = next; setBoard(next); }, []);

  /* tap = pad, double tap = ✕, drag paints ✕ (boardInput.js). Callbacks go
     through a ref so the recogniser, made once, always reaches this render. */
  const gestureCb = useRef(null);
  const [input] = useState(() => createBoardInput({
    state: (r, c) => live.current[r][c],
    fixed: () => false,
    breaks: (r, c) => gestureCb.current.breaks(r, c),
    set: (r, c, ns, how) => gestureCb.current.set(r, c, ns, how),
    snapshot: () => null,
    restore: () => {},
  }));

  const report = useMemo(() => analyze(level, board), [level, board]);

  // A new board (not merely a new step on the same board) starts clean.
  useEffect(() => {
    commit(makeBoard(level));
    setRipple(null);
    setNudge(null);
    input.cancel();
  }, [level, commit]);

  useEffect(() => () => input.cancel(), []);

  // Escape leaves, the same as the ✕ — reaching the end and bailing out do the
  // same thing, so quitting early is never a trap and never a penalty.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const say = useCallback((set, text) => {
    nonce.current += 1;
    set({ text, n: nonce.current });
  }, []);

  /** Move on, after letting the praise land. */
  const advance = useCallback((text) => {
    if (advancing.current) return;
    advancing.current = true;
    if (text) say(setPraise, text);
    setTimeout(() => {
      advancing.current = false;
      setPraise(null);
      setNudge(null);
      setI((v) => {
        if (v + 1 >= STEPS.length) { setDone(true); return v; }
        return v + 1;
      });
    }, text ? PRAISE_MS : 380);
  }, [say]);

  /* Commit a state to a cell. Rule-breaking placements bounce — but here they
     bounce into an explanation, not a lost life. There is nothing to lose on
     this screen by design. */
  const applyState = useCallback((r, c, ns, how = 'tap') => {
    if (done || advancing.current) return;
    const s = STEPS[i];
    if (!s) return;

    // A single tap where an ✕ was asked for is a pad attempt — say which
    // gesture makes the ✕ rather than explaining a rule nobody was testing.
    const w0 = s.want;
    if (ns === FILL && w0 && w0.to === 'mark' && w0.r === r && w0.c === c) {
      say(setNudge, 'That’s a pad. Tap **twice**, quickly, to leave an ✕.');
      return;
    }
    if (ns === FILL && placementBreaksRule(level, live.current, r, c)) {
      fx.error();
      say(setNudge, 'That one would sink — try the pad the coach is pointing at.');
      return;
    }

    const next = live.current.map((row) => row.slice());
    next[r][c] = ns;
    if (ns === FILL) {
      nonce.current += 1;
      setRipple({ k: key(r, c), nonce: nonce.current });
      fx.placePad(1);
    } else if (ns === MARK) {
      if (how === 'paint' || how === 'paint-mid') fx.paint(how === 'paint'); else fx.mark();
    } else {
      fx.clearCell();
    }
    commit(next);
    setNudge(null);

    // Did that land the step?
    if (s.free) {
      const rep = analyze(level, next);
      if (rep.solved) { fx.win?.(); advance(s.praise); }
      else if (ns === FILL) {
        say(setNudge, 'Legal — but the frog still can’t reach the flower. Try another pad.');
      }
      return;
    }

    const w = s.want;
    if (!w) return;
    const onTarget = w.r === r && w.c === c;
    const hit = onTarget &&
      ((w.to === 'pad' && ns === FILL) || (w.to === 'mark' && ns === MARK));
    if (hit) { advance(s.praise); return; }

    /* The one mistake this screen can still produce: a double tap where a pad
       was wanted, which leaves an ✕. Say so plainly. */
    if (onTarget && w.to === 'pad' && ns === MARK) {
      say(setNudge, 'That’s an ✕. **One** tap drops a pad.');
    }
  }, [done, i, level, say, advance, commit]);

  gestureCb.current = {
    breaks: (r, c) => !!placementBreaksRule(level, live.current, r, c),
    set: (r, c, ns, how) => { if (!done && !advancing.current) applyState(r, c, ns, how); },
  };

  // The pointing hand, parked on the cell the step wants. It rests rather than
  // taps: the tap is the player's to make.
  const n = level.n;
  const target = step && !step.free && step.want ? step.want : null;
  /* The size goes on the WRAPPER, not the art. `.handcursor` aims its fingertip
     with translate(-32%, -7%), and a percentage translate resolves against the
     element's own width — so while the wrapper was left to shrink-to-fit (which
     makes it as wide as the board space remaining to its right) the offset was
     computed from a box several times the size of the hand, and any target in
     the first column threw the hand clean off the edge. */
  const overlay = target ? (
    <div
      className="handcursor handcursor--rest"
      style={{
        left: `${((target.c + 0.5) / n) * 100}%`,
        top: `${((target.r + 0.5) / n) * 100}%`,
        width: `${110 / n}%`,
      }}
      aria-hidden="true"
    >
      <Hand className="handcursor__art" />
    </div>
  ) : null;

  if (done) {
    return (
      <div className="shell tut tut--won">
        <div className="tut__confetti" aria-hidden="true">
          {Array.from({ length: 14 }).map((_, k) => <i key={k} style={{ '--k': k }} />)}
        </div>
        <FrogHero className="tut__hero" />
        <div className="tut__card tut__card--won">
          <h2>You’ve got it.</h2>
          <p>One hop per patch, one unbroken route, never a 2×2. The pond is yours.</p>
        </div>
        <button className="btn btn--primary tut__go" onClick={onDone}>Play Pond 1 →</button>
      </div>
    );
  }

  const line = praise ?? (nudge ? { text: nudge.text, n: nudge.n } : null);

  return (
    <div className="shell tut tut--play">
      <div className="tut__progress" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
        {STEPS.map((_, k) => (
          <span
            key={k}
            className={['tut__tick', k < i && 'tut__tick--on', k === i && 'tut__tick--now']
              .filter(Boolean).join(' ')}
          />
        ))}
      </div>

      {/* The way out that is not "finish the lesson". */}
      <button className="tut__close" onClick={onDone} aria-label="Skip the walkthrough" title="Skip">
        <span aria-hidden="true">✕</span>
      </button>

      {/* One idea, above the board — where Meowdoku puts it, and for the same
          reason: the eye goes board-ward next, not back to a paragraph. */}
      <div
        className={`tutsay${praise ? ' tutsay--praise' : ''}${nudge && !praise ? ' tutsay--nudge' : ''}`}
        role="status"
        key={line ? `l${line.n}` : `s${i}`}
      >
        <Rich text={line ? line.text : step.say} />
      </div>

      <Board
        level={level}
        board={board}
        report={report}
        input={input}
        interactive
        tappable={step.live}
        spotlight={target ? [[target.r, target.c]] : []}
        ripple={ripple}
        overlay={overlay}
      />

      {/* …and the gesture, below it. Rule and action never share a bubble. */}
      <div className="tutact" key={`a${i}`}>
        <Rich text={step.act} />
      </div>
    </div>
  );
}
