import { Frog } from './art.jsx';
import Rich from './Rich.jsx';

/* The coach is the frog. Every line the tutorial and the guided ponds say comes
   out of the painted frog's face in a speech bubble, and the face matches the
   line: it LOOKS when it is pointing something out, grins at a hop, goes
   worried at a mistake and cheers at a crossing. A line of text in a box says
   the same words; a face saying them is the difference between instructions
   and somebody helping.

   tone  'say' (plain), 'good' (green, something went right), 'bad' (red, a rule
         broke), 'hint' (gold, the guide pointing)
   side  'top' (the tutorial: bubble hangs below the frog's level, tail left) or
         'under' (the play screen: under the board, compact) */
const MOOD = { say: 'look', good: 'happy', bad: 'worried', hint: 'look', cheer: 'cheer' };

export default function CoachBubble({ text, tone = 'say', mood, side = 'top', children, nonce, species }) {
  return (
    <div className={`cbub cbub--${tone} cbub--${side}`} role="status">
      <span className="cbub__face" key={`f${mood ?? MOOD[tone]}-${nonce ?? ''}`}>
        <Frog species={species} mood={mood ?? MOOD[tone] ?? 'idle'} className="cbub__frog" />
      </span>
      <div className="cbub__bubble" key={`b${nonce ?? text}`}>
        <span className="cbub__text"><Rich text={text} /></span>
        {children}
      </div>
    </div>
  );
}
