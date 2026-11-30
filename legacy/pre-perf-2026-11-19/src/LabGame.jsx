/* Domino Path — the LAB screen (see lab.js for what it tries and why).
   -----------------------------------------------------------------------------
   A list of the lab ponds, and a play screen laid out like the game's own
   (Game.jsx) so the only thing that feels different is the rule under test.
   It keeps its own tally and touches nothing the game saves: no ladder, no
   stats, no league, no wallet, no power-ups, no ads. */

import { useEffect, useMemo, useRef, useState } from 'react';
import Board from './Board.jsx';
import { Frog, Star, Heart, BackArrow } from './art.jsx';
import {
  FILL, MARK, key, makeBoard, analyze, bloomState, placementBreaksRule, isAnchor,
} from './engine.js';
import { liliesOf } from './lilies.js';
import { createBoardInput } from './boardInput.js';
import { RULE_CHIPS } from './tutorialData.js';
import fx from './feedback.js';
import {
  GRACE_MS, LAB_HEARTS, SECTIONS, LAB_PONDS, isSafe, labLevel, labStars,
  loadLab, saveRules, noteLab, clearLab,
} from './lab.js';
import './lab.css';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const RULE_LABELS = {
  new: ['One hop in every patch', 'One unbroken route', 'Never a 2×2'],
  today: RULE_CHIPS.map((c) => c.label),
};

// the coach line when a pad is refused for breaking a rule (as in Game.jsx)
const REFUSED = {
  square: 'That would pack four pads into a 2×2 square, and squares sink.',
  count: 'This patch already has its one hop. A patch never holds more than two pads.',
  split: 'A hop is two pads side by side, and that pad wouldn’t touch its partner.',
};

const OPENING = {
  newSafe: 'Every patch holds one hop. Lifting a pad is a retreat: free here, a heart later.',
  new: 'Lifting pads is a retreat: one heart. A pad lifted within a second is free.',
  today: 'Today’s rules: the route may skip patches, and lifting pads is free.',
};

/* the little diagram on each rule chip — Game.jsx's, which keeps its own private */
function RuleGlyph({ id }) {
  const pad = '#12A582';
  const bad = '#e2604f';
  const off = 'rgba(18, 165, 130, 0.22)';
  const sq = (x, y, fill) => <rect key={`${x}-${y}`} x={x} y={y} width="8" height="8" rx="2" fill={fill} />;
  let cells;
  if (id === 'one') cells = [sq(1, 1, pad), sq(11, 1, pad), sq(1, 11, off), sq(11, 11, off)];
  else if (id === 'route') cells = [sq(1, 1, pad), sq(11, 1, pad), sq(11, 11, pad), sq(1, 11, off)];
  else cells = [sq(1, 1, pad), sq(11, 1, pad), sq(1, 11, pad), sq(11, 11, bad)];
  return <svg viewBox="0 0 20 20" className="rulechip__glyph" aria-hidden="true">{cells}</svg>;
}

function Stars({ n, className = '' }) {
  return (
    <span className={`stars lab__stars ${className}`} aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => <Star key={i} earned={i < n} />)}
    </span>
  );
}

