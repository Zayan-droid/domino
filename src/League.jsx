import { useEffect, useMemo, useState } from 'react';
import {
  standings, loadLeague, openLeague, tierInfo, nextTier, TIERS,
  STAR_BY_RANK, DECAY_BY_TIER, unclaimedPrize, claimPrize, LEAGUE_UNLOCK,
} from './league.js';
import { getWallet, setWallet } from './meta.js';
import { POWERUPS } from './powerups.js';
import { showRewarded, rewardedReady, preloadRewarded } from './ads.js';
import fx from './feedback.js';
import { BackGlyph, UiIcon } from './art.jsx';
import ScreenIntro from './ScreenIntro.jsx';

// a tier's painted badge: assets/ui/tiers/<name>.webp ('Pond King' -> pond-king)
const tierArt = (name) => name.toLowerCase().replace(/\s+/g, '-');

/* The 24-hour league table.
   -----------------------------------------------------------------------------
   Fifty entries: the player and 49 opponents worked out on this device, with no
   network call anywhere in it (see league.js for the four mechanisms that keep
   the race close). The table is live — it is recomputed from the clock on every
   render, because the opponents climb towards their targets over the 24 hours
   whether or not the player is here.

   One thing is said out loud that Meowdoku does not say: these are not people.
   Their table carries human names drawn from localised pools so it reads as
   other players, and that is the part of the design worth leaving behind. The
   race works just as well when the player knows what it is. */

const pad = (n) => (n < 10 ? '0' + n : '' + n);

