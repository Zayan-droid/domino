import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Board from './Board.jsx';
import Rich from './Rich.jsx';
import CoachBubble from './CoachBubble.jsx';
import RuleCard from './RuleCard.jsx';
import RuleFx, { breakFx, cellFx, BREAK_RULE } from './RuleFx.jsx';
import { Hand, handSpot, UiIcon } from './art.jsx';
import fx from './feedback.js';
import { LESSONS, STEPS } from './tutorialLessons.js';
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
   the next line. A card flips in, and the pond under it changes once the card
   hides it (CARD_SWAP); "Got it" flips it away (CARD_OUT). On a show the line
   is read (READ) before the hand comes, the pad lands on the hand's first press
   (PRESS: 42% of guide.css's 1400 ms hand-press), its picture is read
   (SHOW_HOLD), it sinks (SINK) and the picture fades (FADE). The game's
   crosses come after a lead (CROSS_LEAD, Meowdoku's _G2_RING_LEAD_SEC) one by
   one (CROSS_GAP; slower than Meowdoku's 0.11 s, as there are only one or two)
   and their line is read (CROSS_HOLD). A slip of the player's own plays its
   picture for HOLD. A pond reached holds MADE_IT before the next card; the
   last holds WIN_MS before Pond 1 (Meowdoku's _FAST_FINISH_SEC, a little
   longer for the crystal ball). */
const STEP_PAUSE = 400;
const CARD_SWAP = 320;
const CARD_OUT = 380;
const READ = 1300;
const PRESS = 590;
const SHOW_HOLD = 1900;
const SINK = 700;
const FADE = 900;
const CROSS_LEAD = 700;
const CROSS_GAP = 300;
const CROSS_HOLD = 1500;
const HOLD = 1100;
const MADE_IT = 1700;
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

/** A pad that meets Mosskip's route only at a corner: the two ringed, a crack
    between them. No rule is broken, so nothing sinks. */
function cornerFx(level, board, r, c, nonce) {
  const joined = chainFrom(level, board);
  const near = [[r - 1, c - 1], [r - 1, c + 1], [r + 1, c - 1], [r + 1, c + 1]]
    .find(([a, b]) => joined.has(key(a, b)));
  return { kind: 'split', cells: [near ?? [r, c], [r, c]], text: 'Corners don’t join!', nonce };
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
 * The tutorial (tutorialLessons.js): four rules, each taught once. A rule is a
 * flash card (RuleCard.jsx) and then a 3×3 pond where, Meowdoku's way, the
 * hand lays the pad that breaks it, it sinks, the game crosses out the tiles
 * the rule rules out, and the player finishes the pond. The card covers the
 * change of pond, and every pond keeps Mosskip and the crystal ball on the
 * same tiles. A first run has no skip and ends straight into Pond 1.
 */
export default function Tutorial({ onDone, firstRun = true, returnLabel = 'Back home' }) {
  const [i, setI] = useState(0);
  const at = useRef(0);
  at.current = i;
  const step = STEPS[i];
  // the pond on screen: it changes only once a card hides it
  const [shown, setShown] = useState(STEPS[0].lesson);
  const level = LESSONS[shown].pond;
  const n = level.n;

  const [board, setBoard] = useState(() => makeBoard(level));
  const live = useRef(board);
  const commit = useCallback((next) => { live.current = next; setBoard(next); }, []);

  /* play   waiting for the player
     busy   something is playing out; the board takes no taps
     cheer  a pond reached, the next card on its way
     won    the last pond reached */
  const [phase, setPhase] = useState('play');
  const [line, setLine] = useState(null);       // { text, tone, mood, n } over step.say
  const [effects, setEffects] = useState(null); // RuleFx pictures
  const [tiles, setTiles] = useState(null);     // Board cellClass
  const [ripple, setRipple] = useState(null);
  const [help, setHelp] = useState(null);       // the free step's guide: { stage, hint }
  const [party, setParty] = useState(0);
  const [demo, setDemo] = useState(null);       // the hand making a show's move: { at, n }
  const [card, setCard] = useState(null);       // { lesson, leaving }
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

  // the crystal ball wakes only for a route that keeps every rule, never for
  // one a sinking pad joins for a moment
  const report = useMemo(() => {
    const r = analyze(level, board);
    return r.errors.size ? { ...r, goalReached: false } : r;
  }, [level, board]);

  const moveOn = useCallback((wait) => {
    later(wait, () => setI((v) => Math.min(v + 1, STEPS.length - 1)));
  }, [later]);

  const advance = useCallback(() => {
    setPhase('busy');
    moveOn(STEP_PAUSE);
  }, [moveOn]);

  // A replay can be left at any time (the ✕, Escape); a first run has no skip.
  useEffect(() => {
    if (firstRun) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [firstRun, onDone]);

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

  /* A pad that breaks a rule: it lands, the rule's picture shakes it, it sinks
     with a splash and is gone, and the coach says the rule. On a show the
     lesson then moves on; a slip of the player's own carries the step on where
     it was (Meowdoku's G2 conflict reaction). */
  const mistakeId = useRef(0);
  const playMistake = useCallback((r, c, why, shownStep = null) => {
    const id = ++mistakeId.current;
    const pic = breakFx(level, live.current, r, c, why, nonce.current + 1);
    // a square round Mosskip would put its ✕ badge on his face; the outline says it
    if (why === 'square' && pic.bad.some(([a, b]) => a === level.start[0] && b === level.start[1])) {
      pic.fx = pic.fx.map((f) => ({ ...f, badge: false }));
    }
    place(r, c, FILL);
    setPhase('busy');
    setHelp(null);
    if (!shownStep) slipped.current = true;
    later(120, () => fx.error());
    const shapes = pic.fx.map(({ splash, ...f }) => f);
    setEffects(shapes);
    setTiles(cellFx(pic.bad, 'cell--bad'));
    say(shownStep ? patchWords(level, shownStep.explain) : BREAK_RULE[why], 'bad');
    const hold = shownStep ? SHOW_HOLD : HOLD;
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
      // the picture stays a beat with the tile empty again
      setEffects(shapes.map((f) => ({ ...f, text: null })));
      if (shownStep) { moveOn(FADE); return; }
      // the board is the player's again while the picture fades
      setPhase('play');
      later(FADE, () => { if (mistakeId.current === id) setEffects(null); });
    });
  }, [level, place, later, say, commit, moveOn]);

  /* The hand's pad at a corner of Mosskip's route. The game takes it (no rule
     is broken) but it joins nothing, so the hand takes it back. */
  const playCorner = useCallback((r, c, s) => {
    const pic = cornerFx(level, live.current, r, c, nonce.current + 1);
    place(r, c, FILL);
    setEffects([pic]);
    say(patchWords(level, s.explain), 'bad');
    later(SHOW_HOLD, () => { nonce.current += 1; setDemo({ at: [r, c], n: nonce.current }); });
    later(SHOW_HOLD + PRESS, () => {
      place(r, c, EMPTY);
      setEffects([{ ...pic, text: null }]);
    });
    later(SHOW_HOLD + PRESS + 300, () => setDemo(null));
    moveOn(SHOW_HOLD + PRESS + FADE);
  }, [level, place, later, say, moveOn]);

  /* What a step does by itself when it starts: a card flips in, a show's hand
     makes its move, the game lays its crosses. */
  const begin = useRef(null);
  begin.current = () => {
    const s = STEPS[at.current];
    if (s.kind === 'card') {
      setPhase('busy');
      setCard({ lesson: s.lesson, leaving: false });
      later(150, () => fx.enter());
      later(CARD_SWAP, () => {
        if (shown === s.lesson) return;
        setShown(s.lesson);
        commit(makeBoard(LESSONS[s.lesson].pond));
        setRipple(null);
      });
    } else if (s.kind === 'show') {
      const [r, c] = s.at;
      setPhase('busy');
      later(READ, () => { nonce.current += 1; setDemo({ at: s.at, n: nonce.current }); });
      later(READ + PRESS, () => {
        if (s.why === 'corner') playCorner(r, c, s);
        else playMistake(r, c, s.why, s);
      });
      later(READ + PRESS + 300, () => setDemo(null));
    } else if (s.kind === 'cross') {
      setPhase('busy');
      s.cells.forEach(([r, c], k) => later(CROSS_LEAD + k * CROSS_GAP, () => {
        if (live.current[r][c] === EMPTY) place(r, c, MARK);
      }));
      moveOn(CROSS_LEAD + (s.cells.length - 1) * CROSS_GAP + CROSS_HOLD);
    }
  };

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
    setDemo(null);
    begin.current();
  }, [i, input]);

  const gotIt = useCallback(() => {
    if (!card || card.leaving) return;
    fx.uiTap();
    setCard({ ...card, leaving: true });
    later(CARD_OUT, () => { setCard(null); setI((v) => Math.min(v + 1, STEPS.length - 1)); });
  }, [card, later]);

  /* Commit what a gesture asked for. Off-step tiles never get here: Board only
     takes taps on the lit tiles (tappable). */
  const applyState = useCallback((r, c, ns, how) => {
    if (phase !== 'play') return;
    const s = step;
    if (s.kind !== 'pad' && s.kind !== 'free') return;
    const why = ns === FILL ? placementBreaksRule(level, live.current, r, c) : null;
    if (why) { playMistake(r, c, why); return; }

    if (s.kind === 'free') {
      const b = place(r, c, ns, how);
      setHelp(null);
      setLine(null);
      if (chainFrom(level, b).has(key(...level.goal)) && analyze(level, b).errors.size === 0) {
        if (at.current === STEPS.length - 1) {
          setPhase('won');
          say('You did it! You know **all the rules**!', 'good', 'cheer');
          fx.drumroll();
          setParty((p) => p + 1);
          if (firstRun) later(WIN_MS, onDone);
        } else {
          setPhase('cheer');
          say('Mosskip made it!', 'good', 'cheer');
          later(150, () => fx.connect());
          moveOn(MADE_IT);
        }
      }
      return;
    }

    if (r !== s.at[0] || c !== s.at[1]) return;
    place(r, c, ns, how);
    if (ns === FILL) { advance(); return; }
    if (ns === MARK) say('That’s an ✕. **One** tap lays a pad: tap the ✕ to clear it, then tap once more.', 'hint');
  }, [phase, step, level, place, playMistake, say, later, advance, moveOn, firstRun, onDone]);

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
  // the tiles in play: the pad to lay, the hand's tile, or the game's next
  // cross — one tile, so only one patch is ever lit at a time
  const lit = step.kind === 'pad' || step.kind === 'show' ? [step.at]
    : step.kind === 'cross' ? step.cells.filter(([r, c]) => board[r][c] !== MARK).slice(0, 1)
    : null;

  let hand = null;
  if (demo) {
    hand = { kind: 'tap', at: demo.at, n: demo.n };
  } else if (playing && step.kind === 'free' && help?.stage === 2) {
    hand = { kind: 'tap', at: help.hint.cell };
  } else if (playing && step.kind === 'pad') {
    hand = { kind: 'tap', at: step.at };
  }

  const overlay = (
    <>
      <RuleFx fx={effects ?? []} n={n} />
      {hand && (
        <div
          className="handspot"
          key={`${hand.at}-${i}-${hand.n ?? ''}`}
          style={handSpot(hand.at[0], hand.at[1], n)}
          aria-hidden="true"
        >
          <div className="handcursor handcursor--tapping">
            <Hand className="handcursor__art" />
          </div>
        </div>
      )}
    </>
  );

  const freeHint = step.kind === 'free' && help ? help.hint : null;
  const spot = (playing || demo || step.kind === 'cross') && lit ? lit : freeHint && help.stage === 2 ? [freeHint.cell] : [];
  const focus = freeHint ? litCells(freeHint, help.stage) : [];
  // keyed on the words, so a step that keeps its line keeps the bubble still
  const shownLine = line ?? { text: patchWords(level, step.say ?? ''), tone: 'say', n: `s:${step.say}` };
  const act = phase === 'play' || phase === 'busy' ? step.act : null;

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
          spotlight={spot}
          focus={focus}
          ghost={freeHint && help.stage === 2 ? freeHint.ghost : []}
          cellClass={tiles}
          ripple={ripple}
          overlay={overlay}
          drumming={phase === 'won' || phase === 'cheer'}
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
        ) : act ? (
          <p className="tut-story__act"><Rich text={patchWords(level, act)} /></p>
        ) : null}
      </div>

      {card && (
        <RuleCard
          card={LESSONS[card.lesson].card}
          index={card.lesson}
          total={LESSONS.length}
          leaving={card.leaving}
          first={card.lesson === 0}
          onGo={gotIt}
        />
      )}
    </div>
  );
}
