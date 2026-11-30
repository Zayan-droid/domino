# Meowdoku: Architecture (Phase 1)

Source: GDRE-recovered Godot 4.6 project at `D:\research2\recovered\`. Every path below is relative to `recovered/`. Line numbers refer to the recovered files, whose comments were stripped. Each finding is tagged:

- **Verified**: I read the code that does this.
- **Assumption**: inferred from names, assets or a partial reading.

Scale: 866 `.gd` scripts and 209 `.tscn` scenes (counted with `find`).

---

## 0. Corrections to the "already known" brief

| Brief said | Actual | Status |
|---|---|---|
| A list of 31 autoloads | There are **32**. `LXAuth="*uid://kuhe5g0avhi1"` (`project.godot:52`) was left out. The uid resolves to `addons/lxlogin/scripts/lx_auth.gd` (via `addons/lxlogin/scripts/lx_auth.gd.uid:1`). It sits between ClockTicker and AuthManager, and AuthManager wraps it (`scripts/common/auth_manager.gd:183`, `_ready`: `_auth = LXAuth`). | Verified |
| "ScreenManager" handles screen switching | **It does not.** ScreenManager only controls keep-screen-on and the idle timeout, under the A/B config `auto_screen_off` (`scripts/module/common/screen_manager.gd:44` `setup`, `:90` `_apply_group`, `:142` `_on_idle_timeout`). **UIManager** does all screen switching. | Verified |
| EventBus is the inter-scene bus | EventBus is **emit-only**. No shipped script subscribes to it (details in section 4). | Verified |

The rest of the brief checks out: main scene `uid://b7eqvkjrlbffh` is `launcher.tscn:1`; viewport 1080x2400 (`project.godot:65-66`); stretch `canvas_items`/`expand` (`project.godot:69-70`); autoloads at `project.godot:27-58`.

---

## 1. Entry scene and startup sequence

### 1.1 Engine boot (autoload phase)

1. Godot instantiates the 32 autoloads in `project.godot` order (27–58). Each runs `_init`, then each runs `_ready`, all before the main scene's `_ready`. Two boot probes bracket this phase:
   - `NativeUtilManager._init` prints `before_autoloads` (`scripts/common/native_util_manager.gd:30-31`). **Verified**
   - `PeekabooManager._init` prints `autoloads_instanced` (`scripts/module/peekaboo/peekaboo_manager.gd:51-52`). **Verified**
2. Autoload `_ready` steps that matter for startup, in declaration order (all **Verified**):
   - **GameState** `_ready` (`scripts/module/game_state/game_state.gd:1117`):
     - builds the encrypted `SaveStore`s for `user://save_store/save_a.cfg`/`save_b.cfg`/`endgame.cfg` (`:1118-1119`; constants `:9-17`);
     - migrates the legacy save, then loads (`:1125-1126`);
     - registers itself for cloud sync with `DataSyncRegistry.register(self)` (`:1130`).
   - **UIManager** `_ready` (`scripts/module/ui/ui_manager.gd:41`): builds the page registry with `UIRegistry.build_registry()` (`:42`), attaches the tracker observer, and starts the safe-area and canvas watchers.
   - **UniKit** `_ready` (`addons/unikit/scripts/unikit.gd:34`):
     - creates the analyze/ad/abtest/push/usertag/grt/purchase sub-modules;
     - binds the native `UniKitPlugin` singleton signals when it exists (`:42-73`).
   - **UniKitManager** `_ready` (`scripts/common/unikit_manager.gd:143`): re-emits the UniKit module signals as its own (`abtest_ready` `:178`, cmp/att `:189-191`, and so on), then seeds GameState with first-open time and install version.
   - **ABTestManager** `_ready` (`scripts/module/abtest/abtest_manager.gd:388`): `_register_configs()` (`:389`, body `:397`) builds roughly 100 `*Config` objects, then connects to the UniKitManager abtest signals (`:390-393`).
   - **SessionManager** `_ready` (`scripts/module/session/session_manager.gd:38`): starts a session and records the cold-start login in GameState (`:41-43`).
   - **AuthManager** `_ready` (`scripts/common/auth_manager.gd:182`): waits for `UniKitManager.luid_ready` (`:188`). It emits `auth_gate_ready` once the LUID arrives (`:198-208`).
   - **AccountManager** `_ready` (`scripts/module/account/account_manager.gd:123`):
     - if no native auth plugin is present, it sets `_startup_settled = true` and returns (`:138-142`);
     - otherwise it connects `AuthManager.session_ready` / `session_login_failed` / `account_switched` (`:143-146`);
     - then calls `AuthManager.start_bootstrap()`, immediately if the gate is ready, or once `auth_gate_ready` fires (`:151-154`).
   - This means **login and cloud sync start inside autoload `_ready`**, in parallel with the launcher, not from the launcher.

### 1.2 `launcher.tscn` → `scripts/module/ui/panel/launcher.gd`

`launcher.tscn` is a single `Node` named `Launcher` with the script `res://scripts/module/ui/panel/launcher.gd` (`launcher.tscn:3,5-6`). **Verified**

That node is the `current_scene`. **Every UI page becomes a child of it** (`scripts/module/ui/ui_manager.gd:1665` in `_create_and_cache`, and `:408` in `_get_or_create`). **Verified**

`_ready()` (`scripts/module/ui/panel/launcher.gd:65`) runs as a coroutine in this order (all **Verified** unless marked):

