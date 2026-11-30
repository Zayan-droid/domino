# Meowdoku: Save and Persistence System

Scope: static analysis of the GDRE-recovered Godot 4.6 project in `D:\research2\recovered\`. Paths are relative to `recovered/` unless marked otherwise, and line numbers refer to the recovered files, which have no comments. The Android manifest and backup XML are not in `recovered/`. They were read from the original APK, `D:\research2\splits\base.apk`, using a small read-only binary-XML dump; nothing in `recovered/` was changed.

Labels:
- **Verified**: read directly in code.
- **Inferred**: based on Godot or Android engine semantics, or on reasoning across code.
- **Unknown**: the code available here cannot settle it.

No real save file was opened or decrypted.

---

## 1. Terminology: encryption vs. encoding vs. obfuscation

| Mechanism | Where | What it is |
|---|---|---|
| `ConfigFile.save_encrypted_pass` / `load_encrypted_pass` | `SaveStore` (`scripts/module/game_state/save_store.gd:64,73,78,84,94,97`) | **Encryption** (AES via Godot `FileAccessEncrypted`). The password is a constant compiled into the game, so this protects against casual reading and editing only. Anyone with the APK can derive the key. |
| `ConfigFile.save` / `load` (plain) | most other `user://*.cfg` files | **Encoding** only: Godot's text ConfigFile format (`[section]` / `key=value`, using `var_to_str` syntax). Readable and editable. |
| `Marshalls.utf8_to_base64` with a prefix on the nickname | `scripts/module/profile/profile_service.gd:442` | **Encoding** (base64) of the nickname in the cloud payload, so it is JSON- and transport-safe. It is not protection. |
| `JSON.stringify` | cloud payload (`scripts/module/data_sync/data_sync_manager.gd:308`), `data_sync_state.cfg` (`:525`) | **Encoding**. |
| `md5_text()` request signature | `scripts/core/net/http_client.gd:64` | An **integrity/authentication tag** on HTTP requests: MD5(body + timestamp + `_SIGN_SECRET`). It is not encryption. The secret is a hard-coded constant at `scripts/core/net/api_config.gd:41`. It protects the API, not local saves, so its value is not reproduced here. |
| `var_to_bytes` / `bytes_to_var` | `scripts/module/bank/model/bank_binary_format.gd:23,59` | Binary **encoding** of level-bank data. No `user://` path was found for it (shipped level data). **Inferred**: not a save file. |

---

## 2. Save file inventory

All paths are under Godot `user://`. **Inferred**: on Android this is the app-internal `files` directory (`/data/data/com.oakever.meowdoku/files/`; the package name was read from the APK manifest).

