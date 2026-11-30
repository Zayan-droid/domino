/* Domino Path — the rewards around the ads (MONETISATION_PLAN.md §4.1, §4.5, §5).
   -----------------------------------------------------------------------------
     missed rewards   an ad that closed without its reward callback is queued
                      (ads.js) and paid on Home. A confirmed one (the callback
                      came late) is always paid; an unconfirmed one only under
                      Meowdoku's limits: the player has finished RESTORE.needViews
                      rewarded ads in RESTORE.windowDays days, and at most
                      RESTORE.perDay a day (game_state.gd:2243-2299).
     landmark chests  two assists of different kinds on the first clear of a
                      landmark pond (monetisation.js LANDMARKS), paid once.
     subscriber gift  one of each assist, once a calendar day, on Home.

   Everything lands in the one wallet (meta.js); this file keeps only what has
   been queued or paid, on its own key. */

import { getWallet, setWallet, dayKey } from './meta.js';
import { RESTORE, VIP_GIFT, isLandmark } from './monetisation.js';
import { viewsWithin } from './session.js';

const KEY = 'dominopath.rewards.v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = ['reveal', 'shield', 'life'];

const BLANK = {
  pending: [],                       // [{ placement, items, confirmed, at }]
  restored: { day: null, n: 0 },     // restores paid today
  landmarks: [],                     // landmark ponds already paid
  vipDay: null,                      // the day the subscriber gift was last taken
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? { ...BLANK, ...JSON.parse(raw) } : { ...BLANK };
    if (!Array.isArray(s.pending)) s.pending = [];
    if (!Array.isArray(s.landmarks)) s.landmarks = [];
    if (!s.restored || typeof s.restored !== 'object') s.restored = { day: null, n: 0 };
    return s;
  } catch {
    return { ...BLANK, pending: [], landmarks: [], restored: { day: null, n: 0 } };
  }
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

/** Put `items` ({ reveal: 1, … }) in the wallet. */
export function creditItems(items) {
  const w = getWallet();
  for (const [id, n] of Object.entries(items || {})) w[id] = (w[id] || 0) + n;
  setWallet(w);
}

/* ---------------------------------------------------------- missed rewards */

export function queueMissedReward(placement, items, confirmed) {
  const s = load();
  const now = Date.now();
  s.pending = [
    ...s.pending.filter((p) => now - p.at < RESTORE.windowDays * DAY_MS),
    { placement, items, confirmed: !!confirmed, at: now },
  ].slice(-10);
  save(s);
}

/** What Home may pay out right now. */
export function claimableRewards(now = Date.now()) {
  const s = load();
  const today = dayKey();
  const usedToday = s.restored.day === today ? s.restored.n : 0;
  const regular = viewsWithin(RESTORE.windowDays, now) >= RESTORE.needViews;
  let room = Math.max(0, RESTORE.perDay - usedToday);
  const out = [];
  for (const p of s.pending) {
    if (now - p.at >= RESTORE.windowDays * DAY_MS) continue;
    if (p.confirmed) { out.push(p); continue; }
    if (regular && room > 0) { out.push(p); room -= 1; }
  }
  return out;
}

/** Pay everything claimable; returns the items handed over (summed), or null. */
export function claimRewards() {
  const list = claimableRewards();
  if (!list.length) return null;
  const s = load();
  const today = dayKey();
  const total = {};
  for (const p of list) for (const [k, n] of Object.entries(p.items)) total[k] = (total[k] || 0) + n;
  creditItems(total);
  const unconfirmed = list.filter((p) => !p.confirmed).length;
  s.restored = { day: today, n: (s.restored.day === today ? s.restored.n : 0) + unconfirmed };
  s.pending = s.pending.filter((p) => !list.some((q) => q.at === p.at && q.placement === p.placement));
  save(s);
  return total;
}

/* --------------------------------------------------------- landmark chests */

/** The chest a first clear of pond L pays, or null. Credits it and marks it paid. */
export function payLandmark(L) {
  if (!isLandmark(L)) return null;
  const s = load();
  if (s.landmarks.includes(L)) return null;
  // two different kinds, fixed by the pond number so a replayed save agrees
  const skip = KINDS[L % KINDS.length];
  const items = Object.fromEntries(KINDS.filter((k) => k !== skip).map((k) => [k, 1]));
  s.landmarks = [...s.landmarks, L];
  save(s);
  creditItems(items);
  return items;
}

/* -------------------------------------------------------- subscriber gift */

export function vipGiftDue() {
  return load().vipDay !== dayKey();
}

/** Hand over today's gift; returns the items, or null if it was already taken. */
export function claimVipGift() {
  const s = load();
  const today = dayKey();
  if (s.vipDay === today) return null;
  s.vipDay = today;
  save(s);
  creditItems(VIP_GIFT);
  return { ...VIP_GIFT };
}

/** A short line naming items: "1 Reveal a Hop, 1 Extra Life". */
export function itemsText(items, names) {
  return Object.entries(items || {})
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${names[k] || k}`)
    .join(', ');
}
