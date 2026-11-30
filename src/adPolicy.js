/* Domino Path — when an interstitial may play (MONETISATION_PLAN.md §4.2).
   -----------------------------------------------------------------------------
   Meowdoku's eligibility chain (_compute_start_interstitial, base_game_page.gd:
   1659-1771), adapted, as PURE functions: everything the decision reads comes in
   through `ctx`, so tools/test/ad_policy.mjs runs it in Node. The first check
   that fails means no ad, and the reason says which one it was (developer mode
   shows it on the tester sheet).

   An interstitial only ever plays as a pond STARTS, before its board is shown:
   never mid-pond, never after a win or a fail. */

import { INTER, cooldownMs } from './monetisation.js';

/**
 * Should an interstitial play as this pond starts?
 *
 * ctx = {
 *   adFree     the player is subscribed
 *   kind       'ladder' | 'daily' | 'fish' | 'playtest'
 *   pond       the ladder pond number (1-based)
 *   guided     the guided opening is still running on this pond (guidance.js)
 *   session    sessionInfo() (session.js)
 *   ready      an interstitial is loaded and can show at once
 *   roll       a random number in [0, 1)
 *   storeOpen  the no-ads store can sell right now (purchases.js)
 *   today      the day key, for the once-a-day offer
 * }
 *
 * Returns { show, offer, unlock, rolled, reason }:
 *   show    play the interstitial
 *   offer   show the no-ads offer in its place instead (show is then false)
 *   unlock  the one-time unlock was earned just now: persist it
 *   rolled  the chance roll read the rewarded count: clear it
 */
export function interstitialDecision(ctx, cfg = INTER) {
  const s = ctx.session;
  const no = (reason, extra = {}) => ({ show: false, offer: false, unlock: false, rolled: false, reason, ...extra });

  // 1. a subscriber never sees one
  if (ctx.adFree) return no('subscribed');
  // 2. only ladder ponds and the Daily: never the golden fish (a bonus the
  //    player has just accepted), the tutorial or a developer-mode set
  if (ctx.kind !== 'ladder' && ctx.kind !== 'daily') return no(`kind:${ctx.kind}`);
  // 3. the one-time unlock: pond 11, the guide finished, a second session
  let unlock = false;
  if (!s.interUnlocked) {
    if (!(ctx.pond >= cfg.unlockPond)) return no('before-unlock-pond');
    if (ctx.guided) return no('guided');
    if (s.count < cfg.unlockSession) return no('first-session');
    unlock = true;
  }
  // 4. the first pond of every session is ad-free
  if (s.games < cfg.freePondsPerSession) return no('first-pond-of-session', { unlock });
  // 5. the cooldown since the last ad of ANY kind, rewarded ones included
  if (s.msSinceAd < cooldownMs(s.days)) return no('cooldown', { unlock });
  // 6. a player who chose a rewarded ad this session sees fewer forced ones
  let rolled = false;
  if (s.rewarded > 0) {
    rolled = true;
    if (!(ctx.roll < cfg.chanceAfterRewarded)) return no('roll', { unlock, rolled });
  }
  // 7. the player never waits for an ad to load
  if (!ctx.ready) return no('not-loaded', { unlock, rolled });
  // the Nth interstitial of a session becomes the no-ads offer, once a day
  if (ctx.storeOpen && s.inter + 1 === cfg.offerAt && s.offerDay !== ctx.today) {
    return { show: false, offer: true, unlock, rolled, reason: 'offer' };
  }
  return { show: true, offer: false, unlock, rolled, reason: 'show' };
}
