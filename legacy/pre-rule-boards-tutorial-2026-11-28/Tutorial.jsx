import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Board from './Board.jsx';
import Rich from './Rich.jsx';
import CoachBubble from './CoachBubble.jsx';
import RuleFx, { breakFx, cellFx, BREAK_RULE } from './RuleFx.jsx';
import { Hand, handSpot, UiIcon } from './art.jsx';
import fx from './feedback.js';
import { POND, STEPS } from './tutorialLessons.js';
import { nextStep, litCells } from './guide.js';
import { LEVELS, pauses } from './guidance.js';
import { EMPTY, MARK, FILL, key, makeBoard, analyze, placementBreaksRule, regionMap } from './engine.js';
import { regionTints } from './tints.js';
import { HUES } from './palette.js';
// The same recogniser the pond uses. The whole point of this screen is that the
// gesture learned here is the gesture that works on Pond 1.
import { createBoardInput } from './boardInput.js';
import './guide.css';
import './tutorial-story.css';

/* Beats, in ms. STEP_PAUSE is Meowdoku's _STEP_PAUSE_SEC: the move lands, then
   the next line. A slip plays its picture (HOLD), the pad sinks (SINK), and the
   picture fades (FADE); a rule the player is asked to TRY holds longer, so its
   picture is read (TRY_HOLD). WIN_MS is the moment on the finished pond before
   Pond 1 (Meowdoku's _FAST_FINISH_SEC, a little longer for the crystal ball). */
const STEP_PAUSE = 400;
const HOLD = 1100;
const TRY_HOLD = 1900;
const SINK = 700;
const FADE = 900;
const WIN_MS = 1800;

/* The free step's help is the help Pond 3 on gives (guidance.js `show`): a
   pause lights the patch and says what to look for, a longer one brings the
   hand. The player has moved by then, so there is no reading grace. */
const HELP = LEVELS.show;

/** The pads joined to the frog. */
function chainFrom(level, board) {
  const n = level.n;
  const filled = (r, c) => r >= 0 && c >= 0 && r < n && c < n && board[r][c] === FILL;
  const seen = new Set([key(...level.start)]);
  const q = [level.start];
  for (let h = 0; h < q.length; h++) {
    const [r, c] = q[h];
    for (const [a, b] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
      if (filled(a, b) && !seen.has(key(a, b))) { seen.add(key(a, b)); q.push([a, b]); }
    }
  }
  return seen;
}

/** A line with each {r,c} replaced by the colour of that tile's patch, as the
    board paints it (Meowdoku names its colours the same way). */
function patchWords(level, text) {
  if (!text || !text.includes('{')) return text;
  const tints = regionTints(level);
  const owner = regionMap(level);
  return text.replace(/\{(\d+),(\d+)\}/g, (_, r, c) => {
    const t = tints[owner.get(key(+r, +c))];
    return t === undefined ? 'this' : HUES[t % HUES.length].toLowerCase();
  });
}

/**
 * The tutorial, on Meowdoku's lines (tutorial_page.gd): one pond, solved from
 * the first pad to the crystal ball (tutorialLessons.js). Each step lights the tiles in
 * play, dims the rest of the water, and waits for the player. Two rules are
 * tried: the player lays the pad that breaks it and watches it sink. Any other
 * rule-breaking tap plays the same picture, then the step carries on. No cards,
 * no buttons on a first run, and it ends straight into Pond 1.
 */