| Path | Owner script (const line) | Format | Protection | Contents | Notes |
|---|---|---|---|---|---|
| `user://save_store/save_a.cfg`, `save_b.cfg` | `scripts/module/game_state/game_state.gd:10-11`, store built at `:1118` | ConfigFile, single section `[progress]` | Encrypted, `SAVE_PASSWORD` (`game_state.gd:17`) | All of GameState's persistent fields (~220 keys, §5) | Two slots, chosen by flag. **Verified** |
| `user://save_store/flag.txt` | `game_state.gd:12`; read/write at `save_store.gd:113-127` | Plain text, `"A"` or `"B"` | None | Last good slot | **Verified** |
| `user://save_store/*.cfg.tmp` | `save_store.gd:93` | Encrypted ConfigFile | Same password as its target | Temporary file for atomic writes | Renamed to the final path once verified. **Verified** |
| `user://save.cfg` | `game_state.gd:13` | Encrypted ConfigFile | `SAVE_PASSWORD` | Legacy single-slot save | Migrated at `game_state.gd:6182-6193`, and used as the last-resort fallback at `save_store.gd:82-86`. Never deleted (no remove call found). **Verified** |
| `user://save_store/endgame.cfg` | `game_state.gd:14`; store at `:1119` | ConfigFile `[snapshot] [daily_snapshot] [locate_priority] [stats]` | Encrypted, `SAVE_PASSWORD` | In-progress board snapshots (main and daily), locate priority, per-game total/round stats, solution steps, game ids (`game_state.gd:5012-5023`) | Single slot. Deleted when everything in it is empty (`:5007-5010`). **Verified** |
| `user://save_store/rec_state.cfg` | `scripts/module/level_rec/level_rec_manager.gd:13`; store at `:50` | ConfigFile `[history] records, session_pos`; `[queue] levels, cursor, extra_values, request_id` (`:346-356`) | Encrypted, reuses `GameState.SAVE_PASSWORD` | Server level-recommendation history and the prefetched level queue | Single slot. **Verified** |
| `user://save_store/debug_ab_overrides.cfg` | `scripts/module/abtest/debug_ab_override_store.gd:5` | ConfigFile `[debug_ab] enabled, overrides` (`:154-155`) | Encrypted, `_PASSWORD` (`:6`) | Developer A/B-test value overrides | Every function returns early when `OS.has_feature("rel")` (`:19,37,45,61,68,89,107,121,151`), so release builds do not use it. **Verified** |
| `user://rank_activity_store.cfg` | `scripts/module/rank_activity/rank_activity_manager.gd:31`; store at `:55` | ConfigFile `[rank_activity]` with the `RankActivityData.to_dict()` keys (`scripts/module/rank_activity/model/rank_activity_data.gd:99-135`) | Encrypted, `TIER_STORE_PASSWORD` (`:32`) | Weekly rank/league activity: period, tier/stars, state, group, timestamps, rank, rewards, streaks, multipliers | Single slot, directory `user://`. **Verified** |
| `user://rank_activity.cfg` | `rank_activity_manager.gd:29` | Plain ConfigFile `[rank_activity]` | None | Legacy rank data | Read only when the encrypted store does not exist yet, then re-saved encrypted (`:2302-2306,2322-2323`). The old file is not deleted. **Verified** |
| `user://robots.cfg` | `scripts/module/robot/robot_service.gd:14` | Plain ConfigFile, one section per pool key, key `data` (`:772-776`) | None | Leaderboard bot pools (`RobotPool.to_dict`, `scripts/module/robot/model/robot_pool.gd:29-45`): config, created/end/last-seen unix, robots, player last score, stalk state | **Verified** |
| `user://profile.cfg` | `scripts/module/profile/profile_service.gd:17` | Plain ConfigFile `[profile] data = Dictionary` (`:890-893`) | None | Nickname, avatar, frames, costumes, red dots and similar (`scripts/module/profile/model/profile_data.gd:71-95`) | **Verified** |
| `user://streak.cfg` | `scripts/module/daily_streak/core/feature_daily_streak.gd:11` | Plain ConfigFile `[streak]` with the `StreakData` keys (`:685-690`) | None | Daily check-in streak, best, last check-in date/minute, history ranges, icon group (`scripts/module/daily_streak/model/streak_data.gd:58-72`) | **Verified** |
| `user://purchase.cfg` | `scripts/module/purchase/purchase_manager.gd:31` | Plain ConfigFile `[purchase]` (`:78-83`) | None | `vip_active`, VIP gift and interstitial dates, `debug_fake_store_purchase`, `valid_sub_product_ids`, `vip_price_ab_lock` (`scripts/module/purchase/model/purchase_data.gd:52-60`) | Comment at `:91` says the store is re-queried at cold start. **Verified** |
| `user://peekaboo.cfg` | `scripts/module/peekaboo/peekaboo_manager.gd:24` | Plain ConfigFile `[peekaboo]` (`:25,228-233`) | None | Daily hidden-cat state: claimed_date, cat_present, prop/pos index, interacted | **Verified** |
| `user://account.cfg` | `scripts/module/account/model/account_data.gd:12` | Plain ConfigFile `[account] signed_in_channel, guest_reset_pending` (`:58-63`) | None | Which third-party login was used, and a pending "fall back to guest" flag | Deleted by `clear()` (`:66-70`). **Verified** |
| `user://data_sync_state.cfg` | `scripts/module/data_sync/data_sync_manager.gd:23` | Plain ConfigFile `[sync] remote_root = JSON string` (`:522-526`) | None | Last known cloud root, used as a passthrough baseline and for "no change, skip upload" detection | Deleted on account switch (`:136-141`). The cached `sync_code` is not persisted (in memory only, `:44`). **Verified** |
| `user://data_sync_cheat.cfg` | `data_sync_manager.gd:26` | Plain ConfigFile `[cheat] sync_enabled` | None | Dev toggle for cloud sync | Ignored in `rel` builds, where sync is always on (`:80-82`). **Verified** |
| `user://cheat_comeback.cfg` | `scripts/module/comeback/comeback_cheat.gd:14` | Plain ConfigFile | None | Dev: forced returnee group for the next cold start | Not used in `rel` (`:21,32`). **Verified** |
| `user://cheat_prefs.cfg` | `scripts/module/cheat/view/fps_button.gd:9` | Plain ConfigFile `[fps_button] x,y` | None | Position of the debug FPS button | Dev UI. **Verified** |
| `user://resolution_picker_live.cfg` | `scripts/module/ui/ui_manager.gd:1296` | Plain ConfigFile `[live]` (read only) | None | Editor layout watcher | Editor only (`:1302`). **Verified** |
| `user://dc_probe.csv` | `scripts/module/debug/dc_probe.gd:29` | CSV | None | Debug probe log | Disabled in `rel` (`:48`). **Verified** |
| `user://unikit/usertag_debug.json` | `scripts/module/cheat/cheat_commands.gd:3944` | JSON | None | Dev override of AppsFlyer `afData.media_source` | Cheat command. **Verified** |
| `user://save_test_fi/*` | `cheat_commands.gd:3592-3655` | Encrypted ConfigFile with test password | Test password only | SaveStore fault-injection self-test; the directory is created and then deleted | **Verified** |
| Native SharedPreferences | Java (not readable here) | Android XML prefs | OS sandbox | `first_open_time` (bridged via `NativeUtilManager.get_first_open_time_ms`, `scripts/common/native_util_manager.gd:78-81`); LX auth `device_id` and session (`addons/lxlogin/scripts/lx_auth.gd:52-53,286-289`); AppsFlyer data; `sp_lxuid.xml` (named in `res/xml/luid_backup_rule.xml` in the APK) | Prefs file `unikit_meowdoku` comes from the caller's brief and could not be verified here. **Inferred/Unknown** |

