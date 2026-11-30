/* Domino Path — the one door every ad goes through (MONETISATION_PLAN.md §4).
   -----------------------------------------------------------------------------
   The game asks for an ad here and never talks to a network itself:

     showRewarded(placement, opts) → 'rewarded' | 'dismissed' | 'unavailable'
     interstitialReady() / showInterstitial(context)
     preloadRewarded()

   Three backends, picked once per load:
     admob   inside the Android app: Google AdMob through
             @capacitor-community/admob (loaded on demand, like the other
             Capacitor plugins). Google's TEST units until the live ones are
             filled in (monetisation.js).
     house   the web build: the game's own promo with a countdown, drawn by
             HouseAdHost (HouseAd.jsx). Rewarded only; web players never get
             an interstitial (it would pay nothing), testers in developer mode do.
     off     developer mode's "no ads" switch.

   A rewarded ad pays only on the network's reward callback. One that closes
   without it is waited on for RESTORE.waitMs and then queued as a missed reward
   (rewards.js), which Home pays out under Meowdoku's limits.

   The plugin resolves showRewardVideoAd() only when the reward is earned, and
   showInterstitial() as soon as the ad opens, so both are followed by their
   events (Rewarded, Dismissed, FailedToShow) rather than by the promise. */

import { NATIVE } from './native.js';
import { DEV_MODE } from './devmode.js';
import { adUnit, TEST_ADS, CHILD_DIRECTED, RESTORE } from './monetisation.js';
import { noteAdClosed } from './session.js';
import { queueMissedReward } from './rewards.js';
import { track } from './analytics.js';
import fx from './feedback.js';

/* ---------------------------------------------------- developer-mode switch */

const MODE_KEY = 'dominopath.tester.ads.v1';      // 'auto' | 'house' | 'off'
const FORCE_KEY = 'dominopath.tester.forceinter.v1';

export function adsOverride() {
  if (!DEV_MODE) return 'auto';
  try { return localStorage.getItem(MODE_KEY) || 'auto'; } catch { return 'auto'; }
}
export function setAdsOverride(v) {
  try { localStorage.setItem(MODE_KEY, v); } catch { /* private mode */ }
}
/** Developer mode: the next pond start plays an interstitial whatever the rules say. */
export function forceNextInterstitial(on = true) {
  try { if (on) localStorage.setItem(FORCE_KEY, '1'); else localStorage.removeItem(FORCE_KEY); } catch { /* private mode */ }
}
export function takeForcedInterstitial() {
  if (!DEV_MODE) return false;
  try {
    const on = localStorage.getItem(FORCE_KEY) === '1';
    if (on) localStorage.removeItem(FORCE_KEY);
    return on;
  } catch { return false; }
}

function pickMode() {
  const o = adsOverride();
  if (o === 'off') return 'off';
  if (o === 'house') return 'house';
  return NATIVE ? 'admob' : 'house';
}
// read once: switching it on the tester sheet takes effect on the next launch
const MODE = pickMode();
export const adsMode = () => MODE;

/* ------------------------------------------------------------ house ad host
   The house ad is React (HouseAd.jsx); this keeps the one request it is
   showing and lets the host component subscribe to it. */

let houseReq = null;
let houseId = 0;
const houseSubs = new Set();
function emitHouse() { houseSubs.forEach((fn) => fn(houseReq)); }
export function subscribeHouse(fn) {
  houseSubs.add(fn);
  fn(houseReq);
  return () => houseSubs.delete(fn);
}
function requestHouse(kind, placement, label) {
  return new Promise((resolve) => {
    houseId += 1;
    houseReq = {
      id: houseId, kind, placement, label,
      done: (result) => { houseReq = null; emitHouse(); resolve(result); },
    };
    emitHouse();
  });
}

/* ------------------------------------------------------------------- AdMob */

let AdMob = null;
let EV = null;                       // the plugin's event names
let consent = null;                  // the last UMP answer
const loaded = { rewarded: 0, interstitial: 0 };    // ms an ad finished loading (0 = none)
const loading = { rewarded: false, interstitial: false };
const fails = { rewarded: 0, interstitial: 0 };
// an AdMob ad expires an hour after loading
const FRESH_MS = 55 * 60 * 1000;
let showing = false;
let initP = null;

