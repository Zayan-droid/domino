# Meowdoku: Scoring, Combo and Reward Model

Scope: GDScript recovered by GDRE into `D:\research2\recovered\`. All paths below are relative to `recovered/` unless prefixed otherwise. Line numbers come from the recovered files, which have no comments. Bundled A/B values come from `assets/config/abtest_config.json` inside `D:\research2\splits\base.apk`; it is the same file as `x/abtest_config.json` cited in `MONETIZATION_AND_RETENTION.md`.

Labels: **Verified** means read in code at the cited lines. **Inferred** means it follows from verified code but depends on runtime state or ordering I did not trace end to end. **Unknown** means it cannot be settled from the client.

Abbreviations: `BGP` = `scripts/module/game/view/base_game_page.gd`, `GP` = `scripts/module/game/view/game_page.gd`, `CFV` = `scripts/module/game/view/combo_feedback_view.gd`, `SEC` = `scripts/module/abtest/config/score_encourage_config.gd`, `RAM` = `scripts/module/rank_activity/rank_activity_manager.gd`, `RAC` = `scripts/module/rank_activity/model/rank_activity_config.gd`, `GS` = `scripts/module/game_state/game_state.gd`.

---

## 0. The short version: what "score" means in this game

The game has **five unrelated numbers** that are sometimes called "score". None of them buys anything.

| Name | What it is | Where it lives | Persisted? |
|---|---|---|---|
| **Per-level score** (`GameScoreModel.score`, analytics key `se_score`) | Cosmetic points: each correct cat adds a combo-scaled gain. Shown on the in-game HUD and on the **daily** pass board. Sent in the `game_end` event. | `scripts/module/gameplay/model/game_score_model.gd:11-42` | Only inside the mid-level endgame snapshot (`GP:5863-5866`). It is reset every level. **Not** in GameState. |
| **Leaderboard points** (`collect_total`) | Rank-activity score: remaining lives per win (x5 on golden fish, flat 3 on infinite-life levels), multiplied by the win-streak multiplier. | `RAC:181-189`, `RAM:1704-1722` | Yes (`rank_activity_data.gd:to_dict:99-136`). Reported to the local robot simulation. |
| **Rank tier stars** | Long-term "division" stars granted from final period rank, with daily decay. | `scripts/module/rank_activity/core/rank_tier_rules.gd:4-76` | Yes (`rank_tier_data.gd`). |
| **ELO rating** | Hidden matchmaking rating per rank 3/4/5, used only to choose puzzle difficulty in some `normal_level` A/B groups. | `scripts/module/gameplay/core/elo_rating_math.gd`, `elo_v2_performance.gd`; `GS:484-519, 2391-2403` | Yes. Never shown. |
| **"Beat X %" / "Top X %"** | A **synthetic** percentile computed from elapsed time and a hard-coded curve, plus random noise on main levels. It is not a real comparison with other players. | `scripts/module/result/model/pass_text_stats.gd:40-49`; `scripts/module/daily/model/daily_stats.gd:83-112` | The last shown value only (`GS:4428-4433`). |

There is **no soft currency**. The `_coins` field is a dead stub: `var _coins: int = 40` (`GP:265`) is written once to a hidden label (`GP:1616`; node `CoinLabel` has `visible = false` at `scripts/module/game/ui/game_page.tscn:1207-1208`) and is never changed. **Verified.** The only earnable inventory items are tools (hint, locate, mouse), profile frames and avatars, and costumes. A time-boxed companion event adds "cans" and "candy" counters (section 5.6).

---

## 1. Summary table: quantity → formula → path:function:line

| # | Quantity | Formula | Location | Label |
|---|---|---|---|---|
| 1 | Per-cat base gain | `gain(n) = min(576 + max(0, n-1)·96, 1440)`, with `n = _se_count` after the increment | `SEC:gain_for_combo:93-97`; called `BGP:_on_board_cell_state_changed_for_se:8677` | Verified |
| 2 | `_se_count` (score combo) | `+1` per cell that becomes CAT unless the source is PREFILL or RESTORE; `=0` on a wrong guess; `=0` on restart | `BGP:8644-8649`; `BGP:_on_wrong_guess:4315`; `GP:_on_restart_requested:3701-3702` | Verified |
| 3 | Step-tier bonus | `bonus = TIER_BONUS[group][tier(size, Δstep)]` for groups 8, 9, 10; otherwise 0. `tier = first i with Δ ≤ TIER_MAX[size][i]`, else SLOW(4); Δ ≤ 0 or size not in 6..12 gives NONE (0) | `SEC:59-76, 112-131`; `BGP:8665-8683` | Verified |
| 4 | Δstep for a cat | `Δ = step_used(+1 if pending/locate/hint) − reserved − last_step`; in a draft batch `Δ = max(1, round((step_used − last_step)/correct_cats))` | `BGP:_consumed_step_for_placed_cat:8634-8640`; `BGP:2836-2839`; `SEC:amortized_step:141-144` | Verified |
| 5 | Score added per cat | `score += gain(n) + bonus` | `BGP:8683, 8693`; `game_score_model.gd:add_score:26-27` | Verified |
| 6 | Post-win auto-cross bonus | `blank_cells·10`, plus `+100` when `by_win_encourage` or the player placed no crosses. Runs only if `win_encourage` or `auto_x_fill_mode` is on (both default 0, absent from the bundled config) | `BGP:_play_auto_cross_bonus_sequence:8752-8755, 8772-8852`; `BGP:8872, 8890, 8927-8930` | Verified |
| 7 | Visual combo (`GameScoreModel.combo`) | `+1` on **any** cell → CAT (no source filter); `=0` on a wrong guess; `max_combo = max(max_combo, combo)` | `BGP:_on_board_cell_state_changed_for_combo:3750-3762`; `game_score_model.gd:16-23`; `BGP:4314` | Verified |
| 8 | Combo text level | shown when `combo ≥ 3`; `anim_level = clamp(combo−2, 1, 10)` | `BGP:3784-3785`; `CFV:_play_encourage_anim:559-563`; `combo_text_config.gd:29` | Verified |
| 9 | Combo voice | `voice = VOICE_KINDS[clamp(combo, 3, 12)]` (Nice … Breathtaking); JP / EN-AI-cat sets for the JP family | `scripts/module/abtest/config/combo_voice_config.gd:83-93` | Verified |
| 10 | Dead combo formula | `min(600 + max(0, combo−1)·80, 1320)` has no caller | `BGP:_calc_combo_point_gain:3791-3794` | Verified (grep) |
| 11 | Leaderboard collect per win | `golden fish: lives·5`; `infinite lives: 3`; `else: lives` (the `level_cats` argument is ignored) | `RAC:map_collect:160-189`; call `GP:_commit_rank_win:4458-4460` | Verified |
| 12 | Leaderboard commit | `collect_total += collect · max(1, streak_table[min(streak, len)−1])` (multiplier 1 when the table is empty) | `RAM:_commit_level_cache:1704-1722`; `rank_activity_data.gd:multiplier_for:188-191`; `RAM:_advance_streak:1254-1263` | Verified |
| 13 | Streak table | `rank_win` 1 → [1,2,3,4,5]; 2 → [1,2,4,8,10]; 3 → [1,2,3]; 0 → [] (no multiplier). Bundled value: 1 for app_version ≥ 1.20 | `scripts/module/abtest/config/rank_win_config.gd:21-26, 45, 52-53` | Verified |
| 14 | Period rank reward | rank 1: frame + 2 locate + 2 hint; rank 2: 1 locate + 1 hint; rank 3: 1 random (locate or hint); else nothing | `RAC:reward_items:249-261`; `RAM:claim_reward:1314-1331` | Verified |
| 15 | Tier stars per period | `rank_reward(r)`: 1→20, 2→15, 3→10, 4-10→5, 11-30→3, 31-50→1; unranked → `decay(stars, 1)` with `DECAY_AMOUNTS[tier]` | `rank_tier_rules.gd:33-46, 50-69`; `rank_tier_data.gd:resolve_settlements:72-107` | Verified |
| 16 | Life cap | golden fish: 1; else `health_points_rule` (default 3; can be `inf` or board size) | `GP:1512-1524` | Verified |
| 17 | Life loss | `lives = max(lives−1, 0)` per wrong guess unless infinite | `BGP:_on_wrong_guess:4324-4328` | Verified |
| 18 | Full-HP / perfect | `full_hp = (lives == life_cap)`; `perfect = inf_lives OR (no wrong cat this level AND full_hp)` | `BGP:3260-3261, 3279-3282`; `GP:_is_no_mistake_level:4548-4551` | Verified |
| 19 | Classic ELO | `R' = R + K·(S − E)`, `E = 1/(1+10^((Rp−R)/400))`, `S` from fish spent (1 / 0.8 / 0.5 / 0, +0.1 if a tool was used, capped at 1), `K = 32` (<10 games) else 16 | `elo_rating_math.gd:10-42`; `nl_11919_strategy.gd:on_level_won_settlement:581-599` | Verified |
| 20 | ELO v2 (time) | `S = 1` if `5t < 4·median`, `0` if `5t > 6·median`, else 0.5; `K = 48/32/16` at <10/<20/≥20 games | `elo_v2_performance.gd:6-29`; `nl_12207_strategy.gd:1030-1059` | Verified |
| 21 | Pass-time DDA verdict | over the last 10 normal wins: `SLOW` if ≥ 6 were slower than the median, else `FAST` | `scripts/module/gameplay/core/pass_time_dda.gd:15-23`; recorded `GP:_record_normal_pass_time:4255-4267` | Verified |
| 22 | Main-level "beat %" | `51 + 48·sqrt(max(0, p90−t)/p90) + randf()`, rounded so it is never a whole number | `pass_text_stats.gd:27-57` | Verified |
| 23 | Daily "beat %" | `clamp(100·(1 − Φ((ln t − μ)/σ)), 49, 99)`, snapped to 0.1 (or a piecewise anchor curve) | `daily_stats.gd:5-112` | Verified |
| 24 | Win toast tier | `steps == size` → PERFECT; `≤ p5` → P5; `≤ p10` → P10; `≤ p20` → P20 (P20 is not shown) | `scripts/module/game/win_toast/win_toast_tier.gd:23-67`; `BGP:_maybe_show_win_toast:3325-3356` | Verified |
| 25 | Landmark chest | levels {100, 200, 300, 500, 800, 1000, 1500, 2000} then every +1000: 2 kinds × 2 each | `scripts/module/result/model/landmark_reward_rules.gd:8-66`; `GP:_grant_landmark_reward:4482-4509` | Verified |
| 26 | Daily-streak chest | every 7th check-in: 2 hint + 2 locate | `scripts/module/daily_streak/model/streak_data.gd:9`; `feature_daily_streak.gd:12, 262-266, 663-681` | Verified |