Hard-coded save passwords, as they appear in code:
- `const SAVE_PASSWORD: = "qd_x9K3mPv7RtN2sLwH8jFcZyA5eBkM1n"` at `game_state.gd:17`. It protects `save_a.cfg`, `save_b.cfg`, `save.cfg`, `endgame.cfg` and `rec_state.cfg`.
- `const TIER_STORE_PASSWORD: String = "meowdoku_rank_activity_store_v1"` at `rank_activity_manager.gd:32`. It protects `rank_activity_store.cfg`.
- `const _PASSWORD: String = "MeowdokuDebugAbOverrides"` at `debug_ab_override_store.gd:6`. It protects `debug_ab_overrides.cfg` (dev builds only).

All three are **static and the same on every device**. No device-specific salt is involved: `SaveStore._init` takes the password unchanged (`save_store.gd:23-24`). **Verified**

---

## 3. Encryption details (Godot engine semantics)

- API: `ConfigFile.save_encrypted_pass(path, password)` and `load_encrypted_pass(path, password)`. **Verified** (call sites above).
- **Inferred** (Godot 4 `core/io/config_file.cpp` and `file_access_encrypted.cpp`, from engine knowledge):
  - The key is `MD5(password.utf8())`, written as its 32-character lowercase hex string. Those 32 ASCII bytes are the AES-256 key.
  - The cipher is AES-256 in CFB mode (`CryptoCore::AESContext`, `encrypt_cfb`) with a random 16-byte IV per write (Godot 4.x).
  - File layout: magic `GDEC`, mode (u32), MD5 of the plaintext (16 bytes), plaintext length (u64), IV (16 bytes), ciphertext.
  - On open, Godot decrypts, then compares the MD5 of the plaintext with the stored MD5. A mismatch, or a wrong password, returns `ERR_FILE_CORRUPT` or `ERR_FILE_UNRECOGNIZED`. This is an **unkeyed integrity check**: it detects accidental corruption, but anyone who knows the static password can re-encrypt a modified file.
- The plaintext inside is ordinary ConfigFile text. **Inferred**.
- Integrity of the **cloud** payload depends on the HTTPS transport and the MD5 request signature (`http_client.gd:64-65`). The payload itself is not encrypted beyond TLS. **Verified** for the signing; **Inferred** for TLS, because the base URL is `https://` (`api_config.gd:20`).

---

## 4. Integrity, rotation, recovery and migration (`SaveStore`)

File: `scripts/module/game_state/save_store.gd` (class `SaveStore`, 127 lines). **Verified** throughout.

