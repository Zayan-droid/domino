import { useEffect, useRef, useState } from 'react';
import { loadMeta, liveStreak, checkedInToday, streakWeek } from './meta.js';
import { STREAK_CYCLE, POWERUPS } from './powerups.js';
import { PowerIcon, UiIcon, BackGlyph } from './art.jsx';
import { CandyBanner } from './WinBanner.jsx';
import fx from './feedback.js';
import './streak.css';

/* The Daily Streak page: Meowdoku's streak_page.gd (default arms: the legacy
   page, check-mark days, no time-of-day line), in the pond's candy dress.

   Two ways in, as there:
     main     Home's flame. The streak as it stands: the flame lit if today's win
              has kept it, the number, the best, and the week. Back closes it.
     (a win)  the day's first win, before the win card. Three phases:
              revive  exactly one day was missed (streak_revive_page.gd): the
                      old streak, Restore with an ad, or Give up
              lit     a streak starting today: "Tap the flame" lights it
              settle  today's slot checks in and the number rolls up; Continue
                      goes on to the win card

   Days 1–6 pay nothing. Day 7's slot is the gift: on the day it is reached it
   shakes and opens into the chest (the award page's streak gift: Collect, or
   Collect ×2 with an ad), and the day checks in once the chest is collected.

   `result` is meta.js checkIn's { n, best, fresh, repair, chest }; Game adds
   `restored` ({ was, n, chest, chestMissed }) when the repair ad pays.
   Everything moves once and stops; nothing loops (PERFORMANCE.md). */

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

// streak_page.gd's beats: a day checks in 20/60 s after the page opens (62/60 s
// after the flame is lit), and the number rolls up 0.9 s after it lands. The
// chest shakes on its slot before it opens.
const SLOT_DELAY = 340;
const LIT_SLOT_DELAY = 1030;
const ADD_AFTER = 900;
const CHEST_SHAKE = 620;

