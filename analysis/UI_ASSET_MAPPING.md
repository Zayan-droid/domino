# Meowdoku — UI & Asset Mapping (Phase 3)

Source: `D:\research2\recovered\` (GDRE recovery of a Godot 4.6 Mobile build). All paths below are relative to `recovered/`. Line numbers come from the recovered files, which have no comments; blank lines are kept where comments used to be, so numbering matches the original layout.

Legend: **Verified** = I opened the file and confirmed it. **Assumption** = inferred and not directly proven.

How references were checked: I scanned every `.tscn` (209) for `[ext_resource]` dependencies and its root `script=`. I checked every PNG, OGG, Spine `.tres`, scene and font under `assets/` for references to its `res://` path or its `uid://` in any `.tscn`, `.tres`, `.gd`, `project.godot`, `.cfg` or `.json`. `.godot/` and `android/` were excluded. Spine page PNGs are referenced from `.atlas` text files, which this scan did not cover, so I handled those separately (see §10).

---

## 0. Architecture in one paragraph

- `launcher.tscn` is the main scene (`project.godot` `run/main_scene="uid://b7eqvkjrlbffh"`). It is a bare `Node` with `scripts/module/ui/panel/launcher.gd` attached (`launcher.tscn:3-6`). **Verified**
- Every screen is a `UIFrameWindow` (`scripts/module/ui/base/ui_frame_window.gd`, which extends `UIBaseWindow`). Screens are opened by name through the `UIManager` autoload: `show_ui(ui_name, params, background)` at `scripts/module/ui/ui_manager.gd:70` and `hide_ui` at `:190`.
- Names map to scene paths in the static table `UIRegistry.PAGES` (`scripts/module/ui/ui_registry.gd:9-71`). `build_registry()` adds debug, dev and editor pages depending on feature tags (`:89-97`). The name constants live in `scripts/module/ui/ui_name.gd:8-107`. **Verified**
- `ScreenManager` (`scripts/module/common/screen_manager.gd`) does **not** handle navigation. It is an idle and keep-screen-on manager: `IDLE_TIMEOUT_SEC = 270` (`:14`), `_apply_group()` (`:90`) reads the Android `screen_off_timeout` (`:177`). **Verified**, and this corrects the brief's "screen management" guess.
- Windows are stacked per layer. Z-index is assigned `layer + n*Z_STEP` (`ui_manager.gd:545-551`; `UILayerConfig` Z_STEP=50, Z_MAX=4000, layers 0/100/200/300/400/500 at `ui_layer_config.gd:4-12`). No `.tscn` or `.gd` sets `ui_layer` to anything other than the default, so all windows in this build sit on layer 0 and are ordered by show order. **Verified** by grep: no `ui_layer =` anywhere.
- Every window caches its instance and runs async warm pooling (`warm_pool_async`, `ui_manager.gd:1599`). The launcher pre-warms GAME, HOME and DAILY_GAME, plus the rank and award pages (`launcher.gd:338-351`, `:845-894`). **Verified**

---

## 1. Main menu / home and navigation

### 1.1 Boot flow (launcher.gd) — **Verified**

| Step | Where | What |
|---|---|---|
| Design canvas | `launcher.gd:86` → `UIManager.apply_design_canvas()` (`ui_manager.gd:1392`) | Sets the content scale before any UI appears |
| Font selection | `launcher.gd:102` `FontSwapManager.apply()` | A/B font family (see §7) |
| Splash | `launcher.gd:158` `UIManager.show_ui(UiName.SPLASH)` | `splash/ui/splash_page.tscn` (Halloween logo art) |
| Privacy | `launcher.gd:200-221` | Picks PRIVACY / PRIVACY_V2 / PRIVACY_V3 by A/B `privacy_pop`, then `await privacy_dialog.accepted` |
| Pre-warm | `launcher.gd:338-351` | SFX, GAME, HOME, DAILY_GAME, rank pages |
| Route | `_route_to_target_page()` `launcher.gd:417-455` | Shortcut handling. If the tutorial is done: optional `COMEBACK_WELCOME` (`:448-450`, `:461-468`), then `show_ui(HOME)` (`:451`). Otherwise `show_ui(TUTORIAL)` (`:453`). Then `hide_ui(SPLASH)` (`:455`) |

### 1.2 Home screen

- **Scene:** `scripts/module/home/ui/home_page.tscn`
- **Script:** `scripts/module/home/view/home_page.gd` (`class_name HomePage extends UIFrameWindow`)
- **Key assets** (all **Verified** in the ext_resource lines `home_page.tscn:3-27`):
  - Spine logo `assets/effect/spine/ui_logo/ui_logo.tres` (`:6`)
  - `btn_with_tag.tscn` (Start button), `back_and_setting_header.tscn`, `header_adapt_holder.tscn`, `red_dot.tscn`
  - `home_companion_panel.tscn` (Halloween companion cat), `rank_unlock_home_preview.tscn`, `dc_players_joined_row.tscn`
  - Textures `sprites/home/daily_paw*.png`, `daily_record.png`, `daily_base_top.png`, `lock.png`, `common/btn_shadow.png`
  - Shaders `soft_shadow_blur.gdshader` and `effect/shader/fx_uv_scroll.gdshader`, using `effect/texture/ui/et_main_interface_flow(_mask).png` (a scrolling light sweep)
- **Logo Spine:** `_LOGO_ENTRY_ANIM = "Appear"` (`home_page.gd:159`). It is snapped to its end frame at `:968-969`. Its AnimationPlayer track library contains `Appear` and `idle`.

**Navigation out of Home** (all **Verified**):

| Trigger | Code | Destination |
|---|---|---|
| Start / level button | `_on_start_btn_pressed` `home_page.gd:2336` → `enter_main_level` `:2344` → `_exit_to_page("game", …)` `:2346` | GAME (`game/ui/game_page.tscn`) |
| Daily button | `_on_daily_btn_pressed` `:2356` → `DailyEntryState.handle_click`, which goes either to `_exit_to_page("daily_game")` or to `DcReplayFlow.open_confirm` (DC_REPLAY_CONFIRM) | DAILY_GAME |
| Settings | `_on_settings_btn_pressed` `:2237` → `show_ui(UiName.SETTING)` `:2240` | SETTING popup |
| Avatar | `_on_avatar_btn_pressed` `:2243` → `show_ui(UiName.PROFILE)` `:2248` | PROFILE |
| Rank entry | `show_ui(UiName.RANK_ACTIVITY_PAGE)` `:1820` | Rank leaderboard |
| Back key at root | `show_ui(UiName.CONFIRM, {"on_confirm": quit})` `:2235` | Quit confirmation |

**Home → page transition** (`_exit_to_page`, `home_page.gd:2378-2393`) — **Verified**

1. Plays the Home AnimationPlayer clip `MainInterface` from marker `disappear` to the end (`:2388`).
2. At marker `Entry` it calls `UIManager.show_ui(_pending_page)` (`_on_entry_reached` `:2395-2399`), and lifts Home's z-index above the new page so the outro stays visible (`:2403-2404`).
3. When the clip finishes it hides HOME (`:2419`).
4. The intro is the same clip played from the start to `disappear` (`:576`).

### 1.3 Other navigation screens (from Setting, Rank, Win and so on)

All **Verified** call sites:

