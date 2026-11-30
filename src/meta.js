/* The "beyond the puzzle" layer — stars, the Daily Pond, the daily streak,
 * achievements, and which frog is equipped. Kept separate from progress.js
 * (which stays the tiny solved/last store) and dependency-free. All
 * localStorage, no backend.
 */

import { ladderInfo, arcOf, ARC_LEN } from './ladder.js';
import { loadProgress, frontier } from './progress.js';
import { EMPTY_WALLET, STREAK_CHEST, STREAK_CYCLE, streakCycleDay } from './powerups.js';
import { DEV_MODE } from './devmode.js';

const KEY = 'dominopath.meta.v1';

// Made fresh each time: a spread of a shared object would hand every caller
// the same `stars` to write into.
function blank() {
  return {
    stars: {},        // { [idx]: 1|2|3 }  best grade earned
    bestMs: {},       // { [idx]: ms }     fastest clean solve
    // The Daily Pond: the day it was last cleared, and on how many days.
    daily: { last: null, count: 0 },
    // The daily streak (Meowdoku's feature_daily_streak.gd): kept by the first
    // win of each day, on a ladder pond or the Daily. `last` is the day of that
    // win, `n` the run of days, `best` the longest run.
    streak: { last: null, n: 0, best: 0 },
    ach: [],          // unlocked achievement ids
    maxCombo: 0,
    // The power-up wallet. Seeded three at a time by the pond that teaches each
    // assist, then topped up by the streak's Day 7 chest, by ads, and by coins (see
    // powerups.js). Stored under `bank` because that is where earlier saves
    // already keep it.
    bank: { ...EMPTY_WALLET },
    coins: 0,         // the shop currency; earned on first clears
    skin: 'classic',
    owned: ['classic'],   // frogs bought on Customize; Pip comes free
  };
}

/* Saves from before 2026-11-26 kept the streak inside `daily`, because only the
   Daily Pond kept it then; its days carry straight over. */
function streakOf(m) {
  if (m.streak && typeof m.streak === 'object') return { ...blank().streak, ...m.streak };
  const d = m.daily || {};
  return { last: d.last ?? null, n: d.streak || 0, best: d.best || 0 };
}

