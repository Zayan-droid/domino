import { useEffect, useMemo, useRef, useState } from 'react';
import { ladderInfo, DAILY_UNLOCK, UNLOCK_ALL } from './ladder.js';
import { DEV_MODE, DEV_SWITCHED, switchDevMode } from './devmode.js';
import { loadProgress, frontier } from './progress.js';
import { loadMeta, liveStreak, playedDailyToday, getCoins, getSkin } from './meta.js';
import { DAILY_REWARDS, STREAK_CYCLE, streakCycleDay } from './powerups.js';
import { speciesById } from './species.js';
import { Frog, Lilypad, Reeds, Dragonfly, PowerIcon, UiIcon, heroArt, faceArt } from './art.jsx';
import { badgeFor } from './beats.js';
import { unclaimedPrize } from './league.js';
import fx from './feedback.js';
import { onBack } from './backButton.js';
import {
  strictMode, setStrictMode, testerName, setTesterName, loadLogs, clearLogs, exportLogs,
  pointerRecording, setPointerRecording, isComputer, queueCount, flushQueue,
} from './playlog.js';

import rollerCoaster from './assets/backdrops/roller-coaster.webp';
import circusCannon from './assets/backdrops/circus-cannon.webp';
import desertLandYacht from './assets/backdrops/desert-land-yacht.webp';
import clocktowerBell from './assets/backdrops/clocktower-bell.webp';
import giantBubbleWorkshop from './assets/backdrops/giant-bubble-workshop.webp';
import potteryWheelMishap from './assets/backdrops/pottery-wheel-mishap.webp';
import pancakeFlippingMachine from './assets/backdrops/pancake-flipping-machine.webp';
import iceCurlingPrank from './assets/backdrops/ice-curling-prank.webp';

// testers and developers: seven quick taps on the scene switch developer mode
// (devmode.js) on or off. A pause longer than TAP_GAP_MS starts the count over.
const DEV_TAPS = 7;
const TAP_GAP_MS = 700;
// the "Developer mode on / off" note after the switch's reload, shown once
let devNote = DEV_SWITCHED;

// the two friends either side: the first two of these that aren't your frog
const FRIENDS = ['gold', 'coral', 'lagoon'];

/* The painted backdrop behind Home (Toon Blast's episode art: one portrait
   painting, 1:2). `frogs` says how the cast gets into it:
     'painted'  the frogs are part of the painting — Pip, Boris and Indi stand
                on its pads — so the layered cut-outs below are not drawn (they
                would double up), and the equipped skin does not show here
     'layered'  a painting with EMPTY pads: the cut-outs (assets/cast) stand
                on it, so skins and the bob animation work as before
   null falls back to the CSS-drawn pond.
   The activity scenes (frogs/activity-scenes) take turns: one is picked each
   time the game opens, never the same one twice in a row. */
const SCENES = [
  rollerCoaster, circusCannon, desertLandYacht, clocktowerBell,
  giantBubbleWorkshop, potteryWheelMishap, pancakeFlippingMachine, iceCurlingPrank,
];
const SCENE_KEY = 'dominopath.scene.v1';
function pickScene() {
  let last = -1;
  try { last = Number(localStorage.getItem(SCENE_KEY) ?? -1); } catch { /* no storage */ }
  const fresh = !(last >= 0 && last < SCENES.length);
  let i = Math.floor(Math.random() * (fresh ? SCENES.length : SCENES.length - 1));
  if (!fresh && i >= last) i += 1;
  try { localStorage.setItem(SCENE_KEY, String(i)); } catch { /* no storage */ }
  return SCENES[i];
}
const BACKDROP = { src: pickScene(), frogs: 'painted' };

/* The painting is a ~300 KB, 886×1773 image: decoded the moment Home mounts,
   it held Home's first frame back (or drew in late). App asks for it while the
   welcome screen waits for its tap, so Home opens with it already decoded. The
   Image is kept so the decoded copy stays cached. */
let warmed = null;
export function warmHome() {
  if (warmed || !BACKDROP?.src) return;
  warmed = new Image();
  warmed.decoding = 'async';
  warmed.src = BACKDROP.src;
  warmed.decode?.().catch(() => {});
}