---

## 2. Base score per action and difficulty multipliers

### 2.1 Points per correct cat (Verified)
- Two signal handlers are connected to `BoardView.cell_state_changed` at level setup (`BGP:_connect_combo_signal:7621-7628`):
  - one for the visual combo (`_on_board_cell_state_changed_for_combo`);
  - one for the score (`_on_board_cell_state_changed_for_se`).
- `_on_board_cell_state_changed_for_se` (`BGP:8644-8729`):
  1. Returns unless `state == CAT`. Returns for `PREFILL` and `RESTORE` sources (`:8645-8648`).
  2. `_se_count += 1` (`:8649`).
  3. Computes `se_step_delta` (`:8665-8672`). If `_se_last_step < 0`, the delta is forced to 0 (`:8670-8671`).
  4. `gain = ABTestManager.score_encourage.calc_gain(_se_count)` (`:8677`) → `SEC:gain_for_combo:93-97`: `min(576 + max(0, n−1)·96, 1440)`.
  5. `tier_bonus = calc_step_tier_bonus(size, se_step_delta)` (`:8681-8682`).
  6. `_score_model.add_score(gain + tier_bonus)` (`:8683, 8693`). It also shows a floating bubble and a fly-to-HUD effect (`:8700-8729`).
- **Sources that score:** user taps, double taps, hint, locate, mouse and draft-apply cats all score, because only PREFILL and RESTORE are filtered. **Verified** (`:8647`).
- **Crosses and marks never score.** The handler returns on any non-CAT state (`:8645`). **Verified.**
- **The `score_encourage` group does not change the base gain.** `calc_gain` ignores `value()` (`SEC:100-101`). Groups 1-7 (`FLY_EFFECT`, `MULTIPLIER`, `DEDUCTION`, `LIFE_BONUS` …, `SEC:35-45`) are declared but have no branch in code. Only groups 8/9/10 add the step-tier bonus. Default: 2 (`SEC:80`). The bundled strategies also set 2. **Verified** (grep: only `BGP:8677, 8681, 8684` read this key).

