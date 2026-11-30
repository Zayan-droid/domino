/* Domino Path — the LITS lab (?lab=lits). The classic LITS logic puzzle, whole,
   as a prototype next to the game.
   -----------------------------------------------------------------------------
   A list of 30 levels (six per rank R1–R5, src/litsBank.js) and a play screen.
   Rules and grading live in src/litsEngine.js. Like the other lab it keeps its
   own save key and touches nothing the game saves.

   Input, as in the usual LITS apps: a tap cycles a cell blank → shaded → dot →
   blank, and a drag paints whatever the first cell became. A dot is the
   player's own note that a cell stays blank; it never counts as shading.

   What the board says while you play: a region over four cells, or a shaded
   2×2, shows red at once — those are wrong whatever comes next. A region with
   exactly four shaded cells takes its piece's colour (L, I, T, S). The other
   two rules (twins touching, one connected group) can only be judged once
   every region has its piece; then the board is either solved or the breaks
   are named and shown. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { BackArrow } from './art.jsx';
import fx from './feedback.js';
import { SHAPES, parseLevel, check } from './litsEngine.js';
import { LITS_BANK } from './litsBank.js';
import './lab.css';
import './lits.css';

const SAVE = 'dominopath.lits.v1';
const EMPTY = 0, SHADE = 1, DOT = 2;

const RANK_NOTES = {
  1: 'Basics only: what fits, what every option shares, no 2×2.',
  2: 'One short “what if” — a guess that breaks on the very next step.',
  3: 'A “what if” followed a few steps before it breaks.',
  4: 'A “what if” followed all the way through.',
  5: 'A “what if” inside a “what if”.',
};

const BROKEN = {
  count: 'A region has more than four shaded cells.',
  piece: 'A region’s four shaded cells don’t join into one piece.',
  square: 'Shading fills a 2×2 block.',
  twins: 'Two pieces of the same shape touch.',
  split: 'The shading isn’t one connected group.',
};

function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE)) || { solved: {} }; } catch { return { solved: {} }; }
}
function writeSave(s) {
  try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch { /* private mode */ }
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function LitsGame({ onExit }) {
  const [save, setSave] = useState(loadSave);
  const [open, setOpen] = useState(null);   // index into LITS_BANK; null = the list
  const [attempt, setAttempt] = useState(0);

  function openLevel(i) {
    fx.uiTap();
    setAttempt((a) => a + 1);
    setOpen(i);
  }

  function solved(id, secs) {
    setSave((s) => {
      const best = s.solved[id];
      const next = { ...s, solved: { ...s.solved, [id]: best == null ? secs : Math.min(best, secs) } };
      writeSave(next);
      return next;
    });
  }

  if (open === null) {
    return (
      <LitsList
        save={save}
        onOpen={openLevel}
        onExit={onExit}
        onClear={() => { fx.uiTap(); const s = { solved: {} }; writeSave(s); setSave(s); }}
      />
    );
  }
  return (
    <LitsLevel
      key={`${open}-${attempt}`}
      entry={LITS_BANK[open]}
      number={open + 1}
      hasNext={open + 1 < LITS_BANK.length}
      onList={() => { fx.uiTap(); setOpen(null); }}
      onNext={() => openLevel(open + 1)}
      onSolved={solved}
    />
  );
}

/* --------------------------------------------------------------- the rules */

function Rules() {
  return (
    <ol className="lab__rules lits__rules">
      <li><b>One piece per region.</b> Shade exactly four cells in every outlined region, joined edge to edge — an L, I, T or S.</li>
      <li><b>One group.</b> All the shaded cells on the board join up edge to edge.</li>
      <li><b>No 2×2.</b> Four shaded cells never fill a square.</li>
      <li><b>No twins touching.</b> Two pieces of the same shape — turned or flipped still counts — never share an edge.</li>
    </ol>
  );
}

/* ---------------------------------------------------------------- the list */

