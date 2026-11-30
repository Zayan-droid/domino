import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Board from './Board.jsx';
import Rich from './Rich.jsx';
import CoachBubble from './CoachBubble.jsx';
import RuleFx, { Walker, breakFx, cellFx, BREAK_RULE, GLYPH } from './RuleFx.jsx';
import { Hand, handSpot, FrogHero, UiIcon, faceArt } from './art.jsx';
import fx from './feedback.js';
import { STEPS, LESSON_COUNT } from './tutorialLessons.js';
import { nextStep } from './guide.js';
import { EMPTY, MARK, FILL, key, makeBoard, analyze, placementBreaksRule } from './engine.js';
// The same recogniser the pond uses. The whole point of this screen is that the
// gesture learned here is the gesture that works on Pond 1.
import { createBoardInput } from './boardInput.js';
import './guide.css';
import './tutorial-story.css';
import berryArt from './assets/board-mosskip/berry.webp';

/* Beats, in ms. A mistake is played slowly enough to watch: the pad lands and
   the rule's picture shakes it (BAD_HOLD), it sinks (SINK), and only then does
   the coach say the rule. The free pond plays the same, quicker. */
const PRAISE_MS = 1300;
const SHOW_MS = 1700;      // a praise that also has a picture (the hop link)
const BAD_HOLD = 1500;
const SINK = 700;
const FREE_HOLD = 1100;
const HOP_MS = 480;        // crouch, flight, landing and a short planted beat
const FREE_IDLE = 6000;    // the last pond: a pause this long brings the hand

/** The pads joined to the frog, in the order it would hop them. */
function chainFrom(level, board) {
  if (!level.start) return [];
  const n = level.n;
  const filled = (r, c) => r >= 0 && c >= 0 && r < n && c < n && board[r][c] === FILL;
  const out = [level.start];
  const seen = new Set([key(...level.start)]);
  for (;;) {
    const [r, c] = out[out.length - 1];
    const next = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
      .find(([a, b]) => filled(a, b) && !seen.has(key(a, b)));
    if (!next) return out;
    seen.add(key(...next));
    out.push(next);
  }
}

/** A finished little pond, for the lesson cards and the last screen. */
function MiniPond({ level, pads = [], fxs = [], verdict = null, label = null }) {
  const board = useMemo(() => {
    const b = makeBoard(level);
    for (const [r, c] of pads) b[r][c] = FILL;
    return b;
  }, [level, pads]);
  const report = useMemo(() => analyze(level, board), [level, board]);
  return (
    <figure className={`minipond${verdict ? ` minipond--${verdict}` : ''}`}>
      <Board sculpted frogSpecies="classic" goalArt={berryArt} goalLabel="Berry snack" level={level} board={board} report={report} interactive={false} overlay={<RuleFx fx={fxs} n={level.n} />} />
      {verdict && <span className="minipond__stamp" aria-hidden="true"><svg viewBox="0 0 24 24">{GLYPH[verdict]}</svg></span>}
      {label && <figcaption className="minipond__label">{label}</figcaption>}
    </figure>
  );
}

/**
 * The tutorial: four lessons (tutorialLessons.js), each a picture card, a few
 * guided taps, and one mistake the player makes on purpose and watches fail.
 * The coach is the frog, talking in a bubble above the pond; the hand points at
 * the one tile in play.
 */
