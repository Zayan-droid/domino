import { memo, useId, useMemo } from 'react';
import { regionContours, regionSeams } from './boardContours.js';
import { TINTS } from './tints.js';
import { FILL } from './engine.js';
import pieces from './assets/board-mosskip/pieces.png';
import lilyPad from './assets/lily/pad-shadow.webp';
import { PAD_ASSETS } from './PadAssets.jsx';
import './mosskip-board.css';

// Static per-level surface. Keep unique tint assignments even on large boards.
export const MosskipRegions = memo(function MosskipRegions({ level, tints }) {
  const id = useId();
  const regions=useMemo(()=>level.regions.map(cells=>({d:regionContours(cells,.14),seams:regionSeams(cells)})),[level]);
  return <svg className="mosskip-regions" viewBox={`0 0 ${level.n} ${level.n}`} aria-hidden="true">
    {regions.map(({d,seams},i)=><g key={i} style={{ '--patch': TINTS[tints[i]] }}>
      <defs>
        <clipPath id={`${id}-clip-${i}`}><path d={d} clipRule="evenodd" /></clipPath>
      </defs>
      <path d={d} fill="var(--patch)" className="mosskip-region-base" fillRule="evenodd" />
      <path d={seams} className="mosskip-region-seams" clipPath={`url(#${id}-clip-${i})`} vectorEffect="non-scaling-stroke" />
      <path d={d} className="mosskip-region-channel" vectorEffect="non-scaling-stroke" />
    </g>)}
  </svg>;
});

// Every join is straight, pad centre to pad centre — the frog's included. A
// join into the frog's tile runs on over his tile and slips under Mosskip:
// he is drawn above the joins, his tile below them (mosskip-board.css).
export function mosskipBridgePath(from, to) {
  return `M${from[1] + .5} ${from[0] + .5}L${to[1] + .5} ${to[0] + .5}`;
}

export const MosskipBridges = memo(function MosskipBridges({ board, n, rmap }) {
  const lines=[];
  for(let r=0;r<n;r++) for(let c=0;c<n;c++) {
    if(board[r]?.[c]!==FILL || !rmap.has(`${r},${c}`)) continue;
    for(const [dr,dc] of [[0,1],[1,0]]) if(board[r+dr]?.[c+dc]===FILL && rmap.has(`${r+dr},${c+dc}`))
      lines.push(<path key={`${r},${c},${dr}`} d={mosskipBridgePath([r,c], [r+dr,c+dc])} />);
  }
  return <svg className="mosskip-bridges" viewBox={`0 0 ${n} ${n}`} aria-hidden="true">
    <g className="mosskip-bridges__shadow">{lines}</g><g className="mosskip-bridges__body">{lines}</g><g className="mosskip-bridges__shine">{lines}</g>
  </svg>;
});

export function MosskipPiece({ type='pad', className='', padVariant=0 }) {
  if (type === 'pad') return <img src={PAD_ASSETS[padVariant]?.src ?? lilyPad} data-pad={PAD_ASSETS[padVariant]?.name} className={`mosskip-piece ${className}`} alt="" aria-hidden="true" draggable="false" />;
  const index=type==='pad'?0:type==='open'?1:2;
  return <svg className={`mosskip-piece ${className}`} viewBox={`${index*720} 0 720 720`} aria-hidden="true" style={{overflow:'hidden'}}>
    <image href={pieces} width="2160" height="720" />
  </svg>;
}