function LitsList({ save, onOpen, onExit, onClear }) {
  const done = LITS_BANK.filter((e) => save.solved[e.id] != null).length;
  return (
    <div className="lab lits">
      <div className="lab__top">
        <button className="mbtn" onClick={() => { fx.uiTap(); onExit(); }} aria-label="Leave the lab" title="Back to the game">
          <BackArrow className="mbtn__icon" />
        </button>
        <div>
          <h1 className="lab__title">Lab · LITS</h1>
          <p className="lab__sub">{done} of {LITS_BANK.length} solved. A prototype — nothing here touches your progress.</p>
        </div>
      </div>

      <div className="lab__panel">
        <Rules />
        <p className="lits__how">Tap a cell to shade it, again to dot it (your note that it stays blank), again to clear it. Drag to paint.</p>
      </div>

      {[1, 2, 3, 4, 5].map((rank) => {
        const levels = LITS_BANK.map((e, i) => [e, i]).filter(([e]) => e.rank === rank);
        if (!levels.length) return null;
        return (
          <section key={rank} className="lab__section">
            <h2 className="lab__h">Rank {rank}</h2>
            <p className="lab__note">{RANK_NOTES[rank]}</p>
            <div className="lab__grid">
              {levels.map(([e, i]) => {
                const best = save.solved[e.id];
                return (
                  <button key={e.id} type="button" className="lab__card" onClick={() => onOpen(i)}>
                    <span className={`lab__num${best != null ? ' lits__num--done' : ''}`}>{i + 1}</span>
                    <span className="lab__size">{e.n}×{e.n}</span>
                    <span className="lab__rank">
                      {best != null ? <>Solved · best {clock(best)}</> : <>Rank {e.rank} · rating {e.rating}</>}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      {done > 0 && (
        <button type="button" className="btn btn--ghost lab__clear" onClick={onClear}>Clear LITS results</button>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- one level */

function LitsLevel({ entry, number, hasNext, onList, onNext, onSolved }) {
  const level = useMemo(() => parseLevel(entry), [entry]);
  const { n, region } = level;
  const N = n * n;

  const [cells, setCells] = useState(() => new Array(N).fill(EMPTY));
  const [history, setHistory] = useState([]);
  const [secs, setSecs] = useState(0);
  const [won, setWon] = useState(false);

  const shaded = useMemo(() => cells.flatMap((v, i) => (v === SHADE ? [i] : [])), [cells]);
  const report = useMemo(() => check(level, shaded), [level, shaded]);

  // live: always wrong whatever comes next. Once full: everything.
  const shown = useMemo(
    () => report.errors.filter((e) => report.full || e.rule === 'count' || e.rule === 'square'),
    [report],
  );
  const bad = useMemo(() => new Set(shown.flatMap((e) => e.cells)), [shown]);
  const rules = [...new Set(shown.map((e) => e.rule))];

  // the shape each region's piece has, once it has exactly four joined cells
  const pieceShape = useMemo(() => level.regions.map((rc) => {
    const s = rc.filter((i) => cells[i] === SHADE);
    return s.length === 4 ? report.shapeOfRegion[region[s[0]]] : -1;
  }), [level, cells, report, region]);

  useEffect(() => {
    if (won) return undefined;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won]);

  useEffect(() => {
    if (report.solved && !won) {
      setWon(true);
      fx.win();
      onSolved(entry.id, secs);
    } else if (report.full && !report.solved) {
      fx.error();
    }
    // the error sound once per arrival at a full, wrong board
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.solved, report.full]);

  /* ---- input: tap cycles, drag paints the state the first cell became */
  const drag = useRef(null);   // { to, touched:Set } while a pointer is down
  const live = useRef(cells);
  live.current = cells;

  function apply(i, to) {
    const cur = live.current;
    if (cur[i] === to) return;
    const next = cur.slice();
    next[i] = to;
    live.current = next;
    setCells(next);
    if (to === SHADE) fx.paint();
    else if (to === DOT) fx.mark();
    else fx.clearCell();
  }

  function down(i, e) {
    if (won) return;
    e.preventDefault();
    const cur = live.current[i];
    const to = e.button === 2 ? (cur === DOT ? EMPTY : DOT) : (cur + 1) % 3;
    setHistory((h) => [...h, live.current]);
    drag.current = { to, touched: new Set([i]) };
    apply(i, to);
  }

  function cellAt(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const i = el?.closest?.('[data-cell]')?.dataset.cell;
    return i == null ? -1 : Number(i);
  }

  function move(e) {
    const d = drag.current;
    if (!d) return;
    const i = cellAt(e);
    if (i < 0 || d.touched.has(i)) return;
    d.touched.add(i);
    apply(i, d.to);
  }

  useEffect(() => {
    const up = () => { drag.current = null; };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);

  function undo() {
    if (!history.length || won) return;
    fx.uiTap();
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    live.current = prev;
    setCells(prev);
  }

  function clearAll() {
    if (won || cells.every((v) => v === EMPTY)) return;
    fx.uiTap();
    setHistory((h) => [...h, live.current]);
    const blank = new Array(N).fill(EMPTY);
    live.current = blank;
    setCells(blank);
  }

  const edge = (i, j) => j < 0 || region[j] !== region[i];

  return (
    <div className="lits-play">
      <div className="lits-play__head">
        <button className="mbtn" onClick={onList} aria-label="Back to the list" title="Back to the list">
          <BackArrow className="mbtn__icon" />
        </button>
        <div className="lits-play__title">
          <b>Level {number}</b>
          <span>Rank {entry.rank} · {n}×{n}</span>
        </div>
        <div className="lits-play__clock" aria-label="Time">{clock(secs)}</div>
      </div>

      <div className="lits-play__status" aria-live="polite">
        {won ? (
          <span className="lits-play__ok">Solved in {clock(secs)}.</span>
        ) : rules.length ? (
          rules.map((r) => <span key={r} className="lits-play__bad">{BROKEN[r]}</span>)
        ) : (
          <span>Shade one L, I, T or S in every region.</span>
        )}
      </div>

      <div
        className={`lits-board${won ? ' lits-board--won' : ''}`}
        style={{ '--n': n }}
        onPointerMove={move}
        onContextMenu={(e) => e.preventDefault()}
      >
        {cells.map((v, i) => {
          const r = (i / n) | 0, c = i % n;
          const sh = v === SHADE ? pieceShape[region[i]] : -1;
          const cls = [
            'lits-cell',
            v === SHADE && 'lits-cell--on',
            v === DOT && 'lits-cell--dot',
            sh >= 0 && `lits-cell--${SHAPES[sh]}`,
            bad.has(i) && 'lits-cell--bad',
            edge(i, r > 0 ? i - n : -1) && 'lits-cell--t',
            edge(i, c < n - 1 ? i + 1 : -1) && 'lits-cell--r',
            edge(i, r < n - 1 ? i + n : -1) && 'lits-cell--b',
            edge(i, c > 0 ? i - 1 : -1) && 'lits-cell--l',
          ].filter(Boolean).join(' ');
          return (
            <div
              key={i}
              data-cell={i}
              className={cls}
              onPointerDown={(e) => down(i, e)}
              role="button"
              aria-label={`Row ${r + 1}, column ${c + 1}: ${v === SHADE ? 'shaded' : v === DOT ? 'dot' : 'blank'}`}
            >
              {sh >= 0 && <span className="lits-cell__tag">{SHAPES[sh]}</span>}
            </div>
          );
        })}
      </div>

      <div className="lits-play__tools">
        <button type="button" className="btn btn--ghost" onClick={undo} disabled={!history.length || won}>Undo</button>
        <button type="button" className="btn btn--ghost" onClick={clearAll} disabled={won}>Clear</button>
      </div>

      <details className="lits-play__rules">
        <summary>The rules</summary>
        <Rules />
      </details>

      {won && (
        <div className="lits-win" role="dialog" aria-label="Solved">
          <div className="lits-win__card">
            <h2>Solved!</h2>
            <p>Level {number} · Rank {entry.rank} · {clock(secs)}</p>
            <div className="lits-win__row">
              <button type="button" className="btn btn--ghost" onClick={onList}>All levels</button>
              {hasNext && <button type="button" className="btn btn--primary" onClick={onNext}>Next level</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