- Setting → SUBSCRIPTION (`setting_page.gd:337`), LANGUAGE (`:656`), LOGIN (`:689`).
- Rank page / offline page → RANK_ACTIVITY_HTP (`rank_activity_page.gd:799`, `rank_activity_offline_page.gd:190`).
- Game page → BANK (`game_page.gd:3674`, a debug-ish "ReturnBankBtn") and RANK_ACTIVITY_SOLO_PODIUM (`game_page.gd:4741`).
- Win page → RATE_US_V2 (`game_win_page.gd:836`), FEEDBACK (`:844`), AWARD with `BLUR_BACKDROP` (`:773`).
- Streak: `streak_page.gd:75-100` picks STREAK / STREAK_HOME / DAILY_STREAK_SUCCESS.
- Peekaboo: `peekaboo_flow.gd:307` → PEEKABOO_CONFIRM.

---

## 2. Gameplay screen and board components

### 2.1 Pages

- `GamePage` (`scripts/module/game/view/game_page.gd`, 6 546 lines) and `DailyGamePage` (`daily/view/daily_game_page.gd`) both `extends BaseGamePage` (`game/view/base_game_page.gd`, 10 639 lines), which `extends UIFrameWindow`. **Verified** (line 1-2 of each file).
- Scene `scripts/module/game/ui/game_page.tscn`. Shallow node tree, **Verified** from the `[node]` headers:

```
GamePage (Control, game_page.gd)
└ Root
  ├ Background, Overlay
  ├ VBoxContainer
  │ ├ HeaderAdaptHolder (group _collapse_when_top_safe)
  │ ├ Header: LevelLabel, LevelDisplay, CoinLabel, StrategyBtn, PrevBtn, NextBtn, ScoreDisplay, IQDisplay   ← top bar
  │ ├ CatHeartRow: Target, HeartBg (health_progress_bar.tscn), HeartBgMul (health_mul_bar.tscn), Tips, CatProgressBar
  │ ├ RuleBar, ComboFeedback/ComboLabel
  │ ├ BoardContainer: BoardOuterGlow (board_outer_glow.tscn), CatProgressBar (adjacent variant), BoardView (board.tscn), RankCollectorAnchor
  │ ├ FunctionArea/HighFreqIndicator
  │ ├ ToolsRow: BottomTools (bottom_tools.tscn), LocateSelectTip, ApplyBtn
  │ └ AdBanner (AdBg, AdLabel)
  ├ HintOverlay, NormalToast, HardToast, GoldenFishToast, GoldenFishTutorialCard, MouseTutorialOverlay, GlodenFishFly, ClockTimer
  ├ WinToast01..04, ReturnBankBtn
├ AnimationPlayer, AnimCorrectPrompt, AnimTips, AnimApplyBtn, AnimBoardGlow
```

- Daily uses the same structure plus `daily_start_toast.tscn` and the rule diagrams (`rule_diagram_color/line/touch.png`). It has no `health_mul_bar`, golden fish or mouse tutorial. **Verified** from the dependency scan.

### 2.2 Board, cell and region rendering

| Component | Scene | Script | Notes |
|---|---|---|---|
| Board | `assets/prefab/board.tscn` (single Control) | `gameplay/view/board_view.gd` (`class_name BoardView`, `@tool`) | Instantiates cells from `preload("res://assets/prefab/cell.tscn")` (`board_view.gd:5`). Geometry: `CELL_PX=100`, `CELL_GAP=4`, `BOARD_PADDING=15`, `BOARD_BG_CORNER_RADIUS=30` (`:9-15`), overridable per size by the A/B `game_grid_ui.solve_local_layout` (`:90-97`). **Verified** |
| Cell | `assets/prefab/cell.tscn` (62 nodes, 4 AnimationPlayers, 4 particle nodes) | `gameplay/view/cell_view.gd` (`CellView`) | X marks: `icon_mark_white*.png` / `_G5` variants (`cell_view.gd:11-16`). Elimination blasts: `effect_blast_low/medium/high.tscn` (`:152-154`). Mouse-tool Spine: `ui_mouse.tres` and `ui_mouseV2.tres` (`cell.tscn:4,35`; `mouse_skeleton_new_look` export `cell_view.gd:21`, swapped at `:1613`). **Verified** |
| Cell face | n/a (drawn) | `gameplay/view/cell_face.gd` (`CellFace`) | Custom `_draw()` with a corner-radius lookup table texture (`CORNER_TABLE_PATH`, `_get_corner_table` `:222-224`; the table is `cell_corner_table.png` inside atlas `assets/atlas/cell_face_lossless.png`, see §5) and a pattern overlay (`set_pattern`, `set_pattern_color` `:82-98`). **Verified** |
| Cat in cell | pooled `SpineSprite` | `board_view.gd:680-690` (pool), `cell_view.gd:458-511` (`_ensure_cat_spine`), `CostumeSkin.SKELETON_RES` | All cats are Spine `assets/effect/spine/ui_cat_icon/ui_cat_icon.tres` (`profile/core/costume_skin.gd:28`), batched under a `CatBatchLayer` node (`cell_view.gd:306`). **Verified** |
| Grid lines / intro | n/a | `gameplay/view/board_grid_overlay.gd` (`BoardGridOverlay`) | Draws thick region borders (`_rebuild_thick_edge_segments` `:132`) and the "grow" intro (`begin_grid_intro` `:76`). **Verified** |
| Region outline glow | n/a | `gameplay/view/region_highlight_overlay.gd` + `gameplay/core/region_outline_geometry.gd` | Traces region boundary loops (`trace_lattice_loops` `region_outline_geometry.gd:102`), fillets corners (`:34`), and draws `et_line_005.png` with `region_alert_glow_tint.gdshader` (`region_highlight_overlay.gd:21-22`). **Verified** |
| Board outer glow | `assets/prefab/board_outer_glow.tscn` | `gameplay/view/board_outer_glow.gd` | `effect/shader/board_outer_glow.gdshader` + `board_outer_glow_tab.gdshader` (`:17`). Colour follows the dominant region (`base_game_page.gd:7902`). **Verified** |
| Locate emphasis | `gameplay/ui/locate_region_emphasis.tscn` | `gameplay/view/locate_region_emphasis.gd` | Preloaded `board_view.gd:7` |
| Pattern sweep | n/a | `game/view/board_pattern_sweep_overlay.gd` | `board_pattern_dim/highlight.gdshader` (`:5-6`) |
| Conflict line | `rank_activity/ui/conflict_line.tscn` (misplaced folder) | `game/view/line_cross_connector.gd` | `et_line_002.png`, `et_glow_008.png` |

### 2.3 Top bar, lives, boosters

- **Lives = fish.** `health_progress_bar.tscn` (root `HeartBg`, `game/view/health_progress_bar.gd`) and `health_mul_bar.tscn` each instance `fish_slot.tscn`. Its root `LifeSlot` uses `game/view/life_slot.gd`: `fish_full.png` / `fish_dim.png`, and a golden variant `fish_full_golden.png` (`life_slot.gd:52`, `set_golden` `:74-90`). The shared API (`refresh`, `animate_lost`, `revive_all`) is in `health_bar_base.gd:33-102`. **Verified**
- **Cat progress** (cats placed versus needed): `cat_progress_bar.tscn`, `cat_progress_adjacent_board_bar.tscn` → `game/view/cat_progress_bar.gd`, with slots `cat_progress_slot.tscn` (`cat_progress_*.png`; the silhouette uses `silhouette_fill.gdshader` via costume cells). **Verified**
- **Boosters / props:** `bottom_tools.tscn` (`game/view/bottom_tools.gd`) holds 4 `tool_button.tscn` instances: `RevealBtn` (locate), `HintBtn`, `MouseBtn`, `DraftBtn` (`bottom_tools.gd:63-70`). The kinds are `ToolKind.LOCATE/HINT/MOUSE/DRAFT` (`gameplay/model/tool_kind.gd`). `tool_button.tscn` (`game/view/tool_button.gd`) uses `btn_tool_bg.png`, `prop_locked.png`, glow masks, and `game_ad_badge.tscn` (ad / "+" / no-wifi badge). Icons: `icon_hint_lamp.png`, `icon_mouse(_new).png`, `tool_cat_item.png`, `icon_draft_pencil.png`. **Verified**
- **Header:** `assets/prefab/back_and_setting_header.tscn` (`ui/widget/back_and_setting_header.gd`) uses `common/icon_back.png` and `icon_settings.png` via `round_icon_btn.tscn`. **Verified**
- **In-game feedback:** `full_mark_text.tscn`, `good_eye_text.tscn` and `near_death_text.tscn` (text images `txt_*.png` plus `_jp` variants); `level_encourage.tscn` (111 nodes, 101 particle nodes, `sprites/encourage/*`); `level_flow_score.tscn` (bitmap digits `game/score_font/ui_mao_sz_pic_*.png`); `cat_toast_text.tscn`; toasts `game_normal_toast` / `game_hard_toast` (`sprites/pop/*`); `game_win_toast_01..04` (02-04 inherit 01 and only swap `union_86.png`). **Verified**