### 2.2 Step-tier bonus (A/B groups 8-10 only) (Verified)
- Tier bounds by board size (`SEC:_TIER_MAX:59-67`), giving the maximum Δstep for INSTANT / FAST / NORMAL / SLOWISH:

| size | INSTANT | FAST | NORMAL | SLOWISH |
|---|---|---|---|---|
| 6 | 1 | 2 | 3 | 4 |
| 7 | 1 | 2 | 3 | 5 |
| 8 | 1 | 2 | 4 | 6 |
| 9 | 2 | 3 | 5 | 7 |
| 10 | 2 | 3 | 5 | 8 |
| 11 | 2 | 4 | 6 | 9 |
| 12 | 2 | 4 | 6 | 10 |

- Bonus by tier [INSTANT, FAST, NORMAL, SLOWISH, SLOW] (`SEC:_TIER_BONUS:72-76`):
  - LARGE (8): [768, 512, 256, 128, 0]
  - MID (9): [512, 256, 128, 64, 0]
  - SMALL (10): [256, 128, 64, 0, 0]
- Sizes outside 6..12 (4×4, 5×5) and Δ ≤ 0 return NONE, so the bonus is 0 (`SEC:112-116, 128-129`).

### 2.3 Difficulty multipliers on the per-level score
- **None exist.** The gain formula has no size, rank, tier, hard, super-hard, golden-fish or daily factor (`SEC:93-97`, `BGP:8677-8683`). **Verified.**
- Board size matters only indirectly:
  - more cats means more steps up the combo curve;
  - the step-tier table depends on size.
- Daily levels use the same code because `DailyGamePage extends BaseGamePage` (`scripts/module/daily/view/daily_game_page.gd:1-2`). The score resets at `daily_game_page.gd:1266-1267`. **Verified.**
- The **golden-fish ×5** applies only to **leaderboard points** (`RAC:160, 185-186`), not to the per-level score. **Verified.**
- Hard and super-hard flags change only the HUD tag text (`CFV:1039-1042, 1066-1067`) and the pass text pools (section 3.3). **Verified.**

