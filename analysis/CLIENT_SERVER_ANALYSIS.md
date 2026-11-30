# Meowdoku: Client–Server Boundary (GDScript layer)

Scope: static reading of the GDRE-recovered GDScript project at `D:\research2\recovered\`. All paths below are relative to `recovered/`. Line numbers come from the recovered files, which have comments stripped. No network request was made. The Java/Kotlin/ObjC native SDKs were not decompiled for this document, so anything that happens inside a native plugin is described only as far as the GDScript call and callback show it.

Labels:
- **Verified**: read directly in the cited code.
- **Inferred**: a reasonable conclusion from the code that is not directly shown.
- **Unknown**: cannot be settled from the client.

Secrets: static keys and secrets are present in several files. Their **locations** are listed below. Their **values are deliberately not reproduced**.

---

## 0. Headline findings

1. **Only two GDScript HTTP stacks exist.** A grep for `HTTPRequest`, `HTTPClient.new`, `StreamPeerTCP/TLS`, `WebSocket`, `PacketPeerUDP` and `TCPServer` across `scripts/` and `addons/` finds `HTTPRequest.new()` in exactly two runtime files: `scripts/core/net/http_client.gd:76` and `scripts/module/level_rec/net/rec_http.gd:59`. **Verified**
2. **Three runtime request types in total**, all to `*.dailyinnovation.biz`:
   - `GET /sync/v1/gamedata/meta`
   - `GET /sync/v1/gamedata`
   - `POST /sync/v1/gamedata`
   - `POST /meowdoku/v1/dispatch/rec/question/next` on the rec host

   `/account/v1/info` is declared but never used. **Verified**
3. **Request signing**: a query-string `sign` = `md5(raw_body + timestamp + static secret)`. The secret is a hard-coded constant at `scripts/core/net/api_config.gd:41` and is also handed to the native auth SDK (`scripts/common/auth_manager.gd:253`). The secret ships inside the client, so the signature cannot authenticate the client. It only guards against casual tampering and replay. **Verified** (mechanism); the server's checks are **Unknown**.
4. **Every other integration is a native bridge**:
   - ads
   - A/B and remote config
   - analytics
   - purchases
   - login/token
   - push
   - Helpshift
   - Crashlytics
   - user tags
   - AppsFlyer
   - review

   GDScript only calls `Engine.get_singleton(...)` methods and listens to signals. **Verified**
5. **Leaderboard / rank activity is entirely local.** Opponents are robots simulated by `RobotService`. The only things that leave the device are (a) analytics events (`rank_start`, `rank_data`, the latter including the player's nickname/avatar/frame), and (b) `rank.period_count` and `rank.star_total` inside the cloud save blob. **Verified**
6. **No purchase validation against a game server is visible in GDScript.** The game calls `complete_purchase(..., RESULT_COMPLETE)` straight from the native success callback, and `is_purchase_custom_verify` stays at its default `false`. Any validation happens in native UniKit or the store. **Verified** (client); validation itself **Unknown**.
7. **Cloud save is client-authoritative JSON.** The client uploads its own state (level, tool counts, streak, profile, rank stars) as a JSON string, with a `sync_code` used for optimistic concurrency. Whether the server sanity-checks it is **Unknown**.

---

## 1. Network requests made from GDScript

### 1.1 Shared configuration — `scripts/core/net/api_config.gd`

| Item | Value / behaviour | Lines | Label |
|---|---|---|---|
| App id header | `com.oakever.meowdoku` | 13 | Verified |
| Platform | `"ios"` if `OS.has_feature("ios")`, otherwise `"android"` | 15-16 | Verified |
| Main API host | prod `https://meowdoku-api.dailyinnovation.biz`, dev `https://meowdoku-api-dev.dailyinnovation.biz` | 19-24 | Verified |
| Prod/dev switch | prod when feature tag `rel` **or** `pre` is set; otherwise dev | 26-27 | Verified |
| Rec API host | prod `https://meowdoku-rec-api.dailyinnovation.biz`, dev `https://meowdoku-rec-api-dev.dailyinnovation.biz` | 31-36 | Verified |
| Signing secret | **static string constant present** (value not reproduced); returned by `sign_secret()` | 41-44 | Verified |
| `luid()` | `UniKitManager.get_luid()`, a native Learnings user id | 47-48 | Verified |
| `device_id()` | `AuthManager.get_device_id()`, from the LXAuth native `get_device_id` | 54-55 | Verified |
| Paths | `PATH_SYNC_GAMEDATA="/sync/v1/gamedata"`, `PATH_SYNC_GAMEDATA_META="/sync/v1/gamedata/meta"`, `PATH_ACCOUNT_INFO="/account/v1/info"`, `PATH_REC_QUESTION_NEXT="/meowdoku/v1/dispatch/rec/question/next"` | 58-62 | Verified |
| Business codes | 0 OK, 1003 account deleted, 1004/1005 access token invalid/expired, 1006 sign invalid, 1007 timestamp expired, 1008/1009 refresh token invalid/expired, 2001 no save, 2002 schema too low, 2003 sync code too low | 65-75 | Verified |
| `PATH_ACCOUNT_INFO` usage | Grep finds only the declaration; no GDScript caller. It may be used by the native LXAuth SDK, which receives the same `base_url` (section 3.3). | 60 | Verified (unused in GDScript); native use **Unknown** |
| `CODE_SCHEMA_TOO_LOW` (2002) | Declared, but no client branch handles it (it falls through to the generic "give up" paths) | 74 | Verified |

### 1.2 `HttpClient`: main-API transport — `scripts/core/net/http_client.gd`

Used only by `DataSyncManager`. The instance is created at `scripts/module/data_sync/data_sync_manager.gd:63-66`. A cheat command creates one purely to print headers (`scripts/module/cheat/cheat_commands.gd:3671-3676`, cheats disabled under `rel`: `cheat_commands.gd:33-34`). **Verified**

**`request_json(method, path, body, bearer)` (38-55)**
- **Offline short-circuit**: if `UniKitManager.is_online()` is false, returns `ApiResponse.net_fail("offline")` without sending (39-40). `is_online()` is native `NativeUtilPlugin.isOnline()` (`scripts/common/native_util_manager.gd:62-65`). **Note**: that function returns `true` when the plugin is missing. **Verified**
- **Body**: JSON-stringified only for non-GET methods with a non-empty body (42-44). **Verified**
- **One retry**: if the server answered with business code 1006 (sign invalid) or 1007 (timestamp expired), and the server-time offset learned from the response `Date` header differs by ≥3 s from the offset used to sign (`_CLOCK_SKEW_RETRY_THRESHOLD_SEC=3`, line 20), the request is re-sent once with the corrected offset (50-54). There is no other retry. **Verified**