---

## 3. Buttons, dialogs, popups, overlays

### 3.1 Reusable widgets (`assets/prefab/`) — **Verified**

| Prefab | Script | Assets |
|---|---|---|
| `btn_with_tag.tscn` (Button, own AnimationPlayer) | `ui/widget/btn_with_tag.gd` | `common/btn_shadow.png`, `home/difficulty_banner.png`, `effect/texture/mask/et_mask_005.png`. This is the standard primary button, used in about 40 scenes |
| `round_icon_btn.tscn` | `ui/widget/round_icon_btn.gd` | `common/round_btn_base.png` |
| `tool_button.tscn` | `game/view/tool_button.gd` | see §2.3 |
| `red_dot.tscn` (Node2D) | `ui/red_dot/red_dot.gd` (fed by autoload `RedDotCenter`) | `common/red_dot.png` |
| `confirm_dialog.tscn` (UiName.CONFIRM) | `scripts/module/common/confirm_dialog.gd` | `common/btn_close.png`, `GenericPopup.res`, `play_open_sound = true` |
| `toast.tscn` (CanvasLayer) | `ui/common/toast.gd` (loaded at `toast.gd:18`) | — |
| `common_loading_page.tscn` (UiName.COMMON_LOADING = "subscription_loading") | `ui/common/common_loading_page.gd` | — |
| `static_blur_backdrop.tscn` | `ui/widget/static_blur_backdrop.gd` | `static_blur_backdrop.gdshader`. A single-owner blur behind popups (`ui_manager.gd:34`, `:109-160`, `_ensure_backdrop` `:1201`) |
| `virtual_list.tscn` | `ui/widget/virtual_list.gd` | Recycled list for the rank pages |

**Button behaviour** — **Verified**

- Every `BaseButton` in a window automatically gets a click sound on `button_down` (`SoundManager.Kind.BTN_CLICK`, `res://assets/audio/sfx/btn_click_2.ogg`; `ui_base_window.gd:283-291`, `sound_manager.gd:169`).
- Every `BaseButton` also gets a press guard (`:302-316`).
- The press/release scale tween is in `UIHelper.play_press_scale` / `play_release_scale`: cubic ease-out shrink, then overshoot and recover (`ui/ui_helper.gd:11-28`).
- A node named `CloseBtn` is wired to `hide_ui` automatically (`ui_frame_window.gd:133-150`).

### 3.2 Popup and dialog windows

All of these are `UIFrameWindow` scenes registered in `ui_registry.gd:9-71`. **Verified**

- **Generic popup skeleton** (`popup_bg.png` or `dialog_frame_9patch.png` + `btn_close.png` + `btn_with_tag` + `GenericPopup.res`):
  - account: `login_page`, `account_result_page`, `no_connection_page`, `sign_out_confirm_page`, `delete_account_confirm_page`, `delete_success_page`, `account_deleted_page`, `progress_select_page`
  - feedback, language, setting, profile, `rank_activity_open_popup`, `ad_reward_restored`, `reward_claim_popup`, `ab_switch_popup`, `peekaboo_confirm`, `dc_replay_confirm`, `dc_costume_unlock`, `dc_costume_tutorial`, `home_companion_guide`, `home_companion_reward`, `streak_backfill` (script `streak_revive_page.gd`), `purchase_success`, `pre_att_guide_v2`, `privacy_dialog`, `privacy_dialog_v2`, `privacy_dialog_v3`
- **Rate-us:** `rate_us_page_v2.tscn` is the only user of `assets/animation/GenericPopupV2.res`.
- **Result screens:** `result/ui/game_win_page.tscn` (`show_mask = true`, `mask_opacity = 0.85` at `:5774`), `game_fail_page.tscn`, `daily/ui/daily_win_page.tscn`, `daily_fail_page.tscn`, `landmark_badge_page.tscn`, `award/ui/award_page.tscn`.
- **Overlays (CanvasLayer children of the game page, not registry windows):** `hint_overlay.tscn`, `mouse_tutorial_overlay.tscn` (`circle_hole_dim.gdshader`), `golden_fish_tutorial_card.tscn`, `golden_fish_toast.tscn`, `color_challenge_toast.tscn`, `daily_start_toast.tscn`, `pre_cat_fx_overlay.tscn`, `cheat_overlay.tscn` (non-rel builds only, `launcher.gd:135-139`).

**Background effect:** `UIFrameWindow.BackgroundEffect {NONE, MASK, BLUR_BACKDROP}` (`ui_frame_window.gd:15`), with exports `show_mask` and `mask_opacity = 0.8` by default (`:22-23`). The shared black mask is a ref-counted `ColorRect` with crossfade between popups (`ui_manager.gd:967-1199`). **Verified**

### 3.3 Popup queue (dialog_priority_strategy.json) — **Verified**

- **Config:** `assets/cfg/dialog_priority_strategy.json`. Six entries, all `OpenScene: "home"`:

  | Priority | Key |
  |---|---|
  | 10013 | `vip_daily_gift` |
  | 10012 | `rank_reward_and_tryopen_popup` |
  | 10011 | `rank_frame_unlock_popup` |
  | 10010 | `ab_switch_popup` |
  | 10009 | `ad_reward_restored` |
  | 10008 | `rank_open_popup` |

- **Consumer:** `HomePage._build_popup_queue()`, `home_page.gd:972-1012`. For each config entry whose `OpenScene == "home"`, it builds the method names `_show_<Key>` and an optional guard `_should_show_<Key>` by reflection (`:986-996`), and enqueues a `UIPopupEntry` (`:997-1001`). It then appends code-driven entries: companion rewards, companion end, login result, progress select, account deleted (`:1002-1012`). The last three use `insert_next` to jump the queue (`:1226`, `:1259`, `:1300`).
- **Queue:** `scripts/module/ui/queue/ui_popup_queue.gd`.
  - `enqueue` inserts in descending priority order (`:9-15`).
  - `_run` pops the front entry and `await`s the callable, so popups show strictly one at a time (`:52-60`).
  - It emits `drained` when empty. Home connects that signal at `home_page.gd:545` (`_on_popup_queue_drained` `:702`).
- **Handlers on HomePage:** `_show_vip_daily_gift` `:1971`, `_show_rank_reward_and_tryopen_popup` `:1791`, `_show_rank_frame_unlock_popup` `:2086`, `_show_ab_switch_popup` `:1450`, `_show_ad_reward_restored` `:1700`, `_show_rank_open_popup` `:1992`. Each has a matching `_should_show_*` guard.
- **`CanExceedLimit` is never read.** No `.gd` file contains the string. **Verified**, so it is a dead config field, probably left over from a server-side schema (**Assumption**).
- A second config, `assets/cfg/ab_switch_popup_strategy.json`, is read by `abtest/config/ab_config_base.gd:50` and `home_page.gd:1331`.

