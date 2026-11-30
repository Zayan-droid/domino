# Meowdoku — Unknown, Unverified and Inaccessible Components

This document collects everything the analysis could **not** establish from the recovered project (`D:\research2\recovered\`, GDRE Tools 2.7.4 output), so it is clear where the evidence stops.

Citations are `path:line` relative to `recovered/`. Line numbers refer to the decompiled files; comments were stripped by decompilation, so original line numbers differ.

Companion documents:
- First pass: [ARCHITECTURE.md](ARCHITECTURE.md), [GAMEPLAY_FLOW.md](GAMEPLAY_FLOW.md), [UI_ASSET_MAPPING.md](UI_ASSET_MAPPING.md), [LEVEL_SYSTEM.md](LEVEL_SYSTEM.md), [MONETIZATION_AND_RETENTION.md](MONETIZATION_AND_RETENTION.md).
- Deep systems pass: [SELECTION_STRATEGIES.md](SELECTION_STRATEGIES.md), [HINT_SYSTEM.md](HINT_SYSTEM.md), [SCORING_AND_REWARDS.md](SCORING_AND_REWARDS.md), [SAVE_AND_PERSISTENCE.md](SAVE_AND_PERSISTENCE.md), [CLIENT_SERVER_ANALYSIS.md](CLIENT_SERVER_ANALYSIS.md).

**Status legend**
- **Inaccessible**: the logic is not in the client at all (server, native code, offline tools).
- **Unknown**: in the client, but its meaning or runtime behaviour could not be determined.
- **Untraced**: in the client and readable, but not analysed in depth yet.
- **Resolved**: raised as open by one analysis and settled by another or by a direct check (kept for traceability).

**What changed in the deep systems pass.** The five areas listed as untraced (3.1–3.4, 3.7) are now resolved, along with 2.8, 3.10 and part of 3.12. The rest of this section was narrowed with new client-side evidence (notably the bundled A/B snapshot for 1.1). New open items found by the deep pass are added as 1.11–1.13, 2.13–2.18 and 3.14–3.18. Section 4 records each resolution.

---

## 1. Inaccessible — logic that is not in the recovered client

| # | Component | Why it matters | What the client shows | Evidence |
|---|---|---|---|---|
| 1.1 | **Live A/B assignment** (`api.learnings.ai/pm/abtest/v6.1`) | Decides which of the 72 level-selection strategies (`normal_level`), palettes, fonts, ad cadences and features each player gets | **Narrowed.** The value is read from native `UniKit.abtest_module.get_ab_int` with default 0, then mapped 1:1 to a strategy; unknown values run control. The bundled snapshot (version_code 763) has one `normal_level` layer: 30 % A04S (12100–12108), 30 % A04f (12100, 12201–12210), 30 % A053 (11900, 12100, 12300–12309), 10 % A054 (12300, 12310–12312), under a 95 % experiment / 5 % baseline flow split. Baseline rollout values are 11905, 11807, 11709 and 11502 by priority; the last two have no strategy. Still inaccessible: whether live config matches the snapshot, native bucketing, and the priority order. | SELECTION_STRATEGIES.md §1.1–1.2; `scripts/module/gameplay/selector/level_selector.gd:71`; `scripts/module/gameplay/selector/strategy/level_selection_strategy_resolver.gd:100-117`; `splits/base.apk!assets/config/abtest_config.json` |
| 1.2 | **Server-only config keys**: `is_vip`, `vip_price`, `peekaboo_cat`, `reward_unlock_level`, `dc_costume`, `health_points_rule` | Whether the subscription store and the peekaboo/costume features are ever visible to real users, and whether hints are free at low levels | Defaults hide or disable them. `reward_unlock_level` defaults to 0, so hints always cost stock or a rewarded ad. | MONETIZATION_AND_RETENTION.md §2, §5; HINT_SYSTEM.md §4; `scripts/module/abtest/config/reward_unlock_level_config.gd:19,23` |
| 1.3 | **Level recommendation service** (`meowdoku-rec-api.dailyinnovation.biz`) | Server-picked puzzles for 11923–11925 and 12310–12312 | Request/response shape, signing and transport are documented. Local fallback: below level 21, rank override, daily-first level, or empty queue → local strategy (NL12100 for v3, NL12300 for v4). Still inaccessible: queue contents, ordering, and whether entries are pre-transformed. | CLIENT_SERVER_ANALYSIS.md §1.4; SELECTION_STRATEGIES.md §4.1 (11923), §4.3 (12310); `scripts/module/gameplay/selector/strategy/nl_11923_strategy.gd:306-371` |
| 1.4 | **Game backend** (`meowdoku-api.dailyinnovation.biz`): account, cloud sync | Account linking and conflict resolution | Endpoints, signing, request/response bodies and the client-side merge are documented. Still inaccessible: server conflict handling, `schema_version` handling (code 2002 has no client branch), retention, guest recovery. | CLIENT_SERVER_ANALYSIS.md §1.1–1.3, §6; SAVE_AND_PERSISTENCE.md §7; `scripts/core/net/api_config.gd:19-75` |
| 1.5 | **Native ad mediation** (Java UniKit: MAX, IronSource, Yandex, BidMachine, APS) | Waterfall, bidding, native frequency caps, ad-revenue (ILRD) forwarding | GDScript-side gating only | MONETIZATION_AND_RETENTION.md §1; CLIENT_SERVER_ANALYSIS.md §3.1 |
| 1.6 | **Receipt validation and entitlement source of truth** | Whether purchases are validated locally or by a server | **Narrowed.** GDScript completes purchases straight from the native success callback; `is_purchase_custom_verify` stays `false` and auto-finish is on. No game-server validation exists in GDScript. Whether native UniKit or the store validates is inaccessible. | CLIENT_SERVER_ANALYSIS.md §3.2; `scripts/module/purchase/purchase_manager.gd:701`; `addons/unikit/scripts/unikit_init_params.gd:58`; `scripts/module/ui/panel/launcher.gd:1126` |
| 1.7 | **Offline level-authoring tools** | How `rating`, `ratingV2`, `eloRating`, `stepOrderZ`, `diffE` and pace `g1`–`g4` are computed | Values only. The formula `rating ≈ 1000·(2^(r−1)−1) + offset` is **inferred from data** (Assumption). `r1`–`r5` match the client's `HintEngine.compute_puzzle_difficulty` replay by name and tier (Inferred). | LEVEL_SYSTEM.md §3; HINT_SYSTEM.md §2.4. The tools were editor plugins stripped from the export (e.g. `level_bank_encryptor`, see `project.godot` `[editor_plugins]`) |
| 1.8 | **Editor-only plugins** (14: `atlas_packer_tool`, `level_bank_encryptor`, `ui_code_generator`, `godot_mcp`, `localization_sync`, …) | Asset pipeline (atlas packing, bank encryption), not runtime | Listed in `project.godot` `editor_plugins`, but their code is not shipped | `recovered/gdre_export.log` |
| 1.9 | **Original source assets**: Spine `.spine` projects, uncompressed PNG/WAV masters, original `.gd` comments | Editing animations; full-quality art | Runtime exports only: 32 `.skel` (Spine 4.2.43), ASTC-derived PNGs (405 lossy), Ogg audio | UI_ASSET_MAPPING.md §6, recovery report |
| 1.10 | **Server-side leaderboard logic** | Real-player ranking, if any | **Confirmed absent from the client.** The leaderboard is simulated on-device against 49 robots. Only analytics events (`rank_start`, `rank_data`) and two fields in the cloud save (`rank.period_count`, `rank.star_total`) leave the device. Whether a server uses them for anything is inaccessible. | CLIENT_SERVER_ANALYSIS.md §3.6; `scripts/module/rank_activity/model/rank_activity_config.gd:35`; `scripts/module/robot/robot_service.gd:14` |
| 1.11 | **Native persistence** (new) | Whether guest players can recover progress after reinstall | SharedPreferences files and keys (`unikit_meowdoku`, LX `device_id`, session tokens) live in Java, not decompiled. Whether the LX `device_id` survives uninstall is unknown. | SAVE_AND_PERSISTENCE.md §8, Unknowns 1 |
| 1.12 | **Native analytics forwarding** (new) | Whether events not declared in `android/config/analyze_config.json` are dropped; whether `se_score` leaves the device | GDScript only calls the native tracker | CLIENT_SERVER_ANALYSIS.md §3.9, Unknowns 7; SCORING_AND_REWARDS.md Unknowns 2 |
| 1.13 | **Native A/B evaluation rules** (new) | How `v6_strategy` priority is ordered, how buckets are hashed, and what `retain_experiment_hit` does | Fields only, in the bundled snapshot | SELECTION_STRATEGIES.md §1.2 |

## 2. Unknown — present in the client, meaning or runtime behaviour unclear

| # | Item | Detail | Evidence |
|---|---|---|---|
| 2.1 | **A/B init wait has no timeout** | `_await_ready(timeout_sec)` ignores its argument and loops until `_is_init_done`. If the native plugin never signals, the launcher stays on the splash. Whether the native side always signals is unknown. Code **Verified**, runtime effect **Unknown** | `scripts/module/abtest/abtest_manager.gd:895-900`; awaited at `scripts/module/ui/panel/launcher.gd:197` |
| 2.2 | **EventBus has no subscribers** | It creates signals on demand and is emitted to, but no `.gd` file connects to it (grep for `EventBus.on/once/any_event/connect` returns nothing). Its purpose is unknown, possibly vestigial | `scripts/module/event_bus/event_bus.gd:35` (`emit_event`), `:87` (`add_user_signal`) |
| 2.3 | **Unused UI layers** | `UILayerConfig` defines popup, notice, modal, tutorial and loading layers, but no scene sets `ui_layer`. All windows are on layer 0. Probably real rather than a decompilation loss, since `show_mask` and `is_fullscreen` survived (Assumption) | ARCHITECTURE.md §2, UI_ASSET_MAPPING.md §11 |
| 2.4 | **Registered but unread or ineffective A/B keys** | `revive_life`, `life_icon`, `streak_protect` and `leaderboard_func` are only declared, instantiated and registered in `abtest_manager.gd` and never read by gameplay (checked directly). The agent also reports `rate_us_pop(_ui)`, `common_rewardad_logic`, `push_permission`, `revive_countdown` and `dda_rank`. `warn_life`, `game_life_rule` and `revive_free_logic` are not registered at all. **New:** `single_region_num` is read, but `single_limit_at` ignores the value and always returns 1, and the feedback keys `combo_encourage`, `thumb_up`, `win_toast` and `vibrate_combo` are registered but never read (SCORING_AND_REWARDS.md §4.2). Why is unknown | e.g. `scripts/module/abtest/abtest_manager.gd:187,516,684` (`revive_life`); `scripts/module/abtest/config/single_region_num_config.gd:46-47` |
| 2.5 | **63 corrupt GC solutions** | GC11x11 idx 1275–1342 (55) and GC8x8 idx 870–877 (8) store a solution one entry short. They are rejected at runtime; the cause is unknown. Probably harmless: GC pools are used only for 10×10 rank 1 and size 11, and size-11 normal pools are reached only by a super-hard relax (SELECTION_STRATEGIES.md §5.5) | Reject: `scripts/module/gameplay/selector/delivery/final_level_validator.gd:77-78`. Reproduced: 8 short entries in `decoded_levels/bankDataGC8x8.json` |
| 2.6 | **Bank fields with no consumer** | `ratingV2`, `isHiddenSingleL1`, `filter`, `maxRegionFrac`, `_source_file`, `seed`, `transform`, `leadR1` are present but not read for selection. The stray `"4"` key in GC12x12 (1 entry) and duplicate puzzle IDs inside GC banks look like pipeline artefacts. `batch == "v113"`, filtered by 119xx strategies, appears in no shipped entry | LEVEL_SYSTEM.md §1, §2; SELECTION_STRATEGIES.md §5.5 |
| 2.7 | **Pace data semantics** | **Narrowed.** Pace A/B values 11301–11311 have no strategy and run control (resolver), and the pace lookup runs only in non-release builds. Still unknown: the meaning of `r_seq`, `hint_click_seq` and `g1`–`g4` | `scripts/module/game/view/game_page.gd:1972-1974`; `scripts/module/bank/model/bank_sorter.gd:23-88`; SELECTION_STRATEGIES.md §1.3 |
| 2.9 | **Full Spine animation inventories** | Only clips named in code or animation tracks are listed. The `.skel` binaries were not parsed for unused clips or skins | Clip existence guarded at runtime: `scripts/module/gameplay/view/cell_view.gd:368` |
| 2.10 | **Atlas member rectangles and `GenericPopup.res` tracks** | 373 `atlas_packer.member` textures have their Rect2 only in binary `.godot/imported/*.res`. The popup animation's tracks and `Mark` time are not decoded | `scripts/module/ui/base/ui_frame_window.gd:74-128` |
| 2.11 | **Live visual variants** | Which region palette, colourblind colours, font test, pre-cat FX and BGM a player sees depends on server A/B values | `scripts/module/gameplay/view/board_view.gd:328-476` |
| 2.12 | **Session counters** | Whether `session_played_count` counts completed or started games was inferred from a Chinese debug string ("完局数" = completed games) | MONETIZATION_AND_RETENTION.md §6 |
| 2.13 | **Design intent of dead selection branches** (new) | Code verified; intent unknown: 11518 and the 11902/11903 climax can never fire at level ≥ 101; the daily-first-easy flag is consumed on special levels; 12307's bank rewind writes a key GameState never reads for tier N | SELECTION_STRATEGIES.md §5.5, §6.5 |
| 2.14 | **Progress-snapshot coverage on failed selection** (new) | Whether `GameState.get_level_selection_progress_snapshot` restores every cursor touched during a failed legacy selection (climax/SP_TT progress, 11510's `lkmod_progress`) | SELECTION_STRATEGIES.md §6.4 |
| 2.15 | **Rating scales** (new) | The numeric scale of `eloRating` vs `rating`, and why 11920/12210 initialise new players at −1 | SELECTION_STRATEGIES.md §6.3 |
| 2.16 | **Combo growth on restored boards** (new) | Whether `cell_state_changed` with source RESTORE/PREFILL fires after the combo signal is connected. If it does, the visual combo (and the daily "Combo" stat) counts prefilled cats while the score combo does not | SCORING_AND_REWARDS.md Unknowns 4 |
| 2.17 | **Hint overlay input blocking** (new) | Whether the overlay's full-screen ColorRect blocks board input while a hint is shown (Dismiss is hidden except after the chain detail, so Apply may be effectively mandatory) | HINT_SYSTEM.md Unknowns 4 |
| 2.18 | **Exact Godot 4.6 crypto parameters** (new) | Save encryption is `ConfigFile.save_encrypted_pass` with a compiled-in password (**Verified**). AES-256-CFB with key = hex(MD5(password)), a random IV and an MD5 integrity header is engine knowledge, not checked against this binary (**Inferred**) | SAVE_AND_PERSISTENCE.md §1, §3 |

Item 2.8 moved to §4 (4.13).

## 3. Untraced — readable, but not analysed in depth yet

| # | Area | Where to look |
|---|---|---|
| 3.5 | Golden-fish and colour-challenge selector internals (calls verified; rewards in SCORING_AND_REWARDS.md §5.4) | `GoldenFishSelector.select`, `ColorChallengeSelector.select` |
| 3.6 | Tutorial flow (has its own board input and its own free hint implementation) | `scripts/module/tutorial/view/tutorial_page.gd:155, 1537`; HINT_SYSTEM.md §0 |
| 3.8 | The full Home popup-queue contents and order (the mechanism is verified) | `scripts/module/home/view/home_page.gd:974-1012`, `assets/cfg/dialog_priority_strategy.json` |
| 3.9 | About 140 non-page `.tscn` scenes (widgets, FX) not individually catalogued | `assets/prefab/`, `assets/effect/` |
| 3.11 | Whether `QueendokuCore.cells_excluded_by_cat` drives any automatic X marking (the post-win auto-cross is separate and A/B-gated, SCORING_AND_REWARDS.md §5.1) | `scripts/module/gameplay/core/queendoku_core.gd` and its callers |
| 3.12 | Daily-challenge costume unlock trigger and replay rewards (landmark quantities are now resolved, 4.17) | `scripts/module/daily/`, `dc_replay_flow.gd` |
| 3.13 | Roles of SpineIdleGuard and PowerSaver (only their setup code was read). LevelRecManager transport is documented (CLIENT_SERVER_ANALYSIS.md §1.4) but its queue, prefetch and preview logic are not | Autoloads listed in `project.godot:27-58`; `scripts/module/level_rec/level_rec_manager.gd` |
| 3.14 | Robot score generation, which decides the rank needed for leaderboard rewards (new) | `robot_score_gen.gd`, `robot_stalking.gd`, `rank_win_config.gd:27-41` |
| 3.15 | `NLV6DifficultyStrategy` required-single pools beyond the cited caps and windows (new) | `scripts/module/gameplay/selector/strategy/nl_v6_difficulty_strategy.gd:81-119`; `scripts/module/gameplay/core/difficulty_v6_rules.gd` |
| 3.16 | `StreakData.resolve_merge` and `_migrate_color_challenge_quiet_rule_mut` (cloud merge and migration bodies) (new) | SAVE_AND_PERSISTENCE.md Unknowns 5 |
| 3.17 | Callers of `HintEngine.compute_is_hidden_single_l1`; `find_region_mark_hint` has none (new) | `scripts/module/gameplay/core/hint_engine.gd:180, 673` |
| 3.18 | Whether `purchase_manager` re-queries the store at cold start (only a log line was seen) (new) | `scripts/module/purchase/purchase_manager.gd:91` |

Items 3.1, 3.2, 3.3, 3.4, 3.7 and 3.10 moved to §4.

## 4. Resolved during cross-checking

| # | Open question (raised in) | Resolution | Evidence |
|---|---|---|---|
| 4.1 | Are puzzles generated at runtime or pre-built? (ARCHITECTURE §7.6) | **Pre-built banks.** `PuzzleGenerator` is debug-only; `LevelGenerator` builds colour maps only | GAMEPLAY_FLOW.md §1–2; LEVEL_SYSTEM.md §1 |
| 4.2 | How the main bank cursor orders puzzles (GAMEPLAY §11.5) | **Sequential** per (size, rank, tier). On exhaustion the index resets to 0 and moves to the next of 8 board transforms | `scripts/module/gameplay/selector/cursor/main_bank_cursor.gd:75-84` (checked directly) |
| 4.3 | What `.pace.json` / pace cursors do in release (GAMEPLAY §11.12) | The pace lookup and prewarm run only when the build is **not** `rel`; the shipped build declares `rel` (`project.godot:11`, `_custom_features="rel"`) | `scripts/module/game/view/game_page.gd:1972`; `scripts/module/ui/panel/launcher.gd:906-907` |
| 4.4 | Is the bank browser / cheat system live in release? (LEVEL §8, UI §11.7) | **No.** `CheatCommands._ready` returns immediately under `rel`, the cheat overlay is only loaded when not `rel`, and the bank page is opened only from cheats or a `ReturnBankBtn` that is visible only when `from_bank_browser` is set | `scripts/module/cheat/cheat_commands.gd:30-32`; `scripts/module/ui/panel/launcher.gd:135-136`; `scripts/module/game/view/game_page.gd:1274, 3672-3674` |
| 4.5 | Undo — present or not? (GAMEPLAY §11.1) | **Not triggerable in this build.** `ChangeSource.UNDO` is only compared or listed, never passed by a caller, and no `.tscn` contains an undo node or connection (grep of all scenes for "undo" returns nothing). Treat it as removed or dead code | `scripts/module/game/view/base_game_page.gd:7008, 7119, 7149`; `scripts/module/gameplay/view/board_view.gd:2096` |
| 4.6 | Does the game switch scenes? (ARCHITECTURE §7.8) | **No.** There is no `change_scene_to_*` call in any script. All pages are children of the launcher scene | `scripts/module/ui/ui_manager.gd:1665` (`current_scene.add_child(win)`) |
| 4.7 | Is the cat frame-sheet pipeline used? (UI §11.4) | **No runtime consumer.** `cat_atlas*.png` are referenced only by `cat_frames.tres`, which nothing references. Board cats are the Spine `ui_cat_icon` skeleton | `scripts/module/profile/core/costume_skin.gd:28`; grep checked directly |
| 4.8 | Design resolution 1080×2400? | Design width is 1080 with a **minimum of 1920 available height**. The 2400 in `project.godot` is the window override | `scripts/module/ui/ui_manager.gd:1353-1355, 1398-1402` |
| 4.9 | All ~75 selection strategies (old 3.1) | **Resolved.** 75 files = 72 A/B-mapped strategies + 3 abstract bases. Every strategy has a matrix row and notes covering size, rank, pool, ordering/transform, specials, server rec, dedup and edge cases | SELECTION_STRATEGIES.md §3–§5 |
| 4.10 | `HintEngine` technique semantics; meaning of r1–r5 (old 3.2) | **Resolved.** R1 naked/forced singles and marks, R2 pointing/claiming, R3/R4 set locking (k ≤ 3 / 4–6) and reverse locking, R3h same-colour intersection, R4/R5 forcing chains by depth. `compute_puzzle_difficulty` counts replay steps per tier, so r1–r5 are per-tier step counts. Whether the bank's baked fields came from this replay is **Inferred** (see 1.7) | HINT_SYSTEM.md §2.4; `scripts/module/gameplay/core/hint_engine.gd:13-1271` |
| 4.11 | Hint application (old 3.3) | **Resolved.** Two phases: Show (button press, stock consumed) and Apply (banner button, board mutated with `ChangeSource.HINT`). Hints are deductive; the stored solution is used only to correct wrong X marks, and by Locate and Mouse. Stock 0 → rewarded ad for +1 | HINT_SYSTEM.md §0–§6; `scripts/module/game/view/base_game_page.gd:10083` |
| 4.12 | Score, combo and coin model (old 3.4) | **Resolved.** Per-cat gain `min(576 + 96·(n−1), 1440)` plus an A/B step-tier bonus; no difficulty multiplier; there is **no soft currency** (`_coins = 40` is a dead stub on a hidden label). Leaderboard points, tier stars and ELO are separate. Settlement overrides in 12 strategies change only DDA/ELO/size, never score | SCORING_AND_REWARDS.md §0–§8; `scripts/module/abtest/config/score_encourage_config.gd:93-97`; `scripts/module/game/view/game_page.gd:265` |
| 4.13 | Reachability of `bankData12x12`, `LKStyle11x11`, GC11 pool (old 2.8) | **Resolved.** 12×12 appears only as 12004's digit milestone 1111. Size-11 normal pools (GC11, LKStyle11, lk_mod 11) are reached only when a super-hard selection relaxes to normal pools; super-hard itself uses the SuperHard banks at 11×11 | SELECTION_STRATEGIES.md §5.5; `decoded_levels/bankDataDigitsSP.json` |
| 4.14 | `SaveStore` encryption scheme and two-slot rotation (old 3.7) | **Resolved.** Encrypted Godot ConfigFile (`save_encrypted_pass`) with a compiled-in password, so it is obfuscation-grade protection. Two slots A/B plus `flag.txt`; writes go to `*.tmp`, are verified by reloading, then renamed; load order is flag slot → other slot → legacy `user://save.cfg`. Several other `user://*.cfg` files are plain text. Exact AES parameters remain engine knowledge (2.18) | SAVE_AND_PERSISTENCE.md §1–§4; `scripts/module/game_state/save_store.gd:36-127` |
| 4.15 | `ApiConfig.base_url()` resolution, `unikit_config.tres` and `lxauth_android_config.tres` (old 3.10) | **Resolved.** Prod hosts when the build has `rel` or `pre`, else dev. The UniKit production id comes from `unikit_config.tres`; `lxauth_android_config.tres` holds the Facebook login ids (values not reproduced) | CLIENT_SERVER_ANALYSIS.md §1.1, §3.3, §4; `scripts/core/net/api_config.gd:19-36` |
| 4.16 | What a level-selection failure does on screen | **Resolved.** Legacy strategies get no bank fallback; `_setup_entry_normal` returns false and the game returns to Home | SELECTION_STRATEGIES.md §2.7; `scripts/module/game/view/game_page.gd:1461-1466, 2137-2139` |
| 4.17 | Landmark-chest quantities per kind (part of old 3.12) | **Resolved.** With `landmark_reward` = 1, two distinct kinds from {hint, locate, mouse}, 2 each, doubled by an ad | SCORING_AND_REWARDS.md §5, example E12 |
| 4.18 | Is any network traffic outside the two HTTP stacks? | **No.** `HTTPRequest.new()` appears only in `http_client.gd` and `rec_http.gd`; every other integration is a native bridge | CLIENT_SERVER_ANALYSIS.md §0; `scripts/core/net/http_client.gd:76`; `scripts/module/level_rec/net/rec_http.gd:59` |

## 5. Verification notes

- **First-pass citation spot-checks.** The main session re-opened 5 key citations from each first-pass document (25 in total) against the recovered files, and all matched. Examples:
  - `board_view.gd:917-921` rejects a cat on a non-solution cell;
  - `base_game_page.gd:4324-4325` decrements lives;
  - `launcher.gd:197` awaits A/B init;
  - `purchase_define.gd:99-106` lists 6 no-ads subscriptions;
  - `main_bank_cursor.gd:75-84` handles cursor rollover.
- **Deep-pass spot-checks.** About 20 strategy claims were re-opened (listed in SELECTION_STRATEGIES.md §7), plus 18 claims across the other four deep documents, and all matched. Examples:
  - `base_game_page.gd:10083-10092` hint guards and the 0.5/0.8 s cooldown at `:10290-10302`;
  - `score_encourage_config.gd:93-97` per-cat gain, and the dead `_calc_combo_point_gain` at `base_game_page.gd:3791-3794`;
  - `game_state.gd:10-17` save paths, and `save_store.gd:64-97` encrypted load/save;
  - `http_client.gd:64` and `rec_http.gd:39` MD5 request signatures;
  - `hint_func` and `reward_unlock_level` defaults of 0.
- **Read-only check.** No file under `recovered/` was written in either pass. The bundled A/B config and decoded banks were read with read-only scripts.
- **Data checks** (LEVEL_SYSTEM.md):
  - 57,920 of 57,983 stored solutions satisfy the rules;
  - puzzle-ID recomputation matched 1,904/1,904 samples;
  - uniqueness held on a 1,904-puzzle sample;
  - the digit-SP bank has exactly one entry per 12004 milestone (deep pass).
- **What decompilation loses:** comments, original formatting and blank lines, and possibly some default-valued exported properties. Identifiers, types, enums, constants and control flow are intact.
