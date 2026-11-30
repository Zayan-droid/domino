// The interstitial rules (src/adPolicy.js), case by case (MONETISATION_PLAN.md §4.2).
//   node tools/test/ad_policy.mjs
// Each case starts from a player who would get an ad, changes one thing, and
// checks the decision and its reason. Exits 1 on any failure.

import { interstitialDecision } from '../../src/adPolicy.js';
import { INTER, cooldownMs } from '../../src/monetisation.js';

const MIN = 60 * 1000;

// a player well past every gate: an ad is due
const base = () => ({
  adFree: false,
  kind: 'ladder',
  pond: 40,
  guided: false,
  ready: true,
  roll: 0.5,
  storeOpen: false,
  today: '2026-11-25',
  session: {
    count: 3, games: 2, inter: 0, rewarded: 0,
    msSinceAd: 10 * MIN, days: 10, interUnlocked: true, offerDay: null,
  },
});
const withS = (patch) => { const c = base(); c.session = { ...c.session, ...patch }; return c; };
const withC = (patch) => ({ ...base(), ...patch });

const cases = [
  ['due', base(), { show: true, reason: 'show' }],
  ['subscriber', withC({ adFree: true }), { show: false, reason: 'subscribed' }],
  ['golden fish', withC({ kind: 'fish' }), { show: false, reason: 'kind:fish' }],
  ['playtest', withC({ kind: 'playtest' }), { show: false, reason: 'kind:playtest' }],
  ['daily counts', withC({ kind: 'daily' }), { show: true, reason: 'show' }],
  // the one-time unlock
  ['pond 10, locked', (() => { const c = withS({ interUnlocked: false }); c.pond = 10; return c; })(), { show: false, reason: 'before-unlock-pond' }],
  ['pond 11 but guided', (() => { const c = withS({ interUnlocked: false }); c.pond = 11; c.guided = true; return c; })(), { show: false, reason: 'guided' }],
  ['pond 11, first session', (() => { const c = withS({ interUnlocked: false, count: 1 }); c.pond = 11; return c; })(), { show: false, reason: 'first-session' }],
  ['pond 11, session 2: unlocks', (() => { const c = withS({ interUnlocked: false, count: 2 }); c.pond = 11; return c; })(), { show: true, unlock: true }],
  ['unlocked stays unlocked when guided again', (() => { const c = withC({ guided: true }); c.pond = 5; return c; })(), { show: true }],
  // session protection
  ['first pond of the session', withS({ games: 0 }), { show: false, reason: 'first-pond-of-session' }],
  // cooldown by days since install
  ['day 0, 119 s', withS({ days: 0, msSinceAd: 119 * 1000 }), { show: false, reason: 'cooldown' }],
  ['day 0, 120 s', withS({ days: 0, msSinceAd: 120 * 1000 }), { show: true }],
  ['day 3, 89 s', withS({ days: 3, msSinceAd: 89 * 1000 }), { show: false, reason: 'cooldown' }],
  ['day 3, 90 s', withS({ days: 3, msSinceAd: 90 * 1000 }), { show: true }],
  ['day 10, 59 s', withS({ msSinceAd: 59 * 1000 }), { show: false, reason: 'cooldown' }],
  ['day 10, 60 s', withS({ msSinceAd: 60 * 1000 }), { show: true }],
  ['never an ad before', withS({ msSinceAd: Infinity }), { show: true }],
  // after a rewarded ad this session: 80 %
  ['rewarded, roll 0.79', (() => { const c = withS({ rewarded: 1 }); c.roll = 0.79; return c; })(), { show: true, rolled: true }],
  ['rewarded, roll 0.80', (() => { const c = withS({ rewarded: 1 }); c.roll = 0.8; return c; })(), { show: false, reason: 'roll', rolled: true }],
  ['no rewarded: no roll', (() => { const c = base(); c.roll = 0.99; return c; })(), { show: true, rolled: false }],
  // fill
  ['nothing loaded', withC({ ready: false }), { show: false, reason: 'not-loaded' }],
  // the offer in place of the session's third
  ['third, store open', (() => { const c = withS({ inter: 2 }); c.storeOpen = true; return c; })(), { show: false, offer: true, reason: 'offer' }],
  ['third, store closed', withS({ inter: 2 }), { show: true }],
  ['third, offer already today', (() => { const c = withS({ inter: 2, offerDay: '2026-11-25' }); c.storeOpen = true; return c; })(), { show: true }],
  ['second, store open', (() => { const c = withS({ inter: 1 }); c.storeOpen = true; return c; })(), { show: true }],
  ['offer needs a loaded ad', (() => { const c = withS({ inter: 2 }); c.storeOpen = true; c.ready = false; return c; })(), { show: false, reason: 'not-loaded' }],
];

let bad = 0;
for (const [name, ctx, want] of cases) {
  const got = interstitialDecision(ctx);
  const diffs = Object.entries(want).filter(([k, v]) => got[k] !== v);
  if (diffs.length) {
    bad += 1;
    console.log(`FAIL  ${name}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  } else {
    console.log(`ok    ${name}  (${got.reason})`);
  }
}

// the cooldown table itself
const cd = [[0, 120], [1, 120], [2, 90], [6, 90], [7, 60], [400, 60]];
for (const [days, s] of cd) {
  if (cooldownMs(days) !== s * 1000) { bad += 1; console.log(`FAIL  cooldown day ${days}: want ${s}s, got ${cooldownMs(days) / 1000}s`); }
}
if (INTER.unlockPond !== 11 || INTER.unlockSession !== 2) { bad += 1; console.log('FAIL  unlock constants moved'); }

console.log(bad ? `\n${bad} failing` : `\nall ${cases.length + cd.length} checks pass`);
process.exit(bad ? 1 : 0);