| Feature | Lines | Behaviour |
|---|---|---|
| Constructor | 23-30 | `(password, dir, dual_slot, path_a, path_b, flag_path, legacy_path)` |
| Dual-slot write | 33-43 | Reads the flag (last good slot) and writes to the *other* slot. The flag is updated only after a successful atomic write. If the write fails, the old slot stays intact and the flag is unchanged. |
| Atomic write | 90-99 | Ensures the directory exists (`106-111`), saves an encrypted `<path>.tmp`, **re-loads the tmp to check it decrypts** (`96-98`), then `DirAccess.rename_absolute(tmp, final)`. |
| Load with retries | 46-53 | Up to 3 attempts (`_LOAD_ATTEMPTS`, line 12), with `OS.delay_msec(60)` between them (line 13). |
| Slot fallback | 61-87 | Order: primary (the flag's slot; A if the flag is missing or invalid), then backup (the other slot), then the legacy path. Each failure is logged with `push_error`. Returns `null` if all three fail. |
| Flag file | 113-127 | Plain text. Accepts only `"A"`/`"B"`; anything else is treated as empty. It is not written atomically. **Inferred** risk: a torn flag write falls back to slot A as primary, but the backup check still covers slot B. |
| `remove()` | 56-60 | Deletes only `path_a` and `path_a.tmp`, so it is meant for single-slot stores. |
| Self-test | `cheat_commands.gd:3592-3659` | 8 cases: A bad/B good under both flags, both bad with legacy good, all bad, and endgame good/bad. This confirms the intended recovery semantics. |

What is **not** present (**Verified** by searching `_save_data` and `_load_data`):
- No save-format version key in `[progress]`, and no checksum beyond Godot's internal MD5.
- Missing keys fall back to `get_value(..., default)` (e.g. `game_state.gd:5941-6173`). This acts as soft schema evolution: new fields get defaults.

Migrations found:
1. **Legacy single file to dual slot**: `_migrate_legacy_save()` at `game_state.gd:6182-6193`. It runs only if `flag.txt` is missing and `user://save.cfg` exists. It decrypts the old file and writes it through `_player_store.save_config`. **Verified**
2. **Endgame data moved out of `[progress]`**: `_load_data` still reads the legacy keys `progress/endgame_snapshot`, `main_game_total_stats`, `main_game_round_stats` and the game ids (`game_state.gd:5991-5997,6082`). Then `_resolve_endgame_store()` (`:5041-5059`) either overrides them from `endgame.cfg` or, if `endgame.cfg` is missing and the values are non-empty, writes `endgame.cfg`. `_save_data` now writes those legacy keys as empty (`:5760-5765,5845`). **Verified**
3. **Rank activity, plain to encrypted**: `rank_activity_manager.gd:2300-2323`. **Verified**
4. **Color-challenge rule migration**: `_migrate_color_challenge_quiet_rule_mut()` is called at `game_state.gd:6158`. Its body was not analysed. **Verified** (call only)
5. **App-version tracking**: `ensure_install_version` / `resolve_version_upgrade` (`game_state.gd:4468-4500`, special handling for crossing `1.14.0` at `:4495`). They are called from `scripts/common/unikit_manager.gd:193-201`. **Verified**
6. **In-progress board snapshot versioning**: `ENDGAME_SNAPSHOT_VERSION = 2` (`game_state.gd:668`). A snapshot is only restored if its `version` matches and the required keys are present (`scripts/module/game/view/game_page.gd:2823-2835`). Otherwise it is discarded. `app_version` is stamped on save (`game_state.gd:4935,4954,4975`). **Verified**

---

## 5. What GameState persists (`[progress]` in `save_a.cfg`/`save_b.cfg`)

Writer: `_save_data()` at `game_state.gd:5708-5933`. Reader: `_load_data()` at `game_state.gd:5936-6174`. Every key is listed at lines 5710-5931. Grouped summary (**Verified**):

| Group | Keys (examples) | Lines |
|---|---|---|
| Core progress | `current_level`, `last_hard_level`, `tutorial_done`, `current_strategy` (difficulty strategy), `consecutive_clean_wins`, `last_level_clean_win`, `consecutive_fails`, `consecutive_retry_levels`, `retry_tracking_strategy` | 5710-5718 |
| Bank cursors per (size, rank, tier) | `bank_progress`, `main_bank_progress`, `lkmod_progress`, `sp_tt_progress`, `sp_tt_category_cursor`, `super_hard_anchor`, plus many selector-experiment cursors (`nl11701_shuffle_seed`, `nl_v6_*`, `regular_supply_*`, `single_region_supp_progress`, `climax_filter_progress`, `elo_aux_*`). The key format is `"%d_%d" % [size, rank]` with a `_H` suffix for the hard tier (`:4537,4543,4550,4557`). | 5719-5744 |
| ELO and difficulty rating | `elo_rating_r3..r5`, `elo_games_*`, `elo_init_*`, `elo_band_*`, `elo_group2_cohort`, `elo_active_rank`, `elo_active_puzzle_rating`, `elo_fish_consumed`, `elo_selected_pids`, `rating_selected_pids`, `elo_boost_state`, `elo_v2_*` | 5773-5794 |
| Tools / inventory | `tool_locate`, `tool_hint`, `tool_mouse`, `tool_draft`, `tool_undo`, `tool_use_counts`. Loading clamps counts to `0..TOOL_COUNT_MAX` (999999, `:218`). | 5766-5772, 6000-6007 |
| Lives / revive flags | There is no persistent lives counter. Flags: `has_used_revive_free`, `warn_life_shown`, `life_plus_first_done`, `today_revive_count`, `pre_cat_revived_this_level`. Board lives exist only in the endgame snapshot (`lives`, required at `game_page.gd:2828`). | 5746-5748, 5821, 5867 |
| Daily challenge | `daily_index`, `daily_completed_date`, `max_daily_date`, `daily_elapsed_sec`, `daily_beat_percent`, `daily_best_beat_percent`, `daily_started_date`, `daily_first_easy_date`, `daily_first_win_entry_date`, `daily_auto_mark_*` | 5750-5757, 5814, 5876-5877 |
| Streak-like counters in GameState | `golden_fish_streak_count`, `onefish_consecutive_*`, `chain_g3_streak`, `nl12305_r4_streak`, `bsz11802_stuck_streak`, `recent_win_counts_by_day`, `last_main_win_date`. The daily check-in streak is stored in `streak.cfg` instead (§2). | 5812-5813, 5847, 5892-5906, 5927 |
| Mini-modes | golden fish / onefish (`onefish_progress`, `_shuffle_orders`, `_cursors`, `_used_bits`, ...), color challenge (`cc_*`), pre-cat (`pre_cat_*`, `golden_fish_pre_cat_session`) | 5817-5829, 5892-5916 |
| Settings | `music_on`, `music_user_modified`, `sound_on`, `vibration_on`, `people_on`, `apply_locale`, `pattern_mode_on`, `rule_info_bar_collapsed` | 5797, 5800-5804, 5835-5836 |
| A/B and user-tag | `saved_ab_groups`, `saved_peek_ab_groups`, `persisted_user_tags`, `is_gamble_user`, `returnee_*` (frozen strategy and DDA for returnees) | 5853-5861, 5879-5880, 5888, 5918 |
| Sessions / analytics | `session_count`, `today_session_count`, `active_days`, `last_login_date`, `today_*` activity counters, `total_active_sec`, `today_date`, `first_open_time_ms`, `install_version`, `game_version_pre`, `grt_*` reported-event flags, `splash_durations` | 5795-5799, 5841-5852, 5862-5871, 5886-5887 |
| Rewards ledger | `pending_rewards`, `in_flight_awards`, `reward_history_ts`, `restored_today_count` | 5872-5875 |
| Retry / recent puzzles | `retry_puzzle_level`, `retry_puzzle_params`, `recent_puzzles` (each record carries bank-progress snapshots, `:4911-4920`) | 5815-5816, 5844 |
| Companion | `home_companion_data` (Dictionary) | 5931 |
| UI one-shot flags | rate-us, ATT guide, push guide counters, onboarding and red-dot dismissals, toast keys | various |

The in-progress board is stored in `endgame.cfg`, not in `[progress]`. Snapshot fields built at `game_page.gd:5823-5849` include `version`, `size`, `r`, `id`, `regionMap`, `solution`, `level`, `lives`, `placed_cats`, `marks`, `errors`, `last_action_local_date`, `bank_*`, `prefill_positions`, ELO fields, `style_vector`, `spRegion` and `kind`. **Verified**

Other modules persist their own state: rank activity (encrypted), robots, profile, streak, purchase/VIP, peekaboo and level-rec queue (§2).

---

## 6. When saves are written and loaded

| Event | Code | Notes |
|---|---|---|
| GameState load | `_ready()` at `game_state.gd:1117-1130`: create stores, then `_migrate_legacy_save()`, then `_load_data()`, then `DataSyncRegistry.register(self)` | Runs once at autoload startup. **Verified** |
| GameState save | `_save_data()` is called **write-through from every setter**: 186 call sites in `game_state.gd` (e.g. `set_current_level` at `:1150-1152`, `on_session_started` at `:1864-1872`, `advance_bank_index` at `:4542-4546`, `ensure_first_open_time` at `:1602-1609`). Each call rebuilds the whole `[progress]` section and writes to the alternate slot. | No timer and no batching. **Verified** |
| Endgame save | `_save_endgame()` (`:5003-5028`) runs immediately from `set_endgame_snapshot` / `set_locate_checkpoint` and similar (`:4932-4990`). `_request_save_endgame()` (`:5030-5033`) coalesces writes with a 0.5 s one-shot timer (`:1120-1124`). | **Verified** |
| App pause / close | `GameState._notification` (`:5062-5065`): on `NOTIFICATION_APPLICATION_PAUSED` or `NOTIFICATION_WM_CLOSE_REQUEST`, flushes a dirty endgame. `base_game_page.gd:2214-2218`: on focus out, saves the locate-priority checkpoint. `[progress]` needs no pause flush because writes are synchronous. | **Verified** |
| Other modules | Each calls its own `_save()` on change (rank `_save` at `rank_activity_manager.gd:2281`, profile `:890`, streak `:685`, robots `_persist` at `:772`, level-rec `_save` at `:346`) | **Verified** |
| Resets | `reset_all()` (`game_state.gd:6280-6521`) resets the fields in memory, then calls `_save_data()` and `_save_endgame()`, then emits `all_data_reset`. Purchase, peekaboo and account listen to that signal (`purchase_manager.gd:56`, `account_manager.gd:126`). `reset_for_account_delete()` (`:6264-6275`) keeps the SDK and anti-fraud fields listed in `_DELETE_PRESERVE_FIELDS` (`:6237-6258`, e.g. `_install_version`, `_first_open_time_ms`, `_saved_ab_groups`). | **Verified** |

---

## 7. Cloud sync

### 7.1 Components (**Verified**)
- `DataSyncRegistry` (`scripts/module/data_sync/core/data_sync_registry.gd:23-34`) holds the "savables". Each savable provides `cloud_save_id()`, `export_cloud_data()` and `merge_cloud_data()`. Four modules register:

| Block id | Module | Exported fields |
|---|---|---|
| `core` | GameState (`game_state.gd:1130,5601,5633-5644`) | `current_level`, `current_strategy`, `tool_locate`, `tool_hint`, `tool_draft`, `tool_mouse` (`CLOUD_TOOL_KINDS` at `:5621`), `companion_candy_total` (`scripts/module/home/core/home_companion_system.gd:25,258-263`). Retired keys are stripped from the block (`:28-32`; `data_sync_manager.gd:406-409`). |
| `profile` | ProfileService (`profile_service.gd:48,426-463`) | nickname (base64), avatar, frame, frames owned at or above the acquire threshold, costumes, owned avatars |
| `streak` | FeatureDailyStreak (`feature_daily_streak.gd:64,518-530`) | `current_streak`, `best_streak`, `last_checkin_date`, `last_checkin_minute`, `streak_start_weekday`, `reward_cycle_day` |
| `rank` | RankActivityManager (`rank_activity_manager.gd:144,2236-2241`) | `period_count`, `star_total` |

- `DataSyncApi` (`core/data_sync_api.gd:14-31`):
  - `GET /sync/v1/gamedata/meta`
  - `GET /sync/v1/gamedata`
  - `POST /sync/v1/gamedata`, body `{game_data: <JSON string>, schema_version: "1.0.0", sync_code}`. Paths are at `scripts/core/net/api_config.gd:58-59`; `SCHEMA_VERSION` at `core/data_sync_config.gd:10`.
- `HttpClient` signs each request: `md5(raw_body + ts + secret)` as `?timestamp=&sign=` (`http_client.gd:64-65`), with a Bearer token from `AuthManager.request_access_token` (`data_sync_manager.gd:494-501`).

### 7.2 Sync algorithm: `_do_sync` (`data_sync_manager.gd:208-299`) (**Verified**)
1. If not logged in (`:210-212`) or offline (`:215-217`), skip. Guest sessions count as logged in (see 7.4).
2. If `_cloud_sync_code >= 0` (already synced in this process), call `fetch_meta`. If the server's `sync_code` equals the cached one, nothing is downloaded. If it differs, download and merge. A cold start always downloads, because `_cloud_sync_code` starts at -1 (`:44`) and is never persisted.
3. `CODE_NO_SAVE` (2001) marks a first upload.
4. If the canonical JSON of the local root equals `_last_cloud_root`, the upload is skipped (`:287-291`).
5. Otherwise, upload with `sync_code = cloud + 1` (`:294`). On `CODE_SYNC_CODE_TOO_LOW` (2003) it re-downloads, merges and retries, up to 3 times (`:302-344`). This is optimistic concurrency.
6. `_build_root()` (`:400-412`) starts from `_last_cloud_root`, so unknown blocks or keys from other app versions pass through unchanged.

### 7.3 Conflict resolution (**Verified**)
- `_build_merge_ctx` (`:463-475`):
  - `force == "cloud"` or `"local"` means the player chose (`by_player_choice = true`).
  - Otherwise the first savable with `is_cloud_ahead` decides. Only GameState has it: `int(cloud.current_level) > _current_level` (`game_state.gd:5608-5609`). So the default rule is: **cloud wins iff the cloud level is strictly higher.**
- Merge per block:
  - **core** (`game_state.gd:5652-5706`): if `use_cloud`, it overwrites `current_level`, `current_strategy` and the four tool counts (clamped through `_write_tool_field`, `:2658-2669`) plus the companion candy. It marks the tutorial done if level > 1, saves, and emits `cloud_progress_restored`. Otherwise it changes nothing locally, and the local values are uploaded.
  - **profile** (`profile_service.gd:469-477`) and **rank** (`rank_activity_manager.gd:2249-2274`): overwrite only if `use_cloud`.
  - **streak** (`feature_daily_streak.gd:537-585`): on a player choice it follows that choice. Otherwise it always field-merges via `StreakData.resolve_merge(local, cloud, local_jdn, cloud_jdn)`. **Inferred**: a date-based merge (body not analysed).
- Player prompt: `AccountManager._arbitrate_merge` (`scripts/module/account/account_manager.gd:689-720`) returns `defer` and sets `_pending_conflict` when all of these hold:
  - `allow_prompt` is true (startup, login and logout-to-guest flows only);
  - the A/B flag `app_login` equals `VALUE_LOGIN_WITH_SELECT` (`scripts/module/abtest/config/app_login_config.gd:43-44`);
  - the cloud and local (level, total items) differ (`account_manager.gd:740-768`).

  The UI then calls `apply_progress_choice` (`:224-241`), which re-syncs with `force` = choice. The suggested option is cloud if the cloud level is higher (`:768`).

### 7.4 Sync triggers (**Verified**)
| Trigger | Code |
|---|---|
| Cold start: session ready (guest or restored SDK session), `allow_prompt=true` | `account_manager.gd:654-661`; bootstrap at `scripts/common/auth_manager.gd:247-281` (logs in as guest if the SDK has no session) |
| Later session restored | `account_manager.gd:662` |
| Third-party login (google/facebook/apple, `scripts/module/account/model/account_define.gd:8-14`): first resets the baseline, then syncs with prompt | `account_manager.gd:683-685` |
| Logout, then guest re-login, then sync with prompt | `account_manager.gd:376-382` |
| Every 10 level settlements (`_LEVEL_SYNC_INTERVAL`) | `account_manager.gd:88,507-514` |
| Profile saved | `:517-518` |
| Streak revive, companion presentation/reward, rank tier change, late-registered savable | `feature_daily_streak.gd:378`, `home_companion_service.gd:214,299`, `rank_activity_manager.gd:2295`, `account_manager.gd:521-523` |
| **No** sync on app pause or quit | No pause handler calls `request_sync`. Up to 9 settled levels can be unsynced. |

Sync is always enabled in `rel` builds (`data_sync_manager.gd:79-82`).

---

## 8. Reinstall / clear data / backup

**Android backup configuration** (read from `D:\research2\splits\base.apk` and `D:\research2\Meowdoku (1).apk`, which have identical manifests; versionName 1.23.0, targetSdk 36). **Verified** at the binary-XML level:
- The `<application>` element has `allowBackup="false"`, `fullBackupContent=@0x7f160002` and `dataExtractionRules=@0x7f160004`. The resource IDs were not resolved to file names.
- `res/xml/data_extraction_rules.xml`: `<cloud-backup>` and `<device-transfer>` each exclude `sharedpref/appsflyer-data`. `res/xml/backup_rules.xml` and `appsflyer_backup_rules.xml` exclude the same. `luid_backup_rule.xml` excludes `sharedpref/sp_lxuid.xml`.
- **Inferred** (Android semantics): with targetSdk ≥ 31, `allowBackup="false"` disables Google cloud backup. It does **not** disable device-to-device (D2D) transfer, which follows `dataExtractionRules`. The device-transfer rules exclude only the AppsFlyer prefs, so the `files/` domain (all `user://` saves) and most SharedPreferences **may migrate during a D2D phone transfer**. A plain uninstall/reinstall, or "Clear data", leaves nothing locally.

**After reinstall or clear data** (**Verified** from code, except where marked):
- Lost locally: every `user://` file in §2. That includes all of `[progress]`: ELO, bank cursors, daily challenge state, settings, A/B groups, sessions, rewards ledger, in-progress board, robots, purchase cache, peekaboo, rank details beyond the stars and period, and so on. Native prefs are also lost (`first_open_time`, LX device id and session). `ensure_first_open_time` then records a new time (`game_state.gd:1602-1609`).
- Restorable from the cloud: only the blocks in 7.1:
  - core: level, strategy, 4 tool counts, candy;
  - profile;
  - streak core fields;
  - rank `period_count` and `star_total`.

  This needs the player to reach the same server account:
  - **Third-party login** (google/facebook/apple): login runs `_sync_after_login`. Because a fresh install has `current_level = 1`, any cloud level above 1 counts as "ahead", so the cloud wins by default. If the A/B progress-select flag is on and the values differ, the player is asked instead.
  - **Guest-only player**: the startup guest login uses the LX SDK `device_id`. If the native SDK regenerates that id after a reinstall, the player gets a new empty anonymous account, and the old cloud save is unreachable. Whether the device id survives a reinstall is decided in Java/native code, so it is **Unknown**. The `luid_backup_rule.xml` exclusion of `sp_lxuid.xml` suggests the UniKit luid is deliberately kept out of backups (**Inferred**).
- Restoration timing: during the startup sync, after `AuthManager` bootstrap. `AccountManager.await_startup_settled(timeout_ms)` (`account_manager.gd:528-532`) lets the UI wait for it. Without the auth plugin (editor), startup is marked settled immediately and no sync runs (`:138-142`).
- Purchases and VIP: `purchase.cfg` is lost, and the comment at `purchase_manager.gd:91` indicates the store is queried at cold start to restore subscription state (**Inferred**).
- Account deletion: `start_delete_account`, then `_wipe_local_and_recreate_guest` (`account_manager.gd:417-490`), which runs `GameState.reset_for_account_delete()` (keeps the SDK and anti-fraud fields), clears the sync baseline and creates a new guest. If the server reports the account deleted (code 1003), `confirm_account_deleted` (`:581-609`) wipes local data and quits the process.

---

## 9. Flow diagram

```mermaid
flowchart TD
    A[App start: GameState._ready game_state.gd:1117] --> B{flag.txt exists?}
    B -- no, save.cfg exists --> M[_migrate_legacy_save :6182 decrypt save.cfg -> save_config]
    B -- yes --> L
    M --> L[_load_data :5936 -> SaveStore.load_config]
    L --> L1{primary slot per flag decrypts? MD5 ok}
    L1 -- yes --> P[apply progress keys, defaults for missing]
    L1 -- no --> L2{backup slot ok?}
    L2 -- yes --> P
    L2 -- no --> L3{legacy save.cfg ok?}
    L3 -- yes --> P
    L3 -- no, after 3 attempts --> D[defaults = new player]
    P --> E[_resolve_endgame_store :5041 endgame.cfg]
    D --> E
    E --> R[DataSyncRegistry.register core]

    subgraph Write path
      S1[any setter] --> S2[_save_data :5708 build progress section]
      S2 --> S3[SaveStore.save_config: write other slot .tmp encrypted]
      S3 --> S4[reload tmp to verify] --> S5[rename tmp -> slot] --> S6[write flag A/B]
      S7[board change] --> S8[_save_endgame / 0.5s coalesce] --> S9[endgame.cfg atomic]
      S10[PAUSED / WM_CLOSE] --> S8
    end

    subgraph Cloud sync DataSyncManager._do_sync :208
      C0[triggers: startup/login/logout-guest, every 10 levels, profile, streak, rank, companion] --> C1{logged in and online?}
      C1 -- no --> CX[skip]
      C1 -- yes --> C2[meta or download /sync/v1/gamedata]
      C2 --> C3{arbiter: prompt? A/B app_login select and diff}
      C3 -- defer --> C4[player chooses local or cloud -> re-sync with force]
      C3 -- default --> C5[use_cloud = cloud.current_level > local]
      C5 --> C6[merge_cloud_data per block: core, profile, streak, rank]
      C4 --> C6
      C6 --> C7[_save_data etc. local write]
      C7 --> C8{local root == last cloud root?}
      C8 -- yes --> C9[skip upload]
      C8 -- no --> C10[POST sync_code+1, retry on 2003 up to 3x]
      C10 --> C11[data_sync_state.cfg remote_root]
    end
    R --> C0
```

---

## Unknowns

1. **Native persistence**: the exact SharedPreferences files and keys (`unikit_meowdoku`/`first_open_time`, LX `device_id`, session tokens, `sp_lxuid.xml`), and whether the LX `device_id` survives an uninstall (for example, derived from ANDROID_ID versus a random UUID). This decides whether guest-only players can recover their cloud save after a reinstall. Java is not readable from `recovered/`.
2. **Server-side behaviour**: how the server handles `schema_version` (`CODE_SCHEMA_TOO_LOW` 2002 is defined at `api_config.gd:74` but not handled in `data_sync_manager.gd`), retention, and whether a guest account can be recovered by device.
3. **Godot crypto details** are from engine knowledge, not verified against the exact 4.6 binary: AES-256-CFB, key = hex(MD5(pw)), random IV, MD5 integrity header.
4. Which of `backup_rules.xml` / `appsflyer_backup_rules.xml` / `luid_backup_rule.xml` the resource ID `@0x7f160002` refers to (`resources.arsc` was not resolved). OEM behaviour of D2D transfer for `files/`.
5. The bodies of `StreakData.resolve_merge` and `_migrate_color_challenge_quiet_rule_mut` were not analysed.
6. Whether `DirAccess.rename_absolute` overwrites an existing destination atomically on every target platform. **Inferred** yes on Android (POSIX `rename`).
7. Whether `purchase_manager` actually re-queries the store at cold start (only the log message at `:91` was seen).
8. Unused legacy files (`user://save.cfg`, `user://rank_activity.cfg`) are never deleted. It is not known whether any other code cleans them up (none was found by grep).
