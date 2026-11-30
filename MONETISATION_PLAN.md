# Monetisation plan

This plan brings Meowdoku's revenue model to Domino Path. The model is ads first, plus a
no-ads subscription. Our own code was read on 2026-11-25. Meowdoku's facts come from
`D:\research2\analysis\MONETIZATION_AND_RETENTION.md` and the decompiled game in
`D:\research2\recovered\`.

## 0. Status (2026-11-25): built, waiting for the accounts

Zayan accepted every recommendation in section 3, and the whole system is built with
placeholders where the accounts go. Backup of the code before it: `legacy/pre-monetisation-2026-11-25/`.

**What runs today:**
- **In the app:** Google's TEST ads through AdMob, for every placement in section 4, with the
  consent form. They pay nothing but run exactly like live ones.
- **On the web:** the house promo stands in for rewarded ads. Web players never get an
  interstitial; testers in developer mode do.
- **The no-ads store:** hidden for players until RevenueCat is set up. Developer mode has a
  pretend store that charges nothing, so the paywall, the daily gift and restore can all be
  played.
- **Analytics:** events go to the console in developer mode, and nowhere for players, until
  Firebase exists.

**Where the accounts go:**

| Account | Where | What |
|---|---|---|
| AdMob app ID | `android/app/src/main/AndroidManifest.xml`, `com.google.android.gms.ads.APPLICATION_ID` | Replace Google's sample `ca-app-pub-3940256099942544~3347511713` |
| AdMob ad units | `src/monetisation.js` `AD_UNITS_LIVE` | One rewarded and one interstitial unit. Live ads start only when both are filled and developer mode is off |
| Audience answer | `src/monetisation.js` `CHILD_DIRECTED` | `true` if Play Console's target audience includes children (decision 1) |
| RevenueCat | `src/monetisation.js` `REVENUECAT_ANDROID_KEY` | The public Android SDK key (`goog_…`). In RevenueCat: entitlement `no_ads`; a current offering with weekly, monthly and annual packages |
| Play Console | Subscriptions | `noads_week`, `noads_month`, `noads_year` at $3.99, $7.99, $34.99, linked in RevenueCat |
| Upload key | `android/keystore.properties` (never shared) | `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. Release builds then sign with it; without it they still sign with the debug key, for sideloading |
| Firebase | `src/analytics.js` `send()` | Analytics first, Remote Config over `monetisation.js` later |
| Privacy policy, `app-ads.txt` | the website in the store listing | Section 9 |

**Not checked yet:** ads, billing, reminders and the review card on a real phone. That needs
the Play internal testing track (section 5).

**What changed from the draft:**
- The paywall is a sheet over the screen that opens it, not its own screen.
- Ads, the store and the rules are split as section 8 says. The house ad moved out of
  `Game.jsx` into `HouseAd.jsx`, mounted once in `App.jsx`.
- A revive now refills every heart and can be taken again (decision 3).

## 1. The model in one paragraph

Meowdoku earns money in three ways:

- **Rewarded ads** are the main income. Players watch one for a revive, for another tool, or to
  double a chest. The game's design leads players there: a small starting stock of tools, no
  energy timer, and no other way to refill.
- **Interstitials** play only when a puzzle starts. They are held back hard: none before level
  11 or before the second session, never on the first game of a session, at least 60–120 s
  apart, and less often after the player has watched a rewarded ad.
- **A subscription** removes the forced ads and adds a small daily gift. It is the only thing
  for sale. There are no coin packs and no consumables.

We copy that shape. We leave out the parts that are dishonest or that break this project's rules
(section 12).

## 2. Where we stand today

Much of the plumbing is already built. The ads are fake and nothing can be bought with money.