function countdown(ms) {
  if (ms <= 0) return '0:00';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export default function League({ onBack, furthest = 0 }) {
  // settle anything owed before the table is drawn: star decay for days away,
  // and closing out a period that ended while the app was shut
  const [opened] = useState(() => openLeague());
  const [st, setSt] = useState(loadLeague);
  const [now, setNow] = useState(() => Date.now());
  const [prize, setPrize] = useState(() => unclaimedPrize());

  // the table moves on its own, so it ticks
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const table = useMemo(() => standings(st, now), [st, now]);
  const visible = useMemo(() => {
    const top = table.rows.slice(0, 20);
    return top.some((r) => r.kind === "you") ? top : [...top, table.you];
  }, [table]);
  const tier = tierInfo(st.stars);
  const next = nextTier(st.stars);
  const locked = furthest + 1 < LEAGUE_UNLOCK;

  // `times` is 2 when a rewarded ad doubled it (rank_reward, award_page.gd:848)
  function take(times = 1) {
    const p = prize?.prize;
    if (!p) { claimPrize(); setPrize(null); return; }
    fx.reward ? fx.reward() : fx.uiTap();
    const w = getWallet();
    for (let k = 0; k < times; k++) {
      if (p.items === 'random') {
        const pick = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
        w[pick.id] = (w[pick.id] || 0) + 1;
      } else {
        for (const [id, n] of Object.entries(p.items)) w[id] = (w[id] || 0) + n;
      }
    }
    setWallet(w);
    claimPrize();
    setPrize(null);
    setSt(loadLeague());
  }

  const [adBusy, setAdBusy] = useState(false);
  const [adReady, setAdReady] = useState(rewardedReady);
  useEffect(() => {
    if (!prize?.prize || adReady) return undefined;
    preloadRewarded();
    const t = setInterval(() => { if (rewardedReady()) { setAdReady(true); clearInterval(t); } }, 1000);
    return () => clearInterval(t);
  }, [prize, adReady]);
  async function takeDouble() {
    if (adBusy) return;
    fx.uiTap();
    setAdBusy(true);
    const r = await showRewarded('league_x2', { label: 'Collect it twice' });
    setAdBusy(false);
    if (r === 'rewarded') take(2);
    else setAdReady(rewardedReady());
  }

  if (locked) {
    return (
      <div className="screen">
        <header className="screen__head">
          <button className="screen__back" onClick={() => { fx.uiTap(); onBack(); }} aria-label="Back home"><BackGlyph /></button>
          <span className="screen__title">League</span>
        </header>
        <div className="screen__body">
          <div className="screen__inner">
            <ScreenIntro icon="icons/nav-league" eyebrow="The Lily Cup" title="A little friendly rivalry">
              Cross ponds, collect stars, climb the ranks.
            </ScreenIntro>
            <div className="panelcard">
              <p>The league opens at Pond {LEAGUE_UNLOCK}. Keep crossing.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <header className="screen__head">
        <button className="screen__back" onClick={() => { fx.uiTap(); onBack(); }} aria-label="Back home"><BackGlyph /></button>
        <span className="screen__title">League</span>
      </header>

      <div className="screen__body">
        <div className="screen__inner">
          <ScreenIntro icon="icons/nav-league" eyebrow="The Lily Cup" title="Make a splash">
            Your next great crossing starts here.
          </ScreenIntro>
          <div className="panelcard">
            <div className="league__tier">
              <span className="league__tiericon" aria-hidden="true"><UiIcon name={`tiers/${tierArt(tier.name)}`} /></span>
              <div>
                <b>{tier.name}</b>
                <span className="league__stars">{st.stars} <UiIcon name="icons/star" className="line__icon" /></span>
              </div>
            </div>
            {next && (
              <div className="arcrow">
                <span className="arcrow__name">Next: {next.name}</span>
                <div className="progbar">
                  <div
                    className="progbar__fill"
                    style={{ width: `${Math.max(0, Math.min(100, 100 - (next.need / Math.max(1, next.stars - tier.stars)) * 100))}%` }}
                  />
                </div>
                <span className="arcrow__n">{next.need} <UiIcon name="icons/star" className="line__icon" /></span>
              </div>
            )}
            {/* Said plainly, because it is the one part of this game's progress
                that can go backwards and a tier lost in silence is worse than
                one lost out loud. */}
            <p className="league__note">
              Stars drain {DECAY_BY_TIER[TIERS.indexOf(tier)]} a day while you are away.
              {opened.decayed > 0 && <> You lost <b>{opened.decayed}</b> since last time.</>}
            </p>
          </div>

          {prize && prize.prize && (
            <div className="panelcard">
              <h3>Yesterday: {prize.rank === 1 ? '1st' : prize.rank === 2 ? '2nd' : '3rd'} place</h3>
              <p>{prize.prize.label}</p>
              <button className="btn btn--primary reward-btn" disabled={!adReady || adBusy} onClick={takeDouble}>
                <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
                <span className="reward-btn__text">{adReady ? <>Watch an ad to collect it <b>twice</b></> : 'No ad right now'}</span>
              </button>
              <button className="btn" disabled={adBusy} onClick={() => take(1)}>Collect</button>
            </div>
          )}

          <div className="panelcard">
            <h3>
              Today · closes in {countdown(table.endsAt - now)}
            </h3>
            {/* The top 20, and the player wherever they are. Dropping someone
                off the bottom of their own leaderboard is the one thing a
                leaderboard must not do — a new player with no points yet would
                open this and not be in it at all. */}
            <ol className="league__table">
              {visible.map((row) => (
                <li
                  key={row.kind === 'you' ? 'you' : 'r' + row.i}
                  className={`league__row${row.kind === 'you' ? ' league__row--you' : ''}`}
                >
                  <span className="league__rank">{row.rank}</span>
                  <span className="league__name">{row.name}</span>
                  <span className="league__score">{row.score}</span>
                </li>
              ))}
            </ol>
            <p className="league__note">
              Points are the hearts you finish with, multiplied by your win streak,
              and five times that on a golden fish. The other 49 are simulated on
              this device; nobody else is in here.
            </p>
          </div>

          <div className="panelcard">
            <h3>Stars by place</h3>
            <p className="league__note">
              1st {STAR_BY_RANK[0]} <UiIcon name="icons/star" className="line__icon" /> · 2nd {STAR_BY_RANK[1]} <UiIcon name="icons/star" className="line__icon" /> · 3rd {STAR_BY_RANK[2]} <UiIcon name="icons/star" className="line__icon" /> ·
              top 10 {STAR_BY_RANK[3]} <UiIcon name="icons/star" className="line__icon" /> · top 30 {STAR_BY_RANK[4]} <UiIcon name="icons/star" className="line__icon" /> · else {STAR_BY_RANK[5]} <UiIcon name="icons/star" className="line__icon" />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
