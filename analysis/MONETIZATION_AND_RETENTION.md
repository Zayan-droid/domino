# Meowdoku – Monetisation & Retention Systems (Phase 5)

Scope: GDScript side of the GDRE-recovered Godot 4.6 project (`D:\research2\recovered\`) plus bundled configs. Native Android code (UniKit Java wrapper around AppLovin MAX / IronSource / Yandex / BidMachine, Play Billing 8.1.0, Firebase, AppsFlyer, Helpshift) was **not** decompiled, so anything that happens below `UniKit.*_module` is out of scope.

Citation format: `path:line` (`func`). All paths are relative to `D:\research2\recovered\` unless prefixed with `x/` (the APK-extracted copies in `...\scratchpad\x\assets\config\`). Comments were stripped by the decompiler, so blank lines remain and line numbers may look sparse.

Labels: **Verified** means read directly in code or asset. **Assumption** means inferred, not proven. **Not wired** means a config or script exists but nothing in gameplay reads it (checked with grep for `ABTestManager.<key>` and the config class name, excluding `abtest/`, `cheat/` and `debug/`).

---

## 0. Architecture of monetisation plumbing

| Layer | File | Role |
|---|---|---|
| Native bridge | `addons/unikit/scripts/unikit.gd` | Exposes `ad_module`, `purchase_module`, `abtest_module`, `push_module`, `usertag_module`, `analyze_module`. `initialize()` passes consumable, entitled and subscription product IDs to the purchase bridge (`unikit.gd:128-151`). |
| Game facade | `scripts/common/unikit_manager.gd` | Ad show/ready wrappers, interstitial CD, reward watchdog, push scheduling, A/B getters, user tags, `send_event`. |
| Ad placement IDs | `scripts/common/ad_placement.gd:5-7` | Exactly three logical placements: `reward`, `banner`, `interstitial`. **Verified** |
| Ad unit mapping | `x/ad_config.json` → `placementDefaultConf`/`planList` | MAX mediation, one plan per placement (banner `510212c8278f2210`, reward `72753cf093ddce4c`, interstitial `8b504734c428449e`) with an APS (Amazon) attach network. `bannerRefreshSeconds: 15`. Timeouts: interstitial/reward auction 6s, load 15s; banner 3s/3s. `adCacheReservationConfig` 5 for both interstitial and reward. **Verified (asset)** |
| A/B | `scripts/module/abtest/abtest_manager.gd` + 181 `config/*_config.gd` | Typed wrappers over `UniKitManager.get_ab_int/string`. |
| IAP | `scripts/module/purchase/purchase_manager.gd`, `purchase_define.gd` | Subscriptions only ("no-ads VIP"). |
| Rewards | `scripts/module/award/award_manager.gd` | Single funnel `dispatch(items, display_type, reason)` with persisted "in-flight" awards (`award_manager.gd:84-113`, cold-start sweep `:64-67`). **Verified** |
| Dialog priority | `assets/cfg/dialog_priority_strategy.json` | Home pop-up order: vip_daily_gift (10013) > rank_reward_and_tryopen_popup > rank_frame_unlock_popup > ab_switch_popup (10010, cannot exceed limit) > ad_reward_restored > rank_open_popup. **Verified (asset)** |

The native side has credentials and keys in `unikit_config.tres` (MAX, AdMob app IDs, AppsFlyer dev key, TikTok, push secret). This report does not reproduce them.

---

## 1. Advertisements

### 1.1 Interstitial: shown only at puzzle start

**Where it is shown (Verified).** `try_show_interstitial` is called only from `BaseGamePage._try_show_start_interstitial` (`scripts/module/game/view/base_game_page.gd:1807-1821`), and the only callers are the start of a level:
- Main levels: `game_page.gd:1798-1822`. Positions `normal_start`, `normal_restart` and `normal_continue` (`Tracker.AdPos`, `tracker.gd:360-363`).
- Daily challenge: `daily_game_page.gd:392-418`. Position `dc_restart` is used for replay.
- The only other call is the cheat panel (`cheat_commands.gd:3467-3469`).

The code shows no interstitial after a win or a fail. `AdPos.NORMAL_SUCCESS` is defined (`tracker.gd:361`) but never referenced.

**Timing variant (Verified).** `inter_timing` (`config/inter_timing_config.gd:9-18`, default 0 = immediate). Group 1 delays the ad until after the board "Appear" animation (`game_page.gd:3014-3050`, `_show_deferred_start_interstitial`; DC: `daily_game_page.gd:264`, `:1000-1020`).

**Eligibility chain.** `_compute_start_interstitial`, `base_game_page.gd:1659-1771`, evaluated in this order (**Verified**):

1. VIP active → no ad (`:1661-1662`).
2. `inter_prob` probability gate (`:1664-1680`, details below).
3. Endgame-restore entry → no ad (`:1684`).
4. Dev master switch (`:1687`).
5. One-time unlock, persisted as `GameState._interstitial_unlocked` (`game_state.gd:1418-1425`):
   - `inter_unlock_level`: level >= value, default **11** (`config/inter_unlock_level_config.gd:19-28`).
   - `inter_unlock_session`: session count >= value, default **2** (`config/inter_unlock_session_config.gd:19-28`).
   - A new "session" starts after more than 30 minutes in the background (`session/session_manager.gd:13`, `:97-106`).
6. `inter_unlock_memory`: device RAM >= **300 MB** (`config/inter_unlock_memory_config.gd:22-37`).
7. `inter_extra_protect_lc` protection scheme (`:1714-1718`). The default `{session_game_2}` (`config/inter_extra_protect_lc_config.gd:28`) means at least 1 completed game this session. In practice the first game of every session is ad-free. The scheme DSL (`protect_scheme.gd:42-89`) supports `no`, `session_game_N`, `day_game_N`, `first_day_N`, `day_min_N` and `session_min_N`; all thresholds use N-1. The value is selected per living-days segment.
8. Cooldown: `UniKitManager.is_interstitial_in_cd()` (`unikit_manager.gd:638-641`) uses `inter_cd_lc`, default `{60}` seconds (`config/inter_cd_lc_config.gd:22-42`). The CD timestamp is reset on **any** ad close, rewarded included (`unikit_manager.gd:1063-1069`, `_on_ad_closed`). A rewarded video therefore also pushes back the next interstitial.
9. Fill check through `is_interstitial_ready`, with a 3s query timeout (`unikit_manager.gd:62`, `:591-607`, `:695-707`).
10. Post-gate probability roll, only for the inter_prob "session" groups (`:1739-1741`).
11. Subscription substitution (see 2.3): with `is_vip` = 2, the **3rd** interstitial of a session is replaced by the subscription page at most once per day (`:1753-1770`; `config/is_vip_config.gd:22`, `:37-39`; `purchase_manager.gd:537-538`).

**`inter_prob` (Verified, `config/inter_prob_config.gd`).**
- Default group 3 = `VALUE_PROB_80_AT_1` (`:80`), which is also the fallback group (`:45`).
- Reward gate: if the player watched at least 1 rewarded video this session, the show chance drops to **80%** (`:48-51`, `:103-113`). The reward-view counter is then reset (`base_game_page.gd:1672-1673`). It is incremented only when a rewarded ad was really shown and closed (`unikit_manager.gd:1076-1077`).
- Groups 4-12 add a per-session-game-count curve (`:61-75`, `SHOW_PERCENT_BY_GROUP`, tiers <=2,4,6,9,20,50,100,>100). Android and iOS have their own "optimized / less cut / deep cut" curves.
- The cut ends at living day 31 (`:57`, `:91`).
- In post-gate groups a miss can reset the CD (`:131-135`, `base_game_page.gd:1774-1783`).

**Living-days segmentation (Verified).** Many `_lc` keys accept one `{…}` value per lifecycle segment from `living_days` (default `{0,2},{2,4},{4,7},{7,inf}`, `config/living_days_config.gd:24`). Days are counted from first open in local time (`protect_scheme.gd:97-104`). If the segment counts do not match, segment 0 is used.

**Bundled A/B values (Verified asset, `x/abtest_config.json`; country/media-source strategies in `v6_strategy`, experiments in `v6_exp`).**

| Key | Code default | Bundled strategies / experiments |
|---|---|---|
| `inter_cd_lc` | `{60}` | US `{120},{100},{90},{80},{60}`. AU/CA/DE/ES/FR/GB/IT/NL same. Non-tier-1 TikTok installs `{80},{60},{50},{50},{50}`. KR/JP/RU/TW `{80},{70},{60},{60},{60}`. Experiment A04J: `{60}x4` vs `{75},{70},{65},{60}` vs `{90},{80},{70},{60}`. |
| `living_days` | 4 segments | `{0,2},{2,7},{7,14},{14,31},{31,inf}` for most strategies. A04J uses `{0,2},{2,5},{5,8},{8,inf}`. |
| `inter_unlock_level` | 11 | 8 for offer-wall / incentivised media sources (cchange, kashkick, adjoe, mistplay…) outside tier-1 and for vivoglobal. Experiment A04I 11/8. |
| `inter_unlock_session` | 2 | 1 for OEM pre-install sources (xiaomipai, vivoglobal, aura, oppoglobal…). Experiments A04I/A04n 2 vs 1. |
| `inter_extra_protect_lc` | `{session_game_2}` | Non-tier-1 TikTok: `{session_game_2}x2,{day_game_2}x3`. |
| `inter_prob` | 3 | Strategy 3 (ver >= 1.7). Experiment A04k: groups 3/7/8/9. |

### 1.2 Banner

**Where (Verified).** Bottom-anchored banner on the main game page (`game_page.gd:1825`) and the daily game page (`daily_game_page.gd:399`, `:418`, `:1380`). It is restored after revive (`game_page.gd:4205`). The banner is destroyed whenever a non-whitelisted window is on top; the whitelist is GAME, DAILY_GAME and SETTING (`base_game_page.gd:1943-1945`, `:2000-2018`). It is destroyed immediately when VIP becomes active (`:1967-1969`).

**Eligibility (Verified).** `_eval_start_banner`, `base_game_page.gd:1887-1927`:
- VIP → no banner.
- One-time unlock: `banner_unlock_session` default 2 (`config/banner_unlock_session_config.gd:20`) and `banner_unlock_level` default 11 (`config/banner_unlock_level_config.gd:19`).
- `banner_extra_protect_lc` default `{no}`.
- `banner_unlock_diff_lc`: filter by board size, default `{all}` (`config/banner_unlock_diff_lc_config.gd:28-61`).

Bundled values: `banner_unlock_level` 8 for incentivised sources and 5 for OEM pre-installs; `banner_unlock_session` 1 for OEM pre-installs. **US strategy `banner_unlock_diff_lc` = `{no}` x5**, which means no banner in the US at any lifecycle stage. Experiment A046 tests `{all}` vs `{no}`. **Verified (asset)**

### 1.3 Rewarded video placements

All of these go through `UniKitManager.show_reward` (`unikit_manager.gd:646-658`). A 3-second ready query runs first, and the "Ad not ready" toast is shown on failure.

| Position (`tracker.gd:334-368` unless noted) | Reward | Code |
|---|---|---|
| `props_normal_hint` / `props_daily_hint` | +1 hint | Tool count 0 → `_request_reward_for_tool` (`base_game_page.gd:929-933`, `:1538-1594`); grant `:1597-1610` |
| `props_*_locate` | +1 locate | same |
| `props_*_mouse` | +1 mouse | same |
| `props_*_draft` | +1 draft | same |
| `normal_game_fail` / `daily_game_fail` | Revive: lives refilled to cap (golden-fish level: 1) | `result/view/game_fail_page.gd:896-954`; `game_page.gd:4156-4206`; daily `daily/view/daily_fail_page.gd:628-667` |
| `streak_x2_reward` | Double the 7-day streak chest | `award/view/award_page.gd:43`, `:572-600`, `:908-919` (`AwardManager.double_award`) |
| `rank_reward` | Double the leaderboard reward | `award_page.gd:848` |
| `landmark_reward` | Double the landmark chest | `award_page.gd:846-847`, `:920-933`; `result/view/game_win_page.gd:794-806` |
| `streak_revive_reward` (literal) | Repair a broken streak | `daily_streak/view/streak_revive_flow.gd:16`, `:60-80` |
| `peekaboo_reward` | 3 fish instead of 1 (group 2 only) | `peekaboo/view/peekaboo_flow.gd:38`, `:428-501` |
| `daily_replay` | Replay today's daily challenge (dc_costume group) | `daily/view/dc_replay_flow.gd:23`, `:108-171` |

**Free zone (Verified).** `reward_unlock_level` (default 0, `config/reward_unlock_level_config.gd:19-29`) makes hint/locate and the fail revive free below the configured level (`base_game_page.gd:994-995`; `game_fail_page.gd:841-844`). With the default 0, everything is ad-gated from the start (Verified from code). The value is not in the bundled config.

**Mouse first use free (Verified).** The mouse tutorial grants one free use (`game_page.gd:3905-3915`, `_mouse_free_chance`).

**Reward-loss protection ("restore") (Verified).**
- If a rewarded ad was shown and closed but `ad_rewarded` did not arrive within **30s**, the opportunity is queued as a pending reward (`unikit_manager.gd:125`, `:1145-1190`).
- On the home page the queue is re-granted, but only if the player had at least 3 rewarded completions in the last 3 days, and at most **3 restores per day** (`game_state.gd:2243-2299`; `home/view/home_page.gd:1684-1759`).
- Only hint, locate, draft and the streak x2 chest are restorable (`unikit_manager.gd:1198-1215`). Revive, mouse, rank, peekaboo and similar rewards are not.
- The `common_rewardad_logic` key (restore on/off, default 1) is **Not wired**: no read outside its config. The restore runs unconditionally.

**VIP and rewarded ads (Verified by grep).** VIP removes only interstitials and banners. No rewarded path checks `is_vip_active()`; the only checks are `base_game_page.gd:1661` and `:1889`.

**Ad analytics.** `Tracker.track_interstitial_ad_show` and `track_rewarded_ad_show` exist (`tracker.gd:966-980`) but have no callers. Ad-show statistics go through the native `stats_ad_show_timing` / `stats_ad_became_valid` funnel instead (`unikit_manager.gd:663-669`). **Verified**

---

## 2. In-app purchases

### 2.1 Products (Verified)
`purchase_define.gd:99-106`. The catalogue is six **auto-renewing subscriptions**, identical on Android and iOS:
- "Pro" edition: `com.oakever.meowdoku.noad_1week`, `noad_1month`, `noad_1year`.
- "Base" (low-price) edition, suffix `_2`: `noad_1week_2`, `noad_1month_2`, `noad_1year_2`.

Only `subscription_product_ids` is populated at SDK initialisation (`scripts/module/ui/panel/launcher.gd:1157-1166`). A grep for other `com.oakever.meowdoku.*` IDs and consumable product lists found none in game scripts. There are **no consumables, coin packs or one-off "remove ads"** products. **Verified**

Reference prices in USD, used for UI discount labels and editor display (`purchase_define.gd:29-37`, `:243-246`). Store prices come from the SDK at runtime.
- Pro: $6.99 / $14.99 / $69.99.
- Base: $3.99 / $7.99 / $34.99.
- "Original" strike-through prices: $6.99 / $27.99 / $363.99.

### 2.2 What VIP grants (Verified)
- No interstitials (`base_game_page.gd:1661`) and no banner (`:1889`, `:1967-1969`).
- A daily gift of **+N hint and +N locate**: N = 1 for Base, 2 for Pro (`purchase_define.gd:184-197`). It requires being online and is claimed once per calendar day (`purchase_manager.gd:550-590`). It is shown first in the home dialog priority, and also on the win and fail pages (`game_win_page.gd:622`, `game_fail_page.gd:426`).

### 2.3 Entry points and A/B (Verified)
- The subscription entry exists only if `is_vip` != 0 **and** the effective `vip_price` group != 0 (`purchase_manager.gd:246-248`).
  - Code defaults: `is_vip` = 0 (`config/is_vip_config.gd:25`), `vip_price` = 0 (`config/vip_price_config.gd:41`).
  - Neither key appears in the bundled `abtest_config.json`. With bundled and default values the store is therefore **hidden**; it only appears if the server assigns groups. **Verified (asset+code)**
- Entry points:
  - Settings "Get Premium" (`setting/view/setting_page.gd:268-337`).
  - The interstitial slot replacement described in 1.1. If the user closes the page without purchasing, the original interstitial is played (`purchase_page.gd:275-282`; `base_game_page.gd:1868-1875`).
- `vip_price` groups: 1 regular, 2 regular with original price, 3 low-price (`_2` SKUs), 4 scrollable page showing both editions (`purchase_page.gd:355-400`; `config/vip_price_config.gd:34-86`). The group is locked locally at purchase so pricing stays consistent (`purchase_manager.gd:221-258`, `:693`).

### 2.4 Purchase, entitlement and restore (Verified)
- `buy()` refuses if VIP is already active or a purchase is in flight (`purchase_manager.gd:409-428`).
- On `purchase_processing`: recompute VIP from `is_any_subscription_active`, record the SKU, lock the price group, track `sub_pay`, then `complete_purchase` (`:679-701`).
- VIP state is recomputed on init (`update_subscription`, `:667-670`) and on `subscription_updated` (`:724-726`). Owned SKUs are resolved with `is_valid_subscription`; the highest-priced one defines the tier (`:336-394`).
- Restore: `restore_purchase()` → native `restore()` → await → `_finish_restore` tracks `sub_resume` (`:446-488`). The price lock is cleared if nothing is owned (`:749-750`).
- Server-side receipt validation is not visible in GDScript; it may happen in native code. **Assumption**

---

## 3. Lives, hints and props

### 3.1 Lives ("fish") are per level, with no energy timer (Verified)
- The life cap comes from `health_points_rule`, DSL `{start,end,lives}`, default `{1,end,3}` = **3 lives** for every level (`config/health_points_rule_config.gd:20-56`). It is applied in `game_page.gd:1516-1527`. Golden-fish levels always have **1** life (`:1521`). A segment can be `inf` or `board` (lives = board size).
- A wrong placement costs a life (`game_page.gd:3796`, `_on_wrong_guess`). At 1 life, a one-time "last chance" warning is shown (`:3810-3830`).
- At 0 lives the fail page opens. Revive by rewarded ad refills to the cap, or to 1 on golden-fish levels (`game_page.gd:4156-4206`). There is no revive limit in code; `_revive_count` is only counted. **Verified**
- No regeneration or energy system: a grep for `regen|refill|energy|next_life` found nothing relevant. Lives reset each level. **Verified**
- Unused life-related A/B keys (**Not wired**):
  - `revive_life` (default 3; bundled 3), `life_icon` (default 1 = fish; bundled 1), `revive_countdown` and `rate_us_pop_ui` are registered in `abtest_manager.gd` but never read.
  - `warn_life`, `game_life_rule` and `revive_free_logic` config scripts exist but are **not even registered** in `ABTestManager._register_configs`.
  - The bundled strategies for `revive_life`, `life_icon` and `warn_life` (all 1 or 3) therefore have no effect in this build.

### 3.2 Tools and props (Verified)
- Kinds: `locate`, `hint`, `mouse`, `draft` (`gameplay/model/tool_kind.gd:29-42`). Undo exists only as a tracking source.
- Starting stock: locate 5, hint 5, mouse 2, draft 5 (`game_state.gd:221-236`). Cap 999,999 (`:218`, `:2637-2669`).
- Spending: `_consume_tool` decrements the stock; at 0 it triggers a rewarded ad for +1 (`base_game_page.gd:910-957`). A free kind, as described in 1.3, costs nothing.
- Sources of stock:

| Source | Grant | Code |
|---|---|---|
| Rewarded ad | +1 | Section 1.3 |
| Daily-streak chest | 2 hint + 2 locate | Section 5.1 |
| Leaderboard podium | Rank 1: frame + 2 locate + 2 hint. Rank 2: 1+1. Rank 3: 1 random | `rank_activity/model/rank_activity_config.gd:249-261` |
| Landmark chest | At levels 100, 200, 300, 500, 800, 1000, 1500, 2000, then every 1000: 2 of {hint, locate, mouse} | `result/model/landmark_reward_rules.gd:8-66` |
| VIP daily gift | Section 2.2 | |
| Home companion cat tiers | Mouse x2, plus Halloween frame, avatar and costume | `home/home_companion_service.gd:9`, `:251-265` |
| A/B switch compensation | Draft→hint or mouse→hint exchange when an experiment ends; streak gift | `assets/cfg/ab_switch_popup_strategy.json`; `feature_daily_streak.gd:187-191` |

- `prop_mouse` (default 0 = mouse hidden; bundled 1 for ver >= 1.15; experiment A04w 1/2) toggles the mouse tool and its new look (`config/prop_mouse_config.gd:15-42`; `base_game_page.gd:1318`).
- `prop_highlight` (default 7 = random once per round; bundled strategies 2 and 7; experiment A04V 7/8/9) controls when a tool button is highlighted to nudge use, including "dead board" detection after 5s/20s and an opening quiet window (`config/prop_highlight_config.gd:45-93`; `base_game_page.gd:2302-2422`). This drives props, and through them rewarded ads. **Verified**
- `hint_func` and `locate_func` select the hint and locate algorithm, not monetisation (`base_game_page.gd:4527`, `:9994-10041`).

### 3.3 Golden fish (Verified)
- Special one-life "golden fish" levels are inserted into the main path.
- Insertion: from level **51**, or **31** with `golden_fish_timing` = 1 (early unlock), every **4** wins. With the "sticky boost" group the interval becomes 3 after 2 consecutive wins. The "skip penalty" group suppresses spawning after 2 consecutive skips (`golden_fish/core/golden_fish_gate.gd:32-58`, `:386-443`; `config/golden_fish_timing_config.gd:23-80`).
- `golden_fish_func` (default 0 = off; bundled strategy 3 for ver >= 1.19 and 1 for ver >= 1.17) enables the feature and picks rank and size variants (`config/golden_fish_func_config.gd:31-151`).
- Payoff: on the leaderboard, a golden-fish win scores **remaining fish x 5** (`rank_activity_config.gd:160-187`, `map_collect`; called at `game_page.gd:4459`). No direct item reward was found.
- The fail page shows a dedicated "1 fish" revive label (`game_fail_page.gd:282-283`). The win page can offer to skip the next golden-fish level (`game_win_page.gd:388`, `:1472-1481`).

---

## 4. Daily rewards, daily challenge and awards

- **AwardManager (Verified).** Every grant goes through `dispatch`, which validates items, requires a reason string from `Tracker.PropSource.*`, and persists an in-flight entry so a crash cannot lose it (`award_manager.gd:84-113`). Display types are DIRECT, STREAK_GIFT and RANK_GIFT (`:31-35`). Doubling via ad: `double_award` (called from `award_page.gd:919`).
- **There is no generic daily login calendar.** The daily mechanics are:
  - The daily streak (section 5.1).
  - The VIP daily gift (section 2.2).
  - The peekaboo cat, once per day (section 5.4).
- **Daily challenge (Verified, partial).**
  - A daily puzzle (`daily/view/daily_game_page.gd`). A win counts as a streak check-in (`daily_game_page.gd:1492`, `StreakManager.settle_win(&"challenge")`).
  - It has its own interstitial (`dc_restart`), banner, and rewarded revive.
  - With `dc_costume` = 1 (default 0, `config/dc_costume_config.gd:30-45`), the player can unlock a cosmetic costume and replay by rewarded ad (`dc_replay_flow.gd`).
  - No item reward for a daily win was found. **Verified by grep of `AwardManager.dispatch`**

---

## 5. Streaks, missions and competition

### 5.1 Daily streak (`StreakManager` = `daily_streak/core/feature_daily_streak.gd`) (Verified)
- Unlocks after the tutorial (`:94-95`).
- A check-in happens on the first qualifying **win** of the day (main or daily challenge) (`:204-215`, `:227-282`). Wins are routed from `game_page.gd:4410` and `daily_game_page.gd:1492`.
- 7-day cycle: every 7th check-in dispatches the streak chest of **2 hint + 2 locate** (`streak_data.gd:9`; `feature_daily_streak.gd:12`, `:264-266`, `:663-681`). The chest can be doubled by rewarded ad (`streak_x2_reward`).
- Broken = more than 1 day since the last check-in (`:592-602`).
- **Streak protect / backfill:** if the broken streak was at least 2 and missed days <= **1** (`StreakProtectConfig.REVIVE_MAX_DAYS_BASELINE`), the next win offers a repair. Watching a rewarded ad restores the streak and back-fills the missed days, possibly granting the chest (`:292-389`; `streak_revive_flow.gd:40-80`). Giving up restarts the streak at 1 (`:393-394`).
  - The `streak_protect` A/B key (default 2, bundled 2) is **Not wired**. Only the constant is used, and `cheat_commands.gd:2139` describes the key as "solidified".
- The `daily_streak` key (default 1; bundled 1) chooses UI and entry variants (`config/daily_streak_config.gd:20-45`).
- Streak state is cloud-merged (`streak_data.gd:132-153`; `feature_daily_streak.gd:518-582`).

### 5.2 Push for streaks (section 7).

### 5.3 Leaderboard / rank activity with simulated robots (Verified)
- Config is in `rank_activity/model/rank_activity_config.gd`:
  - Unlock at level **11** (`:26`), 24-hour periods (`:27`), reopen after **10** wins (`:28`).
  - **49 robots** plus the player (`:35`).
- Score per win = remaining fish (lives left), x5 on golden-fish levels, 3 on infinite-life levels (`:160-187`).
- Prizes go to the top 3 (`:192-193`, `:249-261`), claimed via `rank_activity_manager.gd:1314-1331`.
- **Opponents are simulated locally (Verified):**
  - `robot/robot_service.gd` creates a pool from `RobotConfig` (`:72`), generates scores, and persists them to `user://robots.cfg` (`:14`).
  - `robot_score_gen.gd`, `robot_stalking.gd`, `robot_online.gd` and `robot_boost.gd` produce scripted score timelines, "stalking" catch-up toward the player's score (`robot_service.gd:468-587`; `robot_stalking.gd:9-73`), and overtake guards.
  - Nicknames come from local pools with A/B weighting (`rank_activity_config.gd:41-71`, `rank_bot_name`).
  - Tier-mode robots (`rank_rival_logic`) use per-tier alpha parameters (`:86-127`).
  - A grep for `http`, `server` and `fetch` under `robot/` and `rank_activity/` returns nothing, so no network leaderboard is involved.
- `leaderboard_func` (default 2 = fish prop) is **Not wired** for gameplay. It is used only as a trigger key in `ab_switch_popup_strategy.json`.

### 5.4 Peekaboo cat (Verified)
- A home-screen hidden cat, at most one claim per day. After claiming, it reappears with probability 0.5 (`peekaboo/core/peekaboo_rules.gd:50-115`).
- Grants 1 fish, or 3 if a rewarded ad is watched in group 2. The fish is added to the leaderboard score, and only while the player has joined an open or settling period (`:143-183`; `peekaboo_flow.gd:176-214`).
- `peekaboo_cat` defaults to 0 (off) in builds; only the editor forces group 2 (`abtest_manager.gd:762-763`). The key is not in the bundled config, so it is server-driven. **Verified**

### 5.5 Comeback (Verified)
- With `comeback_func` = 1 or 2 (default 0; bundled experiment A052 0/1/2, dyed at `off_days_3`), a cold start after at least **3** days away plays a one-time welcome animation (`comeback/core/comeback_gate.gd:24-50`; `launcher.gd:448-450`).
- Group 2 adds start and win texts (`game_page.gd:3602`; `game_win_page.gd:860-871`).
- **No item reward** is granted: `comeback_welcome_page.gd` contains no award or tool call.

### 5.6 Missions
No mission, quest or task system was found. "Missions" in this game are the streak, the leaderboard and the landmark goals.

---

## 6. Analytics and remote configuration

### 6.1 Tracker (Verified)
- `Tracker._send` adds `game_id` and forwards to `UniKitManager.send_event` (`tracker.gd:1278-1288`; `unikit_manager.gd:957-963`).
- 32 `track_*` functions. The bundled schema `android/config/analyze_config.json` declares 22 events: `scr_show`, `btn_click`, `dlg_show`, `game_start`, `game_end`, `prop_get`, `prop_use`, `sub_entry_click`, `sub_page_view`, `sub_plan_select`, `sub_pay`, `sub_resume`, `spark_streak`, `rank_start`, `rank_data`, `frame_get`, `new_guide_show/step/end`, `perf_monitor`, `remove_app_start` and `sw_click`.
- `game_end` is very detailed: level, time, result, restart and die counts, every tool usage, coordinate and cross counts, qrotate, strategy layer, and more.
- **Growth / UA events (GRT)** are sent to facebook, appsflyer, learnings and firebase (`tracker.gd:1126`):
  - `grt_level{N}_d90` for 28 level milestones within 89 days.
  - `grt_level{N}_d0/d2/d3/d7` level windows.
  - `grt_time{M}_d*` playtime windows.
  - Code: `tracker.gd:1128-1240`. These are ROAS and retention optimisation signals for ad networks.

### 6.2 ABTestManager (Verified)
- Configs are registered at `_ready` (`abtest_manager.gd:388-397`).
- `init_success()` waits for native `abtest_ready`, then up to **2s** for remote config (`:250`, `:864-893`). If the remote config does not arrive, the APP_START dye uses local/bundled values (`:871-877`).
  - Note: `_await_ready` loops until init is done and ignores its `timeout_sec` (`:895-900`). The 5s constant (`:248`) is effectively unused. **Verified, potential hang if the SDK never signals.**
- Values load once (`_load_all_values`, `:1247-1271`). Configs are "dyed" (exposure-logged) at timing points such as app_start, game_start, game_end_normal_N, off_days_2/3 and rank_activity_ing (`:252-384`, `:790-831`, `:1282-1296`). Dye timing comes from the SDK (`get_ab_dyeing_time`).
- Fallback order in `AbConfigBase.value()`: debug override → SDK value → `default_value` (`config/ab_config_base.gd:167-170`). `peek_value()` falls back to the last saved group before init (`:330-348`).
- Group switches for listed keys are persisted; a change triggers `ab_switch_popup` with optional compensation (`ab_config_base.gd:50-131`, `:263-326`; `assets/cfg/ab_switch_popup_strategy.json`).
- Bundled offline config: `x/abtest_config.json` (v6 format, version_code 763, 42 experiments and about 190 strategies, with country, media_source and app_version conditions). The editor tool that fetches it is `addons/unikit/editor/bi_config/requesters/abtest_requester.gd:10` (`api.learnings.ai/pm/abtest/v6.1/...`); ads come from `adconfig_requester.gd:16`. Runtime fetching is native. **Assumption** (based on the editor requesters plus the native `fetch_remote_ab_result`)

### 6.3 User tags (Verified)
- Local tags written to the UniKit usertag module:
  - `normal_level_group` (level buckets 1, 21, 51, 101, 201, 401, 601: `user_tag/config/normal_level_group_tag.gd:7-8`, `:182`).
  - `is_gamble_user` / `gamble_update_level` (a guessing-vs-reasoning classifier updated after main-level wins: `gamble_user_tag.gd:7-15`, `:287-292`; `game_state.gd:5118`).
- Remote tag `has_assist` changes level-strategy behaviour (`has_assist_user_tag.gd:31`; `gameplay/selector/strategy/nl_11911_strategy.gd:363`; `game_state.gd:5314`).
- Native inner tags include media_source, device RAM and brand (cheat panel `cheat_commands.gd:167-169`). These feed the country and media-source strategies.
- The low-perf device list endpoint (`usertag_requester.gd:12`) is editor/bi_config only.
- Using these tags for server-side targeting is an **Assumption**.

---

## 7. Notifications and retention mechanics

### 7.1 Push permission (Verified)
- Asked at launch at most **2** times, gated by `push_unlock_level` (default 0 = no gate) (`launcher.gd:231-244`).
- `push_permission` is **Not wired**.

### 7.2 Local daily pushes (Verified)
- Both pushes are cleared and re-registered on every cold start (`launcher.gd:259-273`, `:1016-1099`):
  - `daily_noon` at **12:00** with 4 legacy texts (`PUSH_CONTENT_1..4`).
  - `daily_evening` at **20:00**:
    - Legacy group: `PUSH_CONTENT_5..8`.
    - `push_local_text` groups 3-6 (CLR G1-G4): 5 texts drawn at random from 39 `PUSH2_CLR_G{g}_EVE_*`.
    - Bundled value: 4, i.e. CLR group 2.
  - Pushes repeat daily (`unikit_manager.gd:361-407`; `repeat_interval_ms` 86400000).
- Push sounds: `push_sounds` groups → `push_sound_g{n}_{noon|eve}.wav` (`config/push_sounds_config.gd:33-37`; bundled 2).

### 7.3 Streak-broken push (Verified)
- `StreakPushScheduler` (`push_streak/streak_push_scheduler.gd`) runs only if `push_style` = 1 (default 0; bundled 1 for ver >= 1.19) and the streak is unlocked (`:51-57`).
- Schedules `streak_broken` at **19:00** (`:31`): 2 days ahead if the player already checked in today, otherwise tomorrow (`:83-88`).
- Uses 5 random texts from a pool of 100 `PUSH3_NOCHK_*` (`:43-46`, `:96-108`).
- Re-evaluated on cold start and on every streak update (`launcher.gd:267-270`).

### 7.4 Rate-us (Verified)
- Shown once, on the win page, when level >= **8**, online, and not shown before (`game_win_page.gd:812-829`).
- **5 stars** → native in-app review (`:839-842`; `common/in_app_review_manager.gd:24-33`). **1-4 stars** → in-app feedback form (`:843-846`). This is review gating.
- `rate_us_pop` groups (lv15, home-after-win, 5-win streak) and `rate_us_pop_ui` are **Not wired**: only the `GATE_LV_BASELINE` constant is used.

### 7.5 Other retention hooks (Verified)
- Comeback welcome (5.5).
- Reward-loss restore (1.3).
- Endgame snapshot / continue-unfinished-game (`normal_endgame_save`, `unfinished_game_open`; `game_page.gd:2900-2905`).
- A/B switch compensation pop-ups (6.2).
- The landmark chest every 100 to 1000 levels (3.2).

---

## Summary table

| Mechanism | Status | Key script:line |
|---|---|---|
| Interstitial only at level start, eligibility chain | Verified | `scripts/module/game/view/base_game_page.gd:1659-1771`, `:1807-1821` |
| Interstitial CD reset by any ad close (incl. rewarded) | Verified | `scripts/common/unikit_manager.gd:629-641`, `:1063-1069` |
| inter_prob 80% after a rewarded view | Verified | `scripts/module/abtest/config/inter_prob_config.gd:48-113` |
| First game of session protected (session_game_2) | Verified | `config/inter_extra_protect_lc_config.gd:28`; `protect_scheme.gd:59-65` |
| Unlock level 11 / session 2 / RAM 300 MB | Verified | `config/inter_unlock_level_config.gd:19`, `inter_unlock_session_config.gd:19`, `inter_unlock_memory_config.gd:22` |
| Country/media-source ad tuning (US CD 120→60s, no US banner) | Verified (asset) | `x/abtest_config.json` v6_strategy `inter_cd_lc`, `banner_unlock_diff_lc` |
| Banner on game/daily pages only, top-window whitelist | Verified | `base_game_page.gd:1887-1927`, `:1943-2018` |
| Rewarded placements (props, revive, x2, streak repair, replay, peekaboo) | Verified | `base_game_page.gd:1538-1610`; `game_fail_page.gd:896-954`; `award_page.gd:845-919` |
| Missed-reward restore (30s watchdog, ≤3/day) | Verified | `unikit_manager.gd:1145-1215`; `home_page.gd:1684-1759`; `game_state.gd:2243-2299` |
| 6 no-ads subscriptions, no consumables | Verified | `scripts/module/purchase/purchase_define.gd:99-106`; `launcher.gd:1157` |
| VIP = no inter/banner + daily 1-2 hint & locate | Verified | `purchase_manager.gd:550-590`; `purchase_define.gd:184-197` |
| Store hidden unless is_vip and vip_price are non-zero (not in bundled config) | Verified | `purchase_manager.gd:246-248`; `config/is_vip_config.gd:25` |
| 3rd session interstitial → subscription page (is_vip=2) | Verified | `base_game_page.gd:1753-1770`; `is_vip_config.gd:22-39` |
| Restore purchases | Verified | `purchase_manager.gd:446-488`, `:732-761` |
| Lives = 3 per level, no regen, revive by ad | Verified | `config/health_points_rule_config.gd:20-56`; `game_page.gd:1516-1527`, `:4156-4206` |
| revive_life / life_icon / warn_life / streak_protect / rate_us_pop(_ui) / leaderboard_func / common_rewardad_logic / push_permission | Not wired | `abtest_manager.gd` registration only (grep) |
| Tool stock 5/5/2/5, ad +1 at zero | Verified | `game_state.gd:221-236`; `base_game_page.gd:910-957` |
| Golden fish insertion every 4 wins from lvl 51 | Verified | `golden_fish/core/golden_fish_gate.gd:32-58`, `:386-443` |
| Daily streak 7-day chest 2+2, ad backfill ≤1 missed day | Verified | `feature_daily_streak.gd:227-389`; `streak_data.gd:9` |
| Leaderboard with 49 locally simulated robots | Verified | `rank_activity_config.gd:26-35`, `:249-261`; `robot/robot_service.gd:72-587` |
| Peekaboo daily fish (server-gated, off by default) | Verified | `peekaboo/core/peekaboo_rules.gd:106-183` |
| Comeback welcome (≥3 days away, no reward) | Verified | `comeback/core/comeback_gate.gd:24-50` |
| Landmark chests | Verified | `result/model/landmark_reward_rules.gd:8-66` |
| Tracker events + GRT UA milestones | Verified | `tracker.gd:1126-1288`; `android/config/analyze_config.json` |
| AB fetch/fallback (2s remote wait, default fallback) | Verified (runtime fetch native = Assumption) | `abtest_manager.gd:864-915`; `config/ab_config_base.gd:167-348` |
| User tags (level group, gamble, has_assist) | Verified (server use = Assumption) | `user_tag/config/*.gd` |
| Local pushes 12:00/20:00 + streak push 19:00 | Verified | `launcher.gd:1016-1099`; `push_streak/streak_push_scheduler.gd:28-88` |
| Rate-us at lvl 8 with 5-star gating | Verified | `game_win_page.gd:812-846` |

---

## Open questions / unknowns

1. **Native ad logic.** Mediation waterfall and bidding behaviour, any native frequency caps, the `is_ad_ready` semantics, and impression-level revenue reporting all live in the undecompiled Java UniKit. `ad_config.json` shows only one MAX plan per placement plus APS, and `strategy_tag` values are "mock".
2. **Live server values.** `x/abtest_config.json` is a bundled snapshot (version_code 763). The live `api.learnings.ai` v6.1 response, the actual experiment bucket shares, and server-only keys (`is_vip`, `vip_price`, `peekaboo_cat`, `reward_unlock_level`, `dc_costume`, `health_points_rule`) are unknown. Whether subscriptions are visible to real users depends on these.
3. **Receipt validation and entitlement source of truth** (local Play Billing vs a server) are not visible. `meowdoku-api(.dev).dailyinnovation.biz` (`scripts/core/net/api_config.gd:19-32`) appears tied to account and data sync, not purchases. Not deeply traced. **Assumption**
4. **Unwired A/B keys** (`revive_life`, `life_icon`, `warn_life`, `streak_protect`, `leaderboard_func`, `rate_us_pop(_ui)`, `common_rewardad_logic`, `push_permission`, `revive_countdown`, `dda_rank`, `game_life_rule`, `revive_free_logic`). They are presumably "solidified" winners whose behaviour is now hard-coded, or features removed in this build. The intended semantics cannot be confirmed because comments were stripped.
5. **`_await_ready` without timeout** (`abtest_manager.gd:895-900`). If the native A/B module never emits `abtest_ready`, the startup coroutine may wait forever. Not tested at runtime.
6. **Session-start event and `session_played_count` semantics** (whether "played" means completed or started) were inferred from Chinese debug strings ("完局数" = completed games), not traced end to end.
7. Exact landmark chest quantities per kind, and how the daily-challenge costume unlock is triggered, were not traced line by line.
8. **Ad revenue (ILRD) forwarding** to AppsFlyer and Firebase is not visible on the GDScript side. `_on_ad_impression` (`unikit_manager.gd:1237-1247`) only consumes the show-ID.