### 2.4 Display of the per-level score
- HUD: `_score_display.visible = true` unconditionally (`CFV:_update_display_visibility:1050-1053`). The value rolls via `RollingNumber` (`CFV:1183-1196`). **Verified.**
- `score_performance` (default 0 = off, absent from the bundled config) only adds 3 or 5 visual "stage" effects to the score label by cats-found percentage (`score_performance_config.gd:9-69`; `BGP:_refresh_score_performance:4112-4122`). No points. **Verified.**
- Win page:
  - Main game: `final_score` and `max_combo` are written into `_level_config` (`GP:4392-4393`). `game_win_page.gd` never reads them (grep shows no `final_score` in `scripts/module/result/view/game_win_page.gd`). **Verified.**
  - Daily: `daily_win_page.gd:268-273` passes them to `DcPassPageBoard`, which shows "Score" and "Combo" rows (`pass_page_g1_board.gd:13-14, 103-104`; `dc_pass_page_board.gd:167-176`). **Verified.**
- Analytics: `se_score` is in `game_end` (`GP:6238`; `daily_game_page.gd:1953`; sent via `scripts/module/tracker/tracker.gd:track_game_end:799-817`). **Verified.** Whether the native layer forwards the key is **Unknown**: `analyze_config.json` does not list it.

---

## 3. Time bonuses and penalties

### 3.1 Per-level score
- There is **no time component.** The only "speed" signal is steps between cats in step-tier groups 8-10 (section 2.2). **Verified.**

### 3.2 Pass-time median comparisons
These are DDA and ELO inputs only; none of them is a score.
- `assets/cfg/level_pass_time_median.json` maps size and rank to a median in seconds; the global default is 117 (`scripts/module/gameplay/model/level_pass_time_median.gd:4-18`). **Verified.**
  - Examples: 8×8: 81 s by default (rank 2 = 78, 3 = 80, 4 = 84). 10×10: 129 s (rank 3 = 126). 11×11 rank 5 = 282 s.
- `PassTimeDda` (`pass_time_dda.gd:6-47`):
  - Window: 10 wins; SLOW threshold: 6.
  - Applies only to sources `regular`, `lkstyle` and `gc`, on non-hard main levels (`GP:4255-4267`).
  - FAST → force the upper strategy bound or `size+1` (max 10). SLOW → the lower bound or `size−1` (min 8).
  - Consumers: `nl_12100`, `nl_12101`, `nl_12102`, `nl_12207`, `nl_12208`. **Verified.**
- ELO v2 time score (`elo_v2_performance.gd:6-15`): `S = 1.0` when `t < 0.8·median`, `0.0` when `t > 1.2·median`, otherwise 0.5. **Verified.**

### 3.3 Time shown as a "beat %"
This is synthetic.
- **Main levels**, via pass_text V3 (`scripts/module/result/strategy/pass_text/pass_text_strategy_v3.gd:152-190`):
  - Applies only when `restart_count == 0`, `revive_count == 0` and `mistake_count > 0`. Zero mistakes uses the `_PERFECT` pool; hard and super-hard levels use their own pools.
  - `pct = round_non_zero(51 + 48·sqrt(max(0, p90−t)/p90) + randf())` (`pass_text_stats.gd:40-57`).
  - p90 by size: 4:44, 5:37, 6:107, 7:187, 8:265, 9:360, 10:431 (`:27-35`); size > 10 uses 431 (`:60-65`).
  - Range: 51 % (slow) to about 100 % (instant). The `randf()` noise means the same time can show different percentages. **Verified.**
  - Text buckets in V3G1 (`pass_text_strategy_v3_g1.gd`): ≤ 75 → plain; better than last time → "awesome +diff"; < 83 → perceptive; < 91 → intelligent; else brilliant. **Verified.**
  - Bundled `pass_text` is 2 or 3. 2 (`VALUE_V2`) has no branch and falls back to V3G1 (`pass_text_strategy.gd:10-21`). **Verified.**
  - The shown value is stored as `last_win_beat_percent` (`game_win_page.gd:392-403`; `GS:4428-4433`). **Verified.**
- **Daily:** `DailyStats.beat_percent` (`daily_stats.gd:83-112`) uses a log-normal survival curve with hard-coded μ and σ per (size, rank), clamped to [49, 99]. An anchor-curve variant is used when `dc_beat_percent` is the anchor curve (`daily_game_page.gd:1426-1428`). It is shown as "Beat" on the daily pass board (`dc_pass_page_board.gd:176`). **Verified.**

---

## 4. Combo mechanics

There are **three independent streak counters**. They are easy to confuse.

| Counter | Increments | Breaks | Grants |
|---|---|---|---|
| `_se_count` | Each new CAT except PREFILL/RESTORE (`BGP:8647-8649`) | Wrong guess (`BGP:4315`); restart (`GP:3702`); level start (restored from params, default 0, `BGP:743`) | **Points** via `gain(n)` (section 2.1) |
| `GameScoreModel.combo` / `max_combo` | Every cell → CAT, **any source** (`BGP:3756-3762`) | Wrong guess (`BGP:4314`); `reset_all` on restart (`GP:3701`) | Text and voice when ≥ 3 (`BGP:3784-3785`); `max_combo` shown on the daily board |
| `_cat_streak` | Correct cat by gesture (`BGP:6438`) | Any step that is not a cat (`BGP:6809-6815`), tap-start window (`BGP:6226-6228, 3922-3931`), wrong guess (`BGP:6523`), tools (`_break_cat_streak_from_non_gesture:7075-7077`) | Nothing visible. Only the analytics flag `is_tap_cat_at_last` (`BGP:_last_cat_at_last_flag:7088-7090`; `last_cat_judge.gd:16-29`) |

