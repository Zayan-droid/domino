/* The "beyond the puzzle" layer — stars, the Daily Pond + streak, achievements,
 * and which frog is equipped. Kept separate from progress.js (which stays
 * the tiny solved/last store) and dependency-free. All localStorage, no backend.
 */

import { ladderInfo, arcOf, ARC_LEN } from './ladder.js';
import { loadProgress, frontier } from './progress.js';
import { EMPTY_WALLET, DAILY_REWARDS, streakCycleDay } from './powerups.js';
import { DEV_MODE } from './devmode.js';

const KEY = 'dominopath.meta.v1';

const BLANK = {
  stars: {},        // { [idx]: 1|2|3 }  best grade earned
  bestMs: {},       // { [idx]: ms }     fastest clean solve
  daily: { last: null, streak: 0, best: 0, count: 0 },
  ach: [],          // unlocked achievement ids
  maxCombo: 0,
  // The power-up wallet. Seeded three at a time by the pond that teaches each
  // assist, then topped up by the Daily ladder, by ads, and by coins (see
  // powerups.js). Stored under `bank` because that is where earlier saves
  // already keep it.
  bank: { ...EMPTY_WALLET },
  coins: 0,         // the shop currency; earned on first clears
  skin: 'classic',
  owned: ['classic'],   // frogs bought on Customize; Pip comes free
};

export function loadMeta() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...BLANK, daily: { ...BLANK.daily } };
    const m = JSON.parse(raw);
    return {
      ...BLANK,
      ...m,
      daily: { ...BLANK.daily, ...(m.daily || {}) },
      stars: m.stars || {},
      bestMs: m.bestMs || {},
      ach: Array.isArray(m.ach) ? m.ach : [],
      bank: { ...EMPTY_WALLET, ...(m.bank || {}) },
      coins: Number.isFinite(m.coins) ? m.coins : 0,
      owned: ownedOf(m),
    };
  } catch {
    return { ...BLANK, daily: { ...BLANK.daily } };
  }
}

export function saveMeta(m) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* private mode */ }
}

/* ------------------------------------------------------------------- dates */