/** Start the ad SDK: consent first where the law needs it, then preload. Once. */
export function initAds() {
  if (initP) return initP;
  initP = (async () => {
    if (MODE !== 'admob') return;
    try {
      const m = await import('@capacitor-community/admob');
      AdMob = m.AdMob;
      EV = { R: m.RewardAdPluginEvents, I: m.InterstitialAdPluginEvents };
      await AdMob.initialize({
        initializeForTesting: TEST_ADS,
        tagForChildDirectedTreatment: CHILD_DIRECTED,
        tagForUnderAgeOfConsent: CHILD_DIRECTED,
        ...(CHILD_DIRECTED ? { maxAdContentRating: m.MaxAdContentRating.General } : {}),
      });
      await gatherConsent(m);
      preload('rewarded');
      preload('interstitial');
      track('ads_ready', { test: TEST_ADS, consent: consent?.status ?? 'none' });
    } catch (e) {
      AdMob = null;
      track('ads_init_failed', { error: String(e?.message || e).slice(0, 80) });
    }
  })();
  return initP;
}

/* Google's consent form (UMP) in the EEA, the UK and Switzerland. Asked on
   every launch: the SDK answers from its own memory and only shows the form
   when it is needed. */
async function gatherConsent(m) {
  try {
    let info = await AdMob.requestConsentInfo({ tagForUnderAgeOfConsent: CHILD_DIRECTED });
    if (info.isConsentFormAvailable && info.status === m.AdmobConsentStatus.REQUIRED) {
      info = await AdMob.showConsentForm();
    }
    consent = info;
  } catch {
    consent = null;   // outside the regions, or offline: ads are requested as usual
  }
}
const canRequest = () => !!AdMob && (!consent || consent.canRequestAds !== false);

/** Settings' "Privacy choices": shown only where the law asks for it. */
export function privacyChoicesNeeded() {
  return MODE === 'admob' && consent?.privacyOptionsRequirementStatus === 'REQUIRED';
}
export async function showPrivacyChoices() {
  if (!AdMob) return;
  try { await AdMob.showPrivacyOptionsForm(); } catch { /* nothing to show */ }
}

function fresh(kind) {
  return loaded[kind] > 0 && Date.now() - loaded[kind] < FRESH_MS;
}

function preload(kind) {
  if (!canRequest() || loading[kind] || fresh(kind)) return;
  loading[kind] = true;
  const opts = { adId: adUnit(kind), isTesting: TEST_ADS };
  const p = kind === 'rewarded' ? AdMob.prepareRewardVideoAd(opts) : AdMob.prepareInterstitial(opts);
  p.then(() => { loaded[kind] = Date.now(); fails[kind] = 0; })
    .catch(() => {
      loaded[kind] = 0;
      fails[kind] += 1;
      // no fill, or offline: try again later, backing off to five minutes
      setTimeout(() => preload(kind), Math.min(300_000, 15_000 * 2 ** (fails[kind] - 1)));
    })
    .finally(() => { loading[kind] = false; });
}

/** Ask for a rewarded ad ahead of the moment it may be wanted (a heart lost, the tray opened). */
export function preloadRewarded() {
  if (MODE === 'admob') preload('rewarded');
}

/** Can a rewarded ad be shown right now? (The button reads "No ad right now" when not.) */
export function rewardedReady() {
  if (MODE === 'off') return false;
  if (MODE === 'house') return true;
  return fresh('rewarded');
}

export function interstitialReady() {
  if (MODE === 'off') return false;
  if (MODE === 'house') return DEV_MODE;
  return fresh('interstitial');
}

export const adShowing = () => showing || !!houseReq;

/* Listen to plugin events for one showing, and drop every listener after it. */
function eventScope() {
  const handles = [];
  let closed = false;
  return {
    on(name, fn) {
      AdMob.addListener(name, fn).then((h) => { if (closed) h.remove(); else handles.push(h); }).catch(() => {});
    },
    close() {
      closed = true;
      handles.splice(0).forEach((h) => { try { h.remove(); } catch { /* gone */ } });
    },
  };
}

