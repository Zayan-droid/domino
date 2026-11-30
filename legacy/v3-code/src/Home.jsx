import { useMemo, useState } from 'react';
import { ladderInfo, DAILY_UNLOCK, UNLOCK_ALL } from './ladder.js';
import { loadProgress, frontier } from './progress.js';
import { loadMeta, liveStreak, playedDailyToday, getCoins, getSkin } from './meta.js';
import { DAILY_REWARDS, STREAK_CYCLE, streakCycleDay } from './powerups.js';
import { speciesById } from './species.js';
import { Frog, Lilypad, Reeds, Dragonfly, PowerIcon } from './art.jsx';
import castSpeckle from './assets/cast/speckle.webp';
import castPip from './assets/cast/pip.webp';
import castDash from './assets/cast/dash.webp';
import { badgeFor } from './beats.js';
import fx from './feedback.js';

/* The home hub, Toon Blast's "postcard, not a menu" (ART_DIRECTION.md).

   There is no level map: the ladder never ends, so a map is a chart of ponds
   nobody can see the end of. Instead the cast stands in an illustrated pond
   scene, and there is ONE call to action — the next pond. Everything else
   (the Daily, your frogs, the league, stats) sits on the bottom bar.

   The top bar carries what you carry from pond to pond: your frog (tap it to
   pick another), the daily streak (tap it for the reward calendar), coins, and
   the settings gear. */

/* white glyphs for the bottom bar's teal buttons */
const NAV_ICONS = {
  daily: (
    <svg viewBox="0 0 100 100" aria-hidden="true"><g fill="#fff"><circle cx="50" cy="50" r="19" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <rect key={a} x="46" y="8" width="8" height="16" rx="4" transform={`rotate(${a} 50 50)`} />)}</g></svg>
  ),
  frogs: (
    <svg viewBox="0 0 100 100" aria-hidden="true"><g fill="#fff"><circle cx="31" cy="34" r="15" /><circle cx="69" cy="34" r="15" /><ellipse cx="50" cy="60" rx="38" ry="27" /></g>
      <g fill="#0B7D86"><circle cx="31" cy="34" r="6" /><circle cx="69" cy="34" r="6" /><path d="M32 64 Q50 78 68 64" fill="none" stroke="#0B7D86" strokeWidth="6" strokeLinecap="round" /></g></svg>
  ),
  home: (
    <svg viewBox="0 0 100 100" aria-hidden="true"><path fill="#fff" d="M50 12 L90 46 H78 V86 H58 V62 H42 V86 H22 V46 H10 Z" /></svg>
  ),
  league: (
    <svg viewBox="0 0 100 100" aria-hidden="true"><g fill="#fff"><path d="M28 14 H72 V40 C72 56 62 64 50 64 C38 64 28 56 28 40 Z" />
      <path d="M28 20 H14 C14 36 20 44 30 46 M72 20 H86 C86 36 80 44 70 46" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      <rect x="44" y="62" width="12" height="14" /><rect x="30" y="76" width="40" height="10" rx="4" /></g></svg>
  ),
  stats: (
    <svg viewBox="0 0 100 100" aria-hidden="true"><g fill="#fff"><rect x="14" y="50" width="18" height="36" rx="5" /><rect x="41" y="28" width="18" height="58" rx="5" /><rect x="68" y="14" width="18" height="72" rx="5" /></g></svg>
  ),
};

