/* Domino Path — every number and ID the money side runs on (MONETISATION_PLAN.md).
   -----------------------------------------------------------------------------
   One place, the way the ladder's constants live in ladder.js, so tuning is an
   edit here and nothing else. The shape is Meowdoku's (D:\research2\analysis\
   MONETIZATION_AND_RETENTION.md): rewarded ads are the income, interstitials
   play only when a pond starts and are held back hard, and the one thing for
   sale is a subscription that removes them.

   ACCOUNTS. Everything in the first block is empty until the AdMob and
   RevenueCat accounts exist. Until then:
     - the app shows Google's own TEST ads (AD_UNITS_TEST), which pay nothing
       but run the whole flow exactly as live ones would;
     - the no-ads store stays hidden for players (purchases.js) and runs as a
       pretend store in developer mode;
     - the AdMob APP ID in android/app/src/main/AndroidManifest.xml is Google's
       sample one, and must be swapped together with the units below. */

import { DEV_MODE } from './devmode.js';

/* ------------------------------------------------------------- the accounts */

// AdMob ad units, from the AdMob console (ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN)
export const AD_UNITS_LIVE = {
  rewarded: '',
  interstitial: '',
};

// Google's published Android test units. Used whenever a live unit is missing,
// in developer mode, and under `npm run dev`: clicking our own live ads gets an
// AdMob account suspended, so testers never see one.
export const AD_UNITS_TEST = {
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
};

// RevenueCat's public Android SDK key (starts goog_). Empty = no store.
export const REVENUECAT_ANDROID_KEY = '';
// the RevenueCat entitlement the three products unlock
export const ENTITLEMENT = 'no_ads';

/* WHO THE GAME IS FOR (plan, decision 1). Set from the answer given in Play
   Console's target audience. If children are in it, every ad request is
   child-directed and rated General, and Play's Families policy applies. */
export const CHILD_DIRECTED = false;

const DEV_BUILD = typeof import.meta !== 'undefined' && !!import.meta.env?.DEV;
/** Test ads: developer mode, the dev server, or no live unit yet. */
export const TEST_ADS = DEV_MODE || DEV_BUILD || !AD_UNITS_LIVE.rewarded || !AD_UNITS_LIVE.interstitial;
export const adUnit = (kind) => (TEST_ADS ? AD_UNITS_TEST[kind] : AD_UNITS_LIVE[kind]);

/* ------------------------------------------------------- the subscription
   One edition at Meowdoku's "Base" prices (plan, decision 5). The prices here
   are only for the pretend store in developer mode; the real paywall always
   shows what Google Play says. Never a made-up "original" price (plan §12). */
export const PRODUCTS = [
  { id: 'noads_week', period: 'week', label: 'Weekly', fallbackPrice: 3.99 },
  { id: 'noads_month', period: 'month', label: 'Monthly', fallbackPrice: 7.99 },
  { id: 'noads_year', period: 'year', label: 'Yearly', fallbackPrice: 34.99 },
];

// what a subscriber is handed once a day, on Home (Meowdoku: +1/+2 hint and locate)
export const VIP_GIFT = { reveal: 1, shield: 1, life: 1 };

/* -------------------------------------------------------------- sessions
   A new session starts after this long in the background
   (session_manager.gd:13, 30 minutes). */
export const SESSION_GAP_MS = 30 * 60 * 1000;

/* ---------------------------------------------------------- interstitials
   The checks, in order, are in adPolicy.js. */
export const INTER = {
  // unlocked for good once the player reaches this pond with the guide finished…
  unlockPond: 11,
  // …and is on at least this session (inter_unlock_session, default 2)
  unlockSession: 2,
  // ponds finished this session before the first ad (inter_extra_protect_lc
  // {session_game_2}: the first pond of every session is ad-free)
  freePondsPerSession: 1,
  // seconds between ads, by days since install: [below this many days, seconds].
  // Meowdoku's US strategy runs 120 → 60 over the first weeks.
  cooldown: [[2, 120], [7, 90], [Infinity, 60]],
  // chance the ad plays after the player chose a rewarded one this session
  // (inter_prob group 3: 80 % after one or more)
  chanceAfterRewarded: 0.8,
  // the Nth interstitial of a session is swapped for the no-ads offer, at most
  // once a day (is_vip = 2: the 3rd)
  offerAt: 3,
};

/** The cooldown, in ms, for a player this many days in. */
export function cooldownMs(days) {
  const row = INTER.cooldown.find(([below]) => days < below) || INTER.cooldown[INTER.cooldown.length - 1];
  return row[1] * 1000;
}

/* ---------------------------------------------------------- rewarded ads
   What can be bought with one is decided where it is offered (Game.jsx,
   League.jsx). These are the rules around them. */
export const REWARDED = {
  // a revive refills every heart and may be taken again (plan, decision 3)
  reviveFull: true,
  reviveLimit: Infinity,
};

/* Missed rewards (Meowdoku's "restore", unikit_manager.gd:1145-1215): an ad
   that closed without its reward callback is queued, and Home pays it out. */
export const RESTORE = {
  // how long a late reward callback is waited for after the ad closes
  waitMs: 30_000,
  // at most this many restores a day…
  perDay: 3,
  // …and only for a player with this many finished rewarded ads…
  needViews: 3,
  // …in this many days
  windowDays: 3,
};

/* ------------------------------------------------------- landmark chests
   landmark_reward_rules.gd: 100, 200, 300, 500, 800, 1000, 1500, 2000, then
   every 1000. Ours adds 25 and 50, because pond 100 is a long way off. */
export const LANDMARKS = [25, 50, 100, 200, 300, 500, 800, 1000, 1500, 2000];
export function isLandmark(L) {
  return LANDMARKS.includes(L) || (L > 2000 && L % 1000 === 0);
}
// how many assists a landmark chest holds (two different kinds)
export const LANDMARK_ITEMS = 2;

/* --------------------------------------------------------- retention hooks */

// the review prompt: once, after a 3-star win from this pond (plan §7)
export const REVIEW_FROM_POND = 15;

// local reminders, 24-hour clock (plan §7; launcher.gd:1016-1099, streak_push_scheduler.gd)
export const REMINDERS = {
  noon: { hour: 12, minute: 0 },
  evening: { hour: 20, minute: 0 },
  streak: { hour: 19, minute: 0 },
};