function pad(n) { return n < 10 ? '0' + n : '' + n; }
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function shiftDay(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

export function playedDailyToday(m = loadMeta()) {
  return m.daily.last === dayKey();
}

/** Live streak for display: still "alive" if the last daily was today or
 *  yesterday, otherwise it has lapsed to 0. */
export function liveStreak(m = loadMeta()) {
  const last = m.daily.last;
  if (!last) return 0;
  if (last === dayKey() || last === shiftDay(-1)) return m.daily.streak;
  return 0;
}

/* ----------------------------------------------------------------- solving */

/** Grade a solve. 3 = clean (no hint, no wrong taps), 2 = a slip or two,
 *  1 = leaned on hints. */
export function gradeStars({ usedHint, wrong }) {
  if (usedHint) return wrong === 0 ? 2 : 1;
  if (wrong === 0) return 3;
  return wrong <= 2 ? 2 : 1;
}

/**
 * Record a solved pond. Returns { stars, newlyUnlocked, daily, reward, coins }:
 * `newlyUnlocked` is the achievement ids that just fired, `reward` is the Daily
 * ladder entry this play earned (null on any other pond, or on a second Daily
 * play in the same day), and `coins` is what this clear paid — 0 unless it was
 * the pond's first.
 */
export function recordSolve(idx, { stars = 1, ms = null, isDaily = false, maxCombo = 0 } = {}) {
  const m = loadMeta();

  // First clear pays; every replay after it pays nothing (see COINS_BY_STARS).
  const firstClear = !(m.stars[idx] > 0);
  const coins = firstClear ? (COINS_BY_STARS[stars] || 0) : 0;
  if (coins) m.coins = getCoins(m) + coins;

  m.stars[idx] = Math.max(m.stars[idx] || 0, stars);
  if (ms != null && stars === 3) {
    m.bestMs[idx] = m.bestMs[idx] ? Math.min(m.bestMs[idx], ms) : ms;
  }
  if (maxCombo > m.maxCombo) m.maxCombo = maxCombo;

  let daily = null;
  let reward = null;
  let repair = null;
  if (isDaily) {
    const t = dayKey();
    if (m.daily.last !== t) {
      // exactly one day missed with a streak worth saving: the win card offers
      // to repair it for an ad (feature_daily_streak.gd:292-389, see repairStreak)
      const was = m.daily.streak || 0;
      if (m.daily.last === shiftDay(-2) && was >= 2) repair = { was };
      m.daily.streak = (m.daily.last === shiftDay(-1)) ? m.daily.streak + 1 : 1;
      m.daily.best = Math.max(m.daily.best || 0, m.daily.streak);
      m.daily.count = (m.daily.count || 0) + 1;
      m.daily.last = t;

      // The ladder pays out for the day just landed on. Guarded by the `last`
      // check above, so a second Daily play in one day earns nothing.
      reward = DAILY_REWARDS[streakCycleDay(m.daily.streak) - 1] || null;
      if (reward) {
        const w = { ...EMPTY_WALLET, ...(m.bank || {}) };
        if (reward.big) Object.keys(EMPTY_WALLET).forEach((id) => { w[id] += 1; });
        else w[reward.id] += 1;
        m.bank = w;
      }
    }
    daily = { streak: m.daily.streak, best: m.daily.best, repair };
  }

  // achievements are checked against fresh stats (progress + this just-saved meta)
  saveMeta(m);
  const newlyUnlocked = refreshAchievements(m);

  return { stars, newlyUnlocked, daily, reward, coins };
}

/**
 * Streak repair, bought with a rewarded ad on the Daily win card: the streak
 * carries on as if the one missed day had been played, so `was` + the missed
 * day + today. Today's ladder reward has already been paid and is not paid
 * again, and nothing is back-filled for the missed day. Returns the new streak,
 * or null when there is nothing to repair (not today's first Daily win).
 */
export function repairStreak(was) {
  const m = loadMeta();
  if (m.daily.last !== dayKey() || m.daily.streak !== 1 || !(was >= 2)) return null;
  m.daily.streak = was + 2;
  m.daily.best = Math.max(m.daily.best || 0, m.daily.streak);
  saveMeta(m);
  refreshAchievements(m);
  return m.daily.streak;
}

/* -------------------------------------------------------------------- coins
 * The shop currency, and the one thing in the game that pays out for playing
 * well rather than just for playing. A pond pays ONCE — the first time it is
 * cleared — graded by the stars earned on that clear, so replaying for a better
 * grade is still worth doing but cannot be farmed for coins.
 */

export const COINS_BY_STARS = { 1: 5, 2: 10, 3: 15 };

export function getCoins(m = loadMeta()) {
  return Number.isFinite(m.coins) ? m.coins : 0;
}

export function addCoins(n) {
  const m = loadMeta();
  m.coins = Math.max(0, getCoins(m) + n);
  saveMeta(m);
  return m.coins;
}

/** Spend if the purse covers it. Returns the new balance, or null if it doesn't. */
export function spendCoins(n) {
  const m = loadMeta();
  if (getCoins(m) < n) return null;
  m.coins = getCoins(m) - n;
  saveMeta(m);
  return m.coins;
}

/* ------------------------------------------------------------ power-up wallet
 * Everything the player owns, for the rest of the game. It is seeded by the
 * teaching ponds and topped up from the Daily ladder, ads and the shop.
 */

export function getWallet(m = loadMeta()) {
  return { ...EMPTY_WALLET, ...(m.bank || {}) };
}

export function setWallet(wallet) {
  const m = loadMeta();
  m.bank = { ...EMPTY_WALLET, ...wallet };
  saveMeta(m);
}

export function recordCombo(n) {
  const m = loadMeta();
  if (n > m.maxCombo) { m.maxCombo = n; saveMeta(m); refreshAchievements(m); }
}

/* -------------------------------------------------------------- statistics */

export function computeStats(m = loadMeta(), p = loadProgress()) {
  // The ladder never ends (ladder.js), so there is no "complete": stats count
  // what has been crossed, and the arcs run up to the one the player is in.
  const done = new Set(p.done);
  const solved = done.size;
  const furthest = frontier(Infinity, p) + 1;
  let perfect = 0;
  let starPips = 0;
  let hardSolved = 0;
  let peakSolved = 0;
  let superSolved = 0;
  const perArc = {};
  for (let a = 0; a <= arcOf(furthest); a++) perArc[a] = { done: 0, total: ARC_LEN };
  for (const i of done) {
    const lv = ladderInfo(i + 1);
    if (perArc[lv.arc]) perArc[lv.arc].done += 1;
    if (lv.hard) hardSolved += 1;
    if (lv.superHard) superSolved += 1;
    if (lv.special) peakSolved += 1;
  }
  // every graded play counts, the Daily's included
  for (const s of Object.values(m.stars)) {
    starPips += s || 0;
    if (s === 3) perfect += 1;
  }
  return {
    solved, furthest, perfect, starPips, hardSolved, superSolved, peakSolved,
    streak: liveStreak(m), best: m.daily.best || 0, dailyCount: m.daily.count || 0,
    maxCombo: m.maxCombo || 0, perArc,
  };
}

/* ------------------------------------------------------------ achievements */

export const ACHIEVEMENTS = [
  { id: 'first', icon: '🐸', name: 'First hop', desc: 'Cross your first pond', test: (s) => s.solved >= 1 },
  { id: 'ten', icon: '🌿', name: 'Getting your feet wet', desc: 'Cross 10 ponds', test: (s) => s.solved >= 10 },
  { id: 'fifty', icon: '🪷', name: 'Pond-hopper', desc: 'Cross 50 ponds', test: (s) => s.solved >= 50 },
  { id: 'hundred', icon: '💯', name: 'Centurion Mosskip', desc: 'Cross 100 ponds', test: (s) => s.solved >= 100 },
  { id: 'marsh', icon: '👑', name: 'Marsh master', desc: 'Cross 500 ponds', test: (s) => s.solved >= 500 },
  { id: 'perfect10', icon: '⭐', name: 'Clean crossings', desc: '10 three-star solves', test: (s) => s.perfect >= 10 },
  { id: 'perfect50', icon: '🌟', name: 'Flawless', desc: '50 three-star solves', test: (s) => s.perfect >= 50 },
  { id: 'streak3', icon: '🔥', name: 'On a roll', desc: '3-day daily streak', test: (s) => s.best >= 3 },
  { id: 'streak7', icon: '📅', name: 'Weekly ritual', desc: '7-day daily streak', test: (s) => s.best >= 7 },
  { id: 'streak30', icon: '🏆', name: 'Devoted', desc: '30-day daily streak', test: (s) => s.best >= 30 },
  { id: 'hard', icon: '💪', name: 'No sweat', desc: 'Clear a HARD pond', test: (s) => s.hardSolved >= 1 },
  { id: 'peak', icon: '⛰️', name: 'Rare bloom', desc: 'Clear a SPECIAL pond', test: (s) => s.peakSolved >= 1 },
  { id: 'super', icon: '🌊', name: 'Deep water', desc: 'Clear a SUPER HARD pond', test: (s) => s.superSolved >= 1 },
  { id: 'combo', icon: '⚡', name: 'Chain reaction', desc: 'Land a ×5 combo', test: (s) => s.maxCombo >= 5 },
];

/** Re-evaluate every achievement; store & return the ids that JUST unlocked. */
export function refreshAchievements(m = loadMeta()) {
  const have = new Set(m.ach);
  const stats = computeStats(m);
  const fresh = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.test(stats)).map((a) => a.id);
  if (fresh.length) {
    m.ach = [...m.ach, ...fresh];
    saveMeta(m);
  }
  return fresh;
}

