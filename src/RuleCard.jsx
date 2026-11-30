import { useEffect, useMemo, useState } from 'react';
import Board from './Board.jsx';
import Rich from './Rich.jsx';
import RuleFx from './RuleFx.jsx';
import { FILL, MARK, makeBoard, analyze } from './engine.js';
import './flashcard.css';

/**
 * A rule's flash card (Tutorial.jsx, tutorialLessons.js CARDS): the rule in a
 * title and one line, and a tiny board that plays it, done right, on a loop —
 * the pond's own patches, pads and crosses, so what the card shows is what the
 * pond will look like. It flips in over the tutorial, and flips away on
 * "Got it" (Meowdoku's rule popups close on "Get it").
 */
export default function RuleCard({ card, index, total, leaving, first, onGo }) {
  const [f, setF] = useState(0);
  useEffect(() => {
    let k = 0;
    let timer = null;
    const next = () => {
      setF(k);
      const at = card.frames[k].t;
      const then = k + 1 < card.frames.length ? card.frames[k + 1].t : card.loop;
      k = (k + 1) % card.frames.length;
      timer = setTimeout(next, then - at);
    };
    next();
    return () => clearTimeout(timer);
  }, [card]);

  const frame = card.frames[f] ?? {};
  const level = card.board;
  const board = useMemo(() => {
    const b = makeBoard(level);
    (frame.pads ?? []).forEach(([r, c]) => { b[r][c] = FILL; });
    (frame.marks ?? []).forEach(([r, c]) => { b[r][c] = MARK; });
    return b;
  }, [level, frame]);
  const report = useMemo(() => analyze(level, board), [level, board]);

  return (
    <div className={`fcard${leaving ? ' fcard--out' : ''}${first ? ' fcard--first' : ''}`} role="dialog" aria-modal="true" aria-labelledby="fcard-title">
      <div className="fcard__card">
        <p className="fcard__eyebrow">Rule {index + 1} of {total}</p>
        <h2 id="fcard-title" className="fcard__title">{card.title}</h2>
        <div className="fcard__pond" style={{ '--rw': `${level.n === 2 ? 150 : 204}px` }}>
          <Board
            sculpted
            frogSpecies="classic"
            level={level}
            board={board}
            report={report}
            interactive={false}
            overlay={<RuleFx fx={frame.fx ?? []} n={level.n} />}
          />
        </div>
        <p className="fcard__line"><Rich text={card.line} /></p>
        <button className="btn btn--primary fcard__go" onClick={onGo} disabled={leaving}>Got it</button>
      </div>
    </div>
  );
}