---

## 4. Animations and transitions

- **Window open/close** (`ui_frame_window.gd:74-131`) — **Verified**
  - Default open: if no `open_anim_name` is set, the window plays the `GenericPopup` clip from its start up to the marker `Mark` (`:74-85`).
  - Close: plays `close_anim_name` if set (`:92-103`).
  - `get_hide_anim_duration` assumes the "close half" of `GenericPopup` is the part after `Mark` (`:115-128`); the mask fade uses that duration (`ui_manager.gd:203-208`).
  - The shared clips are `assets/animation/GenericPopup.res` (used by about 30 popups, binary) and `GenericPopupV2.res` (rate-us only).
  - The open sound is `SoundManager.Kind.DLG_OPEN` → `dlg_open_1.ogg` when `play_open_sound` is set (`ui_frame_window.gd:143-146`, `sound_manager.gd:170`).
- **Page transitions:** there is no global page-transition system. Home → Game/Daily uses Home's own `MainInterface` clip with markers (§1.2). Other pages appear through their own AnimationPlayer or `GenericPopup`. **Verified** for Home. **Assumption** that no other system exists; I found none in `ui_manager.gd`.
- **AnimationPlayer helper:** `ui/anim_util.gd` (`play` `:25`, `commit_nested` `:53`).
- **Tween usage:** 154 `create_tween()` calls across 52 `.gd` files. The most common transitions are `TRANS_QUAD` (25), `TRANS_SINE` (16), `TRANS_CUBIC` (13) and `TRANS_BACK` (3). There are 139 `AnimationPlayer.play("…")` calls. **Verified** (grep counts).
- **Spine driven by AnimationPlayer:** 20 scenes use spine-godot `SpineAnimationTrack` nodes. In each, a child AnimationPlayer named `<Sprite> Track 0` holds clips named after the Spine animations, and the parent AnimationPlayer keys them. For example, `home_page.tscn:363` and `:694-698`. **Verified**
- **Pre-cat FX** (`game/ui/fx/`): `PreCatFxDirector` (`game/view/pre_cat_fx_director.gd:27-46`) picks one of four variants by A/B `PreCatFxConfig`:
  - `pre_cat_fx1_cat_wave.tscn` (`fx1_cat_wave.gd`)
  - `pre_cat_fx2_spotlight.tscn` (`fx2_spotlight.gd`, `pre_cat_spotlight_dim/light.gdshader` at `fx2_spotlight.gd:80-81`)
  - `pre_cat_fx3_cat_appear.tscn`
  - `pre_cat_fx4_row_sweep.tscn`

  Each is instanced into `pre_cat_fx_overlay.tscn` (a CanvasLayer). After the FX it reveals the cat with the `CatIconAppear` clip (`:258`). **Verified**
- **Particle / FX prefabs** (`assets/prefab/`, scenes with no script and particle nodes only): `effect_blast_*` (cell elimination, `cell_view.gd:152-154`), `effect_collect_glow`, `effect_double_erupt`, `effect_double_fish`, `effect_rank_double` (`maskglowadd.gdshader`), `effect_score_burst`, `effect_score_trail`, `score_effect` (36 particle nodes), `fish_fly`, `GoldenFish_Fly`, `collect_fish_burst`. Textures come from `assets/effect/texture/{glow,line,mask,obj,rainbow,ring,shine,spotlight,star,trail,ui}/et_*.png`. **Verified**
- **Rank league idle FX:** `rank_activity/ui/other/rank_league_idle_up_{silver,gold,platinum,diamond,epic,master,glory,legend}.tscn` and `…down_legend`. The higher tiers use the materials `assets/effect/material/gem_shine_baked_{diamond,master,glory,legend}.tres` (shaders `gem_shine_baked_flow` / `_wave`). **Verified**
- **Comeback video:** `comeback_welcome_page.tscn` uses `@export_file("*.webm")` `appear_video_path` / `loop_video_path` (`comeback_welcome_page.gd:7-8`). The files are `assets/effect/video/comeback/{appear,loop}.webm`, with the alpha shader `yuva_to_rgba.gdshader` and the `addons/godot_vpx` decoder. **Verified** for the paths. **Assumption** that the export values point at those two files (they are set in the `.tscn`).

---

## 5. Sprite sheets and region files

### 5.1 Packed UI atlases (custom importer `atlas_packer.member`) — **Verified**

- 373 `.import` files declare `importer="atlas_packer.member"` and have an empty `[params]`. None of their source PNGs exist in `recovered/`: 0 present, 373 missing.
- Each one remaps to `res://.godot/imported/<name>.png-<hash>.res`, which is a binary **`AtlasTexture`**. The atlas page path is embedded in that `.res`.
- The importer plugin itself (`addons/atlas_packer_tool`, `meowdoku_atlas_sync`) is listed in `project.godot [editor_plugins]` but is **absent** from `recovered/addons/`.
- Scenes still reference these members by their original paths (for example `res://assets/sprites/game/btn_orange_capsule.png`), and Godot resolves them through the remap.

Member counts per atlas page (from parsing every AtlasTexture `.res` in `.godot/imported`):

| Atlas page (`assets/atlas/`) | Members | Example member |
|---|---|---|
| `main_game_vram.png` | 61 | `btn_orange_capsule.png` |
| `game_ext_vram.png` | 60 | `bg.png` |
| `rank_activity_vram.png` | 50 | `award_podium_bronze.png` |
| `profile_lossless.png` | 30 | `frame_0001.png` |
| `home_companion_vram.png` | 29 | `banner_halloween_intro.png` |
| `encourage_vram.png` | 24 | `ui_mao_glc_pic_08.png` |
| `daily_streak_vram.png` | 22 | `enc_dawn_cat.png` |
| `misc_ui_vram.png` | 21 | `arrow_close.png` |
| `rank_row_lossless.png` | 16 | `fish_count_bg.png` |
| `purchase_vram.png` | 14 | `ad.png` |
| `jp_text_vram.png` | 14 | `txt_clear_jp.png` |
| `cell_face_lossless.png` | 13 | `cell_corner_table.png` |
| `profile_vram.png` | 9 | `close_icon.png` |
| `pop_vram.png` | 5 | `bg_hard_toast11.png` |
| `effect_ui_vram.png` | 3 | `et_broken_fish_2.png` |
| `single_bg_9grid.png` | 1 | `bg_9grid.png` |
| `single_rectangle_312.png` | 1 | `rectangle_312.png` |

Total: 373. To rebuild a member → page → Rect2 table, parse the RSRC `.res` files (the region Rect2 is serialized inside). I did not decode the rects.

### 5.2 Cat frame sheets (`assets/sprites/game/cat/`)

- `cat_atlas.png` (4076×3954) and `cat_atlas_1.png` (4087×3707), with `cat_atlas_regions.json` / `cat_atlas_1_regions.json`. Each JSON has the keys `scale: 0.7`, `width`, `height`, `fps` (30 / 24), `logical: [460,350]` and `anims{name:{loop, frames:[[x,y,w,h]…]}}`.
  - Sheet 0 anims: `appear` (41 frames), `cry` (79, loop), `frustrated` (96).
  - Sheet 1 anims: `angry` (41, loop), `angry2` (41, loop), `frustrated2` (80), `idle` (81).
  - **Verified** (parsed).