export default function Tutorial({ onDone, returnLabel = 'Play Pond 1' }) {
  const [i, setI] = useState(() => STEPS.findIndex((step) => step.kind === 'tap'));
  const [done, setDone] = useState(false);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [done]);
  const step = STEPS[Math.min(i, STEPS.length - 1)];
  const level = step.board;
  const n = level.n;

  const [board, setBoard] = useState(() => makeBoard(level));
  const live = useRef(board);
  const commit = useCallback((next) => { live.current = next; setBoard(next); }, []);

  /* What the screen is doing right now:
       play     waiting for the player's tap (or button)
       busy     something is playing out; taps are ignored
       explain  a mistake has played; the rule waits for "Got it" */
  const [phase, setPhase] = useState('play');
  const [line, setLine] = useState(null);       // { text, tone, mood, n } over step.say
  const [effects, setEffects] = useState([]);   // RuleFx pictures
  const [tiles, setTiles] = useState(null);     // Board cellClass
  const [walker, setWalker] = useState(null);
  const [ripple, setRipple] = useState(null);
  const [hint, setHint] = useState(null);       // the last pond's guide, after a pause
  const [party, setParty] = useState(0);        // confetti bursts
  const nonce = useRef(0);
  const timers = useRef([]);
  const later = useCallback((ms, f) => { timers.current.push(setTimeout(f, ms)); }, []);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => clearTimers(), []);

  const say = useCallback((text, tone = 'say', mood) => {
    nonce.current += 1;
    setLine({ text, tone, mood, n: nonce.current });
  }, []);

  /* tap = pad, double tap = ✕, drag paints ✕ (boardInput.js). Callbacks go
     through a ref so the recogniser, made once, always reaches this render. */
  const gestureCb = useRef(null);
  const [input] = useState(() => createBoardInput({
    state: (r, c) => live.current[r][c],
    fixed: (r, c) => gestureCb.current.fixed(r, c),
    breaks: (r, c) => gestureCb.current.breaks(r, c),
    set: (r, c, ns, how) => gestureCb.current.set(r, c, ns, how),
    snapshot: () => null,
    restore: () => {},
  }));
  useEffect(() => () => input.cancel(), [input]);

  const report = useMemo(() => analyze(level, board), [level, board]);

  // A new board (not merely a new step on the same board) starts clean.
  useEffect(() => {
    commit(makeBoard(level));
    setRipple(null);
    input.cancel();
  }, [level, commit, input]);

  // Every step starts with a clean slate of pictures and lines.
  useEffect(() => {
    clearTimers();
    setPhase('play');
    setLine(null);
    setEffects([]);
    setTiles(null);
    setWalker(null);
    setHint(null);
  }, [i]);

  // Escape leaves, the same as the ✕ — quitting early is never a trap.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const next = useCallback(() => {
    clearTimers();
    setI((v) => {
      if (v + 1 >= STEPS.length) { setDone(true); return v; }
      return v + 1;
    });
  }, []);

  const place = useCallback((r, c, ns) => {
    const b = live.current.map((row) => row.slice());
    b[r][c] = ns;
    commit(b);
    if (ns === FILL) {
      nonce.current += 1;
      setRipple({ k: key(r, c), nonce: nonce.current });
      fx.placePad(1);
    } else if (ns === MARK) fx.mark();
    else fx.clearCell();
    return b;
  }, [commit]);

  /* The mistake, played out: the pad lands, the rule's picture shakes it, it
     sinks with a splash and is gone — then the rule, in words. `quick` is the
     last pond's version: shorter, and no "Got it" (the player is mid-solve). */
  const playMistake = useCallback((r, c, why, { quick = false, explain = null } = {}) => {
    const before = live.current;
    const pic = breakFx(level, before, r, c, why, nonce.current + 1);
    place(r, c, FILL);
    setPhase('busy');
    setHint(null);
    later(120, () => fx.error());
    const shapes = pic.fx.map(({ splash, ...f }) => f);
    setEffects(shapes);
    setTiles(cellFx(pic.bad, 'cell--bad'));
    say(quick ? BREAK_RULE[why] : 'Uh-oh…', 'bad');
    const hold = quick ? FREE_HOLD : BAD_HOLD;
    later(hold, () => {
      setTiles(cellFx([[r, c]], 'cell--sink', cellFx(pic.bad.filter(([a, b]) => a !== r || b !== c), 'cell--bad')));
      setEffects(pic.fx);
      fx.splash();
    });
    later(hold + SINK, () => {
      const b = live.current.map((row) => row.slice());
      b[r][c] = EMPTY;
      commit(b);
      setTiles(null);
      if (quick) {
        setEffects(shapes.map((f) => ({ ...f, text: null })));
        later(900, () => { setEffects([]); setPhase('play'); });
      } else {
        setEffects(shapes);
        say(explain, 'bad');
        setPhase('explain');
      }
    });
  }, [level, place, later, say, commit]);

  /* The frog walks the pads it can reach. At the end of them it either sits on
     the flower or drops into the gap after the last one. */
  const walk = useCallback((gap, onEnd) => {
    const path = chainFrom(level, live.current);
    const reached = path.some(([r, c]) => level.goal && r === level.goal[0] && c === level.goal[1]);
    setPhase('busy');
    setHint(null);
    fx.uiTap();
    path.forEach((at, k) => later(k * HOP_MS, () => {
      setWalker({ at, from: path[Math.max(0, k - 1)], duration: HOP_MS, step: k, state: k ? 'hop' : 'idle' });
      if (k) later(HOP_MS * 0.16, () => fx.hop());
    }));
    const end = path.length * HOP_MS;
    if (reached) {
      later(end, () => {
        setWalker({ at: path[path.length - 1], step: path.length, state: 'win' });
        fx.win?.();
        setParty((p) => p + 1);
        onEnd(true);
      });
    } else {
      const fall = gap ?? path[path.length - 1];
      later(end, () => {
        setWalker({ at: fall, from: path[path.length - 1], duration: HOP_MS, step: path.length, state: 'fall' });
        later(HOP_MS * 0.16, () => fx.hop());
        later(HOP_MS * 0.72, () => {
          fx.splash();
          setEffects([{ kind: 'gap', cells: [fall], text: 'Gap! The frog can’t jump it.' }]);
          onEnd(false);
        });
        // …and climbs back out onto its own tile, ready to try again
        later(1000, () => setWalker(null));
      });
    }
  }, [level, later]);

  /* Commit a tap. Rule-breaking placements are either the lesson (an oops step)
     or, on the last pond, a mistake that plays its picture and bounces. */
  const applyState = useCallback((r, c, ns) => {
    if (done || phase !== 'play') return;
    const s = step;

    if (s.kind === 'free') {
      const why = ns === FILL ? placementBreaksRule(level, live.current, r, c) : null;
      if (why) { playMistake(r, c, why, { quick: true }); return; }
      const b = place(r, c, ns);
      setHint(null);
      setLine(null);
      const chain = chainFrom(level, b);
      const there = chain.some(([a, d]) => a === level.goal[0] && d === level.goal[1]);
      if (there && analyze(level, b).errors.size === 0) {
        setPhase('busy');
        say('You did it!', 'good', 'cheer');
        later(350, () => walk(null, () => later(1500, next)));
      }
      return;
    }

    const w = s.want;
    if (!w || w.r !== r || w.c !== c) return;

    if (s.kind === 'oops') {
      if (ns !== FILL) return;
      const why = placementBreaksRule(level, live.current, r, c);
      if (why) playMistake(r, c, why, { explain: s.explain });
      return;
    }

    // a single tap where an ✕ was asked for — say which gesture makes the ✕
    if (w.to === 'mark' && ns === FILL) {
      say('That’s a pad. Tap **twice**, quickly, for an ✕.', 'hint');
      return;
    }
    // a double tap where a pad was asked for leaves an ✕
    if (w.to === 'pad' && ns === MARK) {
      place(r, c, MARK);
      say('That’s an ✕. **One** tap lays a pad. Tap it to clear, then once more.', 'hint');
      return;
    }
    const hit = (w.to === 'pad' && ns === FILL) || (w.to === 'mark' && ns === MARK);
    if (!hit) { place(r, c, ns); return; }

    place(r, c, ns);
    setPhase('busy');
    const pics = (s.show ?? []).filter((f) => f.kind !== 'trail');
    if (pics.length) {
      setEffects(pics);
      setTiles(cellFx(pics.flatMap((f) => (f.kind === 'link' ? f.cells : [])), 'cell--good'));
      later(150, () => fx.regionComplete(0, 1));
    }
    if (s.praise) say(s.praise, 'good');
    later(s.praise || pics.length ? (pics.length ? SHOW_MS : PRAISE_MS) : 380, next);
  }, [done, phase, step, level, place, playMistake, say, later, walk, next]);

  gestureCb.current = {
    fixed: (r, c) => level.anchors.some(([a, b]) => a === r && b === c),
    breaks: (r, c) => !!placementBreaksRule(level, live.current, r, c),
    set: (r, c, ns) => applyState(r, c, ns),
  };

  // The last pond: a pause brings the guide's hand, with its reason.
  useEffect(() => {
    if (step.kind !== 'free' || phase !== 'play' || done) return undefined;
    const t = setTimeout(() => {
      const h = nextStep(level, live.current);
      if (!h) return;
      setHint(h);
      say(h.say, 'hint');
    }, FREE_IDLE);
    return () => clearTimeout(t);
  }, [board, step, phase, level, done, say]);

  function pressWalk() {
    if (phase !== 'play') return;
    walk(step.gap, (won) => {
      if (won) {
        say(step.praise ?? 'Across!', 'good', 'cheer');
        later(1900, next);
      } else {
        say(step.explain, 'bad');
        setPhase('explain');
      }
    });
  }

  function gotIt() {
    fx.uiTap();
    next();
  }

  /* -------------------------------------------------------------- drawing */

  // The route so far, drawn on any pond with a frog: a glowing line through the
  // pads the frog can reach — the "one unbroken route" made visible.
  const chain = useMemo(() => chainFrom(level, board), [level, board]);
  const reached = level.goal && chain.some(([r, c]) => r === level.goal[0] && c === level.goal[1]);
  const trail = level.start && chain.length > 1 && !walker
    ? [{ kind: 'trail', cells: chain, done: reached }]
    : [];

  const target = step.kind === 'free'
    ? (hint ? { r: hint.cell[0], c: hint.cell[1], to: hint.kind === 'pad' ? 'pad' : 'tap' } : null)
    : (phase === 'play' && step.kind !== 'oops' && step.want ? step.want : null);
  const handCls = target?.to === 'mark' ? 'handcursor--double' : 'handcursor--tapping';
  const overlay = (
    <>
      <RuleFx fx={[...trail, ...effects]} n={n} />
      <Walker walker={walker} n={n} />
      {target && (
        <div className="handspot" key={`${target.r}-${target.c}-${i}`} style={handSpot(target.r, target.c, n)} aria-hidden="true">
          <div className={`handcursor ${handCls}`}>
            <Hand className="handcursor__art" />
          </div>
        </div>
      )}
    </>
  );

  // the frog's own tile is empty while it is out walking
  const tileCls = useMemo(() => {
    if (!walker || !level.start) return tiles;
    return cellFx([level.start], 'cell--frogaway', new Map(tiles ?? []));
  }, [walker, tiles, level.start]);

  const lesson = STEPS.slice(0, i + 1).filter((s) => s.kind === 'card').length;

  if (done) {
    const recap = STEPS.filter((s) => s.kind === 'card' && s.good);
    return (
      <div className="shell tut tut2 tut-story tut2--won">
        <div className="tut__confetti" aria-hidden="true">
          {Array.from({ length: 18 }).map((_, k) => <i key={k} style={{ '--k': k }} />)}
        </div>
        <div className="tut-story__snack"><FrogHero species="classic" pose="cheer" /><img src={berryArt} alt="Mosskip’s berry snack" /></div>
        <h2 ref={heading} tabIndex={-1} className="tut2__wonTitle">Snack time!</h2>
        <p className="tut-story__ending">Mosskip found his snack! Keep making touching pairs, one connected path, and no 2×2 squares.</p>
        <div className="tut2__recap">
          {recap.slice(0, 3).map((s) => (
            <MiniPond key={s.lesson} level={s.board} pads={s.good.pads} fxs={s.good.fx} verdict="good" label={s.title} />
          ))}
        </div>
        <button className="btn btn--primary tut__go" onClick={onDone}>{returnLabel} →</button>
      </div>
    );
  }

  const shown = line ?? { text: step.say ?? '', tone: 'say', n: `s${i}` };
  const interactive = step.kind !== 'card' && step.kind !== 'oops' && phase === 'play' && step.kind !== 'walk';

  return (
    <div className="shell tut tut2 tut-story">
      <div className="tut2__top">
        <div className="tut2__pips" aria-label={`Lesson ${lesson} of ${LESSON_COUNT}`}>
          {Array.from({ length: LESSON_COUNT }).map((_, k) => (
            <span
              key={k}
              className={['tut2__pip', k + 1 < lesson && 'tut2__pip--done', k + 1 === lesson && 'tut2__pip--now'].filter(Boolean).join(' ')}
            >
              {k + 1 < lesson ? '✓' : k + 1 === LESSON_COUNT ? '★' : k + 1}
            </span>
          ))}
        </div>
        {/* The way out that is not "finish the lesson". */}
        <button className="tut__close" onClick={onDone} aria-label="Skip the tutorial" title="Skip">
          <UiIcon name="icons/close" />
        </button>
      </div>

      <div className="tut-story__chapter"><span>Chapter {lesson} / {LESSON_COUNT}</span><strong>{['Make a hop', 'Find the berry', 'Leave room to float', 'Your own adventure'][lesson - 1]}</strong><progress aria-label="Tutorial progress" value={i} max={STEPS.length - 1} /></div>

      {step.kind !== 'card' && (
        <CoachBubble species="classic" text={shown.text} tone={shown.tone} mood={shown.mood} nonce={shown.n}>
          {phase === 'play' && ['tap', 'free'].includes(step.kind) && step.act && (
            <span className="tut-story__gesture"><Rich text={step.act} /></span>
          )}
        </CoachBubble>
      )}

      <div className="tut2__pond">
        <Board
          sculpted
          frogSpecies="classic"
          goalArt={berryArt} goalLabel="Berry snack"
          level={level}
          board={board}
          report={report}
          input={input}
          interactive={interactive}
          tappable={step.kind === 'free' ? null : step.want ? [[step.want.r, step.want.c]] : []}
          spotlight={target ? [[target.r, target.c]] : []}
          focus={hint && step.kind === 'free' ? hint.focus : []}
          ghost={hint && step.kind === 'free' ? hint.ghost : []}
          cellClass={tileCls}
          ripple={ripple}
          overlay={overlay}
        />
        {party > 0 && (
          <div className="tut__confetti tut2__burst" key={party} aria-hidden="true">
            {Array.from({ length: 16 }).map((_, k) => <i key={k} style={{ '--k': k }} />)}
          </div>
        )}
      </div>

      <div className="tut2__act" key={`a${i}-${phase}`}>
        {phase === 'explain' ? (
          <button className="btn btn--primary tut2__btn" onClick={gotIt}>Got it</button>
        ) : step.kind === 'oops' && phase === 'play' ? (
          <button className="btn btn--primary tut2__btn" onClick={() => applyState(step.want.r, step.want.c, FILL)}>Show me what happens</button>
        ) : step.kind === 'walk' && phase === 'play' ? (
          <button className="btn btn--primary tut2__btn tut2__btn--go" onClick={pressWalk}>
            <img className="btn__icon" src={faceArt('classic', 'happy')} alt="" draggable="false" /> {step.button}
          </button>
        ) : null}
      </div>

      {step.kind === 'card' && (
        <div className="tut2card" aria-label={step.title}>
          <div className="tut2card__inner" key={i}>
            <p className="tut2card__eyebrow">{`Chapter ${step.lesson} of ${LESSON_COUNT}`}</p>
            <h2 className="tut2card__title">{step.title}</h2>
            {step.good && step.bad ? (
              <div className="tut2card__pair">
                <MiniPond level={level} pads={step.good.pads} fxs={step.good.fx} verdict="good" label="Yes" />
                <MiniPond level={level} pads={step.bad.pads} fxs={step.bad.fx} verdict="bad" label="No" />
              </div>
            ) : (
              <img className="tut-story__berry" src={berryArt} alt="A berry snack is waiting" />
            )}
            <p className="tut2card__line"><Rich text={step.line} /></p>
            <button className="btn btn--primary tut2__btn" onClick={() => { fx.uiTap(); next(); }}>
              {step.lesson < LESSON_COUNT ? 'Let’s try it' : 'Build my path'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