/* The home hub, Toon Blast's "postcard, not a menu" (ART_DIRECTION.md).

   There is no level map: the ladder never ends, so a map is a chart of ponds
   nobody can see the end of. Instead the cast stands in an illustrated pond
   scene, and there is ONE call to action — the next pond. Everything else
   (the Daily, your frogs, the league, stats) sits on the bottom bar.

   The top bar carries what you carry from pond to pond: your frog (tap it to
   pick another), the daily streak (tap it for the reward calendar), coins, and
   the settings gear. */

const NAV_ICONS = {
  daily: <UiIcon name="icons/nav-daily" className="glyph" />,
  home: <UiIcon name="icons/nav-home" className="glyph" />,
  league: <UiIcon name="icons/nav-league" className="glyph" />,
  stats: <UiIcon name="icons/nav-stats" className="glyph" />,
};

/* The top HUD is separate glass capsules: the avatar, the streak and the coins
   (their 3D flame and lily-pad coin overhang each capsule's left end), and a
   free-standing gear. No icon sits on a disc any more. */
const TOP_ICONS = {
  flame: <UiIcon name="icons/flame" />,
  coin: <UiIcon name="icons/coin" />,
  gear: <UiIcon name="icons/gear" className="glyph" />,
};

export default function Home({ onPlay, onDaily, onMap, onPlaytest, onV4Test, onHardest, onTen, onStats, onLeague, onCustomize, onTutorial }) {
  const progress = useMemo(loadProgress, []);
  const current = useMemo(() => frontier(Infinity, progress), [progress]);
  const info = ladderInfo(current + 1);
  const badge = badgeFor(info);
  const dailyOpen = UNLOCK_ALL || current + 1 >= DAILY_UNLOCK;
  const meta = useMemo(loadMeta, []);
  const streak = liveStreak(meta);
  const playedToday = playedDailyToday(meta);
  const coins = getCoins(meta);
  // news on the League tab: a finished day's prize still waiting to be taken
  const leagueNews = useMemo(() => !!unclaimedPrize(), []);

  const hero = speciesById(getSkin());
  const [friendL, friendR] = FRIENDS.filter((id) => id !== hero.id);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef(null);
  useEffect(() => {
    if (!settingsOpen) return;
    const previous = document.activeElement;
    const card = settingsRef.current;
    card?.querySelector('button')?.focus();
    const key = (event) => {
      if (event.key === 'Escape') setSettingsOpen(false);
      if (event.key !== 'Tab' || !card) return;
      const controls = [...card.querySelectorAll('button:not(:disabled)')];
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', key);
    // Android's back button closes the sheet, the way Escape does
    const off = onBack(() => { setSettingsOpen(false); return true; });
    return () => { off(); document.removeEventListener('keydown', key); previous?.focus(); };
  }, [settingsOpen]);
  const [snd, setSnd] = useState(() => fx.getSettings());
  const [streakOpen, setStreakOpen] = useState(false);
  // testers only: the strict-mode / play-log sheet (playlog.js)
  const [testerOpen, setTesterOpen] = useState(false);
  // …and Android's back button closes either of them too
  useEffect(() => {
    if (!streakOpen && !testerOpen) return undefined;
    return onBack(() => { setStreakOpen(false); setTesterOpen(false); return true; });
  }, [streakOpen, testerOpen]);
  const taps = useRef({ n: 0, at: 0 });
  function tapScene() {
    const now = Date.now();
    const t = taps.current;
    t.n = now - t.at < TAP_GAP_MS ? t.n + 1 : 1;
    t.at = now;
    if (t.n < DEV_TAPS) return;
    t.n = 0;
    fx.uiTap();
    switchDevMode(!DEV_MODE);
  }
  const [note, setNote] = useState(() => devNote);
  useEffect(() => {
    devNote = null;
    if (!note) return undefined;
    const t = setTimeout(() => setNote(null), 2400);
    return () => clearTimeout(t);
  }, [note]);
  const [strict, setStrict] = useState(strictMode);
  const [tname, setTname] = useState(testerName);
  const [logCount, setLogCount] = useState(() => loadLogs().length);
  const [trail, setTrail] = useState(pointerRecording);
  const [waiting, setWaiting] = useState(queueCount);
  const [sending, setSending] = useState(false);
  async function sendNow() {
    fx.uiTap();
    setSending(true);
    await flushQueue();
    setSending(false);
    setWaiting(queueCount());
  }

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
      <div className={`home__scene${BACKDROP ? ' home__scene--painted' : ''}`} aria-hidden="true">
        {BACKDROP && <img className="home__painting" src={BACKDROP.src} alt="" draggable="false" />}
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
          <span className="home__avatarface"><Frog className="cell__art" species={hero} /></span>
        </button>
        <button
          className={`home__stat${streakOpen ? ' home__stat--on' : ''}`}
          onClick={() => { fx.uiTap(); setSettingsOpen(false); setStreakOpen((v) => !v); }}
          aria-label={`Daily streak: ${streak} day${streak === 1 ? '' : 's'}. Open rewards.`}
          aria-expanded={streakOpen}
          title="Daily streak & rewards"
        >
          <span className="home__staticon">{TOP_ICONS.flame}</span>
          <b className="home__num">{streak}</b>
        </button>
        <span className="home__stat home__stat--coins" role="status" aria-label={`${coins} coins`} title="Coins">
          <span className="home__staticon">{TOP_ICONS.coin}</span>
          <b className="home__num">{coins}</b>
          <button className="home__plus" onClick={go(onCustomize)} aria-label="Spend coins on frogs" title="Spend coins">+</button>
        </span>
        <button
          className={`home__gear${settingsOpen ? ' home__gear--on' : ''}`}
          onClick={() => { fx.uiTap(); setStreakOpen(false); setSettingsOpen((v) => !v); }}
          aria-label="Settings"
          aria-expanded={settingsOpen}
          title="Settings"
        >
          {TOP_ICONS.gear}
        </button>

        {streakOpen && (
          <div className="streakpop home__pop" role="dialog" aria-label="Daily streak and rewards">
            <div className="streakpop__head">
              <span className="streakpop__fire" aria-hidden="true"><UiIcon name="icons/flame" /></span>
              <div className="streakpop__headtext">
                <b>{streak}-day streak</b>
                <span>
                  {playedToday
                    ? 'Reward claimed today. Back tomorrow!'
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
                    {isDone && <span className="sday__check" aria-hidden="true"><UiIcon name="icons/check" /></span>}
                  </div>
                );
              })}
            </div>
            <p className="streakpop__note">A fresh reward each day. Day 7 pays one of every power-up, then the ladder starts over.</p>
            <button
              className="btn btn--primary streakpop__play"
              disabled={playedToday || !dailyOpen}
              onClick={() => { if (!playedToday && dailyOpen) { fx.uiTap(); setStreakOpen(false); onDaily(); } }}
            >
              {!dailyOpen
                ? <><UiIcon name="icons/lock" className="btn__icon" /> Opens at Pond {DAILY_UNLOCK}</>
                : playedToday ? <><UiIcon name="icons/moon" className="btn__icon" /> Daily done for today</> : 'Play today’s Daily Pond →'}
            </button>
          </div>
        )}

        {settingsOpen && (
          <div ref={settingsRef} className="settingsmenu home__pop home__pop--right" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <button className="pond-close" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><UiIcon name="icons/close" /></button>
            <UiIcon name="icons/gear" className="settingsmenu__art" />
            <span className="screenintro__eyebrow">Make yourself at home</span>
            <h4 id="settings-title">Your little pond</h4>
            <p className="settingsmenu__intro">Set the mood for your next adventure.</p>
            <div className="setrow" role="none">
              <span className="setrow__label"><UiIcon name={snd.sound ? 'icons/sound-on' : 'icons/sound-off'} className="setrow__art" />Sound effects</span>
              <button
                className={`toggle${snd.sound ? ' toggle--on' : ''}`}
                role="switch"
                aria-checked={snd.sound}
                aria-label="Toggle sound effects"
                onClick={() => { const on = !snd.sound; fx.setSound(on); setSnd(fx.getSettings()); if (on) fx.uiTap(); }}
              />
            </div>
            <div className="setrow" role="none">
              <span className="setrow__label"><UiIcon name="icons/haptics" className="setrow__art" />Haptics</span>
              <button
                className={`toggle${snd.haptics ? ' toggle--on' : ''}`}
                role="switch"
                aria-checked={snd.haptics}
                aria-label="Toggle haptics"
                onClick={() => { fx.setHaptics(!snd.haptics); setSnd(fx.getSettings()); }}
              />
            </div>
            <button className="btn btn--primary home__howto" onClick={go(onTutorial)}><UiIcon name="icons/hint" className="btn__icon" />How to play</button>
            <button className="btn btn--ghost settingsmenu__done" onClick={() => setSettingsOpen(false)}>Back to the adventure</button>
          </div>
        )}
      </div>

      {(settingsOpen || streakOpen) && (
        <div className="menuscrim" onClick={() => { setSettingsOpen(false); setStreakOpen(false); }} aria-hidden="true" />
      )}

      {/* the cast, staged in the scene: the main frog render repainted per
          species (assets/cast/hero-<id>.webp), your equipped frog front and
          centre, two friends either side */}
      <div className="home__stage" aria-hidden="true" onClick={tapScene}>
        {BACKDROP?.frogs !== 'painted' && (
          <>
            <div className="home__friend home__friend--l"><img className="home__frog" src={heroArt(friendL)} alt="" draggable="false" /></div>
            <div className="home__friend home__friend--r"><img className="home__frog" src={heroArt(friendR)} alt="" draggable="false" /></div>
            <div className="home__hero"><img className="home__frog" src={heroArt(hero.id)} alt="" draggable="false" /></div>
          </>
        )}
      </div>

      <div className="home__play">
        {badge && <span className={`chip chip--${badge.cls} home__badge`}>{badge.text}</span>}
        <button className="btn btn--primary home__playbtn" onClick={go(() => onPlay(current))}>
          <UiIcon name="icons/play" className="home__playicon" />
          <span><small>Let's hop!</small>Pond {current + 1}</span>
        </button>
        {/* the tester buttons, packed small in two columns so they don't push the
            Play button up over the frogs in the painting */}
        {UNLOCK_ALL && (
          <div className="home__testers">
          {/* testers only: the map of every pond (Roadmap.jsx), gone with UNLOCK_ALL */}
          {UNLOCK_ALL && (
            <button className="btn btn--ghost home__mapbtn" onClick={go(onMap)}>All ponds (tester map)</button>
          )}
          {/* testers only: the playtest set (playtest.js), gone with UNLOCK_ALL */}
          {UNLOCK_ALL && onPlaytest && (
            <button className="btn btn--ghost home__mapbtn" onClick={go(onPlaytest)}>Playtest ponds</button>
          )}
          {/* testers only: the v4 play test (playtestV4Bank.js), gone with UNLOCK_ALL */}
          {UNLOCK_ALL && onV4Test && (
            <button className="btn btn--ghost home__mapbtn" onClick={go(onV4Test)}>v4 play test (25 ponds)</button>
          )}
          {/* testers only: the experiment ponds (experimentBank.js), gone with UNLOCK_ALL */}
          {UNLOCK_ALL && onHardest && (
            <button className="btn btn--ghost home__mapbtn" onClick={go(onHardest)}>Hardest ponds (experiment)</button>
          )}
          {/* testers only: the 10×10 R4-H and R5 ponds (tenBank.js), gone with UNLOCK_ALL */}
          {UNLOCK_ALL && onTen && (
            <button className="btn btn--ghost home__mapbtn" onClick={go(onTen)}>10×10 ponds (R4-H, R5)</button>
          )}
          {/* testers only: strict mode and the play log (playlog.js), gone with UNLOCK_ALL */}
          {UNLOCK_ALL && (
            <button
              className="btn btn--ghost home__mapbtn"
              onClick={() => { fx.uiTap(); setLogCount(loadLogs().length); setWaiting(queueCount()); setTesterOpen(true); }}
            >
              Tester: strict {strict ? 'on' : 'off'} · {logCount} log{logCount === 1 ? '' : 's'}
            </button>
          )}
          </div>
        )}
      </div>

      {UNLOCK_ALL && testerOpen && (
        <div className="sheet testersheet" role="dialog" aria-label="Tester tools">
          <div className="sheet__inner">
            <h2>Tester</h2>
            <div className="setrow">
              <span className="setrow__label">
                Strict mode
                <small>A pad off the answer route costs a heart</small>
              </span>
              <button
                className={`toggle${strict ? ' toggle--on' : ''}`}
                role="switch"
                aria-checked={strict}
                aria-label="Strict mode"
                onClick={() => { fx.uiTap(); setStrictMode(!strict); setStrict(!strict); }}
              />
            </div>
            {isComputer() && (
              <div className="setrow">
                <span className="setrow__label">
                  Record pointer (computers)
                  <small>Where the mouse moves over the pond</small>
                </span>
                <button
                  className={`toggle${trail ? ' toggle--on' : ''}`}
                  role="switch"
                  aria-checked={trail}
                  aria-label="Record pointer"
                  onClick={() => { fx.uiTap(); setPointerRecording(!trail); setTrail(!trail); }}
                />
              </div>
            )}
            <label className="setrow">
              <span className="setrow__label">Tester name</span>
              <input
                className="testersheet__name"
                type="text"
                value={tname}
                maxLength={40}
                placeholder="your name"
                onChange={(e) => { setTname(e.target.value); setTesterName(e.target.value); }}
              />
            </label>
            <p className="testersheet__note">Testing: your plays (taps and timings, plus the name you type) are recorded and sent to the developers.</p>
            <p className="testersheet__count">
              {logCount} pond{logCount === 1 ? '' : 's'} logged on this device · {waiting} waiting to send
            </p>
            <div className="sheet__actions">
              <button className="btn btn--primary" disabled={!waiting || sending} onClick={sendNow}>
                {sending ? 'Sending…' : 'Send now'}
              </button>
              <button
                className="btn"
                disabled={!logCount}
                onClick={() => { fx.uiTap(); exportLogs(); }}
              >
                Export play logs
              </button>
              <button
                className="btn"
                disabled={!logCount}
                onClick={() => {
                  if (!window.confirm(`Delete all ${logCount} play logs on this device?`)) return;
                  clearLogs();
                  setLogCount(0);
                }}
              >
                Clear logs
              </button>
              <button className="btn btn--ghost" onClick={() => { fx.uiTap(); setTesterOpen(false); }}>Done</button>
            </div>
          </div>
        </div>
      )}

      <nav className="homenav" aria-label="Menu">
        <button className="homenav__slot" onClick={go(onDaily)} disabled={!dailyOpen} aria-label="Daily Pond" title="Daily Pond">
          <span className="homenav__btn">{NAV_ICONS.daily}</span>
          {dailyOpen && !playedToday && <span className="homenav__dot" aria-hidden="true" />}
          <span className="homenav__label">Daily</span>
        </button>
        <button className="homenav__slot" onClick={go(onCustomize)} aria-label="Your frogs" title="Frogs">
          <span className="homenav__btn"><img className="glyph glyph--face" src={faceArt(hero.id, 'happy')} alt="" draggable="false" /></span>
          <span className="homenav__label">Frogs</span>
        </button>
        <button className="homenav__slot homenav__slot--on" aria-label="Home" aria-current="page" title="Home">
          <span className="homenav__btn">{NAV_ICONS.home}</span>
          <span className="homenav__label">Home</span>
        </button>
        <button className="homenav__slot" onClick={go(onLeague)} aria-label={leagueNews ? 'League: prize waiting' : 'League'} title="League">
          <span className="homenav__btn">{NAV_ICONS.league}</span>
          {leagueNews && <span className="homenav__dot" aria-hidden="true" />}
          <span className="homenav__label">League</span>
        </button>
        <button className="homenav__slot" onClick={go(onStats)} aria-label="Stats" title="Stats">
          <span className="homenav__btn">{NAV_ICONS.stats}</span>
          <span className="homenav__label">Stats</span>
        </button>
      </nav>

      {note && <div className="toast home__toast" role="status">Developer mode {note}</div>}
    </div>
  );
}