| Meowdoku | Domino Path today | Gap |
|---|---|---|
| Rewarded ad → +1 tool when out | Refill sheet: "Watch a short ad for +1", unlimited (`Game.jsx` `startAd`/`claimAd`) | The ad is a 5-second house promo |
| Rewarded ad → revive, unlimited, lives back to full | Fail card: one continue per attempt, +1 heart | A real ad; revive rules (decision 3) |
| Small starting stock, no refill on its own | 3 of each assist, granted once (`powerups.js` `GRANT`) | None |
| Daily streak chest, ×2 by ad | Daily ladder: +1 a day, one of each on day 7 (`meta.js` `recordSolve`) | The ×2 |
| Streak repair by ad | Nothing. A missed day resets the streak | New |
| Leaderboard prize, ×2 by ad | League prize (`League.jsx` `take`) | The ×2 |
| Landmark chests (100, 200, 300, 500…) ×2 by ad | Nothing | New |
| Golden-fish levels (1 life) | Golden fish, every 4th win from pond 35 | None |
| Interstitial at puzzle start | Nothing | New |
| Banner | Nothing | Leave out at launch (4.4) |
| No-ads subscription + daily gift | Nothing | New |
| Coins | Earned on first clears and spent on assists (50) and frogs. Nothing like it in Meowdoku | Keep. No coin packs at launch |
| Missed-reward restore | Nothing | New |
| Local push reminders, rate-us prompt | Nothing | New (phase 5) |
| Remote A/B config, analytics | Tester telemetry only (`playlog.js`) | Decision 6 |

## 3. Decisions to make before building

Each decision has a recommendation. Nothing in phases 1–2 can be built until decisions 1, 2 and
5 are settled.

1. **Who is the game for?** The cozy frog art can make Play treat the app as appealing to
   children. If children are part of the target audience, Play's Families policy applies:
   only Families-certified ad SDKs, child-directed ad requests, and no personalised ads. That
   roughly halves what an ad earns.
   *Recommendation:* declare the honest audience in Play Console before anything else. If
   that includes under-13s, plan on the Families setup from day one rather than retrofitting
   it.
2. **Ad network.** *Recommendation:* **Google AdMob** through the Capacitor AdMob plugin
   (`@capacitor-community/admob`; use the release line that matches Capacitor 7 and check at
   install).
   - It covers rewarded, interstitial, banner and Google's consent form (UMP) in one plugin.
   - Mediation can be added later inside AdMob.
   - Meowdoku uses AppLovin MAX. MAX pays better at scale, but it has no maintained Capacitor
     plugin, so it would mean writing our own Java bridge. Revisit once revenue justifies it.
3. **How generous is a revive?** Meowdoku refills lives to the cap and allows unlimited
   revives. We currently allow one, worth one heart.
   *Recommendation:* match Meowdoku. Revive refills to full (3 hearts, 1 on a golden fish),
   with no limit. Revives are the main rewarded view for weaker players, and each one already
   costs a 15–30 s ad.
   *Cost:* a determined player can guess their way through a pond. The ladder's DDA already
   reads revives (`noteRevive`), so the difficulty still eases for them.
4. **Unlimited "+1 by ad" for assists?** This is flagged as open in our notes. Meowdoku allows
   it without limit, and so do we today. *Recommendation:* keep it unlimited. Ad networks cap
   frequency themselves.
5. **What does the subscription cost?** Meowdoku tests two editions:

   | Edition | Weekly | Monthly | Yearly |
   |---|---|---|---|
   | Pro | $6.99 | $14.99 | $69.99 |
   | Base | $3.99 | $7.99 | $34.99 |

   *Recommendation:* launch **one edition at the Base prices**. We are new and unknown, and
   three products are simpler to support than six. The alternative is a one-time "Remove ads
   forever" purchase. It is simpler to build (no renewals, no grace periods) but earns less over
   a player's lifetime. Meowdoku chose subscriptions only.
6. **Analytics for players.** Without it, the cooldowns and prices cannot be tuned. Ad
   revenue, rewarded views per player and D1/D7 retention would be guesses.
   *Recommendation:* Firebase Analytics from the first monetised release. Firebase Remote Config
   comes later (phase 6) and replaces Meowdoku's A/B server. Either way the privacy policy and
   Play's Data safety form must list it.
7. **The web build.** AdMob runs only in the app. *Recommendation:* the web (PWA) keeps today's
   house promo as its "ad". Web is mostly testers, and the placeholder already works. The
   subscription is not offered on the web.

## 4. Ads

### 4.1 Rewarded placements