export default function StreakPage({
  result = null, onClose, onPlay, playLabel,
  adReady = false, adBusy = false, onRestore, onDouble, doubled = false, onContinue,
}) {
  const main = !result;
  const restored = result?.restored || null;
  const [phase, setPhase] = useState(() => {
    if (main) return 'main';
    if (result.repair) return 'revive';
    return result.fresh ? 'lit' : 'settle';
  });
  // the number on show, and the slots that have landed this visit
  const meta = loadMeta();
  const n = liveStreak(meta);
  const [shown, setShown] = useState(() => {
    if (main) return n;
    if (phase === 'revive') return result.repair.was;
    return Math.max(0, result.n - 1);
  });
  const [landed, setLanded] = useState(() => new Set());
  const [ready, setReady] = useState(main);
  // "Tap the flame" keeps its line once it has been asked, so lighting the
  // flame moves nothing; a page that never asks has no line to keep
  const [asked, setAsked] = useState(phase === 'lit');
  // the Day 7 chest: shut → shake (on its slot) → open (the popup) → taken
  const [box, setBox] = useState('shut');
  const resume = useRef(null);   // what happens once the chest is collected
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms, fn) => { timers.current.push(setTimeout(fn, ms)); };

  const week = streakWeek(meta);
  // the slots this visit checks in: today's, and on a repair the missed day
  // too when it falls in this week (the week before is not drawn)
  const fresh = new Set();
  if (!main) {
    fresh.add(week.today);
    if (restored && week.today > 0) fresh.add(week.today - 1);
  }
  // what this visit's chest holds, if a Day 7 was reached, and the slot it
  // opens on: today's Day 7, or none when a repair crossed a Day 7 that the new
  // week no longer draws
  const chest = (restored ? restored.chest : result?.chest) || null;
  const chestSlot = chest && week.days[week.today]?.chest && fresh.has(week.today) ? week.today : -1;

  // settle: land the new slot(s) in order, the chest opening where it falls,
  // then roll the number up, then let them go on
  function settle(delay, from) {
    setPhase('settle');
    setShown(from);
    const steps = [...fresh].sort((a, b) => a - b).map((i) => ({ i, chest: i === chestSlot }));
    // the old week's chest opens before the new week's first day
    // (streak_page.gd _run_backfill_settle)
    if (chest && chestSlot < 0) steps.unshift({ i: -1, chest: true });
    run(steps, delay);
  }
  function land(i) {
    setLanded((s) => new Set(s).add(i));
    fx.streakDay();
  }
  function run(steps, delay) {
    if (!steps.length) {
      later(ADD_AFTER, () => setShown(liveStreak()));
      later(ADD_AFTER + 300, () => setReady(true));
      return;
    }
    const [s, ...rest] = steps;
    const next = () => { if (s.i >= 0) land(s.i); run(rest, 260); };
    later(delay, () => {
      if (!s.chest) { next(); return; }
      // the chest shakes on its slot, opens into the gift, and its day checks
      // in once the gift is collected (_run_normal_settle)
      const open = () => {
        setBox('open');
        fx.life();
        resume.current = () => { setBox('taken'); next(); };
      };
      if (s.i < 0) { open(); return; }
      setBox('shake');
      later(CHEST_SHAKE, open);
    });
  }
  function collect() {
    const go = resume.current;
    resume.current = null;
    if (go) go();
  }
  // Collect ×2 closes the chest once the ad has paid, as the award page does
  useEffect(() => {
    if (doubled) collect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doubled]);

  // a normal check-in starts on its own; a fresh one waits for the tap
  useEffect(() => {
    if (phase === 'settle' && !restored) settle(SLOT_DELAY, Math.max(0, result.n - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the repair ad paid: the old streak carries on, the missed day and today land
  useEffect(() => {
    if (restored && phase === 'revive') settle(SLOT_DELAY + 300, restored.was);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  function lightUp() {
    if (phase !== 'lit') return;
    settle(LIT_SLOT_DELAY, 0);
  }
  function giveUp() {
    fx.uiTap();
    setShown(0);
    setAsked(true);
    setPhase('lit');
  }

  const lit = main ? checkedInToday(meta) : phase === 'settle';
  // the best climbs with the number, not before it
  const best = main ? meta.streak.best || 0 : Math.max(result.prevBest || 0, shown);

  if (phase === 'revive') {
    const was = result.repair.was;
    return (
      <div className="streakpage streakpage--revive" role="dialog" aria-modal="true" aria-labelledby="streak-title">
        <header className="streakpage__head">
          <span id="streak-title" className="streakpage__title">Daily Streak</span>
        </header>
        <div className="streakpage__body">
          <div className="streakrevive__suns" aria-hidden="true">
            <span className="streakrevive__sun"><UiIcon name="icons/flame" /><b>{was}</b></span>
            <span className="streakrevive__arrow">›</span>
            <span className="streakrevive__sun streakrevive__sun--out"><UiIcon name="icons/flame" /><b>0</b></span>
          </div>
          <p className="streakrevive__text">
            <b>{was} days</b> of your Daily Streak were interrupted!<br />Watch an ad to restore them.
          </p>
        </div>
        <div className="streakpage__foot">
          <button className="btn btn--primary btn--hero reward-btn streakpage__btn" disabled={!adReady || adBusy} onClick={onRestore}>
            <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
            <span className="reward-btn__text">{adReady ? 'Restore' : 'No ad right now'}</span>
          </button>
          <button className="btn btn--ghost streakpage__btn" disabled={adBusy} onClick={giveUp}>Give up</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`streakpage streakpage--${phase}`} role="dialog" aria-modal="true" aria-labelledby="streak-title">
      <header className="streakpage__head">
        {main && (
          <button className="screen__back streakpage__back" onClick={() => { fx.uiTap(); onClose(); }} aria-label="Back home">
            <BackGlyph />
          </button>
        )}
        <span id="streak-title" className="streakpage__title">Daily Streak</span>
      </header>

      <div className="streakpage__body">
        <button
          type="button"
          className={`streakpage__flame${lit ? ' streakpage__flame--lit' : ''}${phase === 'lit' ? ' streakpage__flame--tap' : ''}`}
          onClick={lightUp}
          disabled={phase !== 'lit'}
          aria-label={phase === 'lit' ? 'Light your streak' : lit ? 'Streak kept today' : 'Streak not kept today yet'}
        >
          <UiIcon name="icons/flame" />
        </button>
        {asked && (
          <p className="streakpage__hint" aria-hidden={phase !== 'lit'}>
            {phase === 'lit' ? 'Tap the flame, spark your streak!' : ' '}
          </p>
        )}

        <div className="streakpage__num" aria-live="polite">
          <b key={shown}>{shown}</b>
        </div>
        <span className="streakpage__cur">Current Streak</span>
        <span className="streakpage__best">Best Streak: {best}</span>

        <div className="streakweek" role="list" aria-label="This week">
          {week.days.map((d, i) => {
            const isNew = fresh.has(i);
            const done = d.done && (!isNew || landed.has(i));
            // the gift stays on its slot until it has opened into the chest
            const wrapped = d.chest && !done && (i !== chestSlot || box === 'shut' || box === 'shake');
            const cls = ['sslot', done && 'sslot--done', isNew && landed.has(i) && 'sslot--land',
              wrapped && 'sslot--gift', wrapped && i === chestSlot && box === 'shake' && 'sslot--shake',
              i === week.today && !done && 'sslot--today'].filter(Boolean).join(' ');
            return (
              <div key={i} className={cls} role="listitem" aria-label={`${WEEKDAYS[d.weekday]}, day ${d.day}${d.chest ? ', the gift' : ''}${done ? ', done' : ''}`}>
                <span className="sslot__day">{WEEKDAYS[d.weekday]}</span>
                <span className="sslot__icon" aria-hidden="true">
                  {done ? <UiIcon name="icons/check" /> : wrapped ? <UiIcon name="icons/gift" /> : <span className="sslot__dot" />}
                </span>
              </div>
            );
          })}
        </div>

        <p className="streakpage__note">Day {STREAK_CYCLE} opens a gift: two of every power-up!</p>
      </div>

      <div className="streakpage__foot">
        {main ? (
          checkedInToday(meta)
            ? <p className="streakpage__tomorrow">Return tomorrow to keep your streak!</p>
            : <>
                <p className="streakpage__tomorrow">Clear one pond a day to keep your streak!</p>
                {onPlay && <button className="btn btn--primary btn--hero streakpage__btn" onClick={onPlay}>{playLabel}</button>}
              </>
        ) : (
          <button
            className="btn btn--primary btn--hero streakpage__btn"
            disabled={!ready || adBusy}
            onClick={() => { fx.enter(); onContinue(); }}
          >
            Continue
          </button>
        )}
      </div>

      {/* the chest, opened (award_page.gd setup_streak_gift): what it holds,
          Collect ×2 with an ad, or Collect */}
      {box === 'open' && chest && (
        <div className="sheet giftsheet streakchest" role="dialog" aria-modal="true" aria-label={`Day ${STREAK_CYCLE} gift`}>
          <div className="sheet__inner">
            <UiIcon name="icons/gift" className="giftsheet__art streakchest__art" />
            <CandyBanner rows={[`Day ${STREAK_CYCLE} gift`]} size="dialog" />
            <p>A whole week on your streak. Here is your reward!</p>
            <ul className="streakchest__items">
              {POWERUPS.filter((p) => chest[p.id]).map((p) => (
                <li key={p.id} className="streakchest__item">
                  <span className="streakchest__icon"><PowerIcon art={p.art} icon={p.icon} /></span>
                  <b>×{chest[p.id]}</b>
                  <span className="streakchest__name">{p.name}</span>
                </li>
              ))}
            </ul>
            <div className="sheet__actions">
              <button className="btn btn--primary reward-btn" disabled={!adReady || adBusy || doubled} onClick={onDouble}>
                <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
                <span className="reward-btn__text">{adReady ? <>Collect <b>×2</b></> : 'No ad right now'}</span>
              </button>
              <button className="btn btn--ghost" disabled={adBusy} onClick={() => { fx.uiTap(); collect(); }}>Collect</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