**`_send` (59-109)**
- Timestamp: `ts = unix_now + _server_time_offset_sec` (60-63).
- Signature: `sign = md5(raw_body + str(ts) + sign_secret())` (64). For GETs `raw_body` is `""`, so the sign covers only ts+secret. The path and Authorization token are **not** covered.
- URL: `base_url + path + "?timestamp=<ts>&sign=<md5>"` (65).
- Auth header: `Authorization: <token>` is added when a bearer is supplied (68-69). The client adds no `Bearer ` prefix. Whether the native token string already contains one is **Unknown**.
- Logging: every request is `print`ed with path, ts, offset, the sign and bearer length (72-74), regardless of build type. Response code/message is also printed (107).
- Timeout: `HTTPRequest.timeout = 10.0 s` (`_TIMEOUT_SEC`, 17; applied 77).
- Transport failure (`result != RESULT_SUCCESS`) → `net_fail` (94-95). `request()` error → `net_fail` (80-83).
- Response is parsed as the envelope `{ "status": { "code": int, "message": str }, "data": {…} }`. A missing or invalid status gives code −1, and non-dict data gives `{}` (97-104). The HTTP status code is recorded but **not** used for decisions (109); only `status.code` matters. **Verified**
- Server time calibration: `_calibrate_offset` parses the `Date` response header (IMF-fixdate via `HttpDate.parse_imf_fixdate`) and stores `server_unix - local_unix` (112-126). This runs even on transport failure (93 precedes 94). The static `calibrated_unix_time()` (28-31) has **no caller** in the project (grep). **Verified**

**Common headers `_common_headers()` (129-152)**

| Header | Source |
|---|---|
| `Content-Type` | `application/json` |
| `app` | `com.oakever.meowdoku` |
| `app-version` | `UniKitManager.get_version_name()` → `NativeUtilPlugin.getVersionName()` |
| `country` | `UniKitManager.get_ab_country()` → `UniKitPlugin.getAbCountry()` |
| `platform` | `ios` / `android` |
| `user-agent` | `"<platform> com.oakever.meowdoku/<ver>"` |
| `learnings-id` | `UniKitPlugin.getLearningsId()` |
| `device-id` | LXAuth `get_device_id` |
| `luid` | `UniKitPlugin.getLuid()` |

These values are printed only in debug builds (139-140). **Verified**

`ApiResponse` (`scripts/core/net/api_response.gd`):
- `is_ok()` = transport ok **and** `code==0` (34-35).
- `net_fail` keeps `ok=false`, `code=-1` (39-42).
- `received` sets `ok=true` (46-55).

**Verified**

### 1.3 Cloud save sync — `DataSyncApi` + `DataSyncManager`

Endpoints (`scripts/module/data_sync/core/data_sync_api.gd`):

| Call | Method + path | Body | Auth | Lines |
|---|---|---|---|---|
| `fetch_meta` | `GET /sync/v1/gamedata/meta` | none | Authorization = access token | 14-15 |
| `download` | `GET /sync/v1/gamedata` | none | Authorization | 18-19 |
| `upload` | `POST /sync/v1/gamedata` | `{ "game_data": <JSON string>, "schema_version": "1.0.0", "sync_code": int, ["extra_info": str] }`. `extra_info` is never passed by the manager. | Authorization | 23-31 |

`schema_version` = `DataSyncConfig.SCHEMA_VERSION = "1.0.0"` (`scripts/module/data_sync/core/data_sync_config.gd:10`). **Verified**

**Expected responses, as parsed** (all **Verified** client parsing; server semantics **Unknown**):
- meta: `data.sync_code` (int) when `code==0`; `code==2001` means no save exists (`data_sync_manager.gd:249-253`).
- download: `data.game_data` (a JSON *string*) and `data.sync_code` (int) (`:373-391`, `:444-460`).
- upload: business code only. 0 = accepted. 2003 = "sync code too low", which makes the client re-download, merge and retry with `cloud_code+1` (`:317-329`).

**Token acquisition.** `_fetch_bearer(force_refresh)` calls `AuthManager.request_access_token` → `LXAuth.get_access_token_async` → native (`data_sync_manager.gd:494-501`; `scripts/common/auth_manager.gd:422-441`; `addons/lxlogin/scripts/lx_auth.gd:200-214`). Token timeout is 12 s (`auth_manager.gd:120`). **Verified**

**Algorithm `_do_sync` (`data_sync_manager.gd:208-299`)** **Verified**
1. Abort if `AuthManager.is_logged_in()` is false (210-212). Abort if offline (215-217). Abort if no token (227-229).
2. If a cached `_cloud_sync_code >= 0`, call meta (237-238):
   - on 1004/1005, refresh the token once and retry (239-243);
   - transport failure → fail `meta_net` (244-245);
   - 2001 → first upload (249-250);
   - same sync_code → skip download (254-256);
   - different → download and merge (258-265);
   - 1003/1008/1009 → `account_credential_invalid` (266-267, 480-491).
3. If there is no cached code (always true right after a cold start, because `_cloud_sync_code` starts at −1 (44) and only `remote_root`, not the code, is persisted (515-526)), download and merge directly (270-279).
4. If the local root canonically equals the last cloud root, skip the upload (287-291). Otherwise upload with `cloud_code+1` (294-299).
5. `_upload` loop, `_MAX_CONFLICT_RETRY=3` (29, 302-344):
   - 0 → success;
   - 2003 → download/merge/retry;
   - 1004/1005 → refresh token/retry;
   - 1006/1007 → give up (335-338; the HttpClient already retried once for clock skew);
   - credential codes → report;
   - anything else → give up.
6. The full upload JSON is `print`ed (307), as are the downloaded `game_data` (374, 417) and the merged local state (439-440).

**Error / offline handling.**
- Failures emit `data_sync_failed(reason)` (196).
- There is no timer-based retry. The next trigger event (below) retries naturally ("靠下次事件重试", 216).
- Concurrent requests are coalesced into one pending request (151-152, 172-183, 201-203).
- `sync_once` waits up to 30 s for an in-flight sync (32, 161-168).

**Verified**

**Enable switch** (79-91):
- always on in `rel`;
- otherwise a cheat file `user://data_sync_cheat.cfg` can override it;
- off in the editor;
- on in dev/pre exports.

**Verified**

**Triggers** (all **Verified**):

| Trigger | Where |
|---|---|
| Startup after the auth session is ready (`startup`, allow_prompt) | `scripts/module/account/account_manager.gd:635-662` |
| After a third-party login (`login`) | `account_manager.gd:683-685`, `:317-318` |
| After logout + guest re-login (`logout_guest`) | `:376-382` |
| Session restored (`session_restored`) | `:662` |
| Player's progress choice (`progress_choice`, force local/cloud) | `:244-247` |
| Every 10th settled level (`_LEVEL_SYNC_INTERVAL=10`) | `:88`, `:507-514` |
| Profile saved | `:517-518` |
| Late savable registered | `:521-523` |
| Streak revive | `scripts/module/daily_streak/core/feature_daily_streak.gd:378` |
| Home companion presentation/reward | `scripts/module/home/home_companion_service.gd:214`, `:299` |
| Rank tier star change | `scripts/module/rank_activity/rank_activity_manager.gd:2295` |

The startup sync additionally depends on native `luid_ready` (`auth_manager.gd:188`, `:198-227`). If luid never arrives, there is no login or sync for the whole session (warning at 214-217). **Verified**

**Payload `game_data`**: the JSON of `{ <cloud_save_id>: { … } }` built from the savables registered in `DataSyncRegistry` (`data_sync_registry.gd:23`; `_build_root` `data_sync_manager.gd:400-412`). **Verified**