The player always chooses to watch these. Every one goes through one facade, `ads.showRewarded`
(section 8), and pays only on the network's "reward earned" callback.

| Placement | Where | Reward | Status |
|---|---|---|---|
| `revive` | Fail card | Hearts back to full (decision 3) | Replace placeholder |
| `assist_reveal` / `assist_shield` / `assist_life` | Refill sheet (empty tray button) | +1 of that assist | Replace placeholder |
| `daily_x2` | The streak page's Day 7 chest (Collect ×2) | Double the Day 7 chest | New |
| `league_x2` | League prize claim | Double the prize | New |
| `streak_repair` | Daily win card, after exactly one missed day with a streak of at least 2 | The streak carries on as if the missed day was played. No back-filled reward | New |
| `landmark_x2` | Win card on a landmark pond (4.5) | Double the landmark chest | New |

Rules:

- **No ad available** (offline, no fill, consent refused): the button shows "No ad right now" and
  stays disabled. The coin option on the refill sheet still works, and the fail card still
  offers Restart. The game stays fully playable offline. Ads are best effort.
- **Missed rewards** (Meowdoku's "restore"): sometimes an ad closes but the reward callback
  never arrives. If 30 s pass that way, the reward is queued. Home pays it out the next time it
  opens, at most 3 a day, and only for players with at least 3 completed rewarded views in the
  last 3 days. Assists and ×2 rewards can be restored. A revive cannot, because the moment has
  passed.
- **Subscribers still see rewarded ads**, as in Meowdoku. The subscription removes only the ads
  nobody chose to watch.

### 4.2 Interstitials

An interstitial plays only at **pond start**, before the board appears. That covers Next pond
from the win card, Play from Home, a pond picked on the map, Restart after a fail, and the Daily
Pond. It never plays mid-pond, after a win, or after a fail.

The checks run in this order (Meowdoku's `_compute_start_interstitial`, adapted). The first one
that fails means no ad.

1. Not subscribed.
2. Not in the tutorial, the golden fish (an optional bonus the player just accepted), or any
   developer-mode set.
3. **Unlocked, permanently, once the player has reached pond 11, guidance has finished**
   (`guidance.js` READINESS), **and it is at least their 2nd session.** Pond 11 is also where
   Extra Life and the league arrive. Waiting for READINESS protects players who are still
   learning past pond 10.
4. **Not the first pond of the session.** A new session starts after 30 minutes in the
   background.
5. **Cooldown since the last ad of any kind has passed.** Watching a rewarded ad also restarts
   the clock. The cooldown depends on days since install (Meowdoku's US settings):
   - days 0–2: 120 s;
   - days 2–7: 90 s;
   - after that: 60 s.
6. **Chance roll:** 100%, or 80% if the player has watched a rewarded ad this session. That
   counter resets after each roll, as in Meowdoku.
7. **An ad is loaded.** The player never waits for one.

Implementation notes:

- The pond's clock (`bestMs`, the play log) starts when the ad closes. The game's audio is
  paused while any ad is up.
- The back button is ignored while an ad is showing.
- Preload the next interstitial when a pond is won, so step 7 rarely fails.

### 4.3 Subscription offer in place of an interstitial

Meowdoku sometimes shows its subscription page instead of the 3rd interstitial of a session, at
most once a day. We copy that, with one change: if the player closes the page, the pond starts
**with no ad**. The offer took that ad's place, and we don't follow a refusal with an ad.

### 4.4 Banner: not at launch

Meowdoku's own US settings switch the banner off at every stage. Our layout is tight at the
bottom (the tray, `--safe-bottom`), and a banner earns little next to rewarded ads.
Revisit in phase 6 as a measured test, on the game screen only, from pond 11.

### 4.5 Landmark chests

Pond 100 is a long way off, so we add two early landmarks to Meowdoku's list. The chests come at
ponds **25, 50, 100, 200, 300, 500, 800, 1000, 1500, 2000, then every 1000**. Each holds
2 assists of different kinds, and the player can double it with an ad (`landmark_x2`). Record
which landmarks have been paid in `meta.js`, so a replay never pays twice.

### 4.6 Consent and privacy

- On first launch in the EEA, UK or Switzerland, Google's consent form (UMP, through the
  same plugin) runs before any ad request. Google requires a certified consent tool there.
- If consent is refused, request non-personalised ads only.
- Settings gets a "Privacy choices" entry that reopens the form.
- With decision 1: if children are in the audience, every ad request is child-directed.

### 4.7 Performance (see `PERFORMANCE.md`)

- Initialise the ad SDK when the browser is idle after Home has drawn, never on the launch path.
- Load a rewarded ad when the first heart is lost or the tray is opened, not at launch.
- Ads are native overlays above the WebView, so no ad sits inside the React tree.
- Measure APK size before and after. The SDK adds a few MB.

## 5. The no-ads subscription

**Products:** `noads_week`, `noads_month` and `noads_year`, one subscription group in Play
Console, at the decision-5 prices.

**What it gives:**

- No interstitials (and no banner if one ever ships).
- A daily gift of one of each assist (Reveal a Hop, Second Chance, Extra Life), claimed on Home.
  This sits first in Home's pop-up order, as in Meowdoku.

**Entry points:**

- a "No ads" row in Home's settings menu, always reachable;
- the interstitial swap in 4.3.

Unlike Meowdoku, the offer is not hidden behind a server switch. We have no server to switch
it on with.

**What the paywall shows:**

- **Real prices** from the store, never hard-coded.
- **An honest saving** on the yearly plan, worked out from our own monthly price. At Base prices,
  12 × $7.99 = $95.88 against $34.99, so "Save 63%".
- That it renews automatically, how to cancel, and the store's terms. Play requires all three.
- **Restore purchases.**

**Plumbing:**

- *Recommendation:* RevenueCat (`@revenuecat/purchases-capacitor`; check that its release
  supports Capacitor 7). It checks receipts on its own server, so we need no backend. It also
  handles renewals, grace periods and refunds, and reports subscription numbers. It is free at
  small scale (check current pricing).
- *The alternative* is `cordova-plugin-purchase`. It has no third-party server, and we would
  handle more edge cases ourselves.
- **Offline play:** the entitlement is cached in `localStorage` (`dominopath.vip.v1`), with an
  expiry date. Offline, the cached expiry decides. Online, it is re-checked at launch and on
  resume.
- **Testing:** subscriptions cannot be tested on a sideloaded APK. The build has to be uploaded
  to a Play **internal testing** track, signed with the real upload key, with the testers added
  as license testers.

## 6. Economy numbers

Every number lives in one new file, `src/monetisation.js`, the way the ladder's constants live
in `ladder.js`. Phase 6 can then let Remote Config override them.

| Constant | Meowdoku | Ours at launch |
|---|---|---|
| Interstitial unlock | level 11, session 2 | pond 11 + guidance finished, session 2 |
| New session after | 30 min in background | 30 min |
| First game of session | ad-free | ad-free |
| Cooldown | 60 s (US: 120 → 60 over the first weeks) | 120 / 90 / 60 s by days since install |
| Show chance after a rewarded view | 80% | 80% |
| Revive | unlimited, lives to cap | decision 3 |
| +1 tool by ad | unlimited | unlimited (as today) |
| Starting tools | 5/5/2/5 | 3 of each (as today) |
| Daily streak reward | chest 2+2 every 7 days | chest of two of each every 7 days, ×2 by ad (since 2026-11-26) |
| Subscriber daily gift | +1 or +2 hint and locate | one of each assist |
| Missed-reward restore | 30 s, at most 3 a day | same |
| Coins | none | first clears 5/10/15; assist 50; frogs (as today) |

We sell no coins at launch. Coins stay something you earn by playing well, which is part of why
the stars matter.

## 7. Retention hooks (phase 5)

- **Local reminders** (`@capacitor/local-notifications`), no server:
  - 12:00 and 20:00 daily nudges;
  - 19:00 "your streak is waiting" if today's Daily Pond isn't played.
  - Android 13+ needs the notification permission. Ask right after the player's first Daily
    win, not at launch: that is the moment the reminder means something to them.
  - Texts in Mosskip's voice.
- **Review prompt:** once, after a 3-star win from pond 15, call Play's in-app review directly.
  We have the choice of a small plugin or a few lines of Java in our own plugin, like
  `PondHaptics`. There is **no star-rating gate in front of it** (section 12).

## 8. Code layout

**New files:**

- `src/monetisation.js`: the numbers in section 6, the ad unit IDs (Google's test IDs whenever
  `DEV_MODE` is on or the app runs under `npm run dev`), and the product IDs.
- `src/session.js`: counts sessions (from `@capacitor/app` `appStateChange`, which we already
  depend on, and `visibilitychange` on the web). It also counts ponds played this session and
  days since first open. Stored in `dominopath.session.v1`.
- `src/adPolicy.js`: the interstitial checks in 4.2 as **pure functions**: given the context,
  return `{ show, reason }`. Pure so that a Node test can run them.
- `src/ads.js`: the one facade the game calls. It provides `init()`, `rewardedReady(placement)`,
  `showRewarded(placement)` → `'rewarded' | 'dismissed' | 'unavailable'`, and
  `maybeInterstitial(context)`. In the app it loads the AdMob plugin with a dynamic import, as
  `backButton.js` loads `@capacitor/app`. On the web it shows the house promo.
- `src/HouseAd.jsx`: the placeholder modal, moved out of `Game.jsx`, mounted once in `App.jsx`
  so any screen can ask for an ad.
- `src/purchases.js`: `isAdFree()`, `loadProducts()`, `buy()`, `restore()`, and the cached
  entitlement.
- `src/Paywall.jsx`: the no-ads sheet, opened over Home (settings) or the pond (the offer). It
  registers a back handler.
- `src/rewards.js`: missed-reward restores, landmark chests, the subscriber gift.
- `src/reminders.js`, `src/review.js` (+ `PondReviewPlugin.java`), `src/analytics.js`,
  `src/monetisation.css`.
- `tools/test/ad_policy.mjs`: a table of cases for `adPolicy.js`. For example:
  - pond 10 → no;
  - first pond of a session → no;
  - 59 s after a rewarded ad → no;
  - a subscriber → no.

**Changes to existing files:**

- `Game.jsx`:
  - `startAd`/`claimAd` call `ads.showRewarded`;
  - interstitial before the board on pond start;
  - revive rules from decision 3;
  - the clock excludes ad time and audio is paused;
  - the ×2, streak-repair and landmark offers on the win card.
- `meta.js`: streak repair, paid landmarks, pending (restored) rewards, the subscriber gift's
  last-claimed day.
- `League.jsx`: the ×2 on the prize.
- `Home.jsx`:
  - the "No ads" and "Privacy choices" rows in settings;
  - the subscriber gift and restored rewards in the pop-up order;
  - the ×2 on the streak calendar's day 7.
- `GAME_GUIDE.md` and `CLAUDE.md`: updated once the features are real.
- `android/`:
  - the AdMob app ID in `AndroidManifest.xml`;
  - a release signing config for the real upload key;
  - `bundleRelease` (an AAB) for Play.
  - Bump `versionCode`/`versionName` as always.

**Developer mode only** (CLAUDE.md: tester-only things go behind `DEV_MODE`), on the tester sheet:

- ads: test / off / force an interstitial on the next pond;
- pretend to be subscribed;
- reset cooldowns and session count;
- show the last `adPolicy` reason.

Real ad units are never requested in developer mode. Clicking our own live ads gets AdMob
accounts suspended.

## 9. Play Store and legal checklist

- [ ] Fix the app ID **before the first upload**: `com.enablers.dominopath`, still marked as
      changeable.
- [ ] Create a real upload key and enrol in Play App Signing. Play rejects debug-signed builds.
- [ ] Set up the payments profile (needed to sell subscriptions).
- [ ] Target audience and content rating (decision 1).
- [ ] "Contains ads" declaration; advertising ID declaration.
- [ ] **Data safety form:** what the AdMob, RevenueCat and Firebase SDKs collect.
- [ ] Privacy policy at a public URL (e.g. `/privacy` on the Vercel site).
- [ ] `app-ads.txt` at the root of the developer website named in the store listing.
- [ ] Subscription products and base plans in Play Console.
- [ ] Target API level: check what Play requires at upload time against Capacitor 7's default.

## 10. Phases

Each phase ends with checks done **on a real phone**. Ads and billing cannot be judged in a desktop
browser, and we have no emulator or phone here today. Sizes are relative: S is about a day,
M a few days, L a week or more.

| Phase | What | Size | Done when |
|---|---|---|---|
| 0 | Decisions 1–7; AdMob and Play Console accounts; upload key; privacy policy | (not code) | Every box in section 9 that does not need a build is ticked |
| 1 | `session.js`, `ads.js`, real **rewarded** ads for revive and assists, consent, developer switches, analytics if decision 6 is yes | M | Through Play internal testing, test ads pay on the callback only. Offline gives "No ad right now" and coins still work. The clock excludes ad time. Sound pauses and resumes |
| 2 | **Interstitials** with `adPolicy.js` | M | `tools/test/ad_policy.mjs` passes. On the phone: none before pond 11 or in session 1, none on a session's first pond, the cooldown holds |
| 3 | ×2 day 7, ×2 league prize, streak repair, landmark chests, missed-reward restore | M | Each pays once and is logged; a replay never pays twice |
| 4 | **No-ads subscription**: `purchases.js`, `Paywall.jsx`, subscriber gift, offer in place of the 3rd interstitial, restore | L | A license tester buys, cancels and restores. Offline, an active subscription stays ad-free. Interstitials stop at once on purchase |
| 5 | Local reminders and the review prompt | S | The permission is asked after the first Daily win. The prompt appears once |
| 6 | Tuning: Remote Config over `monetisation.js`; country-specific cooldowns; the Pro price test; maybe a banner test | M | Two weeks of data, then changes one at a time |

**Releases:** phases 1–2 ship together as the first monetised release, then 3–4, then 5–6. Back up
`src/` to `legacy/pre-monetisation-<date>/` before phase 1, as with every big change here.

## 11. What we measure

| Measure | Source |
|---|---|
| Ad revenue, eCPM by placement and country | AdMob |
| Subscriptions, cancellations, refunds | RevenueCat / Play Console |
| Rewarded views and interstitials per player per day | Firebase Analytics (decision 6) |
| D1 / D7 retention, ponds per session | Firebase Analytics |
| Where players quit (pond number, after which ad) | Firebase Analytics |

Retention comes first. Meowdoku protects the first sessions so carefully because one lost player
costs every ad they would have watched. If D1 drops after a phase ships, roll back that phase's
numbers before anything else.

## 12. What we deliberately do not copy

- **Fake "original" prices.** Meowdoku crosses out made-up prices to show discounts up to "80%
  off" (its "original" yearly price is $363.99). That breaks consumer law in the EU and Play's
  rules on misleading claims. Our savings come from our real monthly price.
- **The 5-star gate on reviews.** Meowdoku sends only 5-star ratings to the store and the rest to
  a feedback form. Google's in-app review rules forbid asking players anything before the review
  card.
- **Glowing tool buttons when the player is stuck.** Meowdoku lights up a tool to push its use,
  and through it, ads. Our rule is no hints or glows; the guided opening is the only exception.
- **Opponents dressed as real people.** Already decided in `league.js`: our league rivals are
  pond creatures.
- **A store that only a server can switch on.** We have no server, and players who want no ads
  should be able to find the offer.
- **An ad straight after a refused offer** (4.3).

## 13. Risks

- **New AdMob accounts often get limited ad serving** for their first weeks. Early revenue will
  understate the steady state.
- **Invalid traffic:** testers tapping live ads can get the account suspended. Test IDs are
  always used in developer mode (section 8).
- **The audience question** (decision 1) can roughly halve ad revenue. It must be settled
  first, not found out at review.
- **Feel:** the game's strength is calm. An interstitial on pond start costs some of that.
  The checks in 4.2 are what keep it acceptable. Treat loosening any of them as a measured
  experiment, never a default.
- **No revenue estimate is possible yet.** Meowdoku's earnings are not in the app, and eCPMs
  vary several times over by country. Set targets after phase 2 has run for two weeks.