- `cat_frames.tres` is a `SpriteFrames` resource (uid `b5yfu0y37l48c`, 462 load steps) built from both pages, with the animations `angry`, `angry2`, `appear`, `cry`, `frustrated`, `frustrated2`, `idle` (`cat_frames.tres:2428-3712`). **Verified**
- **No runtime JSON loader exists.** No `.gd`, `.tscn` or `.tres` mentions `regions.json`, `cat_atlas` or `"logical"`. The only consumer of the two PNGs is `cat_frames.tres`. **Verified**
- **Nothing references `cat_frames.tres`** (path or uid) outside `.godot` caches. **Verified**
- Board cats are drawn with Spine `ui_cat_icon` instead (§2.2). The clip map in `cell_view.gd:349-357` maps `CatIconAppear→Appear`, `CatIconIdle→idle`, `CatIconCry→cry`, `CatIconFrustrated→frustrated`, `CatIconAngry→anger1`, `CatIconAngry2→anger2`, `CatIconGreet→greet`.
- **Assumption:** the JSONs were the input for an editor tool (likely the missing `meowdoku_atlas_sync` plugin) that generated `cat_frames.tres`, and the frame-sheet cat is a legacy path replaced by Spine.

---

## 6. Spine usage

Runtime: the spine-godot module. All 31 skeletons in `assets/effect/spine/` plus `assets/effect/texture/ui_guide/ui_guide_hand.skel` are binary **Spine 4.2.43** (version string in the header, **Verified**). Each `<name>.tres` is a `SpineSkeletonDataResource` that points to its `.atlas` and `.skel`.

| Skeleton (.tres) | .skel / .atlas | Used by (scene / script) | Animations triggered (code or track library) |
|---|---|---|---|
| `ui_cat_icon/ui_cat_icon.tres` | `maomi_fuor.skel` (1.2 MB) | Board cats (`board_view.gd:686`, `cell_view.gd:498`), `CostumeSkin.SKELETON_RES` (`profile/core/costume_skin.gd:28`; skins via `set_skin` `:43`), `daily_challenge_entry_left_cell.tscn`, `dc_costume_tutorial_page.tscn`, `dc_costume_unlock_page.gd:229`, `daily_fail_page.gd:349`, `base_game_page.gd:9463` | `Appear`, `idle`, `cry`, `frustrated`, `anger1`, `anger2`, `greet`, `Appear_neardeath` (`cell_view.gd:146`, `:349-357`, `:839`, `:2182`) |
| `ui_mouse/ui_mouse.tres`, `ui_mouseV2/ui_mouseV2.tres` | `mousehead(V2).skel` | `cell.tscn` "Mouse" node (mouse booster) | track clips `idle1`, `idle2`, `idle3` (+`_looped`) |
| `ui_logo/ui_logo.tres` | `logo.skel` | `home_page.tscn` LogoSpine | `Appear` (`home_page.gd:159`, `:968`), `idle` |
| `home_companion_cat/home_companion_cat.tres` | `home_companion_cat.skel` (also a standalone `home_companion_cat.tscn`) | `home/view/home_companion_cat.gd` | exported clip names `appear`, `idle`, `idle_hungry`, `touch`, `feed` (`home_companion_cat.gd:30-34`; played at `:482`) |
| `ui_win_settlement/ui_win_settlement.tres` | `game_win_result.skel` | `game_win_page.tscn:14`, `daily_win_page.tscn` | `appear`, `idle`, `in` (`game_win_page.gd:532-552`; `daily_win_page.gd:341`) |
| `pass_anim_cat1/2/3/*.tres` | `pass_anim_cat{1,2,3}.skel` | `game_win_page.tscn:15-17` | `appear` (default seed `game_win_page.gd:552`) |
| `ui_win_glodenfish/game_win_glodenfish.tres` | `game_win_glodenfish.skel` | `game_win_page.tscn:18` | `in` (`_CAT_SEED_ANIM["VictoryCatGlodenFish"]` `game_win_page.gd:534`) |
| `ui_fail_settlement/…`, `ui_fail_settlement1/…`, `ui_fail_settlement_glodenfish/new_spine_skeleton_data_resource.tres` | `failure*.skel` | `game_fail_page.tscn`, `daily_fail_page.tscn` | `in` (`game_fail_page.gd:572`), `idle` (`_COSTUME_IDLE_ANIM` `:109`, `:633`) |
| `ui_box01/ui_box01_{up,down}.tres` | `Box_Up/Box_Down.skel`, `Box_01.atlas` | `streak_gift_cell.tscn` | `Appear`, `Click`, `Loop` |
| `ui_box02/ui_box02_{up,down}.tres` | `RankBoxUp/RankBox2Down.skel`, `RankBox.atlas` | `treasure_box.tscn`, `rank_gift_cell.tscn`, `rank_activity_(mini_)entry_cell.tscn`, `rank_activity_entry_left_cell.tscn` | `Appear`, `Click`, `Idle` (`_CHEST_IDLE_ANIM` `rank_activity_entry_cell.gd:25`, `:136`), `Loop`, `Open` |
| `ui_like_hand/*/LikeHand_1..7.tres` | `LikeHand_n.skel` (folder typo `LinkeHand_1..3`) | `game/ui/compont/game_like_hand.tscn` (7 SpineSprites) | `Appear`, `Loop` |
| `peekaboo_cat/{cat_bag,cat_pot,cat_leaf,cat_plant,cat_basket}.tres` | matching `.skel` | `peekaboo/ui/peekaboo_cat.tscn` | `Appear`/`appear`, `Idle`/`idle` |
| `AutoXFillModeBanner/new_spine_skeleton_data_resource.tres` | `AutoXFillModeBanner.skel` | `game/ui/compont/auto_x_fill_mode_banner.tscn` | `Appear` |
| `texture/ui_guide/ui_guide_hand.tres` | `ui_guide_hand.skel` | `tutorial/ui/tutorial_page.tscn` | `click` (loop, `tutorial_page.gd:1116`) |

The "Animations" column comes from string constants in `.gd`, or from clip names in `SpineAnimationTrack` libraries in `.tscn`. All entries are **Verified**. I did not decode the binary `.skel` files to list every animation they contain.

- **`SpineIdleGuard`** autoload (`scripts/module/common/spine_idle_guard.gd`) tracks every `SpineSprite` added to the tree (`_SPINE_CLASS = "SpineSprite"` `:49`, `_on_node_added` `:77`). It switches the update/process mode on visibility changes and on "settled" state (`set_settled` `:144`), apparently to save CPU. **Verified** for the API; the purpose is an **Assumption**.
- **`spine_pma.gdshader`** (`assets/effect/shader/`) is **not referenced** anywhere. **Verified**

---

## 7. Fonts, colours, layout conventions

### 7.1 Fonts — **Verified**

- `project.godot` sets `gui/theme/custom_font="uid://bvxeo4fq0ps17"`. That uid belongs to `assets/fonts/Roboto.ttf` (its `.import` file).
- Weight presets are the `FontVariation` `.tres` files in `assets/fonts/`. Scene usage counts: `Roboto-medium` 72, `Roboto-bold` 65, `Roboto-semibold` 40, `Roboto-bold-title` 38, `Roboto-600` 3, `Roboto-bold-title-spaced` 2.
- `scripts/common/font_swap_manager.gd`:
  - `apply()` (`:112`) chooses EN, ZH and JP fonts per A/B group: `font_test_en/zh/jp` through `FontExperimentSelector.groups_for_language_family`.
  - It sets `ThemeDB.fallback_font` and builds the fallback chain (`:134-140`).
  - EN candidates: `Roboto.ttf`, `candidates/Baloo2.ttf`, `AliMama.ttf`, `GeomEN.ttf` (`:27-30`).
  - Fallbacks: `NotoSourceHan-subset.ttf` (`:33`) and `Roboto-latin-cyrillic-fallback.ttf` (`:44`).
  - ZH and JP fonts are loaded dynamically from `candidates/zh/` (HanSanQuanYuan-Regular/Bold, YuanQuanYuan-2TW-Medium/Bold) and `candidates/jp/` (`_resolve_zh_font` `:228-243`; JP `:249-265`). Because the paths are built at runtime, my static scan flagged these font files as unreferenced, but they **are** used.
  - Variation mapping by weight: `_VARIATION_ENTRIES` `:79-86`.