export default function Home({ onPlay, onDaily, onMap, onPlaytest, onHardest, onStats, onLeague, onCustomize, onTutorial }) {
  const progress = useMemo(loadProgress, []);
  const current = useMemo(() => frontier(Infinity, progress), [progress]);
  const info = ladderInfo(current + 1);
  const badge = badgeFor(info);
  const dailyOpen = UNLOCK_ALL || current + 1 >= DAILY_UNLOCK;
  const meta = useMemo(loadMeta, []);
  const streak = liveStreak(meta);
  const playedToday = playedDailyToday(meta);
  const coins = getCoins(meta);

  const hero = speciesById(getSkin());

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [snd, setSnd] = useState(() => fx.getSettings());
  const [streakOpen, setStreakOpen] = useState(false);

  let doneDays;
  let todayDay;
  if (playedToday) {
    doneDays = streakCycleDay(streak);
    todayDay = 0;
  } else {
    const prev = streakCycleDay(streak);
    if (prev >= STREAK_CYCLE) { doneDays = 0; todayDay = 1; }
    else { doneDays = prev; todayDay = prev + 1; }
  }

  const go = (fn) => () => { fx.uiTap(); setSettingsOpen(false); setStreakOpen(false); fn(); };

  return (
    <div className="home">
      {/* the painted pond: sky, far bank, water, and life in it */}
      <div className="home__scene" aria-hidden="true">
        <span className="home__sun" />
        <span className="home__cloud home__cloud--a" />
        <span className="home__cloud home__cloud--b" />
        <span className="home__bank" />
        <span className="home__water" />
        <Reeds className="home__reeds home__reeds--l" />
        <Reeds className="home__reeds home__reeds--r" />
        <Lilypad className="home__float home__float--1" />
        <Lilypad className="home__float home__float--2" />
        <Lilypad className="home__float home__float--3" />
        <span className="home__fly"><Dragonfly className="home__flyart" flying /></span>
      </div>

      <div className="home__top">
        <button className="home__avatar" onClick={go(onCustomize)} aria-label={`Your frog: ${hero.name}. Change frog`} title="Your frog">
          <Frog className="cell__art" species={hero} />
        </button>
        <div className="home__pills">
          <button
            className={`home__pill${streakOpen ? ' home__pill--on' : ''}`}
            onClick={() => { fx.uiTap(); setSettingsOpen(false); setStreakOpen((v) => !v); }}
            aria-label={`Daily streak: ${streak} day${streak === 1 ? '' : 's'}. Open rewards.`}
            aria-expanded={streakOpen}
            title="Daily streak & rewards"
          >
            <span className="home__pillicon" aria-hidden="true">🔥</span>
            <b>{streak}</b>
          </button>
          <span className="home__pill" role="status" aria-label={`${coins} coins`} title="Coins">
            <span className="home__pillicon" aria-hidden="true">🪙</span>
            <b>{coins}</b>
          </span>
        </div>
        <button
          className={`home__gear${settingsOpen ? ' home__gear--on' : ''}`}
          onClick={() => { fx.uiTap(); setStreakOpen(false); setSettingsOpen((v) => !v); }}
          aria-label="Settings"
          aria-expanded={settingsOpen}
          title="Settings"
        >
          ⚙️
        </button>

        {streakOpen && (
          <div className="streakpop home__pop" role="dialog" aria-label="Daily streak and rewards">
            <div className="streakpop__head">
              <span className="streakpop__fire" aria-hidden="true">🔥</span>
              <div className="streakpop__headtext">
                <b>{streak}-day streak</b>
                <span>
                  {playedToday
                    ? 'Reward claimed today — back tomorrow!'
                    : (streak > 0 ? 'Play today to keep it alive.' : 'Play the Daily Pond to begin.')}
                </span>
              </div>
            </div>
            <div className="streakdays" role="list">
              {DAILY_REWARDS.map((rw) => {
                const isDone = rw.day <= doneDays;
                const isToday = !playedToday && rw.day === todayDay;
                const cls = ['sday', isDone && 'sday--done', isToday && 'sday--today', rw.big && 'sday--big']
                  .filter(Boolean).join(' ');
                return (
                  <div key={rw.day} className={cls} role="listitem" title={`Day ${rw.day}: ${rw.label}`}>
                    <span className="sday__label">{rw.day}</span>
                    <span className="sday__icon" aria-hidden="true"><PowerIcon art={rw.art} icon={rw.icon} /></span>
                    {isDone && <span className="sday__check" aria-hidden="true">✓</span>}
                  </div>
                );
              })}
            </div>
            <p className="streakpop__note">A fresh reward each day — Day 7 pays one of every power-up, then the ladder starts over.</p>
            <button
              className="btn btn--primary streakpop__play"
              disabled={playedToday || !dailyOpen}
              onClick={() => { if (!playedToday && dailyOpen) { fx.uiTap(); setStreakOpen(false); onDaily(); } }}
            >
              {!dailyOpen
                ? `🔒 Opens at Pond ${DAILY_UNLOCK}`
                : playedToday ? '🌙 Daily done for today' : 'Play today’s Daily Pond →'}
            </button>
          </div>
        )}

        {settingsOpen && (
          <div className="settingsmenu home__pop home__pop--right" role="menu">
            <h4>Settings</h4>
            <div className="setrow" role="none">
              <span className="setrow__label">Sound effects</span>
              <button
                className={`toggle${snd.sound ? ' toggle--on' : ''}`}
                role="menuitemcheckbox"
                aria-checked={snd.sound}
                aria-label="Toggle sound effects"
                onClick={() => { const on = !snd.sound; fx.setSound(on); setSnd(fx.getSettings()); if (on) fx.uiTap(); }}
              />
            </div>
            <div className="setrow" role="none">
              <span className="setrow__label">Haptics</span>
              <button
                className={`toggle${snd.haptics ? ' toggle--on' : ''}`}
                role="menuitemcheckbox"
                aria-checked={snd.haptics}
                aria-label="Toggle haptics"
                onClick={() => { fx.setHaptics(!snd.haptics); setSnd(fx.getSettings()); }}
              />
            </div>
            <button className="btn btn--primary home__howto" onClick={go(onTutorial)}>How to play</button>
          </div>
        )}
      </div>

      {(settingsOpen || streakOpen) && (
        <div className="menuscrim" onClick={() => { setSettingsOpen(false); setStreakOpen(false); }} aria-hidden="true" />
      )}

      {/* the cast, staged in the scene: painted renders (tools/cut-cast.mjs),
          each standing on its own pad, Pip front and centre */}
      <div className="home__stage" aria-hidden="true">
        <div className="home__friend home__friend--l"><img className="home__frog" src={castSpeckle} alt="" draggable="false" /></div>
        <div className="home__friend home__friend--r"><img className="home__frog" src={castDash} alt="" draggable="false" /></div>
        <div className="home__hero"><img className="home__frog" src={castPip} alt="" draggable="false" /></div>
      </div>

      <div className="home__play">
        {badge && <span className={`chip chip--${badge.cls} home__badge`}>{badge.text}</span>}
        <button className="btn btn--primary home__playbtn" onClick={go(() => onPlay(current))}>
          Pond {current + 1}
        </button>
        {/* testers only: the map of every pond (Roadmap.jsx), gone with UNLOCK_ALL */}
        {UNLOCK_ALL && (
          <button className="btn btn--ghost home__mapbtn" onClick={go(onMap)}>All ponds (tester map)</button>
        )}
        {/* testers only: the playtest set (playtest.js), gone with UNLOCK_ALL */}
        {UNLOCK_ALL && onPlaytest && (
          <button className="btn btn--ghost home__mapbtn" onClick={go(onPlaytest)}>Playtest ponds</button>
        )}
        {/* testers only: the experiment ponds (experimentBank.js), gone with UNLOCK_ALL */}
        {UNLOCK_ALL && onHardest && (
          <button className="btn btn--ghost home__mapbtn" onClick={go(onHardest)}>Hardest ponds (experiment)</button>
        )}
      </div>

      <nav className="homenav" aria-label="Menu">
        <button className="homenav__btn" onClick={go(onDaily)} disabled={!dailyOpen} aria-label="Daily Pond" title="Daily Pond">
          {NAV_ICONS.daily}
        </button>
        <button className="homenav__btn" onClick={go(onCustomize)} aria-label="Your frogs" title="Frogs">
          {NAV_ICONS.frogs}
        </button>
        <button className="homenav__btn homenav__btn--on" aria-label="Home" aria-current="page" title="Home">
          {NAV_ICONS.home}
          <span className="homenav__label">Home</span>
        </button>
        <button className="homenav__btn" onClick={go(onLeague)} aria-label="League" title="League">
          {NAV_ICONS.league}
        </button>
        <button className="homenav__btn" onClick={go(onStats)} aria-label="Stats" title="Stats">
          {NAV_ICONS.stats}
        </button>
      </nav>
    </div>
  );
}
