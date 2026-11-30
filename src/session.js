/* Domino Path — sessions, and the ad clock that runs across them.
   -----------------------------------------------------------------------------
   Meowdoku's interstitial rules (adPolicy.js) are written in sessions: none in
   the first session, none on a session's first pond, and a cooldown since the
   last ad of any kind. A new session starts after SESSION_GAP_MS in the
   background (session_manager.gd:97-106), counted from when the app was last
   seen, so a reload or a cold start after a short break is the same session.

   Kept on its own key; the ad counters reset with each new session. */

import { SESSION_GAP_MS } from './monetisation.js';

const KEY = 'dominopath.session.v1';
const DAY_MS = 24 * 60 * 60 * 1000;

const BLANK = {
  firstOpen: 0,      // ms of the very first launch (days since install)
  count: 0,          // sessions so far, this one included
  lastSeen: 0,       // ms the app was last in the foreground
  games: 0,          // ponds finished (won or failed) this session
  inter: 0,          // interstitials shown this session
  rewarded: 0,       // rewarded ads finished this session, reset by the interstitial roll
  lastAdAt: 0,       // ms the last ad of ANY kind closed (the cooldown's start)
  views: [],         // ms of every finished rewarded ad in the last few days (restore rule)
  offerDay: null,    // the day the no-ads offer last took an interstitial's place
  interUnlocked: false,
};

/* Read fresh on every use, never cached: a stale copy written back on the way
   out (a reload, a second tab) would undo whatever changed meanwhile. */
let st = null;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    st = raw ? { ...BLANK, ...JSON.parse(raw) } : { ...BLANK };
  } catch {
    st = { ...BLANK };
  }
  if (!Array.isArray(st.views)) st.views = [];
  return st;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode */ }
}

function newSession() {
  st.count += 1;
  st.games = 0;
  st.inter = 0;
  st.rewarded = 0;
}

let installed = false;

/** Count this launch, and watch the app going to and from the background. */
export function initSession() {
  load();
  const now = Date.now();
  if (!st.firstOpen) st.firstOpen = now;
  if (!st.count || now - st.lastSeen > SESSION_GAP_MS) newSession();
  st.lastSeen = now;
  save();
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const away = () => { load(); st.lastSeen = Date.now(); save(); };
  const back = () => {
    load();
    const t = Date.now();
    if (t - st.lastSeen > SESSION_GAP_MS) newSession();
    st.lastSeen = t;
    save();
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? away() : back()));
  // Capacitor sends these on the document too (feedback.js listens the same way)
  document.addEventListener('pause', away);
  document.addEventListener('resume', back);
}

/** A snapshot for the ad rules. */
export function sessionInfo(now = Date.now()) {
  load();
  return {
    count: st.count,
    games: st.games,
    inter: st.inter,
    rewarded: st.rewarded,
    msSinceAd: st.lastAdAt ? now - st.lastAdAt : Infinity,
    days: st.firstOpen ? Math.floor((now - st.firstOpen) / DAY_MS) : 0,
    interUnlocked: !!st.interUnlocked,
    offerDay: st.offerDay,
  };
}

/** A pond ended (a win or a fail): the session's first pond is behind it. */
export function noteGameEnded() {
  load();
  st.games += 1;
  st.lastSeen = Date.now();
  save();
}

/** An ad closed. `kind` is 'rewarded' (watched to the end) or 'interstitial';
 *  any ad close restarts the interstitial cooldown (unikit_manager.gd:1063). */
export function noteAdClosed(kind, { finished = true } = {}) {
  load();
  const now = Date.now();
  st.lastAdAt = now;
  if (kind === 'interstitial') st.inter += 1;
  if (kind === 'rewarded' && finished) {
    st.rewarded += 1;
    st.views = [...st.views.filter((t) => now - t < 7 * DAY_MS), now];
  }
  save();
}

/** The interstitial roll has read the rewarded count; it starts over (base_game_page.gd:1672). */
export function clearRewardedCount() {
  load();
  st.rewarded = 0;
  save();
}

export function unlockInterstitials() {
  load();
  if (st.interUnlocked) return;
  st.interUnlocked = true;
  save();
}

export function noteOfferShown(day) {
  load();
  st.offerDay = day;
  save();
}

/** Finished rewarded ads within the last `days` days (the restore rule). */
export function viewsWithin(days, now = Date.now()) {
  load();
  return st.views.filter((t) => now - t < days * DAY_MS).length;
}

/* Why the last pond start did or did not get an interstitial (adPolicy.js), for
   the tester sheet. */
export function noteAdReason(reason) {
  load();
  st.lastReason = reason;
  save();
}
export function lastAdReason() {
  load();
  return st.lastReason || null;
}

/* Developer mode: start the ad clock and the session over. */
export function resetAdClock() {
  load();
  st.lastAdAt = 0;
  st.games = 0;
  st.inter = 0;
  st.rewarded = 0;
  st.offerDay = null;
  save();
}