| # | Line | Step |
|---|---|---|
| 1 | 67-70 | Installs the Crashlytics `LogUtil` logger. `RankTierIntegration.new().install(self)`. |
| 2 | 75-78 | Non-`rel` builds only: installs an in-game log buffer. |
| 3 | 81-86 | `Engine.max_fps = 60`, keep screen on, `UIManager.apply_design_canvas()`. |
| 4 | 97-108 | `LanguageManager.apply_system_locale()`, `FontSwapManager.apply()`. Connects the font A/B debug overrides. |
| 5 | 111-119 | Connects `SessionManager.session_changed` and the AccountManager soft-reload signals `page_reload_requested`, `reload_presentation_requested` and `reload_route_requested`. |
| 6 | 123 | `GameState.consume_first_session_persist()` (defined `game_state.gd:2809`). |
| 7 | 135-139 | Non-`rel` builds only: mounts `cheat_overlay.tscn`. |
| 8 | 151-152 | Android only: `await` a 1.0 s timer (native splash wait). |
| 9 | 158 | `_splash_page = UIManager.show_ui(UiName.SPLASH)`. |
| 10 | 172 | `_hide_native_splash(500)` (`:1170`: iOS uses NativeUtilManager, Android uses the `SplashPlugin` singleton). |
| 11 | 178-184 | Home-screen shortcuts (feedback / important). |
| 12 | 194 | `_initialize_unikit_sdk()` (`:1109`). Builds `UniKitInitParams` from `unikit_config.tres` and calls `UniKit.initialize(params)` (`:1166`). |
| 13 | **197** | **`await ABTestManager.init_success()`**. Waits for the A/B SDK init and up to 2 s for remote config, then "dyes" the APP_START experiments (see 1.4). |
| 14 | 200-223 | If `UniKitManager.check_privacy_required()` returns true, shows `PRIVACY` / `PRIVACY_V2` / `PRIVACY_V3` (picked by A/B `privacy_pop`) and **awaits `privacy_dialog.accepted`** (`:218`; signal declared `scripts/module/splash/view/privacy_dialog.gd:3`). Then calls `UniKitManager.agree_privacy()`. |
| 15 | 226 | `UniKitManager.init_att()`. |
| 16 | 231-250 | Push permission: on mobile, if `push_ask_count < 2` and the unlock level is reached, `await UniKitManager.push_permission_done`. |
| 17 | 259-276 | Enables push and clears or re-registers the daily local pushes. Waits for `ABTestManager.init_done` when APP_START dyeing is not ready yet. Wires `StreakPushScheduler`. |
| 18 | 297 | `await _wait_cmp_then_att_max_2s()` (`:1195`). Android: CMP check without waiting. iOS: waits up to 2 s for CMP, then the ATT guide/dialog. |
| 19 | 302-305 | Binds the Crashlytics user id once analytics is initialised. |
| 20 | 308 | `ScreenManager.setup()` (idle/keep-on). |
| 21 | 312-317 | Pushes rank-activity A/B parameters into `RankActivityManager`. |
| 22 | 338-341 | Prewarm: `await SoundManager.warmup_sfx()`, `_prewarm_game()` (`:893`), `_prewarm_home()` (`:857`), `_prewarm_daily()` (`:845`). Each uses `UIManager.warm_pool_async`, a threaded `ResourceLoader` load (`ui_manager.gd:1599,1628`). The game prewarm also pre-builds the board for the current level size and warms the `BankData` rank tables. |
| 23 | **349** | **`await AccountManager.await_startup_settled(5000)`**. Waits up to 5 s for login plus the startup cloud sync started in 1.1 (`account_manager.gd:528`). |
| 24 | 350-351 | `_rank_tier_integration.finish_startup()`, then `_prewarm_activity_pages()` (`:867`). |
| 25 | 361-371 | Once A/B is done: clears stale golden-fish / colour-challenge / one-fish state when an A/B group switched (`:586`, `:768`, `:689`). |
| 26 | 374 | `await _wait_splash_complete()` (`:1244`). Enforces at least about 2.5 s of splash, then calls `force_complete()` and awaits `loading_complete`. |
| 27 | 383 | `_read_streak_push_click()`: a cold start from a "streak_broken" push sets `HomePage.pending_push_click`. |
| 28 | **385** | **`await _route_to_target_page(true)`** (`:417`). |
| 29 | 386 | `_startup_complete = true`. This opens the soft-reload gate. |

### 1.3 Routing (`_route_to_target_page`, `launcher.gd:417-455`) — Verified

1. Waits while `UIManager.is_any_loading()`, then closes the async warm window (`:423-430`).
2. Picks the destination:
   - a shortcut, if one is pending (`_try_handle_shortcut`, `:981`); this opens `FEEDBACK`;
   - otherwise, if `GameState.is_tutorial_done()`, plays the optional comeback welcome (`COMEBACK_WELCOME`, `:461`, gated by A/B `comeback_func`), then calls **`UIManager.show_ui(UiName.HOME)`** (`:451`);
   - otherwise **`UIManager.show_ui(UiName.TUTORIAL)`** (`:453`).
3. Calls `UIManager.hide_ui(UiName.SPLASH)` (`:455`).

### 1.4 Splash page

The splash is purely presentational. `SplashPage` (`scripts/module/splash/view/splash_page.gd:1-2`, extends `UIFrameWindow`) shows a progress bar that eases towards 1.0 (`_process` `:267`). It emits `loading_complete` (`:15`, emitted at `:319` in `_finalize`) only after the launcher calls `force_complete()` (`:287`). It does **no** initialisation work. **Verified**

### 1.5 What gates startup

| Gate | Where | Timeout |
|---|---|---|
| A/B SDK init (`abtest_ready`) | `ABTestManager.init_success` (`abtest_manager.gd:864`) → `_await_ready` (`:895-900`) | **None in practice.** `_await_ready(timeout_sec)` ignores its argument and loops `while not _is_init_done` (`:898-899`). Only `_on_abtest_ready` (`:775`) or the editor branch (`:866`) set the flag. **Verified.** The 5 s constant `_INIT_WAIT_TIMEOUT_SEC` (`:248`) is only used in a log message. |
| Remote config | `_await_remote_ready(_REMOTE_WAIT_TIMEOUT_SEC = 2.0)` (`:250`, `:909`) | 2 s, then falls back to local config |
| Privacy consent | `launcher.gd:218` | Waits for the user |
| Push permission | `launcher.gd:241` | Waits for the native callback |
| CMP/ATT | `launcher.gd:1195-1235` | 2 s for CMP, then waits for the ATT flow |
| Login and cloud sync | `launcher.gd:349` → `AccountManager.await_startup_settled` | 5 s |
| Minimum splash time | `launcher.gd:1244-1257` | About 2.5 s from boot |

**Login path (Verified):**

1. `AuthManager.start_bootstrap` (`auth_manager.gd:220`) → `_bootstrap` (`:247`) → `init_sdk(...)` (`:251`).
2. If the SDK restored a session, it emits `session_ready` (`:277`). Otherwise it calls `login_as_guest()` (`:280`).
3. `AccountManager._on_session_ready` (`account_manager.gd:635`) runs `_run_sync(_REASON_STARTUP)` (`:656`, body `:730`), which calls `DataSyncManager.sync_once` (`:735`).
4. If there is a pending conflict it emits `progress_select_required`. In all cases it sets `_startup_settled` (`:660`).
5. A login failure also settles startup, using local data (`:665-667`).

DataSyncManager has sync always on for `rel` builds and off by default in the editor (`data_sync_manager.gd:79-91`, `_resolve_sync_enabled`). **Verified**

### 1.6 Soft reload (account switch)

AccountManager emits `page_reload_requested` (`account_manager.gd:379,390,494,814`), or the two-phase pair `reload_presentation_requested` / `reload_route_requested` (`:262,269`). **Verified**

The launcher handles these as follows (**Verified**):

- `_reload_to_target_page` (`launcher.gd:472`): shows the splash, calls `UIManager.hide_all_showing_except([SPLASH])`, waits for the splash, then re-routes.
- The two-phase variant is `_begin_reload_presentation` (`:506`) plus `_finish_reload_to_target` (`:527`), with a 45 s fallback (`:9`).
- All of these are ignored until `_startup_complete` is set.

---

## 2. Scene hierarchy and screen management

### 2.1 Runtime tree (Verified)

```
/root
├── <32 autoload Nodes>   (NativeUtilManager … DcProbe; SoundManager owns AudioStreamPlayers, ClockTicker/RankActivityManager own Timers)
└── Launcher (launcher.tscn, launcher.gd)       ← current_scene
    ├── [cheat_overlay]                         (non-rel only, launcher.gd:136-139)
    ├── <UIFrameWindow page instances>          (added by UIManager._create_and_cache, ui_manager.gd:1665)
    ├── shared dim mask ColorRect(s)            (ui_manager.gd:977, :1157)
    └── StaticBlurBackdrop                      (preloaded assets/prefab/static_blur_backdrop.tscn, ui_manager.gd:34)
```

There is no `change_scene_to_*` navigation. All screens are cached `Control` pages under one scene. **Assumption**: I did not find a `change_scene` call, but I did not exhaustively grep for one in this phase.

