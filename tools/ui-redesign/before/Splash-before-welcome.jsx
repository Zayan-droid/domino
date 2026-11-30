import { useEffect } from 'react';
import { Frog, Lilypad } from './art.jsx';

/* Branded intro. Auto-advances after a beat, or on tap/keypress. */
export default function Splash({ onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2200);
    const key = () => onDone();
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); window.removeEventListener('keydown', key); };
  }, [onDone]);

  return (
    <div className="splash" onClick={onDone} role="button" tabIndex={0} aria-label="Start">
      <div className="splash__pads" aria-hidden="true">
        <Lilypad className="splash__pad splash__pad--1" />
        <Lilypad className="splash__pad splash__pad--2" />
        <Lilypad className="splash__pad splash__pad--3" />
      </div>

      <div className="splash__inner">
        <div className="splash__frog"><Frog className="cell__art" /></div>
        <h1 className="splash__title">Domino Path</h1>
        {/* Not the pond COUNT. "230 ponds" is a boast to someone who already
            loves the game and a workload to someone who has not played it yet,
            and the second person is the one reading this screen. */}
        <p className="splash__tag">A quiet pond, one hop at a time.</p>
      </div>

      <div className="splash__hint">tap to begin</div>
    </div>
  );
}