/**
 * Show a rewarded ad. `placement` names where it was offered (the plan's table:
 * 'revive', 'assist_reveal', 'daily_x2', …). `opts.label` is the house ad's
 * claim button; `opts.restore` is the items to queue if the ad closes without
 * its reward (only for placements Meowdoku restores: assists and the day-7 ×2).
 */
export async function showRewarded(placement, { label = 'Claim your reward', restore = null } = {}) {
  track('ad_rewarded_offer_taken', { placement, mode: MODE });
  if (MODE === 'off') return 'unavailable';
  if (MODE === 'house') {
    const result = await requestHouse('rewarded', placement, label);
    noteAdClosed('rewarded', { finished: result === 'rewarded' });
    track('ad_rewarded_result', { placement, result, mode: MODE });
    return result;
  }
  await initAds();
  if (!fresh('rewarded')) {
    preload('rewarded');
    track('ad_rewarded_result', { placement, result: 'unavailable', mode: MODE });
    return 'unavailable';
  }
  loaded.rewarded = 0;
  showing = true;
  fx.duck(true);
  return new Promise((resolve) => {
    const ev = eventScope();
    let rewarded = false;
    let dismissed = false;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      showing = false;
      fx.duck(false);
      noteAdClosed('rewarded', { finished: result === 'rewarded' });
      preload('rewarded');
      track('ad_rewarded_result', { placement, result, mode: MODE });
      resolve(result);
    };
    ev.on(EV.R.Rewarded, () => {
      rewarded = true;
      if (!dismissed) return;
      if (!settled) { ev.close(); finish('rewarded'); return; }
      // the reward came after the game had already moved on: owed, and confirmed
      ev.close();
      if (restore) queueMissedReward(placement, restore, true);
    });
    ev.on(EV.R.Dismissed, () => {
      dismissed = true;
      if (rewarded) { ev.close(); finish('rewarded'); return; }
      // a reward callback can trail the close by a moment; after that the game
      // moves on, and the ad counts as missed if nothing comes in RESTORE.waitMs
      setTimeout(() => { if (!rewarded) finish('dismissed'); }, 1500);
      setTimeout(() => {
        if (rewarded) return;
        ev.close();
        if (restore) queueMissedReward(placement, restore, false);
      }, RESTORE.waitMs);
    });
    ev.on(EV.R.FailedToShow, () => { ev.close(); finish('unavailable'); });
    AdMob.showRewardVideoAd().catch(() => { if (!dismissed) { ev.close(); finish('unavailable'); } });
  });
}

/**
 * Play an interstitial now (adPolicy.js has already said yes). Resolves when
 * it has closed, true if one was shown. `context` is for analytics only.
 */
export async function showInterstitial(context = {}) {
  if (MODE === 'off') return false;
  if (MODE === 'house') {
    if (!DEV_MODE) return false;
    await requestHouse('interstitial', 'pond_start', null);
    noteAdClosed('interstitial');
    track('ad_interstitial_shown', { ...context, mode: MODE });
    return true;
  }
  await initAds();
  if (!fresh('interstitial')) { preload('interstitial'); return false; }
  loaded.interstitial = 0;
  showing = true;
  fx.duck(true);
  const shown = await new Promise((resolve) => {
    const ev = eventScope();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      ev.close();
      clearTimeout(guard);
      resolve(ok);
    };
    // the pond must never stay behind an ad whose close event went missing
    const guard = setTimeout(() => finish(true), 120_000);
    ev.on(EV.I.Dismissed, () => finish(true));
    ev.on(EV.I.FailedToShow, () => finish(false));
    AdMob.showInterstitial().catch(() => finish(false));
  });
  showing = false;
  fx.duck(false);
  if (shown) {
    noteAdClosed('interstitial');
    track('ad_interstitial_shown', { ...context, mode: MODE });
  }
  preload('interstitial');
  return shown;
}