### 2.2 UIManager (`scripts/module/ui/ui_manager.gd`): a name-keyed window manager with per-layer stacks

**Registry.** `UIRegistry.PAGES` maps a `UiName` StringName to a `.tscn` path (`scripts/module/ui/ui_registry.gd:9-71`). Debug, dev and editor pages are merged in according to feature tags (`:73-97`, `build_registry`). **Verified**

**`show_ui(name, params, background)`** (`ui_manager.gd:70`). **Verified**

1. `_get_or_create` (`:398`) does a synchronous `load` and instantiates the page, or reuses the cached instance. Pages are never freed on hide; `destroy_ui` (`:273`) exists for that.
2. Assigns a z-index within the page's layer (`:545`) and applies the safe area.
3. Resolves the background: none, shared dim mask, or blur backdrop.
4. `_push_stack(layer, win)` (`:425`).
5. `win._do_show(params)` → `on_show(params)`.
6. Emits `events.window_shown` and `EventBus "ui.show"`.
7. `_refresh_occlusion()` (`:513`) hides every window under the topmost `is_fullscreen` window and calls `on_stack_bottom`/`on_stack_top` on them.

**`hide_ui(name)`** (`:190`): plays the close animation, then `_do_hide` → `on_hide`, pops the stack, releases the mask/backdrop, and refreshes occlusion. It is async (it awaits the animation) and can be aborted when a `show_ui` interrupts it (`:203-227`). **Verified**

**Other helpers (Verified):**

- `hide_all()` (`:346`), `hide_all_except(names)` (`:373`), `hide_all_showing_except` (`:362`)
- `await_hidden(name)` (`:306`)
- `get_ui(name)` (`:331`)
- `warm_pool` / `warm_pool_async` (`:681`, `:1599`)
- `show_ui_async` (`:1573`)

**Back key.** `_unhandled_input` maps `ui_cancel` to `_on_back_button` (`:791-797`, `:838`). That calls `win.on_escape()` on the top visible window. The default `on_escape` presses the window's close button or calls `_on_back_request` (`scripts/module/ui/base/ui_frame_window.gd:52-59`). **Verified**

**Layers.** `UILayerConfig` defines Default 0, Popup 100, Notice 200, Modal 300, Tutorial 400 and Loading 500 (`scripts/module/ui/ui_layer_config.gd:4-9`). The value is exported as `ui_layer` (`ui_frame_window.gd:18`). **Verified finding: no `.tscn` or `.gd` sets `ui_layer`.** A grep for `ui_layer` across all `.tscn` files found nothing, and no `.gd` file assigns it. So every page lives in layer 0, and the "stack" is in practice one list ordered by show time.

"Popup versus page" is therefore decided only by two exported flags:

- `show_mask`, a dim overlay;
- `is_fullscreen`, which occludes the pages beneath it.

Only 8 scenes set `is_fullscreen = true`: comeback_welcome, daily_game, daily_streak_success, streak_home, dbg_rank_board, purchase, rank_activity_offline and rank_activity_page. These come from a grep of `is_fullscreen = true`. **Verified**

**Window base classes** (`scripts/module/ui/base/`). **Verified**

- `UIBaseWindow` (`ui_base_window.gd:1-2`, extends `Control`) provides:
  - the state machine `INVALID/CREATING/SHOWING/HIDDEN/CLOSING/DESTROYED` (`:6`);
  - lifecycle hooks `on_create`/`on_show`/`on_hide`/`on_destroy` (`:91-102`);
  - `connect_managed` (`:109`), which auto-disconnects signal hookups;
  - managed timers (`:140`, `:151`) and child windows (`:235`, `create_child`);
  - automatic button sounds and press guards (`:283`, `:302`).
- `UIFrameWindow` (`ui_frame_window.gd:1-2`) is the root type of every registered page. `_create_and_cache` rejects any root that is not one (`ui_manager.gd:1660-1663`). It adds the layer/fullscreen/mask/background exports and the open/close animations.
- `UIChildWindow` (`ui_child_window.gd`) is for sub-panels created inside a page.

**Popup sequencing.** `UIPopupQueue` (`scripts/module/ui/queue/ui_popup_queue.gd`) is a sequential async callable queue: `_run` awaits each entry (`:52-60`) and emits `drained`. It is used only by `HomePage` (`home_page.gd:206`, `_popup_queue`). This is where Home chains its post-arrival popups. **Verified** for the mechanism. **Assumption** for the exact popup set; the entries were not enumerated.

### 2.3 Screen catalogue (from `ui_registry.gd` and the root nodes of the `.tscn` files)

All roots extend `UIFrameWindow` and use layer 0. "FS" means `is_fullscreen`; "mask" means `show_mask`. **Verified** by parsing each scene's first `[node]` block.