| Block id | Owner | Fields exported | Lines |
|---|---|---|---|
| `core` | GameState | `current_level`, `current_strategy`, `tool_locate`, `tool_hint`, `tool_draft`, `tool_mouse`, plus `companion_candy_total` (retired companion keys are erased) | `scripts/module/game_state/game_state.gd:1130`, `5601-5644`; `scripts/module/home/core/home_companion_system.gd:25-32` |
| `profile` | ProfileService | `nickname` (prefixed base64 of UTF-8), `avatar_id`, `frame_id`, `identity_customized`, `owned_frames`, `frame_form`, frame-tier flags, `costume_id`, `costume_trials`, `costume_unlock_day`, `costume_unlock_id`, `costume_tutorial_shown`, `owned_avatars`, `costume_owned` | `scripts/module/profile/profile_service.gd:48`, `426-463` |
| `streak` | StreakManager | `current_streak`, `best_streak`, `last_checkin_date`, `last_checkin_minute`, `streak_start_weekday`, `reward_cycle_day` | `feature_daily_streak.gd:64`, `518-530` |
| `rank` | RankActivityManager | `period_count`, `star_total` | `rank_activity_manager.gd:144`, `2236-2241` |

**Merge policy (client-side).**
- `MergeContext.use_cloud` is set by the player's choice or by `GameState.is_cloud_ahead` (cloud `current_level` > local) (`data_sync_manager.gd:463-475`; `game_state.gd:5608-5609`).
- GameState and Rank overwrite local state only when `use_cloud` is set (`game_state.gd:5662-5663`; `rank_activity_manager.gd:2251-2252`).
- Conflict UI: `AccountManager._arbitrate_merge` defers the merge and raises a progress-select dialog when the A/B flag `app_login` enables it and the level/item totals differ (`account_manager.gd:689-720`, `740-768`).

**Verified**

**Account/credential consequences.**
- Server code 1003 makes the client show a notice, wipe local data and quit (`account_manager.gd:537-609`; `OS.kill` on iOS, `get_tree().quit()` otherwise, 606-609).
- Codes 1008/1009 on a guest session trigger a silent guest re-login (569-572).

**Verified** (client reaction).

### 1.4 Level recommendation — `RecHttp` / `RecApi` / `LevelRecManager`

**Endpoint**: `POST https://meowdoku-rec-api(.dev).dailyinnovation.biz/meowdoku/v1/dispatch/rec/question/next?timestamp=<ts>&sign=<md5>` (`scripts/module/level_rec/net/rec_http.gd:37-40`, `:63`; `scripts/module/level_rec/core/rec_api.gd:32`). **Verified**

**Transport differences from HttpClient** (`rec_http.gd`) — all **Verified**:
- Timeout is 15 s (9).
- The signature uses the **raw local clock**, with no server-time offset (38-39), and there is **no retry**.
- There is **no Authorization header**; identity is carried only by the headers below.
- The full URL, all headers and the body (history array elided) are `print`ed on every request in all builds (45-57). The raw response is printed when code≠0 (89-90).
- Headers are identical to HttpClient's (95-127). In addition:
  - `x-debug-entry: <static value>` is sent only on `dev` or `pre` feature builds (129-130). The constant is at line 12 and its value is not reproduced.
  - In the **editor only**, empty version/country and the learnings-id/device-id/luid values are replaced by hard-coded override identifiers (18-22, 105-115). These are static device/user identifiers present in the file (values not reproduced).
- Offline returns `{ok:false, message:"offline"}` without sending (33-35).

**Gate** (`scripts/module/level_rec/level_rec_manager.gd:232-255`) — **Verified**:
- `ABTestManager.normal_level.is_server_rec_active()` must be true. That means the group value is one of the V3/V4 active/standby groups (`scripts/module/abtest/config/normal_level_config.gd:946-953`). The control group makes **zero network calls** (log text at 236).
- Current level ≥ 20 (`MIN_PREFETCH_LEVEL_V2`, 26).
- No request already in flight.
- Queue remaining ≤ 10 (`PREFETCH_THRESHOLD`, 17).
- Non-empty device-id outside the editor (269-271).

**Triggers**: AB values reloaded for `normal_level`, auth session ready, account switched, a level won, history recorded (when not waiting for settlement), each dequeue (69-100, 120-130, 153-161). **Verified**

**Request body** (`level_rec_manager.gd:311-342`; `rec_api.gd:58-82`; strategy additions `scripts/module/gameplay/selector/strategy/level_selection_strategy.gd:50-57`, `nl_11923_strategy.gd:106-113`, `nl_12310_strategy.gd:64-68`) — **Verified**:

| Field | Content |
|---|---|
| `request_id` | `"rec-<unix>-<randi>"` |
| `user_id` | luid, else learnings-id, else `""` |
| `decision_size` | `0` |
| `decision_ts_s` | local unix seconds |
| `recent_history_normalized_raw_facts` | up to 100 records (`rec_history_store.gd:7`), each with `exact_qid`, `level`, `end_ts_s`, `game_type` (normal/golden_fish only), `result`, `duration_seconds`, `fail_times`, `restart_times`, `hint_used_total`, `locate_used_total`, `draft_used_total`, `mouse_used_total`, `pre_cat_positions`, optional `progress_state`, `session_position`, plus `interval_seconds` added at send time (`scripts/module/game/level_ops.gd:75-109`; `rec_api.gd:73-82`) |
| `extra_values` | opaque dict echoed back from the previous response (`rec_level_queue.gd:135-136`) |
| `rtained_assignments` | sic, key spelled with that typo (`rec_api.gd:10`). A list of `{qid, play_state}` for the previous batch (`rec_level_queue.gd:77-91`) |
| `ab_group` | `"treatment"` |
| `ab_test_group_id` | normal_level group value as a string |
| `model_name` | strategy's rec model name |
| `next_has_pre_cat` | bool (true only for some strategies, based on the pending pre-cat state) |

**Response, as parsed** (`rec_api.gd:15-55`): envelope `status.code`/`status.message`, then `data.levels` (Array), `data.extra_values` (Dict), `data.dispatch_status` (str), `data.fallback_reason` (str). Each level dict is mapped by `ServerProvider.build_entry` (`scripts/module/gameplay/selector/provider/server_provider.gd:37-…`):
- `region_map`, `solution`, `size`, `seed`, `steps`, `r`, `r1`…`r5`;
- `qid`, parsed as `size_source_strategy_idx_transform`;
- `impression_id`, `rhythm_state`, `selection_status`, `is_explore`, `intended_optimal_qid`.

**Verified**

**Client-side validation of server puzzles.**
- Each queue head is checked with `FinalLevelValidator.validate` and `PuzzleDeduplicator.inspect` before reuse (`level_rec_manager.gd:382-398`).
- Invalid puzzles are reported only through `push_error("INVALID_REC_PUZZLE …")` (402-424). This is a local log; whether native Crashlytics captures `push_error` is **Unknown**.
- On failure or an empty result the prefetch simply logs and returns (293-301). Strategies fall back to the local bank when the queue is empty (`nl_11923_strategy.gd:336-371`, `:443`).

**Verified**

**Persistence**: queue and history are saved in an encrypted `SaveStore` at `user://save_store/rec_state.cfg` (13, 50, 346-356), using the GameState save password (a static constant present at `scripts/module/game_state/game_state.gd:17`; value not reproduced). **Verified**