export default function Tutorial({ onDone, firstRun = true, returnLabel = 'Back home' }) {
  const level = POND;
  const n = level.n;
  const [i, setI] = useState(0);
  const step = STEPS[i];

  const [board, setBoard] = useState(() => makeBoard(level));
  const live = useRef(board);
  const commit = useCallback((next) => { live.current = next; setBoard(next); }, []);

  /* play  waiting for the player
     busy  something is playing out; the board takes no taps
     won   the crystal ball is reached */
  const [phase, setPhase] = useState('play');
  const [line, setLine] = useState(null);       // { text, tone, mood, n } over step.say
  const [effects, setEffects] = useState(null); // RuleFx pictures over step.show
  const [tiles, setTiles] = useState(null);     // Board cellClass
  const [ripple, setRipple] = useState(null);
  const [help, setHelp] = useState(null);       // the free step's guide: { stage, hint }
  const [party, setParty] = useState(0);
  const slipped = useRef(false);
  const nonce = useRef(0);
  const timers = useRef([]);
  const later = useCallback((ms, f) => { timers.current.push(setTimeout(f, ms)); }, []);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => clearTimers(), []);

  const say = useCallback((text, tone = 'say', mood) => {
    nonce.current += 1;
    setLine({ text, tone, mood, n: nonce.current });
  }, []);

  /* tap = pad, double tap / drag / long press = ✕ (boardInput.js). Callbacks
     go through a ref so the recogniser, made once, always reaches this render. */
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

  // Every step starts clean: its own line, its own pictures, nothing in flight.
  // (A slip on an earlier step does not hurry the free step's help.)
  useEffect(() => {
    clearTimers();
    input.cancel();
    slipped.current = false;
    setPhase('play');
    setLine(null);
    setEffects(null);
    setTiles(null);
    setHelp(null);
  }, [i, input]);

  // A replay can be left at any time (the ✕, Escape); a first run has no skip.
  useEffect(() => {
    if (firstRun) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [firstRun, onDone]);

  const advance = useCallback(() => {
    setPhase('busy');
    later(STEP_PAUSE, () => setI((v) => Math.min(v + 1, STEPS.length - 1)));
  }, [later]);

  const place = useCallback((r, c, ns, how) => {
    const before = analyze(level, live.current).satisfied.size;
    const b = live.current.map((row) => row.slice());
    b[r][c] = ns;
    commit(b);
    if (ns === FILL) {
      nonce.current += 1;
      setRipple({ k: key(r, c), nonce: nonce.current });
      fx.placePad(1);
      // a patch that just got its hop rings, as in the pond
      if (analyze(level, b).satisfied.size > before) later(150, () => fx.regionComplete(0, 1));
    } else if (ns === MARK) {
      if (how === 'paint' || how === 'paint-mid') fx.paint(how === 'paint');
      else fx.mark();
    } else fx.clearCell();
    return b;
  }, [level, commit, later]);

  /* A pad that breaks a rule, made by the player: it lands, the rule's picture
     shakes it, it sinks with a splash and is gone, and the coach says the rule.
     Then the step carries on where it was (Meowdoku's G2 conflict reaction) —
     or, for a rule the step asked the player to try, the lesson moves on. */
  const mistakeId = useRef(0);
  const playMistake = useCallback((r, c, why, tried = null) => {
    const id = ++mistakeId.current;
    const pic = breakFx(level, live.current, r, c, why, nonce.current + 1);
    // the square's ✕ badge would sit on Mosskip's face; the outline says it
    if (why === 'square') pic.fx = pic.fx.map((f) => ({ ...f, badge: false }));
    place(r, c, FILL);
    setPhase('busy');
    setHelp(null);
    if (!tried) slipped.current = true;
    later(120, () => fx.error());
    const shapes = pic.fx.map(({ splash, ...f }) => f);
    setEffects(shapes);
    setTiles(cellFx(pic.bad, 'cell--bad'));
    say(tried ? patchWords(level, tried.explain) : BREAK_RULE[why], 'bad');
    const hold = tried ? TRY_HOLD : HOLD;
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
      if (tried) {
        // the picture stays a beat with the tile empty again, then the lesson
        setEffects(shapes.map((f) => ({ ...f, text: null })));
        later(FADE, () => setI((v) => Math.min(v + 1, STEPS.length - 1)));
        return;
      }
      // the board is the player's again while the picture fades
      setEffects(shapes.map((f) => ({ ...f, text: null })));
      setPhase('play');
      later(FADE, () => { if (mistakeId.current === id) setEffects(null); });
    });
  }, [level, place, later, say, commit]);

  /* Commit what a gesture asked for. Off-step tiles never get here: Board only
     takes taps on the lit tiles (tappable). */
  const applyState = useCallback((r, c, ns, how) => {
    if (phase !== 'play') return;
    const s = step;
    if (s.kind === 'try') {
      if (r !== s.at[0] || c !== s.at[1]) return;
      const broken = ns === FILL ? placementBreaksRule(level, live.current, r, c) : null;
      if (broken) playMistake(r, c, broken, s);
      else say('This time **one** tap: try a pad there.', 'hint');
      return;
    }
    const why = ns === FILL ? placementBreaksRule(level, live.current, r, c) : null;
    if (why) { playMistake(r, c, why); return; }

    if (s.kind === 'free') {
      const b = place(r, c, ns, how);
      setHelp(null);
      setLine(null);
      if (chainFrom(level, b).has(key(...level.goal)) && analyze(level, b).errors.size === 0) {
        setPhase('won');
        say('You did it! Mosskip reached the **crystal ball**!', 'good', 'cheer');
        fx.drumroll();
        setParty((p) => p + 1);
        if (firstRun) later(WIN_MS, onDone);
      }
      return;
    }

    if (s.kind === 'pad') {
      if (r !== s.at[0] || c !== s.at[1]) return;
      place(r, c, ns, how);
      if (ns === FILL) { advance(); return; }
      if (ns === MARK) say('That’s an ✕. **One** tap lays a pad: tap the ✕ to clear it, then tap once more.', 'hint');
      return;
    }

    // a mark step: a legal pad cannot be asked for here, so only ✕ and clears
    if (!s.cells.some(([a, b]) => a === r && b === c)) return;
    const b = place(r, c, ns, how);
    if (s.cells.every(([a, d]) => b[a][d] === MARK)) advance();
  }, [phase, step, level, place, playMistake, say, later, advance, firstRun, onDone]);

  gestureCb.current = {
    fixed: (r, c) => level.anchors.some(([a, b]) => a === r && b === c),
    breaks: (r, c) => !!placementBreaksRule(level, live.current, r, c),
    set: (r, c, ns, how) => applyState(r, c, ns, how),
  };

  /* The free step: a pause brings the guide (guide.js), first the patch and
     what to look for, then the hand on the tile. A slip shortens both. */
  useEffect(() => {
    if (step.kind !== 'free' || phase !== 'play') return undefined;
    const { look, show } = pauses(HELP, { n, moved: true, slip: slipped.current });
    slipped.current = false;
    let hint = null;
    const t1 = setTimeout(() => {
      hint = nextStep(level, live.current);
      if (!hint) return;
      setHelp({ stage: 1, hint });
      say(hint.look, 'hint');
    }, look);
    const t2 = setTimeout(() => {
      hint = hint ?? nextStep(level, live.current);
      if (!hint) return;
      setHelp({ stage: 2, hint });
      say(hint.say, 'hint');
    }, show);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [board, step, phase, level, n, say]);

  /* -------------------------------------------------------------- drawing */

  const playing = phase === 'play';
  // the tiles in play: the pad to lay (or try), or the ✕ still to mark
  const lit = step.kind === 'pad' || step.kind === 'try' ? [step.at]
    : step.kind === 'mark' ? step.cells.filter(([r, c]) => board[r][c] !== MARK)
    : null;

  let hand = null;
  if (playing && step.kind === 'free' && help?.stage === 2) {
    hand = { kind: 'tap', at: help.hint.cell };
  } else if (playing && lit?.length && step.hand) {
    const kind = step.hand === 'swipe' && lit.length < 2 ? 'double' : step.hand;
    hand = { kind, at: lit[0], to: lit[lit.length - 1] };
  }
  const handCls = { tap: 'handcursor--tapping', double: 'handcursor--double', swipe: 'handcursor--swipe' }[hand?.kind];
  const swipe = hand?.kind === 'swipe'
    ? { '--swipe-x': `${(hand.to[1] - hand.at[1]) * 100}%`, '--swipe-y': `${(hand.to[0] - hand.at[0]) * 100}%` }
    : null;

  const shown = effects ?? (playing ? step.show ?? [] : []);
  const overlay = (
    <>
      <RuleFx fx={shown} n={n} />
      {hand && (
        <div
          className={`handspot${swipe ? ' handspot--swipe' : ''}`}
          key={`${hand.kind}-${hand.at}-${i}`}
          style={{ ...handSpot(hand.at[0], hand.at[1], n), ...swipe }}
          aria-hidden="true"
        >
          <div className={`handcursor ${handCls}`}>
            <Hand className="handcursor__art" />
          </div>
        </div>
      )}
    </>
  );

  const freeHint = step.kind === 'free' && help ? help.hint : null;
  const spot = playing && lit ? lit : freeHint && help.stage === 2 ? [freeHint.cell] : [];
  const focus = freeHint ? litCells(freeHint, help.stage) : [];
  // keyed on the words, so a step that keeps its line (2 → 3) keeps the bubble still
  const shownLine = line ?? { text: patchWords(level, step.say), tone: 'say', n: `s:${step.say}` };

  return (
    <div className="shell tut tut2 tut-story">
      {!firstRun && (
        <div className="tut2__top">
          <span />
          <button className="tut__close" onClick={onDone} aria-label="Leave the tutorial" title="Leave">
            <UiIcon name="icons/close" />
          </button>
        </div>
      )}

      <CoachBubble species="classic" text={shownLine.text} tone={shownLine.tone} mood={shownLine.mood} nonce={shownLine.n} />

      <div className="tut2__pond">
        <Board
          sculpted
          frogSpecies="classic"
          level={level}
          board={board}
          report={report}
          input={input}
          interactive={playing}
          tappable={lit}
          dimBlocked={step.dim !== false}
          spotlight={spot}
          focus={focus}
          ghost={freeHint && help.stage === 2 ? freeHint.ghost : []}
          cellClass={tiles}
          ripple={ripple}
          overlay={overlay}
          drumming={phase === 'won'}
        />
        {party > 0 && (
          <div className="tut__confetti tut2__burst" key={party} aria-hidden="true">
            {Array.from({ length: 16 }).map((_, k) => <i key={k} style={{ '--k': k }} />)}
          </div>
        )}
      </div>

      <div className="tut2__act" key={`a${i}-${phase === 'won'}`}>
        {phase === 'won' ? (
          !firstRun && <button className="btn btn--primary tut2__btn" onClick={() => { fx.uiTap(); onDone(); }}>{returnLabel}</button>
        ) : step.act ? (
          <p className="tut-story__act"><Rich text={patchWords(level, step.act)} /></p>
        ) : null}
      </div>
    </div>
  );
}
