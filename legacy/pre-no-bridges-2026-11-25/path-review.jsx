import React from 'react';
import { createRoot } from 'react-dom/client';
import Board from '../src/Board.jsx';
import { FILL, EMPTY } from '../src/engine.js';
import '../src/styles.css';
import '../src/toon.css';
import '../src/pond-ui.css';
import '../src/mosskip-layout.css';
import { mosskipBridgePath } from '../src/MosskipBoard.jsx';

const cases = [
  ['Above', 5, [2,2], [1,2]], ['Left', 5, [2,2], [2,1]],
  ['Right', 5, [2,2], [2,3]], ['Below', 5, [2,2], [3,2]],
  ['Right edge · above', 5, [2,4], [1,4]], ['Dense · above', 8, [4,4], [3,4]],
];
// Joins into the frog's tile are straight, like every other join (2026-11-23):
// they slip under Mosskip instead of bending round him.
const tests = cases.map(([label,n,start,next]) => {
  const d = mosskipBridgePath(start,next);
  if (!/^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/.test(d)) throw new Error(`Join is not straight: ${label}`);
  return label;
});
if (mosskipBridgePath([0,0],[0,1]) !== 'M0.5 0.5L1.5 0.5') throw new Error('Ordinary pad connection changed');
window.pathChecks = tests;
function Example({ spec: [label,n,start,next] }) {
  const board = Array.from({length:n},()=>Array(n).fill(EMPTY));
  for (const [r,c] of [start,next]) board[r][c] = FILL;
  const level = {n, start, goal:null, anchors:[start], regions:Array.from({length:n},(_,r)=>Array.from({length:n},(_,c)=>[r,c]))};
  return <section><h2>{label}</h2><Board sculpted level={level} board={board} report={{errors:new Set()}} interactive={false}/></section>;
}
createRoot(document.getElementById('root')).render(<div className="app--game path-review"><style>{`
body { background:#f7f2e8; overflow:auto; }
.path-review { display:grid;grid-template-columns:repeat(3,300px);gap:20px;padding:24px;width:max-content; }
.path-review h2 {font:700 18px sans-serif;color:#31584b;margin:0 0 12px;text-align:center;}
.path-review .pond {--board-w:300px;width:300px;margin:0;}
.path-review .board {width:100%;height:auto;aspect-ratio:1;}
`}</style>{cases.map(spec=><Example key={spec[0]} spec={spec}/>)}</div>);