**Debug path**: the cheat `rec` command calls `RecProbe.run`, which sends the same POST with synthetic history (`scripts/module/debug/rec_probe.gd:39-54`; `cheat_commands.gd:3218-3219`). Cheats are not registered in `rel` builds (`cheat_commands.gd:33-34`). **Verified**

### 1.5 Editor-only requesters (not shipped as runtime traffic)

`addons/unikit/editor/bi_config/*`. Every file starts with `@tool` (e.g. `bi_http.gd:1`, `requesters/abtest_requester.gd:1`). They are wired only through an `EditorInspectorPlugin` registered by the editor plugin (`addons/unikit/editor/plugin.gd:21-22`). The transport is `OS.execute("curl", …)` on the developer's machine (`bi_http.gd:14-28`), not `HTTPRequest`. No file under `scripts/` references `UniKitBIHttp` or `UniKitBIConfig*` (grep). **Verified: editor-only.**

| Requester | URL template | Purpose | Lines |
|---|---|---|---|
| abtest | `https://api[-test].learnings.ai/pm/abtest/v6.1/production/<productionId>/params?versionCode=0&expOriginType=A` | saves bundled `abtest_config.json` / `ABTest[_Debug].json` | `requesters/abtest_requester.gd:8-23` |
| adconfig | `https://api[-test].learnings.ai/adconfig/v6/production/<id>/strategies` or `v7/.../fallback/strategies`, `?apiKey=<static>` | bundled ad config | `requesters/adconfig_requester.gd:34-40` |
| usertag | `https://api.learnings.ai/usertag/low_perf_devices/<id>?apiKey=<static>` (iOS only), header `x-learnings-caller` | `UserTagLowPerfDevice.json` | `requesters/usertag_requester.gd:8-23` |
| skadnetwork | AppLovin/Vungle/Chartboost/Pubmatic/Unity/Fyber SKAdNetwork lists | iOS plist ids | `requesters/skadnetwork_requester.gd:7-12` |

Static API keys: `APIKEY_ADCONFIG_IOS`, `APIKEY_ADCONFIG_ANDROID` and `APIKEY_USERTAG` are present at `addons/unikit/editor/bi_config/bi_config_requester.gd:20-22` (values not reproduced). The `low_perf_devices` URL appears **only** in this editor file. Runtime scripts read only the resulting tag (e.g. `low_perf_device` in the cheat dump list, `scripts/module/cheat/cheat_commands.gd:3864`). **Verified**

### 1.6 Non-HTTP outbound actions from GDScript

`OS.shell_open` opens ToS/Privacy pages in the system browser:
- `https://oakevergames.com/tos.html` and `pp.html`, localised via native `getLocalizedPrivacyUrl`;
- called from `scripts/module/purchase/view/purchase_page.gd:785,791`, `scripts/module/setting/view/setting_page.gd:620-629` and `scripts/module/splash/view/privacy_dialog*.gd`.

These are not app traffic. **Verified**

---

## 2. Remote configuration and A/B testing

**How values reach GDScript.**
- Native `UniKitPlugin` emits `abtest_init(params_json)`, `abtest_updated(update_type, user_info_json)`, `abtest_remote_config_ready`, `abtest_locsrv_result(success)` (`addons/unikit/scripts/unikit.gd:47-49, 75, 317-329`).
- These are re-emitted through `UniKitAbTestModule` (`addons/unikit/scripts/modules/unikit_abtest_module.gd:4-12`) and `UniKitManager` (`scripts/common/unikit_manager.gd:178-181`) to `ABTestManager` (`scripts/module/abtest/abtest_manager.gd:388-393`).

**Verified**

**Value reads are synchronous native getters**: `getAbString/getAbInt/getAbFloat(key, default)`, `getAllAbExperimentsJson`, `getExperimentValue`, `getAbCountry`, `getAbGroupId`, `getAbDyeingTag`, etc. (`unikit_abtest_module.gd:21-158`). If the plugin is absent, every getter returns the supplied default. **Verified**

**"Dyeing" (exposure marking)**: `AbConfigBase.dye()` → native `dyeAbTest(key)` (`scripts/module/abtest/config/ab_config_base.gd:229-231`; `unikit_abtest_module.gd:36-39`). It is called at many lifecycle points (`abtest_manager.gd:1054-1203`). Whether native sends an exposure event is **Inferred** (typical for Learnings AbCenter) and **Unknown** in detail.

**Startup sequencing** (`abtest_manager.gd:864-893`):
- Called from the launcher right after `UniKit.initialize` (`scripts/module/ui/panel/launcher.gd:194-197`).
- Waits for `abtest_init`, then waits up to 2.0 s for `abtest_remote_config_ready` (`_REMOTE_WAIT_TIMEOUT_SEC`, 250). After that it proceeds on local/bundled config (872-877).
- `_await_ready` **ignores its timeout argument** and loops until init is done (895-900), so the 5 s constant (248) is never used. If native never emits `abtest_init` on a device with the plugin present, startup would wait indefinitely.

**Verified** (code). Whether this ever happens in practice is **Unknown**.

**Defaults and caching** — all **Verified**:
- Each `*Config` has a `key` and a `default_value`. `value()` returns the debug override, else the loaded SDK value, else the default (`ab_config_base.gd:153-170`).
- `load_value` reads from the native SDK (174-194). This happens once at the app-start dye (`abtest_manager.gd:790-831`, `_load_all_values` at 1247-1295, which emits `values_reloaded`).
- Some keys persist their group in GameState (`set_saved_ab_group`) for the "AB switch popup" logic (`ab_config_base.gd:263-289`). The tracked keys come from a hard-coded list (67-131) plus `res://assets/cfg/ab_switch_popup_strategy.json` (305-325).
- `peek_value` uses a locally saved value before AB init completes (330-348, 363-370).
- There are ~181 config scripts in `scripts/module/abtest/config/`.
- Local debug overrides live in `user://save_store/debug_ab_overrides.cfg` and are disabled under `rel` (`scripts/module/abtest/debug_ab_override_store.gd:5, 19-107`).

The bundled offline AB config (`abtest_config.json`) is written by the editor requester (section 1.5). Its runtime fetching and caching happen inside the native SDK. **Inferred** (consistent with `MONETIZATION_AND_RETENTION.md` §A/B).

**"locsrv" (server-side AB) API**: the wrappers `fetch_ab_locsrv`, `dye_ab_locsrv*`, `set_ab_locsrv_all_tag`, `get_ab_locsrv` exist (`abtest_manager.gd:975-991`), but grep finds **no callers**. **Verified** (unused).

**Firebase Remote Config**: no GDScript reference (grep for `remote_config`/`firebase` finds only error-code constants in `auth_manager.gd:57,100` and `firebase_uid` at 534). Any Firebase RC usage is native-only. **Verified** (absent from GDScript).

**A/B gating of network features**:
- Login UI: `app_login` (`scripts/module/account/account_manager.gd:164-173`; `scripts/module/abtest/config/app_login_config.gd:21-44`).
- Server rec: `normal_level` (section 1.4).

**Verified**

**User tags** — **Verified** (client side):
- Native pushes `usertag_data_updated(json)` (`unikit.gd:80, 409-410`). It is cached and flattened in `UniKitUserTagModule` (`addons/unikit/scripts/modules/unikit_usertag_module.gd:119-186`).
- Game code writes local tags through `addLocalTag`: `scripts/module/user_tag/config/gamble_user_tag.gd:287,292` and `normal_level_group_tag.gd:182`.
- Game code reads remote tags in `has_assist_user_tag.gd:70` and `helpshift_manager.gd:111`.