| Group | UiName | Scene (root node line) | Root script | Flags |
|---|---|---|---|---|
| Boot | SPLASH | `scripts/module/splash/ui/splash_page.tscn:31` | `scripts/module/splash/view/splash_page.gd` | – |
| Boot | PRIVACY / _V2 / _V3 | `scripts/module/splash/ui/privacy_dialog*.tscn` | `scripts/module/splash/view/privacy_dialog*.gd` | mask (v1, v2) |
| Boot | PRE_ATT_GUIDE / _V2 | `scripts/module/splash/ui/pre_att_guide_page*.tscn` | `scripts/module/splash/view/pre_att_guide_page.gd` | mask |
| Boot | COMEBACK_WELCOME | `scripts/module/comeback/ui/comeback_welcome_page.tscn:86` | `scripts/module/comeback/view/comeback_welcome_page.gd` | FS |
| Boot | TUTORIAL | `scripts/module/tutorial/ui/tutorial_page.tscn:502` | `scripts/module/tutorial/view/tutorial_page.gd` (`TutorialPage`) | – |
| Hub | HOME | `scripts/module/home/ui/home_page.tscn:644` | `scripts/module/home/view/home_page.gd` (`HomePage`, 3510 lines) | – |
| Hub | HOME_COMPANION_GUIDE / _REWARD | `scripts/module/home/ui/home_companion_*_page.tscn` | `scripts/module/home/view/…` | mask |
| Gameplay | GAME | `scripts/module/game/ui/game_page.tscn:1045` | `scripts/module/game/view/game_page.gd` (`GamePage` extends `BaseGamePage`) | – |
| Gameplay | DAILY_GAME | `scripts/module/daily/ui/daily_game_page.tscn:886` | `scripts/module/daily/view/daily_game_page.gd` (`DailyGamePage` extends `BaseGamePage`) | FS |
| Gameplay | BANK | `scripts/module/bank/ui/bank_page.tscn:36` | `scripts/module/bank/view/bank_page.gd` | – (level bank / picker) |
| Result | WIN | `scripts/module/result/ui/game_win_page.tscn:5763` | `scripts/module/result/view/game_win_page.gd` (`GameWinPage`) | mask |
| Result | FAIL | `scripts/module/result/ui/game_fail_page.tscn:1279` | `scripts/module/result/view/game_fail_page.gd` (`GameFailPage`) | – |
| Result | LANDMARK_BADGE, AD_REWARD_RESTORED | `scripts/module/result/ui/…` | `scripts/module/result/view/…` | mask |
| Result | DAILY_WIN / DAILY_FAIL | `scripts/module/daily/ui/daily_win_page.tscn:1008`, `daily_fail_page.tscn:895` | `scripts/module/daily/view/…` | – |
| Daily | DC_COSTUME_UNLOCK / _TUTORIAL, DC_REPLAY_CONFIRM | `scripts/module/daily/ui/dc_*.tscn` | `scripts/module/daily/view/dc_*.gd` | mixed |
| Streak | STREAK, STREAK_HOME, DAILY_STREAK_SUCCESS, STREAK_BACKFILL | `scripts/module/daily_streak/ui/*.tscn` | `scripts/module/daily_streak/view/*.gd` (STREAK_BACKFILL uses `streak_revive_page.gd`) | STREAK_HOME and SUCCESS are FS |
| Rank activity | RANK_ACTIVITY_PAGE | `scripts/module/rank_activity/ui/rank_activity_page.tscn:2214` | `scripts/module/rank_activity/view/rank_activity_page.gd` | FS |
| Rank activity | OPEN_POPUP, HTP, TIER_SETTLEMENT, CHANGE / CHANGE_V2, PODIUM, SOLO_PODIUM, OFFLINE | `scripts/module/rank_activity/ui/*.tscn` | `scripts/module/rank_activity/view/*.gd` | OFFLINE is FS |
| Rewards | AWARD, RANK_FRAME_UNLOCK (same scene), REWARD_CLAIM_POPUP | `scripts/module/award/ui/award_page.tscn:1073`, `reward_claim_popup.tscn:60` | `scripts/module/award/view/…` | mask |
| Settings | SETTING, LANGUAGE, FEEDBACK, RATE_US_V2 | `scripts/module/setting/ui/setting_page.tscn:110`, … | `scripts/module/setting/view/setting_page.gd` (`SettingPage`), … | mask |
| Profile | PROFILE | `scripts/module/profile/ui/profile_page.tscn:117` | `scripts/module/profile/view/profile_page.gd` | mask |
| Shop | SUBSCRIPTION, SUBSCRIPTION_SUCCESS | `scripts/module/purchase/ui/purchase_page.tscn:452`, `purchase_success_page.tscn:38` | `scripts/module/purchase/view/purchase_page.gd`, … | FS / mask |
| Account | LOGIN, ACCOUNT_RESULT, NO_CONNECTION, PROGRESS_SELECT, SIGN_OUT_CONFIRM, DELETE_ACCOUNT_CONFIRM, DELETE_SUCCESS, ACCOUNT_DELETED | `scripts/module/account/ui/*.tscn` | `scripts/module/account/view/*.gd` | mask |
| Misc | CONFIRM, COMMON_LOADING, AB_SWITCH_POPUP, PEEKABOO_CONFIRM | `assets/prefab/confirm_dialog.tscn:29`, `assets/prefab/common_loading_page.tscn:20`, … | `scripts/module/common/confirm_dialog.gd`, `scripts/module/ui/common/common_loading_page.gd`, … | mixed |
| Debug | DEBUG, GENERATOR (non-Android); AB_DEBUG, LEVEL_JSON_INPUT, DBG_RANK_BOARD (non-rel); MOCK_AD, MOCK_BANNER (editor) | `scripts/module/debug/ui/*.tscn` | `scripts/module/debug/view/*.gd` | – |

The remaining roughly 140 scenes are sub-widgets, prefabs and cells, such as `assets/prefab/*`, `*_cell.tscn` and `home_companion_panel.tscn`. **Assumption**: I did not enumerate them individually.

### 2.4 Navigation graph (from `UIManager.show_ui(UiName.X)` call sites) — Verified

```
Launcher ─► SPLASH ─► (PRIVACY*) ─► (COMEBACK_WELCOME) ─► HOME | TUTORIAL      launcher.gd:158,210,466,451,453
TUTORIAL ─► GAME                                                            tutorial_page.gd
HOME ─► GAME | DAILY_GAME (via _exit_to_page) | SETTING | PROFILE | RANK_ACTIVITY_PAGE | RANK_ACTIVITY_OPEN_POPUP
     | HOME_COMPANION_* | AB_SWITCH_POPUP | ACCOUNT_* | CONFIRM                home_page.gd:2378-2419
GAME ─► WIN (_on_game_win → game_page.gd:4445) | FAIL (_on_game_fail → :4130) | LANDMARK_BADGE | RANK_ACTIVITY_(SOLO_)PODIUM
     | BANK | HOME | GAME (next level)  ; BaseGamePage ─► SETTING | SUBSCRIPTION
WIN  ─► GAME (next) | AWARD | RATE_US_V2 | FEEDBACK | PROFILE | RANK_ACTIVITY_OPEN_POPUP | HOME_COMPANION_REWARD
FAIL ─► GAME (retry) | DAILY_GAME
DAILY_GAME ─► DAILY_FAIL | DC_COSTUME_* | HOME ; DAILY_WIN ─► GAME
SETTING ─► LANGUAGE | LOGIN | SUBSCRIPTION ; LOGIN ─► ACCOUNT_RESULT | NO_CONNECTION | PROGRESS_SELECT | SIGN_OUT_CONFIRM | DELETE_ACCOUNT_CONFIRM
RankActivityManager ─► RANK_ACTIVITY_PAGE | RANK_ACTIVITY_OFFLINE ; RANK_ACTIVITY_PAGE ─► GAME | PROFILE | RANK_ACTIVITY_HTP
PurchasePage ─► COMMON_LOADING | SUBSCRIPTION_SUCCESS
```

**Home → Game transition** (`home_page.gd`). **Verified**

1. `_on_start_btn_pressed` (`:2336`) calls `UIManager.hide_all_except([HOME, GAME])`, then `enter_main_level()` (`:2344`).
2. `_exit_to_page("game", {level_index})` (`:2378`) plays the `MainInterface` "disappear" animation section.
3. At the `Entry` marker it calls `show_ui(GAME)` (`:2399`) and keeps Home's z-index above the new page.
4. When the animation finishes it calls `hide_ui(HOME)` (`:2419`).

Pages switch by showing the destination and then explicitly hiding the source. There is no automatic pop-on-push.

---

## 3. Autoloads (project.godot:27–58)

"Refs" is the approximate number of other `.gd` files that mention the autoload name as a whole word (`grep -lw`). "Ready" is the line of `_ready`/`_init`. Every responsibility below was checked against that function and the declared signals: **Verified** unless marked.