export function achievementById(id) {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/* --------------------------------------------------------------- cosmetics */

/* The frogs a player owns. Before frogs were bought they unlocked on their own
   at a pond count, so a save from then owns whichever frog it was wearing:
   nobody loses the frog they had on. */
function ownedOf(m) {
  const owned = new Set(Array.isArray(m.owned) ? m.owned : []);
  owned.add('classic');
  if (m.skin) owned.add(m.skin);
  return [...owned];
}

/* TESTING ONLY (2026-11-19): every frog counts as owned, so any can be equipped
   on Customize without coins or milestones. Developer mode only since the first
   APK (2026-11-25): players buy their frogs. */
export const ALL_FROGS_FOR_TESTING = DEV_MODE;

export function ownsFrog(id, m = loadMeta()) { return ALL_FROGS_FOR_TESTING || m.owned.includes(id); }

/** Buy a frog. Returns the new balance, or null if the purse doesn't cover it.
 *  The milestone-pond gate is the caller's (cosmetics.js milestoneReached). */
export function buyFrog(id, price) {
  const m = loadMeta();
  if (m.owned.includes(id)) return getCoins(m);
  if (getCoins(m) < price) return null;
  m.coins = getCoins(m) - price;
  m.owned = [...m.owned, id];
  saveMeta(m);
  return m.coins;
}

export function getSkin(m = loadMeta()) { return m.skin || 'classic'; }
export function setSkin(id) { const m = loadMeta(); m.skin = id; saveMeta(m); }
