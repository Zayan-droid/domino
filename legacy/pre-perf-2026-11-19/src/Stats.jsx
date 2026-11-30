import { computeStats, loadMeta, ACHIEVEMENTS } from './meta.js';
import { arcName } from './ladder.js';
import fx from './feedback.js';
import { BackGlyph, UiIcon } from './art.jsx';
import ScreenIntro from './ScreenIntro.jsx';

/** The progress hub — completion, stars, streaks, per-arc bars, achievements. */
export default function Stats({ onBack }) {
  const m = loadMeta();
  const s = computeStats(m);
  const unlocked = new Set(m.ach);

  return (
    <div className="screen">
      <header className="screen__head">
        <button className="screen__back" onClick={() => { fx.uiTap(); onBack(); }} aria-label="Back home"><BackGlyph /></button>
        <span className="screen__title">Stats</span>
      </header>

      <div className="screen__body">
        <div className="screen__inner">
          <ScreenIntro icon="icons/nav-stats" eyebrow="Your field journal" title="Every hop counts">
            Little crossings. Big adventures.
          </ScreenIntro>
          <div className="panelcard">
            <div className="statgrid">
              <div className="stat"><b>{s.solved}</b><span>Ponds crossed</span></div>
              <div className="stat"><b>{s.furthest}</b><span>Furthest pond</span></div>
              <div className="stat"><b>{s.perfect}</b><span>Three-star</span></div>
              <div className="stat"><b>{s.starPips}</b><span>Stars earned</span></div>
              <div className="stat"><b>{s.streak}</b><span>Day streak</span></div>
              <div className="stat"><b>{s.best}</b><span>Best streak</span></div>
              <div className="stat stat--wide"><b>×{s.maxCombo}</b><span>Biggest combo</span></div>
            </div>
          </div>

          <div className="panelcard">
            <h3>Arcs</h3>
            {Object.keys(s.perArc).map(Number).map((i) => {
              const arc = arcName(i);
              const a = s.perArc[i];
              const p = a.total ? Math.round((a.done / a.total) * 100) : 0;
              return (
                <div className="arcrow" key={i}>
                  <span className="arcrow__name">{arc.name}</span>
                  <div className="progbar"><div className="progbar__fill" style={{ width: `${p}%` }} /></div>
                  <span className="arcrow__n">{a.done}/{a.total}</span>
                </div>
              );
            })}
          </div>

          <div className="panelcard">
            <h3>Achievements · {unlocked.size}/{ACHIEVEMENTS.length}</h3>
            <div className="achgrid">
              {ACHIEVEMENTS.map((a) => {
                const on = unlocked.has(a.id);
                return (
                  <div className={`ach${on ? '' : ' ach--locked'}`} key={a.id} title={a.desc}>
                    <span className="ach__icon" aria-hidden="true"><UiIcon name={`ach/${a.id}`} /></span>
                    <span className="ach__name">{a.name}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