| # | Autoload | Script | Responsibility (citation) | Key signals | Refs | Notable dependents |
|---|---|---|---|---|---|---|
| 1 | NativeUtilManager | `scripts/common/native_util_manager.gd` | Wraps the `NativeUtilPlugin` singleton: version name, native splash, launch push extras, audio IO recovery (`:34-38`, `_ready`; `:47` `get_version_name`) | – | 3 | launcher (`:941`, `:1174`), UniKitManager |
| 2 | EventBus | `scripts/module/event_bus/event_bus.gd` | Dynamic string-named event bus. `emit_event` creates user signals lazily (`:35`, `:76-89`); emit-only in practice (section 4) | `any_event` (`:23`) | 10 | UIManager, SoundManager, Tracker, BoardView, VibrateManager, ABTest configs |
| 3 | GameState | `scripts/module/game_state/game_state.gd` (6521 lines) | Single persistent player-progress store: level, tools, endgame snapshot, settings, A/B group cache, streak/golden-fish/colour-challenge state. Encrypted dual-file `SaveStore` (`:1117-1130`); `_save_data` `:5708`; `_load_data` `:5936`; `reset_all` `:6280` | `all_data_reset` (`:7`), `level_settled` (`:31`), `main_level_won` (`:34`), `tool_count_changed`, `cloud_progress_restored`, `elo_rating_committed` | 136 | Almost every module |
| 4 | SoundManager | `scripts/module/sound/sound_manager.gd` | SFX player pool plus BGM player (`:292-308`); `warmup_sfx` awaited at boot (`launcher.gd:338`) | – | 26 | UI windows (button sounds), game pages |
| 5 | UIManager | `scripts/module/ui/ui_manager.gd` | Page registry, show/hide, z and stack, occlusion, mask/backdrop, back key, safe area, async warm pool (section 2.2) | `events: UIEvents` (`window_created/shown/hidden`, `scripts/module/ui/ui_events.gd:7-9`) | 75 | All pages, launcher |
| 6 | CheatBus | `scripts/module/cheat/cheat_bus.gd` | Registry of debug cheat commands, A/B params and tabs; `issue(raw)` parses a command (`:19-63`) | `command_issued` (`:5`) | 7 | cheat module, plus game_page / base_game_page / daily_game_page (register commands) |
| 7 | UniKit | `addons/unikit/scripts/unikit.gd` | GDScript facade over the native `UniKitPlugin` (ads, A/B, push, analytics, purchase, CMP/ATT, user tags) (`:34-73`); `initialize` `:128` | `cmp_completed`, `att_status_changed`, `att_dismissed` (`:5-9`) and per-module signals | 13 | UniKitManager, PurchaseManager, launcher |
| 8 | UniKitManager | `scripts/common/unikit_manager.gd` | Game-side SDK adapter: re-emits UniKit signals (`:143-191`), privacy/CMP/ATT (`:274-315`), ads, push, `send_event` (`:957`) | `abtest_ready` (`:33`), `push_permission_done`, `luid_ready`, `ad_*`, `analyze_init_completed`, … (`:10-38`) | 49 | ABTestManager, AuthManager, Tracker, launcher, ad placements |
| 9 | PurchaseManager | `scripts/module/purchase/purchase_manager.gd` | IAP / subscription (VIP) state via `UniKit.purchase_module` (`:51-72`) | `products_ready`, `purchase_result`, `restore_result`, `vip_status_changed` (`:11-28`) | 10 | purchase pages, launcher (`:1157`), ads (VIP gating; **Assumption**) |
| 10 | SessionManager | `scripts/module/session/session_manager.gd` | Session id, active-time tracking, new session on resume after a gap (`:38-63`; emits at `:104`, `:122`) | `session_changed` (`:19`) | 6 | launcher (`:111`), LevelRecManager (`:53`) |
| 11 | Tracker | `scripts/module/tracker/tracker.gd` (1302 lines) | Analytics facade. `_send` (`:1278`) prints, emits `EventBus "track.event"` (`:1287`) and forwards to `UniKitManager.send_event` | – | 78 | Pages, UIManager (scr/dlg tracking `ui_manager.gd:218,239`) |
| 12 | ABTestManager | `scripts/module/abtest/abtest_manager.gd` | Owns roughly 100 typed `*Config` experiment objects (`:397-447+`). "Dyes" (exposure-logs) experiments at trigger points (`_finalize_app_start_dye` `:790`). `init_success` gates boot (`:864`) | `init_done`, `params_updated`, `remote_ready`, `locsrv_fetched`, `values_reloaded` (`:21-28`) | 125 | Nearly all gameplay / UI decisions |
| 13 | StreakManager | `scripts/module/daily_streak/core/feature_daily_streak.gd` | Daily check-in streak data, revive, rewards. 1 s day-rollover watch; registered for sync (`:50-71`) | `streak_updated`, `checkin_completed`, `reward_claimed` (`:15-17`) | 17 | launcher (`:268`), streak pages, game win flow |
| 14 | LanguageManager | `scripts/module/language/language_manager.gd` | Locale selection (`apply_system_locale` `:37`, `set_locale` `:57`, `resolve_language_family` `:79`) | – | 8 | launcher (`:97`), ABTestManager (`:821`), setting/language page |
| 15 | ScreenManager | `scripts/module/common/screen_manager.gd` | Keep-screen-on and idle auto-screen-off under A/B `auto_screen_off`; fires the `dye_at_no_action_270` dye (`:44-150`). **Not navigation.** | – | 1 | launcher (`:308`) |
| 16 | SpineIdleGuard | `scripts/module/common/spine_idle_guard.gd` | Watches `node_added` and tracks every Spine sprite node (`:63-82`). **Assumption**: pauses idle Spine animations for performance | – | 1 | – |
| 17 | PowerSaver | `scripts/module/common/power_saver.gd` | In-game power-saving (dynamic FPS) when A/B `system_dfps` is on (`:77-98`) | – | 5 | game pages (**Assumption**) |
| 18 | AwardManager | `scripts/module/award/award_manager.gd` | Reward granting with an in-flight-award recovery sweep on cold start (`:51-67`) | – | 13 | award pages / renders, result pages |
| 19 | HomeSettingAnchor | `scripts/module/ui/home_setting_anchor.gd` | Shares the Home settings button Y position for layout alignment (`:14`, `:21-30`) | `anchor_changed` | 4 | `follow_home_settingbtn_y.gd` widgets |
| 20 | HelpshiftManager | `scripts/common/helpshift_manager.gd` | Helpshift FAQ/support plugin and unread count (`:39-110`) | `unread_count_changed` (`:7`) | 5 | setting / feedback UI |
| 21 | RedDotCenter | `scripts/module/ui/red_dot/red_dot_center.gd` | Rule-based red-dot (badge) counts, re-evaluated when A/B values reload (`:40-60`) | `count_changed` (`:31`) | 4 | `red_dot.tscn` widgets on Home |
| 22 | RobotService | `scripts/module/robot/robot_service.gd` | Persistent pools of simulated opponents ("robots") (`:41-50`). **Assumption**: used by rank activity / daily "players joined" | – | 2 | rank_activity |
| 23 | ProfileService | `scripts/module/profile/profile_service.gd` | Player profile (avatar, frame, costume); registered for sync (`:42-59`) | `avatar_frame_changed`, `profile_saved`, `costume_changed` (`:25-36`) | 23 | AccountManager (`:131`), profile / rank pages |
| 24 | RankActivityManager | `scripts/module/rank_activity/rank_activity_manager.gd` (2333 lines) | Time-boxed leaderboard event: periods, tiers, settlement, 1 s watch timer; registered for sync (`:134-154`). Opens its pages itself | `state_changed`, `ranking_changed`, `time_ticked`, `settle_ready`, `period_opened`, `tier_presentation_changed` (`:41-52`) | 24 | launcher, Home, GamePage (`:4453-4460`), ABTestManager |
| 25 | ClockTicker | `scripts/module/ui/clock_ticker.gd` | Global 1 Hz `second_tick` (`:10-18`) | `second_tick` | 16 | countdown widgets |
| 26 | LXAuth | `addons/lxlogin/scripts/lx_auth.gd` | Native login SDK bridge (iOS `LXAuthPlugin` or Android `LoginBridge`) (`:75-90`) | `login_expired` (`:31`) | 4 | AuthManager |
| 27 | AuthManager | `scripts/common/auth_manager.gd` | Login orchestration over LXAuth: LUID gate (`:198-211`), bootstrap / guest login (`:220-281`), account switch (`:362`) | `session_ready`, `account_switched`, `session_login_failed`, `login_expired`, `logout_completed`, `delete_account_completed`, `auth_gate_ready` (`:16-38`) | 6 | AccountManager, LevelRecManager (`:63-64`) |
| 28 | DataSyncManager | `scripts/module/data_sync/data_sync_manager.gd` | Cloud save sync over `HttpClient` / `DataSyncApi` (`:62-72`); `request_sync` (`:147`), `sync_once` (`:157`). Syncs the `DataSyncRegistry` savables: GameState, StreakManager, ProfileService, RankActivityManager | `data_sync_completed`, `data_sync_failed`, `account_credential_invalid` (`:9-14`) | 6 | AccountManager |
| 29 | AccountManager | `scripts/module/account/account_manager.gd` | Account flows (login, logout, delete), startup settle, merge arbitration (`_arbitrate_merge` `:689`), syncs after each level and profile save (`:514-518`), soft-reload requests | `login_flow_finished`, …, `progress_select_required`, `page_reload_requested`, `reload_presentation_requested`, `reload_route_requested` (`:40-63`) | 12 | launcher, account pages, Home |
| 30 | LevelRecManager | `scripts/module/level_rec/level_rec_manager.gd` | Queue and history of recommended ("algo") levels; reacts to session, A/B, auth and level settle (`:47-65`) | – | 10 | level selection (**Assumption**) |
| 31 | PeekabooManager | `scripts/module/peekaboo/peekaboo_manager.gd` | Daily "peekaboo cat" Home mini-feature state (`:55-67`) | – | 3 | Home, `peekaboo_flow.gd` |
| 32 | DcProbe | `scripts/module/debug/dc_probe.gd` | Draw-call profiling to CSV; disabled in `rel` (`:30-51`) | – | 0 | nobody (self-contained) |