Whether tags are uploaded for server targeting is **Unknown**.

---

## 3. Integrations

### 3.1 Ads (native UniKit → AppLovin MAX)

**Placements**: `"reward"`, `"banner"`, `"interstitial"` (`scripts/common/ad_placement.gd`).

**Bridge calls** (`addons/unikit/scripts/modules/unikit_ad_module.gd:17-162`):
- `loadAd`, `statsAdShowTiming`, `statsAdBecameValid`, `isAdReady`, `isAdValid`, `showAd`;
- `showBanner(placement, position, anchor_bottom, offset_px, height_px)`, `pauseAd`, `resumeAd`, `destroyAd`;
- `setMuteAd`, `openAdDebugView`, `registerUid2(email)` (never called by game code; grep).

**Callbacks** (`unikit.gd:45-56, 73-77, 273-282, 359-386`):
- `ad_init_success`, `ad_init_error`, `ad_loaded`, `ad_will_show`, `ad_closed`, `ad_rewarded`, `ad_error`;
- `ad_impression(data_json)`, `ad_is_ready`, `ad_is_valid`.

**Verified**

**Reward grant is client-side**:
- `ad_rewarded` → `UniKitManager._on_ad_rewarded` emits `ad_rewarded` and records the reward in GameState (`scripts/common/unikit_manager.gd:1080-1092`).
- If a reward ad was shown and closed with no rewarded callback within 30 s (`_REWARD_GRANT_TIMEOUT_SEC`, 125), a pending reward is queued locally for later restoration (`:1145-1196`; `game_state.gd:2258-2260`).
- There is no server-to-server reward verification in GDScript.

**Verified** (client). Whether MAX S2S callbacks are configured is **Unknown**.

**Editor ad mock**: enabled only in the editor (`unikit_manager.gd:782-783`). **Verified**

### 3.2 Purchases (native UniKit → Google Play Billing / StoreKit)

**Products**: six subscriptions, `com.oakever.meowdoku.noad_1week/1month/1year` and the `_2` variants (`scripts/module/purchase/purchase_define.gd:100-105`). They are passed at init (`launcher.gd:1157`). **Verified**

**Calls**:
- `PurchaseManager.buy` → `UniKit.purchase_module.purchase` → bridge `purchase(json)` (Android) / `buyProduct(id, inner_order_id, extra)` (iOS) (`scripts/module/purchase/purchase_manager.gd:409-427`; `addons/unikit/scripts/modules/unikit_purchase_module.gd:309-332`; `addons/unikit/scripts/purchase/unikit_purchase_native_bridge.gd:88-99`).
- Restore → `queryAllPurchases` / `restorePurchase` (`bridge:133-139`).
- Subscription refresh → `queryAllPurchases` (Android) / `verifyReceipt` (iOS) (`bridge:112-118`).
- Finish → `finishOrder(product_id, token)` / `finishTransaction(token)` (`bridge:141-150`).

**Verified**

**Validation**:
- `UniKitInitParams.is_purchase_custom_verify` defaults to `false` (`addons/unikit/scripts/unikit_init_params.gd:58`) and the launcher never sets it. The launcher sets `is_auto_finish_transaction_enabled = true` (`launcher.gd:1126`).
- On `purchase_processing` the game immediately calls `complete_purchase(product_id, RESULT_COMPLETE)` (`purchase_manager.gd:679-701`).
- The module has a `RESULT_WAITING_FOR_VERIFICATION` / `finish_order(verify_success)` path for server verification (`unikit_purchase_module.gd:354-394`), but the game never uses it (grep).
- VIP status is computed locally from the transactions and expiry times the native layer reports (`purchase_manager.gd:336-394`; `unikit_purchase_module.gd:249-268, 583-620`).
- On iOS a `purchase_verify_receipt_done` signal exists (`bridge:238`) and feeds `_on_subscription_update`. Whether that verification is Apple-side, Learnings-server-side or local is **Unknown**.

**Verified**: no game-server purchase validation in GDScript.

**Analytics**: `sub_pay`, `sub_resume`, `sub_plan_select`, `sub_page_view`, `sub_entry_click` (section 3.9).

### 3.3 Login / authentication (native LXAuth, Learnings `com.learnings.godot.lxlogin` 2.0.0-v1)

**Bridge**:
- iOS singleton `LXAuthPlugin`; Android `LoginBridge`, wrapped by `addons/lxlogin/native/android_bridge_adapter.gd` (`addons/lxlogin/scripts/lx_auth.gd:75-84`).
- The autoload `LXAuth` is `uid://kuhe5g0avhi1` = `addons/lxlogin/scripts/lx_auth.gd` (`project.godot` autoload section; `lx_auth.gd.uid`).

**Verified**

**Init config passed to native** (`auth_manager.gd:251-261`; `lx_auth.gd:97-104`; Android adapter `:33-41`):
- `baseUrl = ApiConfig.base_url()` (the same meowdoku-api host);
- `secret = ApiConfig.sign_secret()`;
- `luid`, log flag, `isKeychainSyncEnabled=false`;
- `facebookPermissions = ["public_profile","email"]`.

So the native SDK talks to the game's own backend for login. **Inferred** from the config; the endpoints are native and **Unknown**.

**Providers**:
- Android: google, facebook, playgames, guest. iOS: apple, google, facebook, gameCenter, guest (`lx_auth.gd:13-21, 60-72`).
- The game exposes Facebook + Google on Android and adds Apple on iOS (`scripts/module/account/model/account_define.gd:8-22, 39-55`).
- Guest login is automatic at bootstrap when the SDK has not restored a session (`auth_manager.gd:271-281`).

**Verified**

**Token flow** — **Verified** (client):
- `get_access_token_async(force_refresh)` → native → token string (`lx_auth.gd:200-214`).
- The token goes into `Authorization` for the sync calls only (section 1.3). Rec calls carry no token.
- On 1004/1005 the client forces a refresh (`data_sync_manager.gd:239-243, 330-334, 351-355`).
- The refresh-token lifecycle is entirely native.

**Expiry**: native `login_expired` → `AuthManager._on_lx_login_expired` → automatic guest re-login, limited to one per 60 s and 5 per session (`auth_manager.gd:173-180, 462-480`). **Verified**

**Logout / delete**: native `logout_async` and `delete_account_async` (`auth_manager.gd:378-415`), followed by a local wipe and a new guest account (`account_manager.gd:324-390, 417-489`). The server-side deletion semantics are **Unknown**.

**Timeouts**:
- token 12 s;
- operation 20 s;
- interactive login 180 s;
- idle-gate 5 s

(`auth_manager.gd:120-150`). **Verified**

**Static credentials**: `lxauth_android_config.tres:7-8` contains a Facebook app id and a Facebook client token (values not reproduced). **Verified**

### 3.4 Cloud data sync

See section 1.3.

### 3.5 Level recommendation

See section 1.4.

### 3.6 Leaderboard / rank activity: entirely local

