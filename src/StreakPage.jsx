import { useEffect, useRef, useState } from 'react';
import { loadMeta, liveStreak, checkedInToday, streakWeek } from './meta.js';
import { STREAK_CYCLE, STREAK_CHEST, POWERUPS } from './powerups.js';
import { PowerIcon, UiIcon, BackGlyph } from './art.jsx';
import fx from './feedback.js';
import './flashcard.css';
import './streak.css';

/* The Daily Streak page: Meowdoku's streak_page.gd (default arms: the legacy
   page, check-mark days, no time-of-day line), in the pond's candy dress.

   Two ways in, as there:
     main     Home's flame. The streak as it stands: the flame lit if today's win
              has kept it, the number, the best, and the week. Back closes it.
     (a win)  the day's first win, before the win card. Three phases:
              revive  exactly one day was missed (streak_revive_page.gd): the
                      old streak, Restore with an ad, or Give up
              lit     a streak starting today: the flame lights by itself
                      (Zayan, 2026-11-28: "tap the fire" was confusing, and
                      everything here happens on its own)
              settle  today's slot checks in and the number rolls up; Continue
                      wakes once it has, and goes on to the win card

   Days 1–6 pay nothing. Day 7's slot is the gift: on the day it is reached it
   shakes and opens into the chest, a flash card (flashcard.css) with what it
   holds and Collect, or Collect ×2 with an ad (the award page's streak gift);
   the day checks in once the chest is collected. On any other day a tap on the
   gift shows the same flash card, with what it will hold and how far away it
   is, and Got it.

   `result` is meta.js checkIn's { n, best, fresh, repair, chest }; Game adds
   `restored` ({ was, n, chest, chestMissed }) when the repair ad pays.
   Everything moves once and stops; nothing loops (PERFORMANCE.md). */

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** How far away the gift is, said on its card: the days of the week not yet
    kept, the gift's own day included. */
function giftWait(week) {
  const left = week.days.filter((d) => !d.done).length;
  if (left > 1) return `Keep your streak ${left} more days to open it!`;
  const today = week.days[week.today];
  return today?.chest && !today.done ? 'Clear a pond today to open it!' : 'Come back tomorrow to open it!';
}

/** The Day 7 gift as a flash card (flashcard.css) over the page:
    what it holds, and the card's buttons. */
function GiftCard({ items, title, line, out, children }) {
  return (
    <div className={`fcard fcard--over${out ? ' fcard--out' : ''}`} role="dialog" aria-modal="true" aria-labelledby="giftcard-title">
      <div className="fcard__card streakcard">
        <p className="fcard__eyebrow">Day {STREAK_CYCLE} gift</p>
        <UiIcon name="icons/gift" className="streakcard__art" />
        <h2 id="giftcard-title" className="fcard__title">{title}</h2>
        <ul className="streakchest__items">
          {POWERUPS.filter((p) => items[p.id]).map((p) => (
            <li key={p.id} className="streakchest__item">
              <span className="streakchest__icon"><PowerIcon art={p.art} icon={p.icon} /></span>
              <b>×{items[p.id]}</b>
              <span className="streakchest__name">{p.name}</span>
            </li>
          ))}
        </ul>
        <p className="fcard__line">{line}</p>
        {children}
      </div>
    </div>
  );
}