### Autoload dependency notes (Verified)

- Autoload order matters because `_ready` calls cross between autoloads:
  - AccountManager (#29) uses AuthManager, DataSyncManager, GameState and ProfileService, all of which come earlier.
  - AuthManager (#27) uses LXAuth (#26) and UniKitManager.
  - ABTestManager (#12) uses UniKitManager (#8).
- `GameState.all_data_reset` acts as the global "wipe" broadcast. It is connected by AccountManager, StreakManager, PeekabooManager, ProfileService, PurchaseManager, RankActivityManager, RobotService and `rank_activity_page.gd` (grep of `.all_data_reset.connect`).

---

## 4. Inter-scene communication

### 4.1 EventBus: an observation channel with no subscribers (Verified)

- **API.** `emit_event(name, payload)` (`event_bus.gd:35`), `on` (`:46`), `once` (`:55`), `off` (`:60`), `has_listener` (`:68`). Event names must contain a dot ("domain.action"). They are registered lazily as user signals (`:76-89`), and every emission is mirrored to `any_event` (`:39`).
- **Names** are declared as constants in `scripts/module/event_bus/event_name.gd` (`class_name EventName`, `:1`).
- **Subscribers: none.** I grepped for `EventBus.on(`, `.once(`, `.off(`, `any_event` and `EventBus.` without `emit_event`. Apart from the declaration itself there were no matches in any `.gd`. No `/root/EventBus` lookups exist either.
- **Conclusion.** In the recovered build EventBus is a telemetry/debug tap that nothing consumes. **Assumption**: it was meant for a removed in-game log viewer or an external test harness.

| Event constant (`event_name.gd` line) | Emitted by |
|---|---|
| `SETTING_TOGGLE` "setting.toggle" (`:23`) | `game_state.gd:2903`, `scripts/module/common/vibrate_manager.gd:298` |
| `SOUND_PLAY` / `SOUND_STOP` / `SOUND_SILENT` / `SOUND_BGM` (`:37-44`) | `sound_manager.gd:564`, `:416`, `:407`, `:438` |
| `VIBRATE_PLAY` (`:54`) | `vibrate_manager.gd:425` |
| `GAME_CELL` / `GAME_BOARD_BATCH` / `GAME_BOARD_HEAL` (`:62-66`) | `scripts/module/gameplay/view/board_view.gd:2066`, `:2081`, `:2060` |
| `LOG_ERROR` / `LOG_WARNING` / `LOG_PRINT` (`:73-78`) | `scripts/core/log/log_util.gd:173-175` (picked), `:277` |
| `TRACK_EVENT` (`:88`) | `tracker.gd:1287` |
| `UI_SHOW` / `UI_HIDE` / `UI_BACK_KEY` / `UI_TAP_BLOCKED` / `UI_SHOW_SKIPPED` / `UI_HIDE_SKIPPED` / `UI_HIDE_ABORTED` / `UI_OCCLUSION` / `UI_ASYNC_LOAD` / `UI_MASK` / `UI_Z_COMPACT` (`:103-132`) | `ui_manager.gd:172`, `:245`, `:842/850`, `:786`, `:82`, `:195`, `:211/223`, `:541`, `:1634-1650`, `:969/1022/1143`, `:579` |
| `AB_DYE` (`:147`) / `AB_TAG` (`:155`) | `scripts/module/abtest/config/ab_config_base.gd:252`, `abtest_manager.gd:1310` |
| `INPUT_TAP` (`:175`) | `ui_manager.gd:1781` (non-rel tap probe) |
| `AD_NOT_READY` (`:193`) | `unikit_manager.gd:722` |

### 4.2 The channels that carry behaviour

1. **Direct autoload calls (dominant pattern).** Pages and services call singletons by name. Examples:
   - `GameState.on_level_won(...)` from `GamePage._persist_win_progress` (`game_page.gd:4465-4468`);
   - `GameState.on_level_failed` from `_on_game_fail` (`:4066`, `:4101`);
   - `LevelSelector.select(...)` (a static class) from `_select_entry_for_level` (`:2079-2119`);
   - `ABTestManager.<config>.value()` everywhere.

   **Verified**

2. **Typed signals on autoloads (observer pattern).** The main ones:

   | Signal | Declared | Emitted | Connected |
   |---|---|---|---|
   | `GameState.level_settled(won)` | `game_state.gd:31` | `:5105` (`on_level_won` `:5088`), `:5364` (`on_level_failed` `:5351`) | `account_manager.gd:130` (cloud sync), `level_rec_manager.gd:65` |
   | `GameState.main_level_won` | `:34` | – | `scripts/module/home/home_companion_service.gd:98` |
   | `SessionManager.session_changed` | – | – | `launcher.gd:111` (re-opens the rank activity on a new session, `:961-978`), `level_rec_manager.gd:53` |
   | `ABTestManager.init_done` / `values_reloaded` | – | – | `launcher.gd:276,371`, `power_saver.gd:85`, `red_dot_center.gd:48`, `level_rec_manager.gd:58` |
   | AuthManager → AccountManager → launcher chain | – | – | Section 1.5/1.6 |
   | `StreakManager.streak_updated` | – | – | `launcher.gd:268` |

   **Verified**

3. **UIManager-mediated page calls.** Callers pass a params `Dictionary` to `show_ui(name, params)`, which reaches `on_show(params)`. Example: GAME → WIN passes `level_config` and `board_view` (`game_page.gd:4445-4449`).
   - A page can reach another page with `UIManager.get_ui(name)` and a direct method call, e.g. `launcher.gd:972-974` → `HomePage.try_open_rank_for_new_session()`.
   - Callers await page-local signals, e.g. `privacy_dialog.accepted`, `page.closed` (`launcher.gd:996`), `UIManager.await_hidden` (`:468`).

   **Verified**

4. **`UIManager.events` (`UIEvents`)** emits `window_created/shown/hidden` (`ui_events.gd:7-9`; emitted at `ui_manager.gd:1668`, `:169`, `:243`). Its only confirmed consumer is `UITrackerObserver`, constructed at `ui_manager.gd:43`. **Verified** for construction. **Assumption** that this is the only consumer; I did not grep `events.window_` exhaustively.

5. **Static registries:**
   - `DataSyncRegistry.register(self)` (`scripts/module/data_sync/core/data_sync_registry.gd:23`) collects savables for cloud sync;
   - `CheatBus.register_command`;
   - `UIRegistry`.

   **Verified**

6. **Scene instantiation.**
   - Pages: always through UIManager (`load` or threaded load, then `instantiate`, then add under `current_scene`, then cache).
   - Sub-panels: through `UIBaseWindow.create_child(PackedScene)` (`ui_base_window.gd:235`).
   - Some `preload`s: launcher `_SPLASH_SCENE` (`launcher.gd:4`), the UIManager backdrop (`ui_manager.gd:34`).

   **Verified**

7. **Async flows as coroutines.** Long UI sequences are `await` chains, for example the post-win flow in `GamePage._on_game_win` (`game_page.gd:4269`): rank flow → landmark badge → streak flow → appear delay → `show_ui(WIN)` (`:4420-4449`). The other example is `UIPopupQueue` on Home. **Verified**

---

## 5. Responsibilities of key scripts

| Path | Role | Key functions (line) | Status |
|---|---|---|---|
| `scripts/module/ui/panel/launcher.gd` | Boot orchestrator and router; soft reload | `_ready` 65, `_route_to_target_page` 417, `_reload_to_target_page` 472, `_initialize_unikit_sdk` 1109, `_wait_cmp_then_att_max_2s` 1195, `_wait_splash_complete` 1244, `_prewarm_game` 893 | Verified |
| `scripts/module/ui/ui_manager.gd` | Window manager | `show_ui` 70, `hide_ui` 190, `_get_or_create` 398, `_refresh_occlusion` 513, `_on_back_button` 838, `apply_design_canvas` 1392, `warm_pool_async` 1599, `_create_and_cache` 1657 | Verified |
| `scripts/module/ui/ui_registry.gd` | UiName → scene map | `PAGES` 9, `build_registry` 89 | Verified |
| `scripts/module/ui/base/ui_base_window.gd` / `ui_frame_window.gd` | Page base classes and lifecycle | `_do_show` 36, `on_show` 96, `connect_managed` 109, `create_child` 235 / `on_escape` 52, `_play_close_animation` 92 | Verified |
| `scripts/module/splash/view/splash_page.gd` | Loading bar | `on_show` 104, `force_complete` 287, `_finalize` 312 | Verified |
| `scripts/module/home/view/home_page.gd` | Main hub; entries to game, daily, rank, profile, settings; popup queue | `on_show` 505, `_on_start_btn_pressed` 2336, `_exit_to_page` 2378, `_on_daily_btn_pressed` 2356 | Verified |
| `scripts/module/game/view/base_game_page.gd` (10639 lines) | Shared gameplay page for main and daily puzzles: input, board, tools, hints, auto-cross | `on_show` 711, `on_escape` 4764, `prewarm_board` 6463, `on_hide` 8933 | Verified (outline only) |
| `scripts/module/game/view/game_page.gd` (6546 lines) | Main-level game: level selection, win/fail settlement, rank / streak / badge hooks | `on_show` 1247, `_select_entry_for_level` 2079, `_try_consume_endgame_snapshot` 2524, `_on_game_fail` 4066, `_on_game_win` 4269, `_persist_win_progress` 4465 | Verified |
| `scripts/module/daily/view/daily_game_page.gd` | Daily-challenge game page | `on_show` 93, `_on_win_replay_requested` 1683 | Verified (outline) |
| `scripts/module/result/view/game_win_page.gd` / `game_fail_page.gd` | Result screens → next / retry | `on_show` 289 / 414 | Verified (outline) |
| `scripts/module/gameplay/view/board_view.gd` | Board rendering and cell interaction | `setup` 351, `_load_grid_ab` 309; emits `game.*` events 2060-2081 | Verified (outline) |
| `scripts/module/gameplay/selector/level_selector.gd` | Chooses the puzzle for a level number from the bank | `prewarm_strategy` 36, `select` 67, `is_hard_level` 394 | Verified (signatures) |
| `scripts/module/gameplay/core/*` | Pure puzzle logic: `LevelGenerator` (500 lines), `HintEngine` (1375), `DeadBoardDetector`, `FullMarkDetector`, Elo math, DDA rules | class_names on line 1 | Verified (names); internals **Assumption** |
| `scripts/module/game_state/game_state.gd` | Persistent player state | `_ready` 1117, `on_level_won` 5088, `on_level_failed` 5351, `_save_data` 5708, `_load_data` 5936, `reset_all` 6280 | Verified |
| `scripts/module/game_state/save_store.gd` | Encrypted A/B-slot config file store | – | Assumption (from the ctor arguments at `game_state.gd:1118`) |
| `scripts/module/abtest/abtest_manager.gd` + `abtest/config/*` (193 files) | Experiment registry, values, dyeing | `_ready` 388, `_register_configs` 397, `_finalize_app_start_dye` 790, `init_success` 864, `_await_ready` 895 | Verified |
| `scripts/module/account/account_manager.gd` | Account / sync orchestration | `_ready` 123, `await_startup_settled` 528, `_on_session_ready` 635, `_arbitrate_merge` 689, `_run_sync` 730 | Verified |
| `scripts/common/auth_manager.gd` | Login | `_ready` 182, `start_bootstrap` 220, `_bootstrap` 247 | Verified |
| `scripts/module/data_sync/data_sync_manager.gd` | Cloud sync | `_ready` 62, `_resolve_sync_enabled` 79, `request_sync` 147, `sync_once` 157 | Verified |
| `scripts/common/unikit_manager.gd` / `addons/unikit/scripts/unikit.gd` | SDK bridge | `_ready` 143 / 34, `check_privacy_required` 274, `check_cmp` 286, `init_att` 315, `send_event` 957 / `initialize` 128 | Verified |
| `scripts/module/rank_activity/rank_activity_manager.gd` | Leaderboard event engine | `_ready` 134 | Verified (ready only) |
| `scripts/module/tracker/tracker.gd` | Analytics | `_send` 1278 | Verified |
| `scripts/module/cheat/*` (22 files) | Debug console / commands (non-rel) | `cheat_commands.gd` mounted from `launcher.gd:405-410` | Verified |

---

## 6. How to read this codebase

1. **Start at `launcher.gd:_ready` (65).** It is the only boot script. Then read `UIManager.show_ui` / `hide_ui` (`ui_manager.gd:70`, `:190`) and `ui_registry.gd`. These tell you which `.tscn` a `UiName` opens.
2. **Each module follows `scripts/module/<feature>/{core,model,view,ui}`.**
   - `ui/*.tscn`: scenes.
   - `view/*.gd`: their root scripts (`UIFrameWindow` subclasses).
   - `core/` and `model/`: logic and data.
   - A feature's singleton (`*_manager.gd` / `*_service.gd`) is usually an autoload.
3. **Page lifecycle hooks** are `on_create` / `on_show(params)` / `on_hide` / `on_escape`, not `_ready`. Pages are cached and reused, so `on_show` runs on every visit.
4. **A/B testing permeates everything.** When you see `ABTestManager.<name>.<method>()`, open `scripts/module/abtest/config/<name>_config.gd` to read the variants. "dye_at_*" calls are exposure logging. The many `*_switch` cleanups in the launcher deal with users moving between groups.
5. **Ignore EventBus for control flow.** Follow direct autoload calls and typed autoload signals instead (section 4.2).
6. **Release versus debug.** Code under `OS.has_feature("rel")` is the shipping branch. `not rel` enables cheats, the tap probe, DcProbe, the in-game log and extra pages. The `rel` feature is set by `_custom_features="rel"` (`project.godot:11`).
7. **Strings in logs are Chinese.** With comments stripped they are the best intent documentation (for example `launcher.gd:217`, `:389`).
8. **Very large files:** `base_game_page.gd` (10.6k lines), `game_page.gd` (6.5k), `game_state.gd` (6.5k), `home_page.gd` (3.5k). Navigate them with `grep -n "^func"`.

### Startup flow

```mermaid
flowchart TD
    A[Godot boot: 32 autoloads _init/_ready] --> A1[GameState loads encrypted save]
    A --> A2[UniKit binds UniKitPlugin]
    A --> A3[ABTestManager registers configs, listens UniKitManager.abtest_*]
    A --> A4[AuthManager waits luid_ready]
    A4 -->|auth_gate_ready| A5[AccountManager -> AuthManager.start_bootstrap]
    A5 --> A6[init_sdk -> session_ready or login_as_guest]
    A6 --> A7[AccountManager._run_sync -> DataSyncManager.sync_once]
    A7 --> A8[_startup_settled = true]
    A --> L[launcher.tscn -> launcher.gd _ready]
    L --> L1[logger, canvas, locale, fonts, cheat overlay]
    L1 --> L2[show_ui SPLASH, hide native splash]
    L2 --> L3[_initialize_unikit_sdk -> UniKit.initialize]
    L3 --> L4{{await ABTestManager.init_success}}
    L4 --> L5{privacy required?}
    L5 -->|yes| L5a[show PRIVACY*, await accepted, agree_privacy]
    L5 --> L6[init_att, push permission await]
    L5a --> L6
    L6 --> L7[await CMP/ATT max 2s]
    L7 --> L8[ScreenManager.setup, rank A/B params]
    L8 --> L9[await prewarm: sfx, GAME, HOME, DAILY_GAME]
    L9 --> L10{{await AccountManager.await_startup_settled 5s}}
    A8 -.-> L10
    L10 --> L11[prewarm activity pages, A/B switch cleanups]
    L11 --> L12[await splash loading_complete]
    L12 --> L13{tutorial done?}
    L13 -->|no| T[show TUTORIAL]
    L13 -->|yes| C[optional COMEBACK_WELCOME] --> H[show HOME]
    T --> S[hide SPLASH; _startup_complete=true]
    H --> S
```

### Module dependencies (simplified; arrows mean "calls or listens to")

```mermaid
flowchart LR
    subgraph SDK
      UniKit --> UniKitPlugin[(native UniKitPlugin)]
      LXAuth --> LXNative[(LXAuthPlugin / LoginBridge)]
      NativeUtilManager --> NUP[(NativeUtilPlugin)]
    end
    UniKitManager --> UniKit
    ABTestManager --> UniKitManager
    Tracker --> UniKitManager
    PurchaseManager --> UniKit
    AuthManager --> LXAuth
    AuthManager --> UniKitManager
    AccountManager --> AuthManager
    AccountManager --> DataSyncManager
    AccountManager --> GameState
    DataSyncManager -. DataSyncRegistry .-> GameState
    DataSyncManager -. DataSyncRegistry .-> StreakManager
    DataSyncManager -. DataSyncRegistry .-> ProfileService
    DataSyncManager -. DataSyncRegistry .-> RankActivityManager
    Launcher --> UIManager
    Launcher --> ABTestManager
    Launcher --> AccountManager
    Launcher --> UniKitManager
    UIManager --> Pages[UIFrameWindow pages]
    Pages --> GameState
    Pages --> ABTestManager
    Pages --> Tracker
    Pages --> UIManager
    GamePage --> LevelSelector --> BankData
    GamePage --> RankActivityManager
    GamePage --> StreakManager
    GameState -- level_settled --> AccountManager
    GameState -- level_settled --> LevelRecManager
    UIManager -. emit only .-> EventBus
    Tracker -. emit only .-> EventBus
```

---

## 7. Open questions and unknowns

1. **A/B init can hang.** `ABTestManager._await_ready` has no timeout (`abtest_manager.gd:895-900`). If the native `UniKitPlugin` never emits `abtest_init`, for example because the plugin is missing in a sideloaded or emulator build, the launcher blocks at `launcher.gd:197` with the splash on screen. I could not establish whether the native side always fires `abtest_init`, perhaps with defaults on failure. The log text at `:880-884` suggests a timeout was intended. (Code Verified; runtime effect unknown.)
2. **Purpose of EventBus.** It has no subscribers in the recovered scripts. It may be consumed by something not recovered: native code, a stripped tool, or a test harness. Unknown.
3. **Unused UI layers.** No scene sets `ui_layer`. Either the property was lost in decompilation (unlikely, since other exported properties such as `show_mask` and `is_fullscreen` survived) or layers really are unused. I treat it as unused.
4. **Exact Home popup-queue contents and order** (`home_page.gd`, `_popup_queue`) were not enumerated.
5. **Internals of `SaveStore`** (encryption scheme, A/B slot rotation) and the hard-coded `SAVE_PASSWORD` (`game_state.gd:17`) were not analysed in this phase.
6. **Gameplay internals were outlined, not traced:** `BaseGamePage`, `BoardView`, `HintEngine`, `LevelGenerator`, `LevelSelector`/`BankData` selection, and whether puzzles come from a pre-built bank or are generated at runtime.
7. **Roles marked Assumption:** SpineIdleGuard, PowerSaver, RobotService and LevelRecManager. I read only their `_ready`/wiring.
8. **No `change_scene_to_*`** was assumed but not exhaustively grepped. The roughly 140 non-page `.tscn` files were not catalogued.
9. **Content of `unikit_config.tres` and `lxauth_android_config.tres`** (production ids, endpoints) was not inspected. `ApiConfig.base_url()` (used at `auth_manager.gd:252`) was not resolved.
10. **Consumers of `UIManager.events`** other than `UITrackerObserver` were not confirmed.