- Rankings come from `RobotService` (`scripts/module/robot/robot_service.gd`). Robots are generated, ranked, "stalk" and "boost" locally, and are persisted to `user://robots.cfg` (14, 72-201, 772-781). The nicknames come from a local pool (`scripts/module/robot/model/robot_localized_nickname_pool.gd`).
- Rank state is persisted to `user://rank_activity.cfg` and an encrypted store `user://rank_activity_store.cfg`. The encryption password is a static constant present at `rank_activity_manager.gd:32`; value not reproduced (29-32, 55).
- No `HttpClient`, `RecHttp` or `request_json` reference exists under `scripts/module/rank_activity/` or `scripts/module/robot/` (grep).

**Verified**

**What leaves the device** — **Verified**:
1. Analytics `rank_start {rank_id}` (`rank_activity_manager.gd:1516`; `scripts/module/tracker/tracker.gd:1049-1050`).
2. Analytics `rank_data` (`rank_activity_manager.gd:366`; `tracker.gd:1062-1088`), with fields:
   - `rank_id`, `rank`, `normal_num`, `nick`, `avatar`, `frame_id`, `frame_level`, `result_detail`;
   - `star_num`, `end_level`, `star_total`, `before_level`, `before_star_num`, `is_companion_robot`.
3. The cloud-save `rank` block (section 1.3).

### 3.7 Push

**Local notifications** are scheduled from GDScript through `saveLocalPush(json)`, `removeLocalPush` and `removeAllLocalPush` (`addons/unikit/scripts/modules/unikit_push_module.gd:139-212`):
- daily noon/evening reminders (`launcher.gd:1041-1099`);
- the streak-broken recall (`scripts/module/push_streak/streak_push_scheduler.gd:72`).

**Verified**

**Permission**: `requestPushPermission(type, position)`, `getPushAuthorizationStatus`, `isNotificationPermissionEnabled`, `enablePush(true)` (`unikit_push_module.gd:58-129, 214-217`; `launcher.gd:233-259`). **Verified**

**Remote push** (FCM / Learnings hermes): only native hooks are visible.
- `registerCmdCallback` (`launcher.gd:1168`).
- The `push_cmd_received(cmd_json)` signal is re-emitted (`unikit_manager.gd:183`) but **has no GDScript consumer** (grep).
- The cold-start launch payload is read via `NativeUtilPlugin.getLaunchPushExtras()` and checked for `event_id == "streak_broken"` (`launcher.gd:941-958`; `native_util_manager.gd:108-111`).

Token registration and the server are **Unknown** (native).

### 3.8 Helpshift

`scripts/common/helpshift_manager.gd`:
- Native singleton `HelpshiftPlugin`, domain `arsenal-support.helpshift.com` (13).
- The Android app id, iOS platform id and **an iOS API key constant** are present (10-12; values not reproduced).
- Android `install(app_id, domain, false, false)` (88). On iOS the install branch is an empty `pass` (83-86), so iOS install is native-side or not done (**Unknown**).
- Calls: `showFAQs("ALWAYS", metadata, cifs)` (59) and `requestUnreadMessageCount(true)` on focus (33-35, 65-71).
- Signals: `unread_message_count`, `auth_failure`.
- Metadata sent (110-139):
  - `uuid`, `luid`, `hit_the_experimental_group` (AB dyeing tag), `country`;
  - `number_of_levels`, `living_day`, `locate_count`, `hint_count`, `install_version`;
  - `source_of_channels` (`media_source` user tag), `flow_domain`.

**Verified**

### 3.9 Analytics

**Transport**:
- All game events go through `Tracker._send` (`scripts/module/tracker/tracker.gd:1278-1288`). It auto-adds `game_id`, prints the event, mirrors it to `EventBus`, and calls `UniKitManager.send_event`, which calls the native `sendEvent(name, params_json, platforms_json, value_to_sum)`. The platform defaults to `["learnings"]` (`addons/unikit/scripts/modules/unikit_analyze_module.gd:15-24`).
- GRT conversion events use platforms `["facebook","appsflyer","learnings","firebase"]` (`tracker.gd:1126`, 1177-1240).
- User property: `setUserProperty("ui_language", code)` (`tracker.gd:1030-1031`).

**Verified**

**Event names and parameters** (`tracker.gd` constants 16-50; builders 692-1120; schema `android/config/analyze_config.json`):

| Event | Parameters (as built in GDScript) | Builder lines |
|---|---|---|
| `scr_show` | `scr_name`, `theme_type`, `source`, `game_id` | 692-702 |
| `dlg_show` | `dlg_name`, `source`, extra (e.g. `timing`) | 708-720 |
| `btn_click` | `btn_name`, `source`, extra (`rate_star`, `feedback_record`, …) | 727-743 |
| `game_start` | `qid`, `qrotate`, `status`, `game_type`, `diffi`, `level`, `strategy_layer`, `is_challenge`, `scale`, `pre_type`, `pace_group`, `pace_score`, `rating` | 761-797 |
| `game_end` | caller-supplied stats (the schema lists ~40 keys: `time`, `result`, `restart_count`, `gamedie_count`, hint/locate/clear/draft usage, cross/sign counts, `r_seq`, `full_seq`, `hint_click_seq`, …) **plus** `solution_steps` and `solution_steps_total`, the full per-move logs `{action, cells:[{r,c,region,result}]}` | 799-827, 609-631 |
| `prop_get` / `prop_use` | `prop_name`, `source`, `prop_num`, `prop_left` | 830-846 |
| `sub_entry_click` / `sub_page_view` | `source`, `user_state` | 856-871 |
| `sub_plan_select` | `sub_type` | 891-893 |
| `sub_pay` / `sub_resume` | `sub_state`, `network_type`, `sub_type`, `error_code` | 904-924 |
| `ad_show_timing` | `ad_show_id`, `placement`, `placement_type`, `position` | 952-964 |
| `interstitial_ad_show` / `rewarded_ad_show` | `ad_show_id`, `level`, `position` | 966-980 |
| `sw_click` | `sw_name`, `state`, `source` | 983-989 |
| `new_guide_show` / `new_guide_end` / `new_guide_step` | `level` / `level`,`time` / `step` | 992-999 |
| `golden_fish_guide_show` / `_end` | `level` / `level`,`time` | 1003-1009 |
| `perf_monitor` | `type`, `step`, `cost_time`, `total_time` | 1012-1019 |
| `remove_app_start` | none | 1022-1023 |
| `spark_streak` | `game_type`, `current_streak`, `best_streak` | 1038-1044 |
| `rank_start` | `rank_id` | 1049-1050 |
| `rank_data` | see section 3.6 (includes `nick`, `avatar`) | 1062-1088 |
| `frame_get` / `avatar_get` / `skin_get` | `frame_id`(,`source`) / `avatar_id`,`source` / `skin_id`,`duration`,`source` | 1092-1105 |
| `companion_cat_item_get` / `_use` | `item_name`, `source`, `item_num`, `item_left`(, `after_fullness`, …) | 1109-1120 |
| `grt_level<N>_d90` | none; N ∈ {2,6,10,…,6000}, sent once while living days ≤ 89 | 1128-1191 |
| `grt_level<N>_<d0/d2/d3/d7>` | none | 1136-1214 |
| `grt_time<M>_<d0/d2/d3/d7>` | none | 1143-1240 |

All **Verified**.

