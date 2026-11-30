import { useState } from 'react';
import { SKINS, THEMES, isUnlocked, applyCosmetics } from './cosmetics.js';
import { getSkin, getTheme, setSkin, setTheme } from './meta.js';
import { loadProgress } from './progress.js';
import { Frog } from './art.jsx';
import fx from './feedback.js';

/** Wardrobe + settings — pick your frog from the cast & a pond theme (unlocked by
 *  crossing ponds) and toggle sound/haptics. Everything applies live. */
export default function Customize({ onBack }) {
  const solved = loadProgress().done.length;
  const [skin, setSkinState] = useState(getSkin());
  const [theme, setThemeState] = useState(getTheme());
  const [snd, setSnd] = useState(() => fx.getSettings());

  function pickSkin(id) { setSkin(id); setSkinState(id); applyCosmetics(); fx.uiTap(); }
  function pickTheme(id) { setTheme(id); setThemeState(id); applyCosmetics(); fx.uiTap(); }

  return (
    <div className="screen">
      <header className="screen__head">
        <button className="screen__back" onClick={() => { fx.uiTap(); onBack(); }} aria-label="Back home">‹</button>
        <span className="screen__title">Customize</span>
      </header>

      <div className="screen__body">
        <div className="screen__inner">
          <div className="panelcard">
            <h3>Your frog</h3>
            <div className="pickgrid">
              {SKINS.map((sk) => {
                const on = sk.id === skin;
                const unlocked = isUnlocked(sk, solved);
                return (
                  <button
                    key={sk.id}
                    className={`pick pick--frog${on ? ' pick--on' : ''}`}
                    disabled={!unlocked}
                    onClick={() => unlocked && pickSkin(sk.id)}
                    aria-label={`${sk.name}, ${sk.species}`}
                  >
                    <span className="pick__swatch pick__swatch--frog"><Frog species={sk.id} /></span>
                    <span className="pick__name">{sk.name}</span>
                    <span className="pick__kind">{sk.species}</span>
                    {on && <span className="pick__on" aria-hidden="true">✓</span>}
                    {!unlocked && <span className="pick__lock"><span>{sk.unlock} ponds</span></span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panelcard">
            <h3>Pond themes</h3>
            <div className="pickgrid">
              {THEMES.map((th) => {
                const on = th.id === theme;
                const unlocked = isUnlocked(th, solved);
                return (
                  <button
                    key={th.id}
                    className={`pick${on ? ' pick--on' : ''}`}
                    disabled={!unlocked}
                    onClick={() => unlocked && pickTheme(th.id)}
                    aria-label={th.name}
                  >
                    <span className="pick__swatch" style={{ background: th.swatch }} />
                    <span className="pick__name">{th.name}</span>
                    {on && <span className="pick__on" aria-hidden="true">✓</span>}
                    {!unlocked && <span className="pick__lock"><span>{th.unlock} ponds</span></span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panelcard">
            <h3>Sound &amp; feel</h3>
            <div className="setrow">
              <span className="setrow__label">Sound effects</span>
              <button
                className={`toggle${snd.sound ? ' toggle--on' : ''}`}
                aria-pressed={snd.sound}
                aria-label="Toggle sound effects"
                onClick={() => { fx.setSound(!snd.sound); setSnd(fx.getSettings()); if (!snd.sound) fx.uiTap(); }}
              />
            </div>
            <div className="setrow">
              <span className="setrow__label">Haptics (vibration)</span>
              <button
                className={`toggle${snd.haptics ? ' toggle--on' : ''}`}
                aria-pressed={snd.haptics}
                aria-label="Toggle haptics"
                onClick={() => { fx.setHaptics(!snd.haptics); setSnd(fx.getSettings()); }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