function RulesSwitch({ rules, onRules, className = '' }) {
  return (
    <div className={`lab__switch ${className}`} role="group" aria-label="Which rules">
      {[['new', 'New rules'], ['today', 'Today’s rules']].map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={`lab__switchbtn${rules === id ? ' lab__switchbtn--on' : ''}`}
          aria-pressed={rules === id}
          onClick={() => onRules(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function LabGame({ onExit }) {
  const [store, setStore] = useState(loadLab);
  const [open, setOpen] = useState(null);      // index into LAB_PONDS; null = the list
  const [attempt, setAttempt] = useState(0);   // bumps to start the open pond over
  // restarts and fails on the pond in play, since it was opened under these rules
  const [session, setSession] = useState({ restarts: 0, fails: 0 });
  const rules = store.rules;

  function pickRules(next) {
    if (next === rules) return;
    fx.uiTap();
    setStore((s) => saveRules(s, next));
    setSession({ restarts: 0, fails: 0 });
    setAttempt((a) => a + 1);
  }

  function openPond(i) {
    fx.uiTap();
    setSession({ restarts: 0, fails: 0 });
    setAttempt((a) => a + 1);
    setOpen(i);
  }

  if (open === null) {
    return (
      <LabList
        store={store}
        rules={rules}
        onRules={pickRules}
        onOpen={openPond}
        onClear={() => { fx.uiTap(); setStore((s) => clearLab(s)); }}
        onExit={onExit}
      />
    );
  }

  const entry = LAB_PONDS[open];
  return (
    <LabPond
      key={`${entry.id}-${rules}-${attempt}`}
      entry={entry}
      number={open + 1}
      rules={rules}
      session={session}
      hasNext={open + 1 < LAB_PONDS.length}
      onRules={pickRules}
      onList={() => { fx.uiTap(); setOpen(null); }}
      onNext={() => openPond(open + 1)}
      onRestart={() => {
        fx.uiTap();
        setStore((s) => noteLab(s, entry.id, rules, 'restart'));
        setSession((s) => ({ ...s, restarts: s.restarts + 1 }));
        setAttempt((a) => a + 1);
      }}
      onFail={() => {
        setStore((s) => noteLab(s, entry.id, rules, 'fail'));
        setSession((s) => ({ ...s, fails: s.fails + 1 }));
      }}
      onWin={(numbers) => setStore((s) => noteLab(s, entry.id, rules, numbers))}
    />
  );
}

/* ------------------------------------------------------------------ the list */

function LabList({ store, rules, onRules, onOpen, onClear, onExit }) {
  const mid = LAB_PONDS.filter((e) => e.section !== 'hard');
  const easier = mid.filter((e) => e.newRank < e.oldRank).length;
  const any = Object.keys(store.results).length > 0;

  return (
    <div className="lab">
      <div className="lab__top">
        <button className="mbtn" onClick={() => { fx.uiTap(); onExit(); }} aria-label="Leave the lab" title="Back to the game">
          <BackArrow className="mbtn__icon" />
        </button>
        <div>
          <h1 className="lab__title">Lab · no free guesses</h1>
          <p className="lab__sub">A prototype. Nothing here touches the ladder or your progress.</p>
        </div>
      </div>

      <div className="lab__panel">
        <RulesSwitch rules={rules} onRules={onRules} />
        {rules === 'new' ? (
          <ul className="lab__rules">
            <li><b>Every patch holds one hop.</b> The patches the route never used are gone (dry ground), so the flower is reached exactly when every patch is full.</li>
            <li><b>A retreat costs a heart.</b> No legal pad is ever refused. Lifting pads is one retreat, however many come off before your next pad goes down.</li>
            <li><b>A slip is free.</b> A pad lifted within a second of landing costs nothing.</li>
          </ul>
        ) : (
          <ul className="lab__rules">
            <li><b>The same ponds as they ship today.</b> Idle patches are back, and the route may skip them.</li>
            <li><b>Lifting pads is free.</b> Only a pad that breaks a rule costs a heart.</li>
          </ul>
        )}
      </div>

      {SECTIONS.map((sec) => {
        const ponds = LAB_PONDS.map((e, i) => [e, i]).filter(([e]) => e.section === sec.id);
        if (!ponds.length) return null;
        return (
          <section key={sec.id} className="lab__section">
            <h2 className="lab__h">{sec.title}</h2>
            <p className="lab__note">{sec.note}</p>
            <div className="lab__grid">
              {ponds.map(([e, i]) => {
                const got = store.results[e.id] || {};
                const mine = got[rules];
                return (
                  <button key={e.id} type="button" className="lab__card" onClick={() => onOpen(i)}>
                    <span className="lab__num">{i + 1}</span>
                    <span className="lab__size">{e.n}×{e.n}</span>
                    <span className="lab__rank">
                      Rank <b className={rules === 'today' ? 'lab__rank--on' : ''}>{e.oldRank}</b>
                      <i aria-hidden="true">→</i>
                      <b className={rules === 'new' ? 'lab__rank--on' : ''}>{e.newRank}</b>
                    </span>
                    <span className="lab__won">
                      <span className={rules === 'new' ? '' : 'lab__dim'}>New <Stars n={got.new?.stars ?? 0} /></span>
                      <span className={rules === 'today' ? '' : 'lab__dim'}>Today <Stars n={got.today?.stars ?? 0} /></span>
                    </span>
                    {mine && (mine.restarts > 0 || mine.fails > 0) && (
                      <span className="lab__foot">
                        {mine.restarts > 0 && `${mine.restarts} restart${mine.restarts === 1 ? '' : 's'}`}
                        {mine.restarts > 0 && mine.fails > 0 && ' · '}
                        {mine.fails > 0 && `${mine.fails} fail${mine.fails === 1 ? '' : 's'}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="lab__panel lab__panel--note">
        <h2 className="lab__h">What the regrade says</h2>
        <p>
          “Rank a → b” is the bank’s rank today, then the rank the same pond gets from the same
          grader once idle patches are gone and “every patch holds a hop” is a deduction.
          {' '}<b>{easier} of the {mid.length} mid-bank ponds grade easier</b>, and every rank-5 one
          comes out rank 1 or 2.
        </p>
        <p>
          Across all 2,427 main and Super Hard ponds the new rule leaves rank 1: 1,482 · rank 2: 886 ·
          rank 3: 55 · rank 4: 3 · rank 5: 1 (tools/lab/regrade_all.mjs, 2026-11-10). Today’s
          banks cannot simply be blanked into a hard ladder.
        </p>
      </div>

      {any && (
        <button type="button" className="btn btn--ghost lab__clear" onClick={onClear}>
          Clear lab results
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ one pond */

function LabPond({
  entry, number, rules, session, hasNext,
  onRules, onList, onNext, onRestart, onFail, onWin,
}) {
  const fresh = rules === 'new';
  const safe = isSafe(entry);
  const level = useMemo(() => labLevel(entry, rules), [entry, rules]);
  const lilies = useMemo(() => liliesOf(level), [level]);
  const dry = useMemo(() => new Set(level.dry.map(([r, c]) => key(r, c))), [level]);
  const section = SECTIONS.find((s) => s.id === entry.section);

  const [board, setBoard] = useState(() => makeBoard(level));
  const [hearts, setHearts] = useState(LAB_HEARTS);
  const [failed, setFailed] = useState(false);
  const [wrongCells, setWrongCells] = useState(() => new Set());
  const [line, setLine] = useState(null);          // the coach line: { text, kind, n }
  const [ripple, setRipple] = useState(null);
  const [pop, setPop] = useState([]);
  const [heartFx, setHeartFx] = useState(null);
  const [mood, setMood] = useState('idle');
  const [retreatOpen, setRetreatOpen] = useState(false);
  const [done, setDone] = useState(null);          // the crossing's numbers, once won
  const [card, setCard] = useState(false);

  const report = useMemo(() => analyze(level, board), [level, board]);
  const bloom = useMemo(() => bloomState(level, board, report, lilies), [level, board, report, lilies]);
  const won = bloom.whole;
  const interactive = !won && !failed;

  /* The board and the counters as of RIGHT NOW: a held pad is judged from a
     timer and a double tap lands before React has rendered the first tap, so
     the gesture code reads and writes these, not the last render's state. */
  const live = useRef(board);
  live.current = board;
  const wrongLive = useRef(wrongCells);
  wrongLive.current = wrongCells;
  const heartsLeft = useRef(LAB_HEARTS);
  const laid = useRef(new Map());     // key -> { t, wasOpen }: when each pad went down
  const retreat = useRef(false);      // a retreat is open: further lifts are part of it
  const streak = useRef(0);
  const nonce = useRef(0);
  const t0 = useRef(Date.now());
  const moodTimer = useRef(0);
  const tally = useRef({
    pads: 0,        // pads laid
    lifted: 0,      // pads lifted after the grace
    retreats: 0,    // retreats (a run of lifts with no pad laid between them)
    slips: 0,       // pads lifted inside the grace — free under both rule sets
    refused: 0,     // pads refused for breaking a rule
    charged: 0,     // hearts this crossing cost, or would have cost on the warm-up
    heartsLost: 0,
  });

  function say(text, kind = 'bad') {
    nonce.current += 1;
    setLine({ text, kind, n: nonce.current });
  }

  function flash(m, ms) {
    clearTimeout(moodTimer.current);
    setMood(m);
    moodTimer.current = setTimeout(() => setMood('idle'), ms);
  }

  /* One heart. On the warm-up nothing is lost; the cost is still counted, so the
     stars mean the same thing on every pond. Returns true if a heart went. */
  function charge() {
    tally.current.charged += 1;
    if (safe) return false;
    const left = Math.max(0, heartsLeft.current - 1);
    heartsLeft.current = left;
    tally.current.heartsLost += 1;
    setHearts(left);
    nonce.current += 1;
    setHeartFx({ kind: 'loss', nonce: nonce.current });
    if (left === 0) {
      setFailed(true);
      fx.fail();
      onFail();
    }
    return true;
  }

  function commit(r, c, ns) {
    const next = live.current.map((row) => row.slice());
    next[r][c] = ns;
    live.current = next;
    setBoard(next);
  }

  function setRetreat(on) {
    retreat.current = on;
    setRetreatOpen(on);
  }

  // Every board edit comes through here. `how` is the gesture (boardInput.js).
  function applyState(r, c, ns, how = 'tap') {
    const k = key(r, c);
    const cur = live.current;
    const prev = cur[r][c];

    // A pad that would break a rule is refused, as in the game: a red ✕ and a
    // heart. That is the same under both rule sets.
    const broken = ns === FILL ? placementBreaksRule(level, cur, r, c) : null;
    if (broken) {
      streak.current = 0;
      tally.current.refused += 1;
      fx.error();
      charge();
      flash('worried', 950);
      say(REFUSED[broken]);
      const wrongNow = new Set(wrongLive.current).add(k);
      wrongLive.current = wrongNow;
      setWrongCells(wrongNow);
      commit(r, c, MARK);
      return;
    }

    if (ns === FILL) {
      streak.current += 1;
      tally.current.pads += 1;
      fx.placePad(streak.current);
      // laying a pad ends a retreat: the next lift starts a new one
      laid.current.set(k, { t: now(), wasOpen: retreat.current });
      if (retreat.current) setRetreat(false);
      setLine((l) => (l && l.kind === 'bad' ? null : l));
    } else {
      streak.current = 0;
      if (prev === FILL) lift(k, how);
      if (how === 'paint' || how === 'paint-mid') fx.paint(how === 'paint');
      else if (ns === MARK) fx.mark();
      else fx.clearCell();
    }

    if (wrongLive.current.has(k)) {
      const left = new Set(wrongLive.current);
      left.delete(k);
      wrongLive.current = left;
      setWrongCells(left);
    }
    commit(r, c, ns);
    if (ns === FILL) {
      nonce.current += 1;
      setRipple({ k, nonce: nonce.current });
    }
  }

  /* A pad comes off the board.
     - Inside the grace it is a slip: free, and as if the pad had never landed
       (a retreat it closed is open again).
     - After it, the lift is part of a RETREAT. The first lift opens one — one
       heart under the new rules, nothing under today's — and every lift after
       it is free until a pad goes down. */
  function lift(k, how) {
    const was = laid.current.get(k);
    laid.current.delete(k);
    if (was && now() - was.t <= GRACE_MS) {
      // the first tap of a double tap is not a slip — it never happened at all
      // (boardInput restores the snapshot before it sets the ✕)
      if (how !== 'double') tally.current.slips += 1;
      if (was.wasOpen !== retreat.current) setRetreat(was.wasOpen);
      return;
    }
    tally.current.lifted += 1;
    if (retreat.current) return;
    setRetreat(true);
    tally.current.retreats += 1;
    if (!fresh) return;
    const lost = charge();
    flash('worried', 950);
    say(
      lost
        ? 'Retreat: −1 heart. More lifts are free until your next pad.'
        : 'That was a retreat. Free on the warm-up; a heart on the ponds after it.',
      'note',
    );
  }

  /* What a pad changes besides the board, so a double tap can take its first
     tap's pad back as if it had never landed. */
  function snapshot() {
    return { tally: { ...tally.current }, streak: streak.current, retreat: retreat.current };
  }
  function restore(s) {
    if (!s) return;
    tally.current = { ...s.tally };
    streak.current = s.streak;
    if (retreat.current !== s.retreat) setRetreat(s.retreat);
  }

  const fixed = (r, c) => isAnchor(level, r, c) || dry.has(key(r, c));
  const gestureCb = useRef(null);
  gestureCb.current = {
    state: (r, c) => live.current[r][c],
    fixed,
    skip: (r, c) => fixed(r, c) || wrongLive.current.has(key(r, c)),
    breaks: (r, c) => !!placementBreaksRule(level, live.current, r, c),
    set: applyState,
    snapshot,
    restore,
  };
  const [input] = useState(() => createBoardInput({
    state: (r, c) => gestureCb.current.state(r, c),
    fixed: (r, c) => gestureCb.current.fixed(r, c),
    skip: (r, c) => gestureCb.current.skip(r, c),
    breaks: (r, c) => gestureCb.current.breaks(r, c),
    set: (r, c, ns, how) => gestureCb.current.set(r, c, ns, how),
    snapshot: () => gestureCb.current.snapshot(),
    restore: (s) => gestureCb.current.restore(s),
  }));
  // never let a held pad be judged after this pond is gone
  useEffect(() => () => { input.cancel(); clearTimeout(moodTimer.current); }, [input]);

  // the rule under test, said once as the pond opens
  useEffect(() => {
    say(fresh ? (safe ? OPENING.newSafe : OPENING.new) : OPENING.today, 'note');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!line) return undefined;
    const t = setTimeout(() => setLine(null), 6500);
    return () => clearTimeout(t);
  }, [line]);

  useEffect(() => {
    if (!pop.length) return undefined;
    const t = setTimeout(() => setPop([]), 640);
    return () => clearTimeout(t);
  }, [pop]);

  // a patch just took its hop: the chime and the pop, as in the game
  const hopped = useRef(null);
  useEffect(() => {
    const was = hopped.current;
    hopped.current = new Set(report.satisfied);
    if (!was) return;
    const newly = [...report.satisfied].filter((i) => !was.has(i));
    if (!newly.length || won) return;
    fx.regionComplete(Math.max(0, report.regionsDone - 1), 1);
    flash('happy', 850);
    setPop(newly.flatMap((i) => level.regions[i].filter(([r, c]) => board[r][c] === FILL)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  // crossed: bank the numbers once, drum, then the card
  useEffect(() => {
    if (!won) return undefined;
    const t = tally.current;
    const numbers = {
      time: Math.round((Date.now() - t0.current) / 1000),
      pads: t.pads,
      lifted: t.lifted,
      retreats: t.retreats,
      slips: t.slips,
      refused: t.refused,
      heartsLost: t.heartsLost,
      stars: labStars(t.charged),
      restarts: session.restarts,
      fails: session.fails,
    };
    setDone(numbers);
    fx.win();
    fx.drumroll();
    onWin(numbers);
    const id = setTimeout(() => setCard(true), 1500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);

  const labels = RULE_LABELS[rules];
  const other = fresh ? 'today' : 'new';

  let caption;
  if (!fresh) caption = 'Lifting pads is free';
  else if (retreatOpen) caption = 'Retreat open: lifts are free until your next pad';
  else if (safe) caption = 'A retreat is free on the warm-up · a heart after it';
  else caption = 'A retreat costs a heart · a pad lifted within 1s is free';

  return (
    <div className="shell">
      <span className="mgap mgap--top" aria-hidden="true" />
      <div className="mhead">
        <button className="mbtn" onClick={onList} aria-label="Back to the lab list" title="Lab list">
          <BackArrow className="mbtn__icon" />
        </button>
        <div className="mhead__stat">
          <span className="mhead__label">Lab</span>
          <span className="mhead__value">{number}/{LAB_PONDS.length}</span>
        </div>
        <div className="mhead__stat">
          <span className="mhead__label">Rank</span>
          <span className="mhead__value">{fresh ? entry.newRank : entry.oldRank}</span>
        </div>
        <button className="mbtn lab__again" onClick={onRestart} aria-label="Restart the pond" title="Restart">
          ↺
        </button>
        <div className="mbadge">
          <span className="chip chip--variety">{fresh ? 'New rules' : 'Today’s rules'}</span>
          <span className="mbadge__arc">
            {entry.n}×{entry.n} · rank {entry.oldRank} today, {entry.newRank} new
          </span>
        </div>
      </div>
      <span className="mgap mgap--head" aria-hidden="true" />

      <div className="mstats">
        <span className="mpill" aria-label={`${report.regionsDone} of ${report.totalRegions} hops placed`}>
          <span className="mpill__frog"><Frog className="cell__art" /></span>
          <b className={report.goalReached ? 'mpill__on' : ''}>{report.regionsDone}</b>
          <span className="mpill__unit">
            {fresh ? `/ ${report.totalRegions} hops` : report.regionsDone === 1 ? 'hop' : 'hops'}
          </span>
        </span>
        {!safe && (
          <span
            className={`mpill hearts${heartFx ? ` hearts--${heartFx.kind}` : ''}`}
            key={heartFx ? heartFx.nonce : 'hearts'}
            aria-label={`${hearts} of ${LAB_HEARTS} lives`}
          >
            {Array.from({ length: LAB_HEARTS }).map((_, i) => (
              <span key={i} className={`heart${i < hearts ? '' : ' heart--gone'}`} aria-hidden="true">
                <Heart full={i < hearts} />
              </span>
            ))}
          </span>
        )}
      </div>

      <span className="mgap mgap--stats" aria-hidden="true" />
      <div className="mrules" role="group" aria-label="The three rules">
        {RULE_CHIPS.map((c, i) => (
          <div key={c.id} className="rulechip">
            <RuleGlyph id={c.id} />
            <span className="rulechip__label">{labels[i]}</span>
          </div>
        ))}
      </div>

      <span className="mgap mgap--rules" aria-hidden="true" />
      <div className="playfield">
        <Board
          level={level}
          board={board}
          report={report}
          input={input}
          celebrate={pop}
          ripple={ripple}
          drumming={won}
          frogMood={mood}
          wrong={wrongCells}
          interactive={interactive}
          bloom={bloom}
        />
        <div className="coachslot">
          {line && (
            <div
              className={`coach${line.kind === 'good' ? ' coach--good' : ''}${line.kind === 'note' ? ' coach--note' : ''}`}
              role="status"
              key={line.n}
            >
              <span className="coach__mark" aria-hidden="true">
                {line.kind === 'note' ? '❤' : line.kind === 'good' ? '✓' : '✕'}
              </span>
              <span className="coach__text">{line.text}</span>
            </div>
          )}
        </div>
      </div>
      <span className="mgap mgap--board" aria-hidden="true" />

      {/* where the game keeps its tools: the switch between the two rule sets,
          and the retreat rule in a line, always on screen */}
      <div className="mtools lab__tools">
        <RulesSwitch rules={rules} onRules={onRules} />
        <span className={`lab__caption${retreatOpen && fresh ? ' lab__caption--open' : ''}`}>{caption}</span>
      </div>
      <span className="mgap mgap--bottom" aria-hidden="true" />

      {card && done && (
        <div className="wincard lab__wincard" role="dialog" aria-label="Pond crossed">
          <div className="wincard__inner">
            <div className="wincard__frog"><Frog className="cell__art" mood="happy" /></div>
            <h2>Pond crossed</h2>
            <Stars n={done.stars} className="lab__stars--big" />
            <dl className="lab__numbers">
              <div><dt>Time</dt><dd>{clock(done.time)}</dd></div>
              <div><dt>Pads laid</dt><dd>{done.pads}</dd></div>
              <div><dt>Retreats</dt><dd>{done.retreats}{!fresh || safe ? ' (free)' : ''}</dd></div>
              <div><dt>Pads lifted</dt><dd>{done.lifted}</dd></div>
              <div><dt>Slips (free)</dt><dd>{done.slips}</dd></div>
              <div><dt>Refused pads</dt><dd>{done.refused}</dd></div>
              <div><dt>Hearts lost</dt><dd>{safe ? '—' : done.heartsLost}</dd></div>
              <div><dt>Restarts</dt><dd>{done.restarts}</dd></div>
            </dl>
            <button type="button" className="btn lab__other" onClick={() => onRules(other)}>
              Play it under {other === 'today' ? 'today’s rules' : 'the new rules'}
            </button>
            <div className="controls">
              <button className="btn btn--ghost" onClick={onList}>List</button>
              {hasNext && <button className="btn btn--primary" onClick={onNext}>Next →</button>}
            </div>
          </div>
        </div>
      )}

      {failed && (
        <div className="wincard wincard--fail" role="dialog" aria-label="Out of hearts">
          <div className="wincard__inner">
            <div className="wincard__frog"><Frog className="cell__art" mood="worried" /></div>
            <h2>Out of hearts</h2>
            <p>
              {fresh
                ? `That was ${tally.current.retreats} retreat${tally.current.retreats === 1 ? '' : 's'} and ${tally.current.refused} refused pad${tally.current.refused === 1 ? '' : 's'}. Restart the pond to try it again.`
                : `That was ${tally.current.refused} refused pad${tally.current.refused === 1 ? '' : 's'}. Restart the pond to try it again.`}
            </p>
            <div className="controls">
              <button className="btn btn--ghost" onClick={onList}>List</button>
              <button className="btn btn--primary" onClick={onRestart}>Restart pond →</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