`analyze_config.json` declares a subset (`scr_show`, `btn_click`, `game_end`, `sub_*`, `prop_*`, `frame_get`, `rank_data`, `spark_streak`, `game_start`, `rank_start`, `new_guide_*`, `dlg_show`, `perf_monitor`, `remove_app_start`, `sw_click`). Whether the native SDK drops undeclared events or params is **Unknown**.

**Crashlytics**: `setCrashlyticsUserId` (the UniKit UUID in `rel`, otherwise `"debug"`; `launcher.gd:1181-1183`) and `logCrashlyticsException(message, stack)` with GDScript backtraces (`unikit_manager.gd:996-1035`; `native_util_manager.gd:86-97`). Used for example on server-initiated account deletion (`account_manager.gd:588-591`). **Verified**

**AppsFlyer / deep link / LTV**:
- Callbacks `af_callback_success/fail`, `af_data_result`, `deep_link_data_result`, `ltv_received` are wired (`unikit.gd:50-51, 78-82, 331-337, 398-407`).
- The `getLTV` trigger (`unikit_grt_module.gd:8-11`) has no game caller.

**Verified**

### 3.10 Other native plugins (no game-server traffic visible)

| Plugin | Calls | Where |
|---|---|---|
| `NativeUtilPlugin` | `getVersionName`, `getVersionCode`, `isOnline`, `getNetworkType`, `getFirstOpenTimeMs`, `requestStoreReview` (iOS), `hideSplash`, audio IO recovery | `scripts/common/native_util_manager.gd:34-164` |
| `InAppReviewPlugin` | `requestReview()` | `scripts/module/common/in_app_review_manager.gd:14-33` |
| `ShortcutPlugin` | `addShortcuts`, `getShortcutKey`, `clearShortcutKey`, `shortcut_received` | `scripts/module/common/shortcut_manager.gd:15-54` |
| `VibratePlugin` | haptics | `scripts/module/common/vibrate_manager.gd:305-306` |
| `SplashPlugin` | `hideSplash` | `launcher.gd:1176-1177` |
| UniKit CMP/ATT/privacy | `checkCMP`, `showCMPUi`, `checkPrivacyUiRequired`, `agreePrivacyPolicy`, `initATT`, `showATTAlert`, `getATTStatus`, `getLocalizedPrivacyUrl`, `setAccountId` (no caller) | `unikit.gd:153-254` |

**Verified**

---

## 4. Integration table

| Integration | Transport | Data sent (from GDScript) | Data received | path:function:line |
|---|---|---|---|---|
| Cloud save meta | GDScript HTTP `GET /sync/v1/gamedata/meta` | common headers, `Authorization`, `timestamp`, `sign` | `status.code`, `data.sync_code` | `scripts/module/data_sync/core/data_sync_api.gd:fetch_meta:14-15`; `scripts/core/net/http_client.gd:_send:59-109` |
| Cloud save download | GDScript HTTP `GET /sync/v1/gamedata` | same | `data.game_data` (JSON string), `data.sync_code` | `data_sync_api.gd:download:18-19`; `data_sync_manager.gd:_download_and_merge_cloud:361-394` |
| Cloud save upload | GDScript HTTP `POST /sync/v1/gamedata` | `game_data` (core/profile/streak/rank JSON), `schema_version`, `sync_code` | `status.code` (0/2003/…) | `data_sync_api.gd:upload:23-31`; `data_sync_manager.gd:_upload:302-344` |
| Level recommendation | GDScript HTTP `POST /meowdoku/v1/dispatch/rec/question/next` (rec host) | headers (no auth), up to 100 play-history records, AB group, model name, retained assignments, extra_values | `data.levels[]` (puzzle grids + qid + meta), `extra_values`, `dispatch_status`, `fallback_reason` | `scripts/module/level_rec/net/rec_http.gd:post:26-92`; `scripts/module/level_rec/core/rec_api.gd:request_next:15-55`; `scripts/module/level_rec/level_rec_manager.gd:_build_rec_request:311-342` |
| Rec debug probe | GDScript HTTP (same endpoint) | synthetic body | dump only | `scripts/module/debug/rec_probe.gd:run:39-54` |
| Login / token | native `LXAuthPlugin` / `LoginBridge`: `initialize`, `login`/`loginAsGuest`, `get_access_token_async`, `logout`, `delete_account` | base_url, sign secret, luid, provider id, FB permissions | user profile JSON (user_id, firebase_uid, name, provider, email, photo_url), token string, `login_expired` | `addons/lxlogin/scripts/lx_auth.gd:initialize:88-111`, `login_async:115-126`, `get_access_token_async:200-214`; `scripts/common/auth_manager.gd:_bootstrap:247-281` |
| A/B config | native `UniKitPlugin`: `getAbString/Int/Float`, `dyeAbTest`, `getAllAbExperimentsJson`, `getAbCountry` | key, dye key | values; signals `abtest_init`, `abtest_updated`, `abtest_remote_config_ready` | `addons/unikit/scripts/modules/unikit_abtest_module.gd:get_ab_string:21-24`; `addons/unikit/scripts/unikit.gd:_on_abtest_init:317-329`; `scripts/module/abtest/abtest_manager.gd:init_success:864-893` |
| SDK init | native `UniKitPlugin.initialize(json[, privacy])` | productionId (from `unikit_config.tres`), appStoreId/URL, firstOpenTime, debug flags, product lists, purchase flags | init callbacks | `unikit.gd:initialize:128-151`; `scripts/module/ui/panel/launcher.gd:_initialize_unikit_sdk:1109-1168` |
| Analytics | native `sendEvent(name, params, platforms, value)`, `setUserProperty` | event name + params (section 3.9) | — | `addons/unikit/scripts/modules/unikit_analyze_module.gd:send_event:15-24`; `scripts/module/tracker/tracker.gd:_send:1278-1288` |
| Ads | native `loadAd`, `isAdReady`, `isAdValid`, `showAd`, `showBanner`, `destroyAd`, `statsAdShowTiming` | placement, position, show_id | `ad_rewarded`, `ad_closed`, `ad_impression` JSON, readiness | `addons/unikit/scripts/modules/unikit_ad_module.gd:17-162`; `scripts/common/unikit_manager.gd:_on_ad_rewarded:1080-1092` |
| Purchases | native `purchase(json)` / `buyProduct`, `queryAllPurchases`, `verifyReceipt`, `restorePurchase`, `finishOrder` / `finishTransaction`, `fetchProducts` | product id, params | products JSON, purchase/transaction JSON, receipts JSON | `addons/unikit/scripts/purchase/unikit_purchase_native_bridge.gd:88-150`; `scripts/module/purchase/purchase_manager.gd:_on_purchase_processing:679-701` |
| Push (local) | native `saveLocalPush(json)`, `removeLocalPush`, `enablePush`, `requestPushPermission` | push id, schedule, content | permission result, `push_cmd_received` | `addons/unikit/scripts/modules/unikit_push_module.gd:add_local_push:163-202` |
| Push (launch payload) | native `NativeUtilPlugin.getLaunchPushExtras()` | — | extras JSON (`event_id`) | `launcher.gd:_read_streak_push_click:940-958` |
| User tags | native `addLocalTag`, `getLuid`, `setLuidListener`; signal `usertag_data_updated` | local tag key/values | inner/local/remote tag JSON, luid | `addons/unikit/scripts/modules/unikit_usertag_module.gd:49-186` |
| Helpshift | native `HelpshiftPlugin.install`, `showFAQs`, `requestUnreadMessageCount` | app id/domain, metadata + CIFs (section 3.8) | unread count, auth failure | `scripts/common/helpshift_manager.gd:_install:79-93`, `open_faq:51-62` |
| Crashlytics | native `setCrashlyticsUserId`, `logCrashlyticsException` | uuid, message, GD backtrace | — | `scripts/common/native_util_manager.gd:86-97`; `unikit_manager.gd:log_exception:1002-1016` |
| AppsFlyer / deep link | native signals | `setAfDataListener`, `setDeepLinkListener` | conversion / AF / deep-link JSON | `unikit.gd:331-337, 401-407` |
| Network state | native `isOnline`, `getNetworkType` | — | bool / string | `native_util_manager.gd:62-72` |
| Store review | native `InAppReviewPlugin.requestReview` / `NativeUtilPlugin.requestStoreReview` | — | — | `in_app_review_manager.gd:33`; `native_util_manager.gd:116-121` |
| Editor BI config | `curl` via `OS.execute` (editor only) | production id, static API keys | JSON written into project config | `addons/unikit/editor/bi_config/bi_http.gd:get_sync:14-40` |