// streak_page.gd's beats: a day checks in 20/60 s after the page opens (62/60 s
// after the flame is lit), and the number rolls up 0.9 s after it lands. A new
// streak's flame lights by itself once the page is seen (AUTO_LIGHT). The
// chest shakes on its slot before it opens. A flash card flips away (CARD_OUT).
const SLOT_DELAY = 340;
const AUTO_LIGHT = 800;
const LIT_SLOT_DELAY = 1030;
const ADD_AFTER = 900;
const CHEST_SHAKE = 620;
const CARD_OUT = 340;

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
  // the Day 7 chest: shut → shake (on its slot) → open (its card) → taken
  const [box, setBox] = useState('shut');
  const [boxOut, setBoxOut] = useState(false);   // its card flipping away
  // the gift's card, from a tap on the gift: null | 'in' | 'out'
  const [peek, setPeek] = useState(null);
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
  // the chest's card flips away, then its day checks in
  function collect() {
    const go = resume.current;
    resume.current = null;
    if (!go) return;
    setBoxOut(true);
    later(CARD_OUT, () => { setBoxOut(false); go(); });
  }
  // Collect ×2 closes the chest once the ad has paid, as the award page does
  useEffect(() => {
    if (doubled) collect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doubled]);

  // every check-in starts on its own: a new streak lights its flame first
  useEffect(() => {
    if (phase === 'settle' && !restored) settle(SLOT_DELAY, Math.max(0, result.n - 1));
    if (phase === 'lit') later(AUTO_LIGHT, () => settle(LIT_SLOT_DELAY, 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the repair ad paid: the old streak carries on, the missed day and today land
  useEffect(() => {
    if (restored && phase === 'revive') settle(SLOT_DELAY + 300, restored.was);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  // giving up starts a new streak: its flame lights by itself
  function giveUp() {
    fx.uiTap();
    setShown(0);
    setPhase('lit');
    later(AUTO_LIGHT, () => settle(LIT_SLOT_DELAY, 0));
  }
  // a tap on the gift shows what it holds, once the page has settled
  function openPeek() {
    if (!ready || box === 'open' || peek) return;
    fx.uiTap();
    setPeek('in');
  }
  function closePeek() {
    if (peek !== 'in') return;
    fx.uiTap();
    setPeek('out');
    later(CARD_OUT, () => setPeek(null));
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
        <div
          className={`streakpage__flame${lit ? ' streakpage__flame--lit' : ''}`}
          role="img"
          aria-label={lit ? 'Streak kept today' : 'Streak not kept today yet'}
        >
          <UiIcon name="icons/flame" />
        </div>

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
            const inner = (
              <>
                <span className="sslot__day">{WEEKDAYS[d.weekday]}</span>
                <span className="sslot__icon" aria-hidden="true">
                  {done ? <UiIcon name="icons/check" /> : wrapped ? <UiIcon name="icons/gift" /> : <span className="sslot__dot" />}
                </span>
              </>
            );
            // the gift is a button: a tap shows what it holds
            return wrapped ? (
              <div key={i} role="listitem" className="sslot__cell">
                <button type="button" className={`${cls} sslot--tap`} onClick={openPeek} aria-label={`${WEEKDAYS[d.weekday]}, day ${d.day}, the gift: see what it holds`}>
                  {inner}
                </button>
              </div>
            ) : (
              <div key={i} className={cls} role="listitem" aria-label={`${WEEKDAYS[d.weekday]}, day ${d.day}${d.chest ? ', the gift' : ''}${done ? ', done' : ''}`}>
                {inner}
              </div>
            );
          })}
        </div>

        <p className="streakpage__note">Day {STREAK_CYCLE} opens a gift. Tap it to see what’s inside!</p>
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

      {/* the chest, opened (award_page.gd setup_streak_gift), as a flash card:
          what it holds, Collect ×2 with an ad, or Collect */}
      {box === 'open' && chest && (
        <GiftCard items={chest} title="A whole week on your streak!" line="Here is your reward." out={boxOut}>
          <div className="streakcard__actions">
            <button className="btn btn--primary reward-btn" disabled={!adReady || adBusy || doubled || boxOut} onClick={onDouble}>
              <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
              <span className="reward-btn__text">{adReady ? <>Collect <b>×2</b></> : 'No ad right now'}</span>
            </button>
            <button className="btn btn--ghost" disabled={adBusy || boxOut} onClick={() => { fx.uiTap(); collect(); }}>Collect</button>
          </div>
        </GiftCard>
      )}

      {/* the gift, tapped: what it will hold, and how far away it is */}
      {peek && (
        <GiftCard items={STREAK_CHEST} title="Two of every power-up" line={giftWait(week)} out={peek === 'out'}>
          <button className="btn btn--primary fcard__go" onClick={closePeek} disabled={peek !== 'in'}>Got it</button>
        </GiftCard>
      )}
    </div>
  );
}