export function loadMeta() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const m = JSON.parse(raw);
    return {
      ...blank(),
      ...m,
      daily: { last: m.daily?.last ?? null, count: m.daily?.count || 0 },
      streak: streakOf(m),
      stars: m.stars || {},
      bestMs: m.bestMs || {},
      ach: Array.isArray(m.ach) ? m.ach : [],
      bank: { ...EMPTY_WALLET, ...(m.bank || {}) },
      coins: Number.isFinite(m.coins) ? m.coins : 0,
      owned: ownedOf(m),
    };
  } catch {
    return blank();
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

/** The Daily Pond has been cleared today. */
export function playedDailyToday(m = loadMeta()) {
  return m.daily.last === dayKey();
}

/** Today's win has already kept the streak (Meowdoku's !can_checkin_today). */
export function checkedInToday(m = loadMeta()) {
  return m.streak.last === dayKey();
}

/** Live streak for display: still "alive" if the last check-in was today or
 *  yesterday, otherwise it has lapsed to 0 (get_display_streak). */
export function liveStreak(m = loadMeta()) {
  const { last, n } = m.streak;
  if (!last) return 0;
  if (last === dayKey() || last === shiftDay(-1)) return n;
  return 0;
}

/**
 * The week the streak page draws (feature_daily_streak.gd get_week_slots): the
 * seven days of the cycle, each with the weekday it falls on — counted from the
 * day the week began, so the slots read MON TUE … for a streak begun on a
 * Monday — whether it is checked, and which slot is today's. The last is the
 * chest's.
 */
export function streakWeek(m = loadMeta()) {
  const n = liveStreak(m);
  const done = checkedInToday(m);
  const cyc = streakCycleDay(n);
  // a finished week stays full for the rest of its last day, then starts over
  const filled = n <= 0 || (cyc === STREAK_CYCLE && !done) ? 0 : cyc;
  const today = done ? filled - 1 : filled;
  const first = new Date();
  first.setDate(first.getDate() - today);
  const start = first.getDay();
  return {
    filled,
    today,
    days: Array.from({ length: STREAK_CYCLE }, (_, i) => ({
      day: i + 1, chest: i === STREAK_CYCLE - 1, weekday: (start + i) % 7, done: i < filled,
    })),
  };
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
 * Record a solved pond. Returns { stars, newlyUnlocked, streak, coins }:
 * `newlyUnlocked` is the achievement ids that just fired, `streak` is today's
 * check-in when this win was the day's first to count (see checkIn; null
 * otherwise), and `coins` is what this clear paid — 0 unless it was the pond's
 * first. `isDaily` marks the Daily Pond cleared for today; `streakWin` says the
 * win counts for the streak — a ladder pond or the Daily, as Meowdoku counts
 * main levels and the daily challenge (is_win_qualifies).
 */
export function recordSolve(idx, { stars = 1, ms = null, isDaily = false, streakWin = false, maxCombo = 0 } = {}) {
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

  if (isDaily && m.daily.last !== dayKey()) {
    m.daily.last = dayKey();
    m.daily.count = (m.daily.count || 0) + 1;
  }
  const streak = streakWin ? checkIn(m) : null;

  // achievements are checked against fresh stats (progress + this just-saved meta)
  saveMeta(m);
  const newlyUnlocked = refreshAchievements(m);

  return { stars, newlyUnlocked, streak, coins };
}

/* Today's check-in (feature_daily_streak.gd do_checkin, :227-282), into `m`.
   Once a day, and never on a day before the last one (a clock put back). Returns
   { n, best, prevBest, fresh, repair, chest }, or null when today has already counted:
   `fresh` is a streak starting at 1, `repair` is { was } when exactly one day
   was missed with a streak of 2 or more — the player may restore it with an ad
   (should_offer_revive, REVIVE_MAX_DAYS_BASELINE = 1) — and `chest` is what
   today paid: STREAK_CHEST on a Day 7, otherwise null. */
function checkIn(m) {
  const t = dayKey();
  const s = m.streak;
  if (s.last && s.last >= t) return null;
  const was = s.n || 0;
  const prevBest = s.best || 0;
  const repair = s.last === shiftDay(-2) && was >= 2 ? { was } : null;
  s.n = s.last === shiftDay(-1) ? was + 1 : 1;
  s.best = Math.max(prevBest, s.n);
  s.last = t;
  const chest = streakCycleDay(s.n) === STREAK_CYCLE ? { ...STREAK_CHEST } : null;
  if (chest) payChest(m);
  return { n: s.n, best: s.best, prevBest, fresh: s.n === 1, repair, chest };
}

function payChest(m) {
  const w = { ...EMPTY_WALLET, ...(m.bank || {}) };
  for (const [id, k] of Object.entries(STREAK_CHEST)) w[id] += k;
  m.bank = w;
}

/**
 * Streak repair, bought with a rewarded ad after the day's first win: the
 * streak carries on as if the missed day had been played, so `was` + the missed
 * day + today (revive_streak, :343-389). The check-in started a new streak at
 * Day 1, which pays nothing; if the restored days cross a Day 7 — the missed
 * day or today — the chest opens (:359-361). Returns { n, best, chest,
 * chestMissed } (`chestMissed`: the Day 7 was the missed day), or null when
 * there is nothing to repair (not today's fresh check-in).
 */
export function repairStreak(was) {
  const m = loadMeta();
  const s = m.streak;
  if (s.last !== dayKey() || s.n !== 1 || !(was >= 2)) return null;
  s.n = was + 2;
  s.best = Math.max(s.best || 0, s.n);
  const chestMissed = streakCycleDay(was + 1) === STREAK_CYCLE;
  const chest = chestMissed || streakCycleDay(s.n) === STREAK_CYCLE ? { ...STREAK_CHEST } : null;
  if (chest) payChest(m);
  saveMeta(m);
  refreshAchievements(m);
  return { n: s.n, best: s.best, chest, chestMissed };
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
    streak: liveStreak(m), best: m.streak.best || 0, dailyCount: m.daily.count || 0,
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
  { id: 'super', icon: '🌊', name: 'Deep end', desc: 'Clear a SUPER HARD pond', test: (s) => s.superSolved >= 1 },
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