---

## 5. Entirely local functionality

Nothing in this list makes a GDScript network call. Some items are mirrored to analytics and/or the cloud save as noted. All **Verified** unless stated otherwise.

- **Puzzle generation and selection from the bundled bank** for all levels below 20, for all non-server-rec AB groups, and as the fallback when the rec queue is empty (`nl_11923_strategy.gd:336-371, 443`; `level_rec_manager.gd:235-244`).
- **Validation and deduplication of server-sent puzzles** (`level_rec_manager.gd:382-398`).
- **Gameplay, hint/locate/draft/mouse tools, lives, revive, DDA**: all state is in GameState and saved locally. Tool counts are mirrored to the cloud `core` block.
- **Rank activity / leaderboard, robots, tiers, rewards** (section 3.6). Analytics and cloud fields are mirrored.
- **Daily streak, check-in, rewards**: local, with the cloud `streak` block mirrored. The streak recall push is scheduled locally.
- **Daily challenge, golden fish, color challenge, peekaboo, home companion**: no network references in their modules. The companion `candy_total` is synced.
- **Profile (nickname, avatar, frames, costumes)**: local, with the cloud `profile` block mirrored and the nickname sent in `rank_data` analytics.
- **VIP entitlement computation**: local, from native store transaction data (`purchase_manager.gd:336-394`).
- **Reward-ad grant and the missed-reward restoration queue** (`unikit_manager.gd:1080-1196`).
- **Local notification scheduling** (section 3.7).
- **AB debug overrides, switch-group bookkeeping, peek fallbacks** (`ab_config_base.gd`, `debug_ab_override_store.gd`).
- **Save encryption** (`SaveStore` with static passwords; `game_state.gd:17`, `rank_activity_manager.gd:32`).
- **The server-time offset** is learned from HTTP `Date` headers but used only for request signing (`http_client.gd:63, 112-126`). Game-time logic (streaks, rank periods) uses the local clock. **Inferred**: `calibrated_unix_time()` has no callers, but not every time source in every module was audited.

---

## 6. Cannot be established without authorised server-side access

- Server validation of the `sign`/`timestamp` scheme: which fields are covered, the accepted clock window, and whether the path or token is checked.
- Whether `/sync/v1/gamedata` performs any plausibility checks on uploaded `game_data` (level jumps, tool counts, stars), and whether `schema_version` is enforced (code 2002 exists but has no client handler).
- How `sync_code` conflicts are resolved server-side, and how long saves are retained.
- What `/account/v1/info` returns, and whether the native LXAuth SDK calls it or other login/refresh/delete endpoints on `meowdoku-api`.
- The format, lifetime and refresh mechanism of the access token, and how account deletion is executed and propagated (code 1003).
- The level-recommendation model: how `recent_history_normalized_raw_facts`, `extra_values` and `rtained_assignments` are used; the semantics of `dispatch_status`/`fallback_reason`; and whether `x-debug-entry` unlocks anything on the server.
- How analytics events are processed and retained, including the `solution_steps` move logs and the `rank_data` nickname.
- Whether purchases are validated by Learnings or a game backend (iOS `verifyReceipt` path, Android native), and whether any server reconciles subscriptions.
- Whether ad rewards are verified server-to-server (MAX S2S).
- Live A/B allocation, the remote-config contents, and the `usertag` remote tag values.
- The remote push sender (hermes/FCM) and how `push_cmd_received` commands are generated.

---

## Unknowns

1. **Native internals.** The Java/ObjC side of UniKit, LXAuth, Helpshift, NativeUtil and the purchase bridge was not decompiled here. Which hosts each one contacts at runtime (e.g. `api.learnings.ai`, `hermes-api.learnings.ai`, the AbCenter fetch) is inferred only from the earlier APK audit, not from GDScript.
2. **LXAuth endpoints.** The SDK is configured with `base_url` and the sign secret (`auth_manager.gd:251-261`), so it very likely calls `meowdoku-api`. The paths, bodies and token format are unknown.
3. **Authorization header format.** The raw token is placed in `Authorization` with no client-added prefix (`http_client.gd:68-69`). Whether the native token already includes `Bearer ` is unknown.
4. **`_await_ready` hang.** The A/B init wait has no effective timeout (`abtest_manager.gd:895-900`). Whether native always emits `abtest_init` (including on failure) is unknown.
5. **Release log exposure.** HttpClient, RecHttp and DataSyncManager `print` signs, headers (device-id, luid, learnings-id), request bodies and full save JSON in all builds (`http_client.gd:72-74`; `rec_http.gd:45-57`; `data_sync_manager.gd:307, 374, 417, 439`). Whether release builds route `print` to a user-readable logcat is unknown (Godot normally does on Android).
6. **iOS Helpshift.** The iOS install branch is empty (`helpshift_manager.gd:83-86`), so iOS may rely on native auto-install. Unknown.
7. **Analytics schema enforcement.** Whether the native SDK drops events or params not declared in `android/config/analyze_config.json` is unknown.
8. **`push_error` capture.** Whether native Crashlytics captures `push_error` (e.g. `INVALID_REC_PUZZLE`) is unknown. Only `log_exception` is explicitly forwarded.
9. **Server-side behaviour** of every endpoint listed in section 6.
10. **Static secrets.** These are present in shipped files (values intentionally not reproduced):
    - API signing secret: `scripts/core/net/api_config.gd:41`
    - Helpshift iOS API key: `scripts/common/helpshift_manager.gd:12`
    - Facebook app id/client token: `lxauth_android_config.tres:7-8`
    - Rec debug-entry value and editor override identifiers: `scripts/module/level_rec/net/rec_http.gd:12, 18-22`
    - Save-store passwords: `scripts/module/game_state/game_state.gd:17`, `scripts/module/rank_activity/rank_activity_manager.gd:32`
    - Editor-only Learnings API keys: `addons/unikit/editor/bi_config/bi_config_requester.gd:20-22`

    Whether any of these are rotated or treated as public by the vendor is unknown.