### 4.1 What the visual combo triggers (Verified)
- `combo ≥ 3` → `show_combo_text_only(combo, pos)` (`BGP:3784-3785`), which:
  - plays the encourage animation at level `clamp(combo−2, 1, 10)` (`CFV:170-172, 559-563`);
  - plays the voice for `clamp(combo, 3, 12)` (`CFV:180-181`; `combo_voice_config.gd:83-93`).
- Default voice set: `combo_voice` = 10 (`combo_voice_config.gd:79`). Bundled values: 6 and experiment A04Z with 10, 12, 13.
- Default `combo_text` = 2. Bundled values: 2 and experiment A04Z with 2 and 4. The only effect is `uses_japanese_text()` (`combo_text_config.gd`); groups 0-3 render identically. **Verified** (it is the only read, at `CFV:563, 675, 990, 1002`).
- Draft-mode batch commit:
  - the visual is suppressed (`BGP:2801, 2881`);
  - one text and voice play at the end for the batch (`BGP:_flush_draft_batch_encourage:2989-2995`);
  - the score still accrues per cat, with an amortized Δstep (`BGP:2836-2839`).
- Post-win "with mark" path: `show_encourage_for_combo(combo+1)` (`BGP:8851`).
- **The combo gives no points itself.** Points come from `_se_count`. Both counters reset together on a wrong guess, but `combo` also counts PREFILL/RESTORE cats. **Verified.**

### 4.2 Keys registered but never read (Verified by grep)
- `combo_encourage` (default 3), `thumb_up` (default 3 = MISSED_CROSS), `win_toast` (default P10) and `vibrate_combo` are created in `scripts/module/abtest/abtest_manager.gd:401, 453, 508, 520`.
- No `ABTestManager.<key>.` read exists outside their config files.
  - `ThumbUpConfig` is used only for its `Feedback` enum. The feedback arbitration order is hard-coded: trumpet, clap, then like (`BGP:4008-4009, 4015-4052`).
  - The win toast tiers are hard-coded (P20 is excluded at `BGP:3337`). This matches the P10 default, so the A/B value has no effect.

### 4.3 Other positive feedback (no points) (Verified)
- **Win toast** (`win_toast_tier.gd:23-67`; `BGP:3325-3356`):
  - Shown when `steps == size` (PERFECT) or `steps ≤ p10` for the size.
  - Thresholds: 6:{16,20,30}, 7:{30,32,36}, 8:{25,32,40}, 9:{28,35,45}, 10:{30,38,50}, 11:{60,65,71}, 12:{70,75,80}.
  - Skipped when the auto-x banner was shown (`:3330-3332`).
- **Full-mark / unit-clear feedback** (`full_mark_feedback`: default 0; bundled strategy 3 = unit clear + text):
  - board glow, vibration, auto-cross of the last unmarked cells and text (`BGP:7795-7960`);
  - threshold: at most `max_unmarked_allowed(size)` unmarked cells, which is 2 (≤ 7), 3 (≤ 9) or 4 (≤ 12); none below 6×6 (`full_mark_detector.gd:4-78`);
  - **no score**: the only `add_score` calls are at `BGP:8693` and `BGP:8929`.

---

## 5. Rewards, currencies and items

### 5.1 Clean-win, full-mark and full-HP bonuses
- **Per-level score:**
  - Only the post-win auto-cross sequence (`BGP:8772-8890`) adds points: `blank_cells × 10` (`AUTO_CROSS_SCORE_GAIN`, `:8752`), plus a `+100` banner bonus (`AUTO_CROSS_BANNER_BONUS`, `:8755`).
  - The `+100` applies when the sequence was triggered by `win_encourage` (perfect or full-HP), or when the player placed no crosses (`:8845-8848, 8872`).
  - It runs only if `win_encourage` ≠ 0 (default 0; 1 = perfect, 2 = full HP; `win_encourage_config.gd:16-30`) or `auto_x_fill_mode` ≠ 0 (default 0). Neither key is in the bundled config.
  - With bundled and default values, there is **no clean-win point bonus**. **Verified.**
  - In `auto_x_fill_mode` without win_encourage, a level where draft mode was used gets no bonus (`:8802-8803`).
- **Full HP:**
  - Feeds the DDA only in group `VALUE_FULLHP_RANK` (`GS:5182-5190`) and the ELO v2 behaviour score in `nl_12208` (`elo_v2_performance.gd:18-23`; `nl_12208_strategy.gd:1033`).
  - Drives the win-page cat animation by lives 1-3 (`game_win_page.gd:436-458`).
  - On the leaderboard, more remaining lives means more points (section 5.3). **Verified.**

### 5.2 Tools: the only "spendable" items (Verified)

