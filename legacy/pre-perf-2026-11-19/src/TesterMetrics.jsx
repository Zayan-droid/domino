import { useMemo } from 'react';
import { loadLadder, maxStrategyAt, minStrategyAt } from './ladder.js';

/* For testers, not players: what the ladder dealt and why, under the pond header,
   so a run of ponds can be tracked against the DDA. Switched by TESTER_METRICS in
   ladder.js.

     line 1  the board: kind, rank R1–R5, tier (N / H), the strategy it was dealt
             at, its rating, its size and the pads the player has to find
     line 2  the DDA as it stands: hidden strategy and its range at this pond,
             clean wins and fails in a row, the pre-pad, and the board id

   The DDA line is re-read after a win, since noteWin moves it. */
export default function TesterMetrics({ level, won }) {
  const dda = useMemo(() => {
    const st = loadLadder();
    return { s: st.strategy, wins: st.cleanWins, fails: st.fails };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.puzzleId, won]);

  const n = level.n;
  const cell = ([r, c]) => r * n + c;
  const anchors = new Set((level.anchors ?? []).map(cell));
  const locked = new Set((level.lilies ?? []).map(cell));
  locked.delete(cell(level.goal));
  const find = level.solution.filter((x) => !anchors.has(cell(x)) && !locked.has(cell(x))).length;

  // the v4 play test is played blind: no rank or numbers on screen to lean on
  if (level.playtest?.group) return null;

  const kind = level.playtest ? 'playtest'
    : level.fish ? 'golden fish'
    : level.L == null ? 'daily'
    : level.variety ? `variety/${level.variety}`
    : level.kind ?? '?';
  const range = level.L != null ? ` (${minStrategyAt(level.L)}–${maxStrategyAt(level.L)})` : '';

  return (
    <div className="tmetrics" aria-label="Tester metrics">
      <div className="tmetrics__row">
        <b>R{level.rank}</b>
        {/* Super Hard and special ponds come from their own banks, not a DDA
            strategy, so they have no tier or strategy to show */}
        {level.strategy > 0 && <span>{level.tier2 === 'H' ? 'HARD tier' : 'N tier'}</span>}
        {level.strategy > 0 && <span>dealt s{level.strategy}</span>}
        <span>rating {level.rating}</span>
        {/* v4 banks: rank 1 See it … 4 Boss, thinking moves, score (DIFFICULTY_V4.md) */}
        {level.v4 && <span>v4 rank {level.v4[0]} · L {level.v4[1]} · score {level.v4[2]}</span>}
        <span>{kind}</span>
        <span>{n}×{n}</span>
      </div>
      <div className="tmetrics__row">
        <span>DDA s{dda.s}{range}</span>
        <span>wins {dda.wins}</span>
        <span>fails {dda.fails}</span>
        <span>{level.solution.length / 2} hops · {locked.size} locked · find {find}</span>
        {level.prePad && <span>pre-pad: {level.prePadReason ?? 'yes'}</span>}
        <span className="tmetrics__id">{level.puzzleId}</span>
      </div>
    </div>
  );
}