- The only embedded `Theme` resource is in `language/ui/language_page.tscn`. All other styling uses per-node `theme_override_*`.

### 7.2 Text colours (convention) — **Verified** (frequency of `theme_override_colors/font_color` across all scenes)

| Colour | Count | Notes |
|---|---|---|
| White `Color(1,1,1,1)` | 90 | |
| Brown-red `Color(0.577, 0.352, 0.352)` | 69 + 39 | The main body-text colour, roughly #935A5A |
| Mauve-brown `Color(0.427, 0.325, 0.345)` | 16 + 9 | Roughly #6D5358 |
| Orange `Color(0.945, 0.576, 0.125)` | 11 | Roughly #F19320 |

The boot splash background is `Color(0.969, 0.949, 0.933)`, a warm off-white (`project.godot [application] boot_splash/bg_color`).

### 7.3 Region colour palette — **Verified**

- **Control palette (A/B value 0):** the `region_colors` export on `cell.tscn` (`assets/prefab/cell.tscn:7918`; export declared at `cell_view.gd:5`). It holds 12 colours, for example (0.902, 0.659, 0.757) and (0.757, 0.396, 0.541). `BoardView.resolve_region_palette()` instantiates a throwaway cell to read it (`board_view.gd:328-337`).
- **Non-control groups:** a hard-coded 12-colour palette `#CDA400 #D36F8F #8979DA #F89BE5 #FA9D5C #FBD983 #5076A5 #A5C6E7 #38A9C0 #2A8C53 #8BD57D #A86D4A` (`board_view.gd:339-343`).
- **Overrides** by A/B `region_color` (`abtest/config/region_color_config.gd:29-43`, values 0-14), applied in `BoardView._apply_setup` (`board_view.gd:396-476`):
  - V5 (`:400-413`), V6 (`:414-427`), V8 (`:428-443`)
  - ALL_WARM / ALL_COOL, built from `WARM_POOL_RGB` / `COOL_POOL_RGB` (`:21-26`, `:444-455`)
  - V13 / V14 (`PALETTE_V13_RGB` / `PALETTE_V14_RGB` `:30-39`, `:456-465`)
  - Debug `set_palette_override` (`:364`, `:474-476`)
- **Colour assignment:** the region → colour index map is recomputed by `LevelGenerator.compute_color_map_for_rgb/lab(_with_pattern)`, which spreads perceptually distinct colours across adjacent regions.

### 7.4 Colour-blind ("pattern") mode — **Verified**

- **State:** `GameState.is_pattern_mode_on()` / `set_pattern_mode_on()` (`game_state/game_state.gd:1439-1444`).
- **Toggles:**
  - the Setting page `PatternModeSwitch` (`setting_page.gd:76-81`, `:579`; scene `setting/ui/_raw/pattern_mode_switch.tscn`)
  - the in-game color-challenge button (`game_page.gd:5198`, `:5304`; `color_challenge/ui/pattern_toggle_btn.tscn` with `sprites/setting/colorblind_switch/colorblind_{on,off}.png`)
- **Applying it:** `BaseGamePage._apply_pattern_mode()` (`base_game_page.gd:3144-3148`) → `BoardView.set_pattern_mode` (`board_view.gd:634`) → `CellView.set_pattern_mode` (`cell_view.gd:1356`) → `CellFace.set_pattern`.
- **Icons:** 12 region icons `assets/sprites/game/pattern_icon/pattern_{claw,bell,fishbone,whisker,sparkle,ear,heart,yarn,sprout,paw,triangle,dot}.png` (`board_view.gd:127-140`).
- **Icon colour:** derived from each region colour by `ColorblindPatternVariants.color_for(bg, variant)` (`gameplay/core/colorblind_pattern_variants.gd:21-50`). Variants: `CONTROL`, `DARK_1-3`, `LIGHT_1-2` (HSV darken or CIE-lightness lift). The variant is chosen by A/B `blind_mod_color` (`abtest/config/blind_mod_color_config.gd:51-52`) inside `BoardView._resolve_pattern_colors_by_slot` (`board_view.gd:150-166`).

### 7.5 Design size and safe area — **Verified**

- `project.godot [display]`: viewport 1080×2400, `stretch/mode="canvas_items"`, `aspect="expand"`, portrait (`handheld/orientation=1`).
- At runtime, `UIManager.apply_design_canvas()` (`ui_manager.gd:1392-1407`) overrides this:
  - `content_scale_size = (DESIGN_W=1080, design_h)`
  - `design_h = max(1920, ceil(1920 * window_h / (window_h - safe_top - safe_bottom)))` (`:1353-1355`, `:1396-1405`)
  - So the guaranteed design area is **1080×1920 inside the safe area**, and 2400 is just the editor default.
- On mobile it polls until the safe area is reported, every 0.05 s for up to 3 s (`:1357-1358`, `:1412-1432`).
- **Per-control safe-area offsets:** `_apply_safe_area` (`:1504-1550`) applies only to pages in `_SAFE_AREA_PAGES` (`:1261-1266`): home, game, daily_game, win, fail, setting, bank, rank pages, subscription, rank_activity_offline. It works through node groups:
  - `_safe_top`: offset down by the top inset. Used in 12 scenes, for example `game_page`, `home_page`, `rank_activity_page`.
  - `_safe_bottom`: offset up by the bottom inset. Used in 11 scenes.
  - `_collapse_when_top_safe`: hidden when there is a notch. Only `game/ui/compont/header_adapt_holder.tscn:5`.
- `ui/extensions/screen_edge_align.gd` and `follow_home_settingbtn_y.gd` handle small layout alignments on Home.

---

## 8. Audio mapping (summary) — **Verified**

- **SFX:** `SoundManager` (`scripts/module/sound/sound_manager.gd`) has `enum Kind` (`:12`) and the table `_SOUND_PATHS` (`:139-219`) mapping each Kind to `res://assets/audio/sfx/*.ogg`. Examples: BTN_CLICK→`btn_click_2.ogg`, DLG_OPEN→`dlg_open_1.ogg`, MARK_X→`mark_x_2.ogg`, MARK_CAT→`mark_cat.ogg`, LEVEL_WIN / LEVEL_FAIL, combo voice lines `combo_03..12_{jp,en_ai_cat}.ogg`.
- **BGM:** chosen by A/B `bgm_test` (`abtest/config/bgm_test_config.gd:58-71`): `bgm_rain`, `bgm_piano_rain`, `bgm_piano_fireplace`, `bgm_meowdoku_melody`, `bgm_meowdoku_melody_rain`.
- **No `.tscn` references audio directly.** All 73 OGGs are referenced by path from `.gd` files, and my scan found 0 unreferenced.

---

## 9. Master mapping table: scene → root script → key assets

Column notes: Sp = Spine, Sh = shader. "+GP" means the scene also uses `assets/animation/GenericPopup.res`, `common/btn_close.png` and `btn_with_tag.tscn`. Paths are shortened; `scripts/module/` is implied for `.gd` files. Every row comes from the ext_resource scan. **Verified**

### Core screens