| Source | Grant | Trigger | Code |
|---|---|---|---|
| Rewarded ad when a tool is at 0 | +1 of that tool | Tapping hint, locate or mouse with an empty stock | `BGP:1610` |
| Daily-streak chest | 2 hint + 2 locate (x2 with an ad) | Every 7th streak check-in (`reward_cycle_day % 7 == 0`) | `streak_data.gd:9`; `feature_daily_streak.gd:262-266, 663-681` |
| Landmark chest | 2 kinds × `CHEST_COUNT` = 2 each | A MAIN win on a landmark level, with `landmark_reward` ∈ {1, 2} (default 0; experiment A04z 0-3) | `landmark_reward_rules.gd:8-66`; `GP:4482-4509`; double: `game_win_page.gd:794-806` |
| Leaderboard period | rank 1: first-place frame + 2 locate + 2 hint; rank 2: 1 + 1; rank 3: 1 random | Claim after settlement | `RAC:249-261`; `RAM:1314-1331` |
| VIP daily gift | n hint + n locate, n = 1 (base edition) or 2 (pro) | Daily, while VIP is active | `scripts/module/purchase/purchase_manager.gd:565-585`; `purchase_define.gd:184-192` |
| Companion event (Halloween) | avatar, trial costume, **2 mouse**, frame, permanent costume | candy totals 20 / 50 / 90 / 140 / 200 | `scripts/module/home/core/home_companion_system.gd:21-22`; `home_companion_service.gd:9, 251-269` |
| A/B switch compensation | Exchange, or streak gift | When an experiment group changes | `feature_daily_streak.gd:191` |
| Ad-reward restore | The lost ad reward | Pending restore queue | `scripts/module/result/view/ad_reward_restored_page.gd:110-112` |

Landmark chest kind selection (`landmark_reward_rules.gd:52-66`):
- **"even"** (group 1): two distinct kinds drawn uniformly from {hint, locate (, mouse if enabled and unlocked)}.
- **"mouse fixed"** (group 2): mouse (or locate if mouse is unavailable), plus hint with p = 0.6 or locate with p = 0.4. If the two collide, the second becomes hint.

### 5.3 Leaderboard points (Verified)
- On a win, the game calls `set_level_collect(map_collect(size, lives, is_golden, is_inf))` (`GP:4458-4460`). The value is cached (`RAM:952-958`).
- `notify_level_win` commits the cache only while the player has joined (OPEN_JOINED, or SETTLING before settlement) (`RAM:1000-1020`). It then:
  1. advances the streak (`RAM:1254-1263`);
  2. sets `collect_total += cache · multiplier` (`RAM:1704-1722`).
- `RankActivityConfig` constants: `UNLOCK_LEVEL = 11`, period of 86 400 s, 49 robots (`RAC:26-35`).
- Peekaboo cat: `add_external_collect(1 or 3)` (`RAM:1118-1135`; `scripts/module/peekaboo/core/peekaboo_rules.gd:53-56`; `peekaboo_flow.gd:191`). It does not touch the streak.

### 5.4 Golden fish (Verified)
- Life cap 1 (`GP:1518`). A win is therefore always worth `1 × 5 = 5` base leaderboard points before the streak multiplier.
- `on_golden_fish_settled(true)` only updates counters (consecutive wins and skips, career). It grants no item (`GS:3645-3660`).

### 5.5 Daily challenge
- Score works as in section 2 (shown on the board).
- The win counts as a streak check-in.
- Costume unlock flow runs when `dc_costume` = 1 (`daily_game_page.gd:1509, 1555`; see `MONETIZATION_AND_RETENTION.md §4`).
- No `AwardManager.dispatch` exists in `scripts/module/daily/`. **Verified** (grep).

### 5.6 Currency verdict
- **There is no soft currency** (coins, gems or stars that can be spent). **Verified:**
  - grep shows `coin` only in the dead `GP:19, 265, 1616` stub;
  - there are no consumable IAP products (`MONETIZATION_AND_RETENTION.md §2`).
- The closest things are the companion-event counters in `home_companion_system.gd:108-138`:
  - **cans**: 1 per `WINS_PER_CAN = 10` wins, capped at 999; spent to feed the cat (+40 satiety);
  - **candy**: +1 per win between 2026-10-25 and 2026-11-08 UTC (`EVENT_START = 1792886400`, `EVENT_END = 1794096000`), giving the tiered rewards above.
  - The mode comes from `home_companion_cat` (default 0; experiment A04g 0/1/2). **Verified.**
- "Fish" means **lives** (`MONETIZATION_AND_RETENTION.md §3.1`). The leaderboard counts remaining fish.

---

## 6. Failure penalties

| Penalty | Rule | Code | Label |
|---|---|---|---|
| Life | −1 per wrong cat (none if infinite); the fail page opens at 0 | `BGP:4324-4328` | Verified |
| Score | No deduction. `_se_count` and `combo` reset to 0, so the next cat earns the base 576 again | `BGP:4314-4315` | Verified |
| Score on restart | `reset_all()`: score, combo and max_combo all go to 0 | `GP:3699-3703` | Verified |
| Leaderboard streak | Broken by: restart (`RAM:963-969`), abandoning from the fail page (`RAM:992-995`), starting the next level after an unrevived fail (`RAM:notify_level_start:938-947`), or the app being killed on the fail page (`RAM:159-160`). A revive keeps it (`RAM:984-988`) | as cited | Verified |
| Leaderboard points | Never subtracted. An uncommitted cache is cleared (`RAM:_clear_level_cache:1759-1761`) | | Verified |
| Tier stars | Unranked or unscored period: `decay(stars, 1)`. Inactivity: `decay(stars, days)` on cold start. `DECAY_AMOUNTS` by tier = [0, 1, 2, 3, 4, 6, 8, 10, 16, 20]; tier thresholds = [0, 10, 50, 150, 300, 500, 800, 1200, 1700, 2500] | `rank_tier_rules.gd:6-7, 62-69`; `rank_tier_data.gd:91-95, 109-128` | Verified |
| Difficulty "demotion" (DDA) | A fail sets `consecutive_fails += 1` and clears clean wins (`GS:5385-5416`). On the next win: demote 1 strategy if `fails ≥ (2 if lv ≥ 21 else 1)` (`GS:5200-5203`) | as cited | Verified |
| ELO | Classic: fish spent lowers S (1 → 0.8 → 0.5 → 0). v2-behaviour: any death gives S = 0. Rating only moves on a win | `elo_rating_math.gd:22-34`; `elo_v2_performance.gd:18-23` | Verified |
| Daily streak | Breaks on missed days, not on a failed level (repair possible) | `MONETIZATION_AND_RETENTION.md §5.1` | Verified (there) |

---

## 7. Persistence and display

| Field | Saved where | Shown where |
|---|---|---|
| `score`, `combo`, `max_combo`, `se_count`, `se_last_step` | Endgame snapshot only, normal (`GP:5863-5866`) and daily (`daily_endgame_snapshot.gd:21-25, 81, 143-144`). Restored at `BGP:738-754`. Legacy keys `se_score` / `combo_score` are accepted (`GP:2728-2735`) | HUD score label; daily pass board "Score" / "Combo" |
| `final_score`, `max_combo`, `mistake_count`, `elapsed_sec`, `lives`, `completion_rate`, `tools_used` | `_level_config` (runtime) (`GP:4389-4441`) | The main win page does not show score or combo. Daily board: yes |
| `collect_total`, `win_streak`, `last_multiplier`, `streak_table`, `level_cache`, `final_rank`, `reward_claimed` | `RankActivityData.to_dict` (`rank_activity_data.gd:to_dict:99-136`) | Leaderboard UI and rank flow after a win (`GP:4378, 4419`) |
| Tier `star_total`, decay anchor | `RankTierData` | Tier settlement animation (`rank_tier_settlement_plan.gd`) |
| `_elo_rating_r3..r5`, `_elo_games_*`, `_elo_band_*`, `_elo_fish_consumed` | GameState (`GS:484-519`; commit `2391-2403`) | Never shown (only print logs) |
| `_last_win_beat_percent` | GameState (`GS:4428-4433`) | Main win page text |
| `se_score` | Analytics `game_end` | — |

- **Leaderboard submission is local.** `_after_collect_changed` → `RankRobotWrapper.submit_player_score(robot_key, collect_total, unix, delta, boost_spec)` (`RAM:_after_collect_changed:1740-1746`). It feeds the on-device robot simulation, whose robots "stalk" the player.
- No server leaderboard API call was found in `RAM`. **Inferred.** A cloud backup of rank data may exist via DataSyncManager; that is **Unknown**.

---

## 8. Worked examples

All constants come from the cited lines. Python was used only for arithmetic.

**E1. A clean 8×8 main level, default groups (score_encourage = 2).**
- 8 correct cats, so `_se_count` runs 1..8 with gains 576, 672, 768, 864, 960, 1056, 1152, 1248.
- `score = 8·576 + 96·(0+1+…+7) = 4608 + 2688 = 7296`.
- Sum for an N×N clean solve: 4 → 2880, 5 → 3840, 6 → 4896, 7 → 6048, 8 → 7296, 9 → 8640, 10 → 10 080, 11 → 11 520, 12 → 12 960.
- The 1440 cap is reached at n = 10 (`576 + 9·96 = 1440`). Each cat after that adds exactly 1440.

**E2. 8×8, one wrong cat after the 4th correct cat.**
- Gains before the mistake: 576 + 672 + 768 + 864 = 2880.
- The wrong guess resets `_se_count`. The remaining 4 cats again earn 576..864 = 2880.
- `score = 5760` (−1536 compared with E1). Lives go 3 → 2. No score is deducted.

**E3. Step-tier LARGE (group 8), 8×8, every cat placed on the very next step.**
- Δ = 1 ≤ 1 gives INSTANT, so the bonus is 768 per cat. `score = 7296 + 8·768 = 13 440`.
- With Δ = 3 every time: NORMAL (3 ≤ 4), 256 per cat, `score = 9344`.
- With Δ = 7: SLOW, bonus 0.
- *Inferred:* on a fresh level `_se_last_step` starts at 0 (`BGP:754`), so the first cat's Δ is the number of steps already used.

**E4. Auto-cross bonus (win_encourage = 1, perfect win).**
- The board has 20 blank cells at the win. Bonus = `20·10 + 100 = 300`, added on arrival (`BGP:8872, 8927-8930`).
- With `auto_x_fill_mode` on, win_encourage off, and some crosses placed: `20·10 = 200`, no banner bonus.