| UiName | Scene | Root script | Key assets |
|---|---|---|---|
| (main) | `launcher.tscn` | `ui/panel/launcher.gd` | — |
| splash | `splash/ui/splash_page.tscn` | `splash/view/splash_page.gd` | `common/logo.png`, `splash/halloween/{halloween_pumpkin,halloween_bottom_scene,halloween_bat}.png`, `cat_face.png` |
| privacy / _v2 / _v3 | `splash/ui/privacy_dialog{,_v2,_v3}.tscn` | `splash/view/privacy_dialog{,_v2,_v3}.gd` | +GP; `privacy/privacy_dialog_v2/*`, `privacy_dialog_v3/{popup_frame,blue_btn}.png` |
| pre_att_guide / _v2 | `splash/ui/pre_att_guide_page{,_v2}.tscn` | `splash/view/pre_att_guide_page.gd` (shared) | `logo.png`, `bullet_dot.png` |
| tutorial | `tutorial/ui/tutorial_page.tscn` | `tutorial/view/tutorial_page.gd` | `board.tscn`, `cell.tscn`, `hint_overlay.tscn`; Sp `ui_guide_hand.tres`; `icon_hint_lamp.png`, `btn_tool_bg.png` |
| home | `home/ui/home_page.tscn` | `home/view/home_page.gd` | Sp `ui_logo`; Sh `soft_shadow_blur`, `fx_uv_scroll`; `home/*.png`; companion panel |
| game | `game/ui/game_page.tscn` | `game/view/game_page.gd` | `board.tscn`, `board_outer_glow.tscn`, `health_*_bar.tscn`, `cat_progress_*.tscn`, `bottom_tools.tscn`, toasts, `GoldenFish_Fly.tscn`; Sh `board_outer_glow`; `game/hard.png`, `rule_highlight.png`, `btn_orange_capsule.png`; cfg `game/cfg/cat_toast_texts.tres` |
| daily_game | `daily/ui/daily_game_page.tscn` | `daily/view/daily_game_page.gd` | As game, plus `daily_start_toast.tscn` and `rule_diagram_{color,line,touch}.png`, `icon_timer2.png` |
| win | `result/ui/game_win_page.tscn` | `result/view/game_win_page.gd` | Sp `ui_win_settlement`, `pass_anim_cat1-3`, `ui_win_glodenfish`; 37 particle nodes; `win/ray_light*.png`, ribbons; `rank_unlock_preview_badge.tscn` |
| fail | `result/ui/game_fail_page.tscn` | `result/view/game_fail_page.gd` | Sp `ui_fail_settlement`, `…1`, `…_glodenfish`, costume cat; `fail/cat_crying.png`, `icon_btn.png`; `game_ad_badge.tscn` |
| daily_win / daily_fail | `daily/ui/daily_{win,fail}_page.tscn` | `daily/view/daily_{win,fail}_page.gd` | Sp `ui_win_settlement` / `ui_fail_settlement(1)` |
| landmark_badge | `result/ui/landmark_badge_page.tscn` | `result/view/landmark_badge_page.gd` | 44 textures: `result/result_landmark_badge(s)/*`, `result_landmark_digits/*`; Sh `text_drop_shadow` |
| award / rank_frame_unlock | `award/ui/award_page.tscn` (registered twice) | `award/view/award_page.gd` | 34 particle nodes; `et_*`, `win/ray_light.png`; `game_ad_badge.tscn` |
| setting | `setting/ui/setting_page.tscn` | `setting/view/setting_page.gd` | +GP; `setting/icon_{music,sound,vibrate,people}{,_off}.png`, `circle_white.png`; `pattern_mode_switch.tscn`, `save_progress_row.tscn` |
| language | `language/ui/language_page.tscn` | `language/view/language_page.gd` | +GP; `language_option.tscn` (`language_setting_v2/vector_3.png`), embedded Theme |
| profile | `profile/ui/profile_page.tscn` | `profile/view/profile_page.gd` | +GP; `profile/*.png`; cells `avatar_cell.tscn` (31 avatar/frame textures, Sh `avatar_round_corner`), `costume_cell.tscn` (Sh `silhouette_fill`) |
| subscription | `purchase/ui/purchase_page.tscn` | `purchase/view/purchase_page.gd` | `purchase/*.png`, `et_purchase_interface_flow_mask.png`; Sh `linear_gradient`; `purchase_package_cell.tscn` |
| subscription_success | `purchase/ui/purchase_success_page.tscn` | `purchase/view/purchase_success_page.gd` | +GP; `purchase/{background,white_fish*,layer50}.png` |
| subscription_loading | `assets/prefab/common_loading_page.tscn` | `ui/common/common_loading_page.gd` | — |
| confirm | `assets/prefab/confirm_dialog.tscn` | `common/confirm_dialog.gd` | +GP |
| bank | `bank/ui/bank_page.tscn` | `bank/view/bank_page.gd` | No textures (41 nodes; debug-style) |

### Rank / leaderboard group

| UiName | Scene | Root script | Key assets |
|---|---|---|---|
| rank_activity_page | `rank_activity/ui/rank_activity_page.tscn` (`is_fullscreen=true`) | `rank_activity/view/rank_activity_page.gd` | `rank_activity/rankpage_*.png`, Sh `fx_uv_scroll`, `top3_podium.tscn`, `virtual_list.tscn` → `rank_cell.tscn` |
| rank_activity_change / _v2 | `rank_activity_change_page{,_v2}.tscn` | `rank_activity/view/rank_activity_change_page{,_v2}.gd` | `change_banner_*.png`, Sh `text_drop_shadow`, `fish_slot.tscn` |
| rank_activity_htp | `rank_activity_htp_page.tscn` | `…/rank_activity_htp_page.gd` | 24 `htp_*.png` |
| rank_activity_open_popup | `rank_activity_open_popup_page.tscn` | `…/rank_activity_open_popup_page.gd` | +GP; `rank_open_tier_banner.png` |
| rank_tier_settlement | `rank_tier_settlement_page.tscn` | `…/rank_tier_settlement_page.gd` | `rank_league_statue.tscn` |
| rank_activity_podium / _solo_podium | `rank_activity_{,solo_}podium_page.tscn` (2 nodes each) | `…/rank_activity_{,solo_}podium_page.gd` | Content is built in code |
| rank_activity_offline | `rank_activity_offline_page.tscn` | `…/rank_activity_offline_page.gd` | `rank_activity_offline_page/{bg,no_wifi}.png` |
| (cells) | `rank_cell`, `rank_gift_cell(_game_win)`, `treasure_box`, `top3_podium(_award)`, `rank_activity_(mini_)entry_cell`, `…entry_left_cell`, `rank_streak_bar`, `rank_tier_carousel(_card)`, `rank_league_*` | matching `rank_activity/view/**` | Sp `ui_box02`; `rank_activity/*`, `league_large/ranking_league_7-10.png`, gem materials |

### Streak / daily / companion / misc group