**E5. Leaderboard (rank_win = 1 → [1, 2, 3, 4, 5]).**
- Normal 3-life level won with 2 lives left, as the 3rd consecutive win: `2 · 3 = 6` points.
- Golden-fish win (1 life) as the 5th or later win: `1·5 · 5 = 25`.
- Infinite-life level as the 1st win: `3 · 1 = 3`.
- With `rank_win = 0` (code default), the streak table is empty and the multiplier is always 1 (`rank_activity_data.gd:189-190`).

**E6. Period end.**
- Final rank 1: first-place frame + 2 locate + 2 hint, and +20 tier stars.
- Rank 25: no items, +3 stars.
- Not joined or 0 points, with 160 stars (tier index 3, since 160 ≥ 150): −3 stars.

**E7. Classic ELO (nl_11919).**
- R = 1200, puzzle Rp = 1300, 5 prior games → K = 32.
- `E = 1/(1+10^(100/400)) = 0.3599`.
- 1 fish spent, no tool → S = 0.8. `R' = 1200 + 32·(0.8 − 0.3599) = 1214.08`.

**E8. ELO v2 (nl_12207), 10×10 rank 3, level ≥ 21.**
- Median 126 s. Time 90 s: `5·90 = 450 < 4·126 = 504`, so S = 1.
- 12 prior games → K = 32. Rp = 1250 → `E = 0.4285`. `R' = 1200 + 32·0.5715 = 1218.29`.
- At 160 s: `800 > 756`, so S = 0 and `R' = 1200 − 13.71 = 1186.29`.

**E9. Main "beat %" (pass_text V3G1), 8×8, 1 mistake, 100 s.**
- `51 + 48·sqrt(165/265) = 88.88`, plus U[0, 1), so 88.9–89.9 %.
- That falls in 83 ≤ pct < 91, the "intelligent" pool, unless it beat the last shown value.
- The same 100 s on 10×10 (p90 431): `51 + 48·sqrt(331/431) = 93.1` + noise.

**E10. Daily "beat %", 12×12 rank 4, 300 s, non-anchor curve.**
- `z = (ln 300 − 6.7783)/1.3357 = −0.804`, so `100·(1 − Φ(z)) = 78.9 %`.

**E11. Win toast, 8×8.**
- 8 steps → PERFECT toast; 25 → P5; 32 → P10; 33–40 → P20 (not shown); over 40 → none.

**E12. Landmark level 300, `landmark_reward` = 1, mouse unlocked.**
- Two distinct kinds from {hint, locate, mouse}, 2 each: for example 2 locate + 2 mouse (+2 of each again if doubled by ad).
- Level 3000 is a landmark (`(3000 − 2000) % 1000 == 0`). Level 2500 is not.

---

## Unknowns
1. **Live A/B assignment.** Server values for `score_encourage` (is any user in groups 8-10?), `win_encourage`, `auto_x_fill_mode`, `rank_win`, `landmark_reward` and `normal_level` decide which formulas are live. The client cannot show this. Bundled: `score_encourage` 2, `rank_win` 1 (app ≥ 1.20), `full_mark_feedback` 3, `pass_text` 2/3, `combo_voice` 6/10/12/13. `win_encourage`, `auto_x_fill_mode` and `score_performance` are absent.
2. **Whether `se_score` leaves the device.** It is put in `game_end`, but the native analytics forwarder and its schema filtering were not decompiled.
3. **Server leaderboard.** Ranking looks fully local (robot simulation, `RankRobotWrapper`), but cloud sync of rank or tier data through `DataSyncManager` was not traced.
4. **Combo on restore.** Whether `cell_state_changed` with source RESTORE or PREFILL fires after `_connect_combo_signal` is not traced. If it does, `combo` and `max_combo` grow from prefilled cats while `_se_count` does not. This would inflate the daily "Combo" value. Inferred risk, not verified.
5. **First-cat Δstep** for the step-tier bonus on a fresh level (E3 note): `_se_last_step` starts at 0, but `daily_game_page.gd:158` initialises it to `step_used`. The main-game init path beyond `BGP:754` was not fully traced.
6. **Robot score generation** (`robot_score_gen.gd`, `robot_stalking.gd`, boost specs in `rank_win_config.gd:27-41`) decides the rank needed for rewards. Its internals were not traced here.
7. ~~**Other `nl_*` strategies** may contain other settlement formulas.~~ **Resolved** (see [SELECTION_STRATEGIES.md](SELECTION_STRATEGIES.md)). Exactly 12 strategies override `on_level_won_settlement` or `elo_v2_performance_score`: 11517, 11907, 11910, 11911, 11919, 11920, 12100 (and its subclasses), 12203, 12207, 12208, 12210 and 12305 (grep of `scripts/module/gameplay/selector/strategy/`). They change only the DDA tier, ELO rating, board size or chain/R4-streak state. None touches `GameScoreModel`, leaderboard points or rewards. **Verified.**
8. **Costume and replay rewards** for the daily challenge (`dc_replay_flow.gd`) were not re-traced. See `MONETIZATION_AND_RETENTION.md §4`.