| UiName | Scene | Root script | Key assets |
|---|---|---|---|
| streak / daily_streak_success | `daily_streak/ui/streak_page.tscn`, `daily_streak_success_page.tscn` | `daily_streak/view/streak_page.gd`, `daily_streak_success_page.gd` | `bg_9grid.png`, `sudoku_bg_round20.png`, `streak_day_slot.tscn` (→ `streak_gift_cell.tscn`, Sp `ui_box01`), `streak_day_icon.tscn` |
| streak_home | `streak_home_page.tscn` | `streak_home_page.gd` | `daily_streak/home/bg.png`, `streak_calendar_cell.tscn` |
| streak_backfill | `streak_backfill_page.tscn` | `daily_streak/view/streak_revive_page.gd` | +GP |
| home_companion_guide / _reward | `home/ui/home_companion_{guide,reward}_page.tscn` | `home/view/home_companion_{guide,reward}_page.gd` | +GP; `home_companion/*` (Halloween event) |
| comeback_welcome | `comeback/ui/comeback_welcome_page.tscn` | `comeback/view/comeback_welcome_page.gd` | webm video, Sh `linear_gradient`, `yuva_to_rgba` |
| peekaboo_confirm | `peekaboo/ui/peekaboo_confirm_page.tscn` | `peekaboo/view/peekaboo_confirm_page.gd` | +GP; `peekaboo/fish_btn_icon.png`; `peekaboo_cat.tscn` (5 Spines) |
| dc_costume_unlock / _tutorial / dc_replay_confirm | `daily/ui/dc_*.tscn` | `daily/view/dc_*.gd` | +GP; Sp `ui_cat_icon` |
| ab_switch_popup / reward_claim_popup / ad_reward_restored | `ab_switch_popup/ui/…`, `award/ui/reward_claim_popup.tscn`, `result/ui/ad_reward_restored_page.tscn` | matching `view/*.gd` | +GP; `tool_button.tscn`, `dialog_frame_9patch.png` |
| account pages (8) | `account/ui/*.tscn` | `account/view/*.gd` | +GP; `account/icon_*.png`, `profile/popup_bg.png` |
| rate_us_v2 / feedback | `rate_us/ui/rate_us_page_v2.tscn`, `feedback/ui/feedback_page.tscn` | `rate_us/view/rate_us_page_v2.gd`, `feedback/view/feedback_page.gd` | `GenericPopupV2.res` / +GP; `rate_us/*.png` |
| debug / dev / editor (10) | `debug/ui/*.tscn` | `debug/view/*.gd` | Mostly no assets; `dbg_rank_board_page` copies the rank page |

---

## 10. Unreferenced / orphan assets (notable)

A "reference" means the asset's `res://` path or uid appears in a `.tscn`, `.tres`, `.gd`, `project.godot`, `.cfg` or `.json`.

The scan flagged 109 of 415 PNGs, 3 of 208 scenes, 0 of 73 OGGs and 0 of 31 Spine `.tres` files. Several groups among the 109 flagged PNGs are **false positives**, used indirectly:

- 28 Spine page PNGs (`assets/effect/spine/**/*.png`) are referenced from `.atlas` text files. **Verified**: the atlases sit next to them. **Assumption** that each atlas names its PNG.
- 17 `assets/atlas/*.png` pages are referenced by the 373 AtlasTexture members in `.godot/imported` (§5.1). **Verified**
- `sprites/profile/costume/cat_costume_00..15.png` are loaded dynamically by `profile/model/costume_icon.gd:35`, `:68` (`"%scat_costume_%02d.png"`). **Verified**
- `assets/icons/icon_192.png`, `icon_adaptive_*.png` are probably used by the Android/iOS export presets, which I did not scan. **Assumption**
- `fonts/candidates/zh/*`, `candidates/jp/YuanQuanYuan-*` are loaded dynamically (§7.1). **Verified**

**Genuinely unreferenced** (no path, uid or dynamic-path match found) — **Verified** by grep:

- **Cat frame-sheet pipeline:** `assets/sprites/game/cat/cat_frames.tres` (SpriteFrames, unreferenced), and with it `cat_atlas.png`, `cat_atlas_1.png`, `cat_atlas_regions.json`, `cat_atlas_1_regions.json`. These are the largest dead assets.
- **Scenes:**
  - `assets/prefab/pop_up_toast.tscn` (its script `ui/common/pop_up_toast.gd` exists, but the scene is never loaded)
  - `assets/prefab/effect_cat_trail.tscn`
  - `scripts/module/game/ui/other/game_jp_encourage.tscn`
- **Shaders (8):**
  - `assets/effect/shader/spine_pma.gdshader`, `ring_progress.gdshader`, `ring_glow.gdshader`, `UImaskglow.gdshader`, `maskglowalp.gdshader`, `combined_simplified_fire.gdshader`
  - `assets/shaders/streak_calendar_arrow.gdshader`
  - `assets/shaders/fx_uv_scroll.gdshader` (a duplicate; only `assets/effect/shader/fx_uv_scroll.gdshader` is used)
- **Sprites:**
  - `sprites/game/`: `btn_auto_mark_1/2.png`, `btn_close.png` (the `common/btn_close.png` copy is the one used), `icon_pencil(_selected).png`, `icon_rule_arrow.png`, `icon_tip_arrow.png`, `icon_tool(_alt).png`, `icon_undo.png`, `rule_divider.png`
  - `sprites/common/`: `border.png`, `btn_orange_round.png`, `subtract(_2).png`, `vector_{music,phone,sound}.png`
  - `sprites/home/icon_settings.png`, `sprites/pop/icon_cat_paw.png`, `sprites/encourage/ui_mao_glc_pic_07.png`
  - `sprites/daily_streak/home/{day_cell_2,rectangle_361,rectangle_361_after,streak_artwork}.png`, `daily_streak/success/{calendar_decoration,day_circle,reward_chest,streak_artwork}.png`
  - `sprites/rank_activity/rank_activity_offline_page/{blue1,red1,group_40}.png`
- **Effect textures:**
  - `effect/texture/mask/et_mask_002/003/004/009.png`
  - `obj/et_fish_full_002.png`, `et_ribbon_002/003.png`
  - `shine/et_shine_007.png`, `trail/et_trail_003.png`
  - `ui/et_Rectangle_001/003.png`, `et_RewardFull_03.png`
  - `ui_hand/ui_guide_hand01.png`
- **Config:** the `CanExceedLimit` field in `dialog_priority_strategy.json` is never read.

Caveat: the 373 atlas-member textures have no PNG on disk. My orphan scan covered only PNGs that exist, so dead atlas members (referenced by no scene) are **not** in this list. Detecting them would mean cross-checking the member list against the ext_resource paths.

---

## 11. Open questions / unknowns

1. **Atlas member rects.** The Rect2 of each of the 373 `atlas_packer.member` textures is only inside the binary `.godot/imported/*.res`. I did not decode them, and the packer plugin is missing.
2. **GenericPopup.res content.** It is a binary Animation. Its tracks (scale, alpha) and the time of its `Mark` marker are not decoded. The open/close behaviour is inferred from `ui_frame_window.gd:74-128`. **Assumption**: open = scale/fade in up to `Mark`, close = the rest.
3. **Full Spine animation lists.** I only listed animations named in code or in track libraries. The `.skel` binaries (4.2.43) were not parsed, so extra unused animations may exist. Examples: `ui_cat_icon` skins per costume, and the `anger1` / `anger2` / `greet` clips, whose existence is guarded at runtime (`_cat_spine_clip_exists`, `cell_view.gd:368`).
4. **Was the cat frame-sheet ever used at runtime?** It may be used in an editor-only tool or an old build. Nothing in `recovered/` uses it.
5. **UI layers.** Every window is on layer 0, even though `UILayerConfig` defines popup, notice, modal, tutorial and loading layers. GDRE may have dropped non-default exports, but other non-default exports survived (`show_mask`, `is_fullscreen`), so this is probably real. **Assumption**
6. **Which A/B arms are live.** Region palette, `blind_mod_color`, font tests, `pre_cat_fx`, privacy and BGM all depend on server A/B values. Which colours or fonts a player actually sees is unknown offline.
7. **`bank_page`** has no textures and is opened from a "ReturnBankBtn" (`game_page.gd:3674`) and from cheats. It may be a developer tool. **Assumption**
8. **Export-preset icon usage** (`assets/icons/*`): I did not check the `android/` folder.
