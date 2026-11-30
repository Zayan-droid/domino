# Meowdoku: Level-Selection Strategies (complete)

Scope: every `normal_level` selection strategy in the GDRE-recovered Godot 4.6 project at `D:\research2\recovered\`, how the server-provided A/B value chooses one, and the shared machinery they run on. Nothing under `recovered/` was modified.

**Paths** are relative to `recovered/`. Line numbers are those of the recovered files (comments stripped, blank lines kept).

**Abbreviations**
- `S/` = `scripts/module/gameplay/selector/`
- `ST/` = `scripts/module/gameplay/selector/strategy/`
- `LS` = `S/level_selector.gd`
- `GS` = `scripts/module/game_state/game_state.gd`
- `NLC` = `scripts/module/abtest/config/normal_level_config.gd`
- `LSS` = `LevelSelectionStrategy` (the base class, `ST/level_selection_strategy.gd`)
- `DFLD` = daily-first-easy level (the day's first eligible level, eased by one step)

**Labels**: **Verified** = read in code at the cited lines. **Inferred** = follows from several verified facts, or depends on runtime state that was not observed. **Unknown** = cannot be settled from the client.

**Bank data** facts come from the decoded copies in `D:\research2\decoded_levels\` (see [LEVEL_SYSTEM.md](LEVEL_SYSTEM.md) §1).

**How this document was produced.** The per-strategy analysis was done in two passes (115xx–119xx plus the shared code, and 120xx–123xx) by reading every strategy file in full and diffing near-identical files (`diff -B -w`). The two passes were then merged here, and about 20 of their claims were re-opened against the source in this session; all matched (§7). Section §1.1–1.2, §2.7–2.10 and §5 are new in this merge.

---

## 0. Summary

1. **72 A/B values map 1:1 to 72 strategy classes.** Together with 3 abstract bases (`nl_122xx_candidate`, `nl_regular_supply`, `nl_v6_difficulty`) that is the 75 `nl_*` files. Any other value, including every `VALUE_IOS_*` constant and the retired 113xx–118xx values, silently runs **control** (value 0). **Verified** (`ST/level_selection_strategy_resolver.gd:10-117`).
2. **The value comes from the native UniKit A/B SDK** as `get_ab_int("normal_level", 0)`. The client does not remap it (outside non-release debug overrides) and re-reads it on every selection. **Verified** (§1.1).
3. **The bundled A/B snapshot** (version_code 763) puts all `normal_level` experiments in one layer: 30 % A04S (12100–12108), 30 % A04f (12100, 12201–12210), 30 % A053 (11900, 12100, 12300–12309), 10 % A054 (12300, 12310–12312), inside a flow domain that sends 95 % of users to experiments. The other 5 % get a rollout default, one of 11502, 11709, 11905 or 11807; 11502 and 11709 have no strategy and become control. **Verified** for the file contents; whether live users get these values is **Unknown** (§1.2).
4. **Two protocols.** `LEGACY` strategies (control, 115xx–119xx except 11510, 120xx) get no selector fallback: if they fail, the game returns to Home. `CANDIDATE_V1` strategies (11510, 12100 and later) run inside an 800-check validate/dedup loop with a three-stage bank fallback that has **no dedup**. **Verified** (§2.1, §2.7).
5. **Difficulty.** In the control engine, non-hard levels are capped at strategy 4 (rank 4 N), so DDA tiers 5–7 only appear on hard (rank 5 N), super-hard (bank-defined, ~94 % rank 5 H) and a few special paths such as 11916's "G4 pressure". **Verified** code, **Inferred** reachability (§2.3).
6. **Orientation.** Boards are re-oriented by one of 8 dihedral transforms when a sequential bank is exhausted (rollover), per SP_TT category, per climax pass and per super-hard cycle. `lk_mod` puzzles are never transformed. **Verified** (§5.2).
7. **Duplicates.** "Duplicate" means the same puzzle id among the last 100 delivered puzzles **at a different level number**. A rotated copy has a different id, so it is not a duplicate. Every strategy has at least one path that knowingly delivers a duplicate (retry cap exhausted, special level, super-hard, bank fallback). Only the server-recommendation path and 12002 never deliver one. **Verified** (§5.4).
8. **Dead or unreachable code** is common: the dispersion filter in every legacy engine, 11518 and the 11902/11903 climax at level ≥ 101, target-0 single-region supplements, 12002's R4 branch, 12307's tier-N rewind, `is_chain_strategy_active`, and the A/B value of `single_region_num`, which `single_limit_at` ignores. **Verified** (§5.5).

---

## 1. From server A/B value to strategy

### 1.1 Delivery path (Verified)

1. **Native fetch.** `ABTestManager.get_ab_int(key, default)` (`scripts/module/abtest/abtest_manager.gd:922-923`) calls `UniKitManager.get_ab_int`, which calls the native singleton `UniKit.abtest_module.get_ab_int` (`scripts/common/unikit_manager.gd:1274-1275`). Bucketing, hashing and the server request all happen in native code.
2. **Config object.** `NormalLevelConfig` (`NLC:936-938`) sets `key = "normal_level"` and `default_value = VALUE_CONTROL` (0). `AbConfigBase.value()` (`scripts/module/abtest/config/ab_config_base.gd:167-170`) returns a debug override if present, else the loaded value, else the default. `load_value()` (`:174-180`) reads the int from native.
3. **When the value is loaded.**
   - At app start, once the native `abtest_init` signal has arrived (`abtest_manager.gd:772-779` → `_finalize_app_start_dye` `:790`), `_load_all_values` (`:1247-1270`) loads every registered key **that the SDK actually returned**. A key the SDK did not return keeps the default (0 → control) and its saved "peek" group is erased.
   - `_dye_at_timing(t)` (`:1282-1292`) reloads keys whose dyeing time equals `t` (game start, level 51, hint use, and so on), so a value can change mid-session.
   - The launcher waits for `abtest_init` with no effective timeout (`:895-900`; see [UNKNOWN_COMPONENTS.md](UNKNOWN_COMPONENTS.md) 2.1). Remote config has its own bounded wait (`:909-916`).
4. **Debug overrides** are stored in `user://save_store/debug_ab_overrides.cfg` and are inert in release builds (see [SAVE_AND_PERSISTENCE.md](SAVE_AND_PERSISTENCE.md) §2). `_check_raw_value_type` also returns early under `rel` (`ab_config_base.gd:204-206`).
5. **Use.** `LevelSelector.select` reads `ABTestManager.normal_level.value()` **on every call** (`LS:71`) and resolves it through the static resolver (`LS:19-32`, `LS:72`). Other hooks (`is_hard_level`, `is_super_hard_level`, `max/min_strategy_at`) re-resolve each time (`LS:394-429`). GameState's DDA and returnee code read the same value directly (`GS:5096, 5169, 5184, 5309, 5359`).
6. **Group switches.** The previously selected group per level is remembered. `game_page.gd:2407-2440` (`_discard_level_on_digit_group_switch`) discards a cached puzzle or endgame snapshot only when switching into or out of 12004; other switches simply take effect at the next selection. **Verified.** The retry lock (§2.7) means an unfinished level keeps its already-chosen puzzle across a switch.

### 1.2 What the bundled snapshot says (Verified file contents; Inferred meaning)

Source: `assets/config/abtest_config.json` inside `D:\research2\splits\base.apk` (read-only; `version_code` 763, app 1.23.0). This is the SDK's offline/first-launch snapshot. Live assignment may differ.

**Flow domain** `69d8849f…b637`: 100 buckets, 95 tagged `experiment` and 5 tagged `baseline`.

**Layer** `6aa2c4ee…44e9` (in the experiment domain): 100 buckets. All four `normal_level` experiments share this layer, so a user is in at most one of them.

| Experiment tag | Layer share | App version condition | Groups → `normal_level` (each open group has one bucket of the experiment) | Notes |
|---|---|---|---|---|
| A04S | 30 % | ≥ 1.21.0 | 12100, 12101, 12102, 12103, 12104, 12105, 12106, 12107, 12108 (+ closed group 9 → 12100) | 9 buckets for 9 open groups |
| A04f | 30 % | ≥ 1.22.0 | 12100, 12201, 12202, 12203, 12204, 12205, 12206, 12207, 12208, 12210, 12209 | 11 groups |
| A053 | 30 % | ≥ 1.23.0 | 12300, 12301, 12302, 12303, 12304, 12305, 12306, 12307, 12308, 12100, 11900, 12309 | 12 groups |
| A054 | 10 % | ≥ 1.23.0 | 12300, 12310, 12311, 12312 | 4 groups; the only server-recommendation experiment |

All four have `exp_tag_time = "app_start"` and `retain_experiment_hit = true` (sticky assignment). **Inferred** meaning of these fields from their names.

**Rollout defaults** (`v6_strategy`, flow domain `…b638`) for `normal_level`:

| Priority | Value | Condition | Has a strategy? |
|---|---|---|---|
| 1 | 11905 | app ≥ 1.19.1 | Yes (single-region v3 alternate) |
| 2 | 11807 | app ≥ 1.18.0 | Yes (super-hard harder) |
| 3 | 11709 | app ≥ 1.17.0 | **No → control** |
| 4 | 11502 | app ≥ 1.15.0 | **No → control** |

For 1.23.0 every condition holds, so the winner depends on whether priority 1 or 4 is "highest". That ordering is decided in native code. **Unknown.**

**Consequences (Inferred, if the snapshot matched live):**
- About 93 % of users would run a 121xx–123xx strategy (CANDIDATE_V1 family). About 2.4 % (A053 group 10: 95 % × 30 % ÷ 12) would run 11900, and the baseline 5 % would run 11905, 11807 or control.
- Every 121xx–123xx value appears in the snapshot. Of the older values, only 11900, 11905 and 11807 do. The rest (11510–11925 otherwise, and 12001–12009) would be reachable only through experiments not in this snapshot.

### 1.3 Value → strategy table (resolver)
- `_VALUE_TO_ID` (value → id) is at :10-98.
- `_STRATEGY_PATHS` (id → script) is at :134-207.
- `resolve_by_value` is at :100-117. An unknown value logs `push_error` on `rel`/`pre` builds and `push_warning` otherwise (:112-115), then uses `CONTROL_ID = normal_level_0` (:7, :116).
- `_create` loads the script (:209-218). A script that cannot be instantiated returns `null`, and `LevelSelector.select` then fails with `strategy_unavailable` (`S/level_selector.gd:73-75`).
- Instances are cached per id (:125-131), and the resolver itself is a static singleton (`S/level_selector.gd:19-32`). Strategy objects therefore keep member state (`_ctx`, caches) between calls. **Verified.**

Cross-check (scripted, **Verified**):
- 72 values map to 72 ids and 72 paths, one to one. For every value V the id is `normal_level_V` and the file is `nl_V_strategy.gd`; value 0 uses `nl_control_strategy.gd`.
- Each file's `get_strategy_id()` returns its own id.
- There are no value collisions. `NormalLevelConfig` has two constants equal to 0, `VALUE_CONTROL` (`scripts/module/abtest/config/normal_level_config.gd:100`) and `VALUE_GF_CONTROL` (:315). The second belongs to golden-fish normalisation, so it is not a resolver collision.

| Value | Config constant (`normal_level_config.gd` line) | Script | class_name → extends | Protocol | Notes |
|---|---|---|---|---|---|
| 0 | VALUE_CONTROL :100 | nl_control_strategy.gd | NLControlStrategy → LevelSelectionStrategy | LEGACY | §4.1 |
| 11510 | VALUE_LK_MOD_FREQ_BOOST :229 | nl_11510 | NL11510Strategy → LSS | **CANDIDATE_V1** | §4.1 |
| 11516 | VALUE_CHAIN_PERIODIC :195 | nl_11516 | NL11516Strategy → LSS | LEGACY | §4.1 |
| 11517 | VALUE_CHAIN_PROTECT :199 | nl_11517 | NL11517Strategy → LSS | LEGACY | §4.1 |
| 11518 | VALUE_CHAIN_MAX_RANK_STREAK :204 | nl_11518 | NL11518Strategy → LSS | LEGACY | §4.1 |
| 11807 | VALUE_SUPER_HARD_HARDER :532 | nl_11807 | NL11807Strategy → LSS | LEGACY | §4.1 |
| 11900 | VALUE_FUSION_BASE :378 | nl_11900 | NL11900Strategy → LSS | LEGACY | §4.1 |
| 11901 | VALUE_CLIMAX_LATE :836 | nl_11901 | → LSS | LEGACY | §4.1 |
| 11902 | VALUE_CLIMAX_EARLY :837 | nl_11902 | → LSS | LEGACY | §4.1 |
| 11903 | VALUE_CLIMAX_BOTH :838 | nl_11903 | → LSS | LEGACY | §4.1 |
| 11904 | VALUE_SINGLE_REGION_V3_RETEST_ALL_ONE :683 | nl_11904 | → LSS | LEGACY | §4.1 |
| 11905 | VALUE_SINGLE_REGION_V3_RETEST_ALTERNATE :684 | nl_11905 | → LSS | LEGACY | §4.1 |
| 11906 | VALUE_SINGLE_REGION_V3_ALTERNATE_CONSERVATIVE :713 | nl_11906 | → LSS | LEGACY | §4.1 |
| 11907 | VALUE_SINGLE_REGION_V3_BY_DDA :714 | nl_11907 | → LSS | LEGACY | §4.1 |
| 11908 | VALUE_SINGLE_REGION_V3_BY_STRATEGY :715 | nl_11908 | → LSS | LEGACY | §4.1 |
| 11909 | VALUE_SINGLE_REGION_V3_BY_PRECAT :716 | nl_11909 | → LSS | LEGACY | §4.1 |
| 11910 | VALUE_TOOL_NO_DEMOTE :794 | nl_11910 | → LSS | LEGACY | §4.1 |
| 11911 | VALUE_CHANNEL_ASSIST_TOOL_NO_DEMOTE :795 | nl_11911 | → LSS | LEGACY | §4.1 |
| 11912 | VALUE_DAILY_WINCOUNT_RAISE :796 | nl_11912 | → LSS | LEGACY | §4.1 |
| 11913 | VALUE_DAILY_WINCOUNT_RAISE_D2 :797 | nl_11913 | → LSS | LEGACY | §4.1 |
| 11914 | VALUE_DAILY_WINCOUNT_RAISE_STRONG :798 | nl_11914 | → LSS | LEGACY | §4.1 |
| 11915 | VALUE_DAILY_WINCOUNT_RAISE_STRONG_D2 :799 | nl_11915 | → LSS | LEGACY | §4.1 |
| 11916 | VALUE_TOOL_HOARD_PRESSURE :800 | nl_11916 | → LSS | LEGACY | §4.1 |
| 11917 | VALUE_FULLHP_RANK :801 | nl_11917 | → LSS | LEGACY | §4.1 |
| 11918 | VALUE_LOWER_PROMOTE_THRESHOLD_15_50 :802 | nl_11918 | → LSS | LEGACY | §4.1 |
| 11919 | VALUE_ELO_FIXED_BAND :664 | nl_11919 | → LSS | LEGACY | §4.1 |
| 11920 | VALUE_ELO_DDA_BAND :665 | nl_11920 | → LSS | LEGACY | §4.1 |
| 11921 | VALUE_SP_TT_RETEST :854 | nl_11921 | → LSS | LEGACY | §4.1 |
| 11922 | VALUE_LK_MOD_REMOVED :855 | nl_11922 | → LSS | LEGACY | §4.1 |
| 11923 | VALUE_SERVER_REC_V3_ACTIVE :156 | nl_11923 | → LSS (delegates to NL12100Strategy) | LEGACY | §4.1 |
| 11924 | VALUE_SERVER_REC_V3_STANDBY :159 | nl_11924 | → LSS (delegates to NL12100Strategy) | LEGACY | §4.1 |
| 11925 | VALUE_SERVER_REC_V3_STANDBY_2 :162 | nl_11925 | → LSS (delegates to NL12100Strategy) | LEGACY | §4.1 |
| 12001 | VALUE_RETURNEE_SPECIAL :379 | nl_12001 | NL12001Strategy → NL11900Strategy | (inherits LEGACY) | §4.3 |
| 12002 | VALUE_RETURNEE_EASY :380 | nl_12002 | → NL11900Strategy | (inherits) | §4.3 |
| 12004 | VALUE_DIGIT_MILESTONES :381 | nl_12004 | → NL11900Strategy | (inherits) | §4.3 |
| 12005 | VALUE_HARD_R4_RATING :382 | nl_12005 | → NL11900Strategy | (inherits) | §4.3 |
| 12006 | VALUE_HARD_ALTERNATE_RATING :383 | nl_12006 | → NL12005Strategy | (inherits) | §4.3 |
| 12007 | VALUE_DAILY_FIRST_CEILING_MINUS_ONE :386 | nl_12007 | → LSS | LEGACY | §4.3 |
| 12008 | VALUE_DAILY_FIRST_R4 :387 | nl_12008 | → LSS | LEGACY | §4.3 |
| 12009 | VALUE_DAILY_FIRST_COMBINED :388 | nl_12009 | → LSS | LEGACY | §4.3 |
| 12100 | VALUE_FUSION_BASE_V121 :390 | nl_12100 | → LSS | CANDIDATE_V1 | §4.3 |
| 12101 | VALUE_PASS_TIME_DDA_STRATEGY :394 | nl_12101 | → NL12100Strategy | (inherits) | §4.3 |
| 12102 | VALUE_PASS_TIME_DDA_SIZE :395 | nl_12102 | → NL12100Strategy | (inherits) | §4.3 |
| 12103 | VALUE_V6_HARD_RATING :396 | nl_12103 | → NLV6DifficultyStrategy → NL12100 | (inherits) | §4.3 |
| 12104 | VALUE_V6_R4_EARLY_MILD :397 | nl_12104 | → NLV6DifficultyStrategy | (inherits) | §4.3 |
| 12105 | VALUE_V6_R4_EARLY_AGGRESSIVE :398 | nl_12105 | → NLV6DifficultyStrategy | (inherits) | §4.3 |
| 12106 | VALUE_HARD_PREV_EASE :401 | nl_12106 | → NL12100Strategy | (inherits) | §4.3 |
| 12107 | VALUE_HARD_NEXT_EASE :404 | nl_12107 | → NL12100Strategy | (inherits) | §4.3 |
| 12108 | VALUE_HARD_BOTH_EASE :407 | nl_12108 | → NL12100Strategy | (inherits) | §4.3 |
| 12201 | VALUE_RATING_SORTED :410 | nl_12201 | → NL122xxCandidateStrategy → NL12100 | (inherits) | §4.3 |
| 12202 | VALUE_RATING_SORTED_NO_STYLE :413 | nl_12202 | → NL12201Strategy | (inherits) | §4.3 |
| 12203 | VALUE_DYNAMIC_SIZE_LATE :415 | nl_12203 | → NL122xxCandidateStrategy | (inherits) | §4.3 |
| 12204 | VALUE_SUPER_HARD_R4_ONLY :418 | nl_12204 | → NL122xxCandidateStrategy | (inherits) | §4.3 |
| 12205 | VALUE_SUPER_HARD_LATE :419 | nl_12205 | → NL122xxCandidateStrategy | (inherits) | §4.3 |
| 12206 | VALUE_SUPER_HARD_NEXT_SMALL :420 | nl_12206 | → NL122xxCandidateStrategy | (inherits) | §4.3 |
| 12207 | VALUE_ELO_V2_TIME :391 | nl_12207 | → LSS | CANDIDATE_V1 | §4.3 |
| 12208 | VALUE_ELO_V2_BEHAVIOR :392 | nl_12208 | → LSS | CANDIDATE_V1 | §4.3 |
| 12209 | VALUE_ASSIST_TOOL_WIN_PROMOTE :416 | nl_12209 | → NL122xxCandidateStrategy | (inherits) | §4.3 |
| 12210 | VALUE_ELO_ORIGINAL_FUSION :393 | nl_12210 | → LSS | CANDIDATE_V1 | §4.3 |
| 12300 | VALUE_FUSION_BASE_V123 :421 | nl_12300 | → NL12100Strategy | CANDIDATE_V1 | §4.3 |
| 12301 | VALUE_SUPPLY_DENSE_055 :427 | nl_12301 | → NLRegularSupplyStrategy → NL12300 | (inherits) | §4.3 |
| 12302 | VALUE_SUPPLY_HIDDEN_SINGLE_L1_V2 :428 | nl_12302 | → NLRegularSupplyStrategy | (inherits) | §4.3 |
| 12303 | VALUE_SUPPLY_CLIMAX_FILTERS :429 | nl_12303 | → NLRegularSupplyStrategy | (inherits) | §4.3 |
| 12304 | VALUE_SUPPLY_ALL :430 | nl_12304 | → NLRegularSupplyStrategy | (inherits) | §4.3 |
| 12305 | VALUE_DDA_V6_NO_CONSECUTIVE_R4 :422 | nl_12305 | → NL12300Strategy | (inherits) | §4.3 |
| 12306 | VALUE_DDA_V6_FIX_RANGE :423 | nl_12306 | → NL12300Strategy | (inherits) | §4.3 |
| 12307 | VALUE_DIFFICULTY_V7_DELAYED_1_50 :425 | nl_12307 | → NL12300Strategy | (inherits) | §4.3 |
| 12308 | VALUE_DIFFICULTY_V7_RATING_CAP :426 | nl_12308 | → NL12300Strategy | (inherits) | §4.3 |
| 12309 | VALUE_FUSION_BASE_V123_UNFILTERED_SP_TT :424 | nl_12309 | → NL12300Strategy | (inherits) | §4.3 |
| 12310 | VALUE_SERVER_REC_V4_ACTIVE :165 | nl_12310 | → LSS | (base default CANDIDATE_V1; no override) | §4.3 |
| 12311 | VALUE_SERVER_REC_V4_STANDBY :168 | nl_12311 | → LSS | (same) | §4.3 |
| 12312 | VALUE_SERVER_REC_V4_STANDBY_2 :171 | nl_12312 | → LSS | (same) | §4.3 |

LSS = `LevelSelectionStrategy`. The class/extends/protocol columns come from line 1-2 and `select_protocol()` of each file. **Verified.** Rows marked "(inherits)" take the protocol of their parent class (§4.2).

**Config values with no strategy.** These are `NormalLevelConfig` constants that are not in `_VALUE_TO_ID`, so the resolver maps them to control (value 0). **Verified** by script.

| Range | Values | Constant names (config lines) |
|---|---|---|
| 113xx | 11301–11311 | BIG_BOARD…PACE_G4 (:102-123) |
| 114xx | 11401 | SERVER_REC (:127) |
| 115xx | 11501–11509, 11511–11515 | DIFF_DIFFICULTY_*, ISOMORPHIC_DEDUP, GF_*, SP_TT_ROTATION, PRE_CAT_*, SERVER_REC_V2 |
| 117xx | 11701–11711 | GOOD_FIRST_*, DELAY_R4_NODE, RATING_TIERED, SINGLE_REGION_ALL_ONE/ALTERNATE, LK_MOD_DELIVERY_PACED, V113_ROLLBACK_ALL, SERVER_REC_ACTIVE/STANDBY |
| 118xx | 11801–11806, 11808, 11809 | DYNAMIC_SIZE_*, SPECIAL_LAYOUT_V2_G1-3, SUPER_HARD_UI_ONLY, ONEFISH_STATE_FIX* |
| 119xx iOS | 11951–11972 | VALUE_IOS_* (:863-926) |

- No code outside the config reads any `VALUE_IOS_*` constant, and `AbConfigBase.value()` does not remap values (`scripts/module/abtest/config/ab_config_base.gd:167-170`). An iOS cohort served 119xx+51 would therefore run **control**, not its Android twin. **Inferred** (it depends on what the server sends).
- Several retired features live on inside newer strategies:
  - 11708, "delivery-paced lk_mod", lives on as `DeliveryPacedCursor` in the 119xx family.
  - 11709, "V113 rollback all", lives on as `_filter_v113` in the 119xx family.
  - 11706/11707 (single-region) lives on in 11904/11905.
  - **Inferred** from the names and the identical mechanisms.
- A value (in config) whose name matches no strategy: none beyond the list above.

**Strategy files with no A/B value.** These are abstract bases, **Verified** by script:
- `nl_122xx_candidate_strategy.gd` (NL122xxCandidateStrategy → NL12100)
- `nl_regular_supply_strategy.gd` (NLRegularSupplyStrategy → NL12300; `_supply_group_value()` returns 0, `ST/nl_regular_supply_strategy.gd:22-23`)
- `nl_v6_difficulty_strategy.gd` (NLV6DifficultyStrategy → NL12100; `_variant()` returns 0, `ST/nl_v6_difficulty_strategy.gd:23-24`)
- `hard_rating_selector.gd` is a static helper, not a strategy. Only nl_12005 and its subclass nl_12006 use it (§2.5).

**Config helpers that matter for selection:**
- `is_lk_mod_freq_boost_active()` includes 11510 (`normal_level_config.gd:963-965`). It is used only for the special-intro UI (`scripts/module/game/view/game_page.gd:1684`).
- `is_super_hard_harder_active()` includes 11807 (:988-989). It is used in DDA exclusion and pre-cat (`scripts/module/game_state/game_state.gd:5327-5338`).
- `is_server_rec_active()` covers 11923/11924/11925 and 12310/12311/12312 (:946-953).
- `is_pre_cat_excluded()` covers 11923/11924/11925 only (:957-959). It is used at `game_page.gd:4925`.
- `is_chain_strategy_active()` (:974-977) has **no caller** (grep). It is dead.
- All **Verified**.

---

## 2. Shared pipeline

### 2.1 LevelSelector flow (`S/level_selector.gd`)
1. `select(level_num, rank_override, pre_cat_pend, ignore_special)` (:67-92):
   - It snapshots progress (:69).
   - It reads `ABTestManager.normal_level.value()` (:71) and resolves the strategy (:72).
   - It builds a `LevelSelectRequest` with `rebuild_selection = true` (:82-84).
   - It dispatches on `select_protocol()` (:86-92). **Verified.**
2. **LEGACY protocol** (`_select_with_legacy_protocol` :97-114) is used by control, 115xx–119xx except 11510, and 12001–12009.
   - It makes a single call to `strategy.select()`.
   - The selector **does not** run `FinalLevelValidator` or `PuzzleDeduplicator`; each legacy strategy must call them itself.
   - If the outcome has no `entry`, it goes to `_fail_and_restore` (:368-377): progress is restored, status is `failed`, and it returns `{}`.
   - **No fallback chain** runs. The caller then logs "LevelSelector failed to deliver entry" (`game_page.gd:2137-2139`). **Verified.**
3. **CANDIDATE_V1 protocol** (`_select_with_candidate_protocol` :118-136 and `_run_candidate_loop` :141-205) is used by 11510.
   - The selector calls `strategy.select()` repeatedly, up to `MAX_CANDIDATE_CHECKS = 800` (:16, :151-152).
   - For each candidate it runs `FinalLevelValidator.validate` (:175), then `PuzzleDeduplicator.inspect` (:186) if the candidate is valid and accepted.
   - It returns the first non-duplicate (:188-193).
   - It feeds `request.candidate_check` back to the strategy and sets `rebuild_selection = false` (:202-203).
   - If the strategy reports `failed_reason == "duplicate_fallback"`, the last checked duplicate is delivered with status `duplicate_fallback` (:159-167).
   - Any other failure goes to `_deliver_fallback` (:134-136). **Verified.**
4. **Fallback chain** (`_deliver_fallback` :300-339; candidate protocol and delegates only):
   - (a) First valid entry of `BankData.get_levels(SizeModifier size, rank_override or current_strategy or 3)`, status `fallback_regular`.
   - (b) First valid entry of 10x10 rank 3, status `fallback_fixed`.
   - (c) The built-in puzzle `LevelSelectionFallback.LEVEL_DATA` (`S/delivery/level_selection_fallback.gd:14-40`), seed 100003, status `fallback_builtin`.
   - `_find_valid_bank_entry` (:343-365) always scans from **index 0** and **never calls `PuzzleDeduplicator.inspect`**; it only resolves the pid.
   - Each fallback stage therefore delivers the same puzzle every time it fires. This is a **dedup bypass**. Note that `current_strategy` (a tier 1-7) is used directly as the rank here (:315-316). **Verified.**
5. `_finalize` (:237-293):
   - It calls `strategy.on_delivery(entry)`; fallback deliveries pass `strategy = null`, so no hook runs.
   - It builds the retry params (`RetryPuzzleBuilder.build`) and writes the recent-puzzle record.
   - It marks a server rec delivered when `_rec_qid` is present (:286-288).
   - The recent record is what `PuzzleDeduplicator` reads (`GameState.find_recent_puzzle`, `scripts/module/game_state/game_state.gd:4888-4893`; `RECENT_PUZZLES_LIMIT = 100` at :645). **Verified.**
6. Other selector hooks delegate to the resolved strategy. Among control and 115xx–119xx, the overrides are:
   - `is_hard_level`: 11923/11924/11925.
   - `is_super_hard_level`: 11807.
   - `on_level_won_settlement`: 11517, 11907, 11910, 11911, 11919, 11920.
   - `build_rec_request` / `get_rec_model_name`: 11923/11924/11925.
   - The hooks are `is_hard_level`, `is_super_hard_level`, `max_strategy_at`, `min_strategy_at` (:394-429), `apply_won_settlement` (:225-229) and `build_rec_request`/`rec_model_name` (:51-57).
   - **Verified** (grep of `func is_hard_level|...` across `ST/`).

### 2.2 Base class (`ST/level_selection_strategy.gd`)
- Defaults:
  - The protocol is CANDIDATE_V1 (:43-44).
  - The rec body sets `ab_group=treatment`, `ab_test_group_id=str(value)` and `next_has_pre_cat=false` (:50-57).
  - `select` returns `{}` (:59-60). `on_delivery` and `on_level_won_settlement` are no-ops (:63-64, :82-83). `elo_v2_performance_score` returns -1 (:85-86).
  - `is_hard_level(L)` is `L ≥ 21 and L % 10 == 0` (:91-92). `is_super_hard_level` is false (:106-107).
  - `max_strategy_at`: 2 for L<21, 3 for 21–50, 4 for 51–100, 5 for 101–200, 6 for ≥201 (:109-118).
  - `min_strategy_at` is 2 when max ≥ 5, else 1 (:120-121).
- `SELECT_PROTOCOL_LEGACY = 0` and `CANDIDATE_V1 = 1` (:29-31). **Verified.**

### 2.3 The common "legacy scan" engine
Control, 11516-11518, 11807 and every 119xx file except 11923-11925 carry a copy-pasted engine. The citations here use `ST/nl_control_strategy.gd`; 11900 is identical, with its own line numbers in §4.1.
1. **Context pipeline** (`select` :50-95):
   - Size comes from `SizeModifier.get_size` (`S/context/size_modifier.gd:4-12`): levels 1–10 use `[4,5,6,6,8,6,7,8,9,7]`; level 11+ cycles `[8,10,10,9,10,10,9,10,10,10]`. A result of 0 returns `no_size`.
   - `HardLevelModifier` (`S/context/hard_level_modifier.gd:7-14`) sets `is_hard = LevelSelector.is_hard_level(L)`. It is skipped when `rank_override > 0`. A hard level forces rank 5, tier "N".
   - With `rank_override > 0`, `StrategyModifier.apply_override` runs (`S/context/strategy_modifier.gd:8-11`). Otherwise, if the level is not hard, `_apply_strategy` runs.
   - `DailyFirstEasyModifier` (`S/context/daily_first_easy_modifier.gd:11-21`) lowers the strategy by 1 on the day's first eligible non-hard, non-override level when strategy > 1. It consumes the flag.
   - `TierFallbackModifier` (`S/context/tier_fallback_modifier.gd:7-16`) drops tier "N" to "" when the (size, rank) has no N-tier regular or lkstyle entry.
2. **Tier/rank mapping** (`scripts/module/gameplay/model/level_data.gd:11-39`):
   - Strategy 1→r1, 2→r2, 3→r3, 4→r4.
   - Strategy 5→r4 tier H, 6→r5 tier N, 7→r5 tier H.
   - Tier is "N" for every strategy except 5 and 7, which are "H".
3. **Control `_apply_strategy`** = `StrategyModifier.apply_normal` (`S/context/strategy_modifier.gd:29-49`):
   - At L ≥ 51 it forces `current_strategy ≥ 2`.
   - `LevelData.resolve_strategy(L, cur, 5)` returns 1 for L ≤ 5 (`level_data.gd:405-410`).
   - The strategy is capped at 2 (L<21), 3 (21–50) or 4 (≥51).
   - When the capped strategy is ≥ 3, the final strategy is a **uniform** `randi_range(2, cap)` (`S/level_selection_random.gd:15-24`).
   - **Consequence:** under control, strategies 5/6/7 (rank 4H/5) are never reached on non-hard levels, even when `_current_strategy` is 5–7 and `max_strategy_at` allows it. **Inferred.**
4. **119xx `_apply_strategy`** (e.g. `ST/nl_11900_strategy.gd:157-174`) uses the same caps, but draws the reasoning rank with weights instead of uniformly. It calls `LevelSelectionRandom.pick_untagged_reasoning` (`S/level_selection_random.gd:61-73`):
   - cap 3: R2 30%, R3 70%.
   - cap 4: R2 20%, R3 30%, R4 50%.
   - **Verified.**
5. **Special levels.** `SpecialProvider.SPECIAL_LEVELS` (`S/provider/special_provider.gd:4-23`):
   - sp: 10, 20, 30, 40, 50, 55, 60, 62, 70, 75, 80, 90, 100, 123, 456.
   - lk: 200, 250, 314.
   - They are checked **after** the modifiers, so DailyFirstEasy can be consumed on a special level where the fixed puzzle ignores the lowered strategy. This applies to every legacy strategy (control :73-81). **Verified** (ordering); whether that is intended is **Unknown**.
   - Delivery (`_deliver_special` control :310-319) validates, then dedup-inspects, and **delivers even on duplicate** with `duplicate_fallback`.
   - An invalid special entry returns `{}` (failure, with no regular fallback in legacy). **Verified.**
6. **Pools** (`LevelData.build_pools`, `level_data.gd:262-298`):
   - Sources are `regular` (tier-filtered, falling back to all tiers if both regular and lkstyle are empty), `lkstyle`, `gc` (only 10x10 r1 or size 11) and `lk_mod`.
   - `lk_mod` is included only when `include_lk_mod`; it excludes reserved indices and matches on `r` when `strict_rank`, else on `maxR`.
   - **10x10 rank 3/4 regular is dropped on the main path** unless `force_include_regular` (:277-278).
   - Control passes `include_lk_mod = is_main_path = (L ≥ 51)` (control :84-86). **Verified.**
7. **Cursor** (`S/cursor/bank_cursor.gd:9-12`):
   - L ≥ 51 uses `MainBankCursor`, persistent per (size, rank, tier) `main_bank_progress` (`S/cursor/main_bank_cursor.gd:18-84`).
   - **Rollover:** when `idx ≥ regular+lkstyle+gc`, idx resets to 0 and `transform = (t+1) % 8` (:75-84). Transforms come from `LevelData.apply_transform` in `pick_at` (`level_data.gd:360-372`). lk_mod is never transformed and its index never rolls over (:344-346, :383).
   - **lk_mod interleave:** `pick_at` returns lk_mod when `since_lk ≥ 4` and lk entries remain (`level_data.gd:344-346`). That is roughly one lk_mod puzzle per 5 picks.
   - L < 51 uses `LegacyBankCursor` (`S/cursor/legacy_bank_cursor.gd:13-24`): `bank_index % total`, no transforms and no lk_mod. The order is the stored bank order (regular, then lkstyle, then gc; `level_data.gd:385-397`). **Verified.**
8. **Scan / filters**:
   - `_scan_current_pool` (control :163-187) rejects entries with more than 2 single-cell regions (`COARSE_SINGLE_LIMIT`, :21). It also has a dispersion check.
   - **`_dispersion_enabled` is initialised false and never set true** (:89, :241), so `_is_too_dispersed` (:211-219) is **dead code** in every legacy-engine copy. **Verified.**
   - Rejected entries are skipped by advancing the cursor. That skip is persistent, because the idx is saved.
   - When `_inner_budget ≤ 1`, the last *rejected* entry is returned anyway (:182-183).
   - The main loop (:98-130) runs validation, then the AB single-region limit (`ABTestManager.single_region_num.single_limit_at`, :205-206), then dedup.
9. **Dedup** (`S/delivery/puzzle_deduplicator.gd:10-16`):
   - The puzzle id is `_pid_h` + `_pid_s[transform]` (lk_mod uses transform 0), or `compute_puzzle_id` (:29-57). On non-`rel` builds the table pid is cross-checked against a recompute (:51-56).
   - A puzzle counts as a duplicate when it is in the last 100 recent puzzles **at a different level number**. Replaying the same level is not a duplicate.
   - Legacy strategies retry up to `min(cursor.budget(), recent_count+1)` times (control :143-144, :120-127), then **deliver the duplicate** as `duplicate_fallback`. **Verified.**
10. **Relax ladder** (`_relax_next` control :236-272), run when the budget is exhausted or the scan is empty:
    - Phase 1 disables dispersion; this is a no-op, since dispersion is already off.
    - Phase 2 disables the coarse single limit.
    - Phase 3 disables the AB filter.
    - Phase 4 switches to tier "".
    - Phase 5 tries each lower rank, from original−1 down to 1.
    - Phase 6 tries each higher rank, up to the highest rank with any pool (`_max_available_rank` probes 1..7, :293-299).
    - Phase 7 has no match arm; it only rescans.
    - Rank can therefore silently change by more than one step. **Verified.**
11. **Validator** (`S/delivery/final_level_validator.gd:6-93`):
    - It checks the shape: size, region rows/cols, region ids, the solution column range and `QueendokuCore.validate_solution_entry` (one per row/col/region and no touching, :88).
    - `sp`/`lk` entries without `_rec_qid` skip the shape and rule checks (:9, :59-71).
    - It normalises numeric metadata and sets `_delivery_size` and `_delivery_rank`. **Verified.**

### 2.4 Other cursors and providers
- **`DeliveryPacedCursor`** (`S/cursor/delivery_paced_cursor.gd`, used by every 119xx legacy file for L ≥ 51):
  - `advance` bumps `idx` (regular) or the lk idx, but **not `since_lk`** (:8-16).
  - `since_lk` is incremented only on actual delivery, through `count_delivery` called from `on_delivery` (:26-41). It is reset to 0 when lk_mod is delivered.
  - lk_mod insertion is therefore paced by delivered levels, not by scanned candidates.
  - ELO-sorted lk_mod picks (`_elo_sorted_pick`) bump the lk idx in `count_delivery`, because they bypass `advance` (:31-34). **Verified.**
- **`SuperHardBankCursor`** (`S/cursor/super_hard_bank_cursor.gd:28-63`, 11807):
  - `pos` = `SuperHardSchedule.bank_pos(L, anchor, total)`, with `advance` as a **no-op** (:53-54).
  - Schedule: L ≥ 35 and L % 10 == 5; idx = posmod(ordinal(L) − ordinal(anchor), total); transform = (seq/total) % 8 (`scripts/module/gameplay/core/super_hard_schedule.gd:22-61`). **Verified.**
- **`ClimaxFilterProvider`** (`S/provider/climax_filter_provider.gd:26-64`):
  - Buckets are by (size, rank, singleCount) from `bankDataClimaxFilters`: sizes 8/9/10, ranks 3/4, singleCount 0/1, 500 entries each per the decoded data.
  - Progress is sequential `idx + skip`, wrapping into `t_pos` (transform). It returns `{}` once `t_pos ≥ 8`, so the bank is exhausted after 8 passes.
  - It commits only on delivery. **Verified.**
- **`SingleRegionSuppProvider`** (`S/provider/single_region_supp_provider.gd:21-58`):
  - It **returns `{}` unless `target_single_count == 1`** (:23-24).
  - It is sequential with no transform and does not roll over (returns `{}` at the end, :33-34).
  - The decoded bank covers only sizes 8-10, ranks 3/4, plus 10x10 r5, and every entry has exactly 1 single region. **Verified.**
- **`SpTtProvider`** (`S/provider/sp_tt_provider.gd:25-90`, 11921):
  - It rotates over 6 shape categories, starting from the saved cursor.
  - Each category has sequential progress and an allowed-transform list: cat 1 = [0]; cats 2-3 = rotations [0..3]; cats 4-6 = all 8 (:18-19, :94-102).
  - It commits on delivery. **Verified.**
- **`EloSortedPickProvider`** (`S/provider/elo_sorted_pick_provider.gd`, 11919/11920):
  - The pool is sorted by `eloRating` (ties by pid). Non-lk_mod entries with more than 1 single region are excluded (:27-66).
  - The pick walks upward from the random target rating to the upper band bound (:141-148).
  - When nearest is allowed, it then walks downward within the band, then outward by distance (:149-173).
  - It skips pids already in `elo_selected_pids`. With nearest allowed, a second pass ignores that set (:130-135).
  - No transform is applied to main-pool items (:190-192).
- **`EloAuxProvider`** (`S/provider/elo_aux_provider.gd:24-90`): ELO-sorted orders over the SingleRegion and ClimaxFilters banks; the climax one has transform progress. **Verified** (skimmed).
- **Unused helpers.**
  - `TailSorted*` cursors (`S/cursor/tail_sorted_*.gd`) are referenced only by nl_12307.
  - `V6FilteredPoolCursor` is used only by NLV6DifficultyStrategy and nl_12308.
  - Neither is used by control or 115xx–119xx. **Verified** (grep).

### 2.5 `hard_rating_selector.gd` (shared helper; used only by 12005/12006)
- `rank_at(level, alternate)` (:4-11) computes `index = (level−110)/10`. The index is decremented once for each special level ≥ 110 and < `level` that ends in 0; on the shipped list those are 200 and 250.
- The result is rank 5 if `alternate` and `index % 2 == 1`, else rank 4.
- For level < 110 the index is negative. GDScript truncating division and modulo give `-1 % 2 == -1`, so rank is always 4 there. **Inferred.**
- `filter_pool(entries, rank)` (:13-21) keeps entries where `r == rank` and `tier == "N"`, and either rank 4 with `rating ≥ 7200`, or rank 5 with `0 ≤ rating ≤ 16454`. **Verified.**

### 2.6 Bases `nl_regular_supply_strategy.gd` / `nl_v6_difficulty_strategy.gd` (abstract bases)
- **NLRegularSupplyStrategy** (→NL12300) adds an "ordered supply" source when L ≥ 51 (`SUPPLY_MIN_LEVEL`, :11). It is skipped for super-hard levels.
  - It runs its own dedup retry cap `min(total_cap, recent+1)` (:52-54), then reports `duplicate_fallback` (:84-94).
  - It commits on delivery only when the delivered `_bank_source` matches (:96-100).
- **NLV6DifficultyStrategy** (→NL12100):
  - It raises `max_strategy_at` to `DifficultyV6Rules.strategy_cap` (:26-27).
  - It uses V6 rating-cap and required-single filtered pools with a `V6FilteredPoolCursor` (:81-100).
  - Its relax order is: rating constraint first, then the single constraint, then the parent ladder (:102-119).
- **Verified**; their subclasses are covered in §3 and §4.2–4.3.

### 2.7 Retry lock and failed selection (new; Verified)

- **Selection runs once per level.** `_finalize` (`LS:237-293`) calls `GS.finalize_selected_puzzle` (`GS:4906-4923`), which appends the recent-puzzle record and **locks** the level to this puzzle (`_retry_puzzle_level = level_num`, `GS:4921-4922`).
- On the next entry to the same level, `game_page.gd:1408-1427` finds `GS.get_retry_puzzle(level)` (`GS:4094-4097`) and replays that exact puzzle in `bank_mode`, without calling `LevelSelector`.
- The lock is released when the level is won (`GS._apply_level_won`, `GS:5249`), when a golden-fish or colour-challenge level is skipped (`GS:3700-3701`, `GS:3861-3862`), and by the returnee/endgame paths (`game_page.gd:2432, 2473, 2660`).
- **Consequence.** Failing and retrying a level never re-rolls the puzzle, and a mid-level A/B switch does not change it. Dedup deliberately ignores same-level repeats (`S/delivery/puzzle_deduplicator.gd:15`).
- **When selection returns `{}`** (any LEGACY failure, or `strategy_unavailable`), `_setup_entry_normal` logs "LevelSelector failed to deliver entry" and returns false (`game_page.gd:2137-2139`). `on_show` then shows Home and hides the game page (`game_page.gd:1461-1466`). The player sees the level fail to open; there is no retry loop. This settles the "caller behaviour" question for 12002, 12004 and 12005/12006 failures.
- **Golden-fish and colour-challenge levels** use their own selectors first and fall back to `LevelSelector.select` only if those return nothing (`game_page.gd:2098-2119`). The returnee path routes through `LevelSelector` even on those level kinds (`game_page.gd:2079-2095`).

### 2.8 The A/B single-region limit is constant (new; Verified)

- The legacy engines and the 121xx+ `_accept_regular_candidate` reject a regular candidate when `_count_single_regions(...) > _ab_single_limit()` (`ST/nl_control_strategy.gd:199-206`).
- `_ab_single_limit()` calls `ABTestManager.single_region_num.single_limit_at(level, rank)`, which **ignores both arguments and the A/B value** and returns `SINGLE_LIMIT_BASELINE = 1` (`scripts/module/abtest/config/single_region_num_config.gd:46-47`).
- The config still declares six values (`VALUE_DEFAULT` … `VALUE_ZERO_101`) with default `VALUE_ALL_ONE` (3), and the bundled snapshot ships rollout values 2 and 3 for it. None of them change selection in this build.
- **Effective rule for every strategy:** "at most one single-cell region" on regular candidates, unless a strategy turns the A/B filter off (exact-count strategies 11902–11909, 11916, 12300 family) or relax phase 3 drops it.

### 2.9 Style-similarity filter (new; Verified)

Used by 11919, 11920, 12201, 12207, 12208 and 12210 (`scripts/module/gameplay/core/level_similarity.gd`):
- Each puzzle has a 5-bin technique histogram `stepHist` and an 8-dim z-scored order vector `stepOrderZ` (`extract_vec`, `:35-47`). Entries missing either are never filtered.
- `final_similarity = 0.5 · cos(stepHist_a, stepHist_b) + 0.5 · (1 + mean(z_a · z_b)) / 2` (`:49-81`). Two puzzles are the same style when this is ≥ `SAME_STYLE_THRESHOLD` = 0.932 (`:31`, `is_same_style` `:83-86`).
- `creates_excess_groups(candidate, window, max_groups, budget)` (`:94-141`) unions same-size, same-style items in the window plus the candidate. It returns true when more than `max_groups` groups of size ≥ 2 exist. Only boards of equal size are compared.
- **The budget fails open:** when comparisons or time run out, it returns false and the candidate is accepted (`:127-128`, `is_budget_exhausted` `:144-148`).

### 2.10 Pass-time median table (new; Verified)

Used by 12101/12102 and the ELO-v2 time score:
- `LevelPassTimeMedian.median_sec(size, rank)` reads the shipped `assets/cfg/level_pass_time_median.json` (`scripts/module/gameplay/model/level_pass_time_median.gd:4-18`). The file's own `metric` field says the medians are of `game_end.time_total` on first wins.
- Values in seconds (rank → median; `default` when the rank is missing):

| Size | default | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|---|
| 4 / 5 / 6 / 7 | 27 / 48 / 53 / 94 | – | – | – | – | – |
| 8 | 81 | – | 78 | 80 | 84 | – |
| 9 | 109 | – | 92 | 108 | 134 | – |
| 10 | 129 | 111 | 104 | 126 | 156 | 181 |
| 11 | 226 | 98 | 124 | 171 | 267 | 282 |
| other | 117 | | | | | |

- Records come from `GS:4747-4756` (`record_normal_pass_time`), capped at `NORMAL_PASS_TIME_LIMIT = 10` (`GS:162`), and persisted in the main save (`GS:5736`, `GS:5969`). `PassTimeDda` keeps only the last 10 normal-source records (`scripts/module/gameplay/core/pass_time_dda.gd:6-23`).

---

## 3. Strategy matrix (all 72 values)

Columns: A/B value | file | class (extends) | size rule | rank/difficulty rule | pool / bank | ordering & transform | special/scheduled levels | server rec | dedup | edge cases / unreachable | key citations. Citations without a path refer to the row's own file.

Legend:
- "Engine" = the legacy scan engine of §2.3.
- "DPC" = DeliveryPacedCursor (main path) / LegacyBankCursor (L<51).
- "MBC" = MainBankCursor / LegacyBankCursor.
- "v113" = `_filter_v113`, which drops every regular entry with `batch=="v113"`. The decoded banks contain **0** such entries, so it is a no-op on shipped data (**Verified** by script).
- In every row, special levels are delivered (with the duplicate delivered anyway) unless the row says otherwise.

| A/B | file | class (extends) | size rule | rank/difficulty rule | pool / bank | ordering & transform | special/scheduled | server rec | dedup | edge cases / unreachable | key citations |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | nl_control | NLControlStrategy (LSS) | SizeModifier | apply_normal: cap 2/3/4, uniform 2..cap; hard → r5 N | build_pools, lk_mod on main path, 10x10 r3/4 regular dropped | MBC; 8-transform rollover; lk_mod every since_lk ≥ 4 (counted per scan) | special after modifiers; ignores `ignore_special` | no | inspect; retry ≤ recent+1, then deliver duplicate | dispersion filter dead; strategies 5-7 unreachable on non-hard levels | `ST/nl_control_strategy.gd:50-130,133-134,236-272`; `S/context/strategy_modifier.gd:29-49` |
| 11510 | nl_11510 | NL11510Strategy (LSS), **CANDIDATE** | SizeModifier | apply_normal (as control) | regular build **without lk_mod** (`include_lk_mod=false`, main path kept so the 10x10 r3/4 drop applies) + forced lk_mod "G2" stage | MBC; lk_mod no transform | lk_mod G2 at L ≥ 11, then every 3 levels after the last replacement; not on special, DFLD or hard levels; special stage after the lk stage | no | selector loop dedup; special duplicate → replaced by regular; lk_mod duplicate → next lk_mod; regular duplicate → duplicate_fallback; then fallback chain (no dedup) | invalid special → `invalid_special` → fallback chain; `ignore_special` ignored | `ST/nl_11510_strategy.gd:90-126,170-180,189,203-249,277-312,500-507` |
| 11516 | nl_11516 | (LSS) | SizeModifier | apply_normal | as control; force_include_regular while the chain filter is on | MBC | chain filter (`isChainedStrategy`) at L ≥ 22, then every 6 levels | no | as control | an inner-budget rejected entry can leak a non-chained puzzle; special/DFLD/hard levels push `last` +1 even inside the cooldown | `ST/nl_11516_strategy.gd:99,118,166-178,227,290-298,389-414` |
| 11517 | nl_11517 | (LSS) | SizeModifier | apply_normal | as 11516 | MBC | chain filter on the level after a win with no promotion (L ≥ 6, cooldown 6) | no | as control | the pending flag is consumed even when blocked, so the trigger is lost | `ST/nl_11517_strategy.gd:93-104,178-187,394-` |
| 11518 | nl_11518 | (LSS) | SizeModifier | apply_normal | as 11516 | MBC | chain filter when rank == segment cap and streak ≥ 2 (cooldown 6) | no | as control | **never triggers at L ≥ 101** (cap 5/6 unreachable by rank ≤ 4, except rank_override = 5 at 101-200); streak is never reset by non-cap levels | `ST/nl_11518_strategy.gd:103-104,174-204,418-448` |
| 11807 | nl_11807 | (LSS) | SizeModifier; **11 on super-hard** | apply_normal capped; weighted R2/R3/R4 (own copy); super-hard → strategy from the scheduled bank entry (4/6/7) | super-hard: whole SuperHard bank (275); else as control | SuperHardBankCursor: schedule-fixed idx, transform = seq/total; else MBC | super-hard on L ≥ 35, L%10 == 5; overrides specials 55 and 75 | no | super-hard: cursor does not advance, so the retry loop re-picks the same entry and delivers the duplicate | on relax `_use_super_hard_pool=false` → normal pools at size 11 | `ST/nl_11807_strategy.gd:74-75,102-104,108,121,131-137,179-218,342,357-366` |
| 11900 | nl_11900 | (LSS) | SizeModifier | weighted reasoning (§2.3 item 4) | as control + v113 | **DPC** (delivery-paced lk_mod) | **honours `ignore_special`** (the only 115xx–119xx file that does) | no | as control | v113 filter no-op on shipped data | `ST/nl_11900_strategy.gd:98,106-108,157-182,286-296,392-393` |
| 11901 | nl_11901 | (LSS) | SizeModifier | 11900 | climax bank (singleCount 1) before the regular pool, for non-hard non-override rank 3/4 | Climax: sequential + transform pass | – | no | climax: invalid/duplicate → skip+1 up to recent+1 tries | climax fires on every rank 3/4 non-hard level, any segment | `ST/nl_11901_strategy.gd:102-113,190-206` |
| 11902 | nl_11902 | (LSS) | SizeModifier | 11900 | (a) normal: 50% climax singleCount 0 when strategy == segment max; (b) hard: exact single count 0 (80%) / 1 (20%) with supp | DPC; climax transforms | – | no | as engine; supp entries go through the dedup loop | climax is **unreachable at L ≥ 101** (strategy ≤ 4 < max 5/6); hard target 0 → supp dead; force_include_regular is a no-op (rank 5) | `ST/nl_11902_strategy.gd:129-134,143-149,154-161,199-200,233-238,245-262,303-318,388-397,501-505` |
| 11903 | nl_11903 | (LSS) | SizeModifier | 11900 | like 11902, but climax is always tried at the segment max: 50/50 primary 0 or 1, then the other | as 11902 | – | no | as 11902 | same L ≥ 101 dead zone | `ST/nl_11903_strategy.gd:119-124,133-142` |
| 11904 | nl_11904 | (LSS) | SizeModifier | 11900 (own logging copy) | **all levels** (incl. hard/override): exact single count = 1; force_include_regular; AB filter off | DPC | – | no | engine | lkstyle has 0 singles in every entry, so only regular/supp can match; supp only for sizes 8-10, r3/4, 10x10 r5 | `ST/nl_11904_strategy.gd:126,134-152,288-306,395-403,534-538` |
| 11905 | nl_11905 | (LSS) | SizeModifier | 11900 (own copy) | exact single count drawn 0 (30%) / 1 (70%) per level; rank 1 clamped to 1 | DPC | – | no | engine | target 0 has no supp; the draw happens even on special levels | `ST/nl_11905_strategy.gd:124,154-156,168-187,227,346` |
| 11906 | nl_11906 | (LSS) | SizeModifier | 11900 | as 11905 with weights 50/50 | DPC | – | no | engine | as 11905 | `ST/nl_11906_strategy.gd:13,59,91,103-111` |
| 11907 | nl_11907 | (LSS) | SizeModifier | 11900 | exact single count weights keyed by the pending DDA strategy (2-4) and the up/hold-down flag; only normal levels | DPC | – | no | engine | pending strategy 1 or 5-7 → no filter; DFLD may lower the rank to 1 while target 0 | `ST/nl_11907_strategy.gd:88,206-225,230-232` |
| 11908 | nl_11908 | (LSS) | SizeModifier | 11900 | exact single count weights by rank: r5 30/70; r2-4 30/70 if rank == pre-draw cap, else 50/50; r1 none | DPC | – | no | engine | applies on hard (r5) and override levels too | `ST/nl_11908_strategy.gd:86-87,109-118,203,213-217` |
| 11909 | nl_11909 | (LSS) | SizeModifier | 11900 | exact single count 0 when L > 20, rank ≥ 2 and a pre-cat scenario hits (hard-next / struggle / demote) | DPC | – | no | engine | target 0 → supp dead | `ST/nl_11909_strategy.gd:88,113-121` ; `scripts/module/gameplay/core/pre_cat_decider.gd:29-38` |
| 11910 | nl_11910 | (LSS) | SizeModifier | 11900; settlement: no demotion below the pre-level strategy when a tool or revive was used | 11900 | DPC | – | no | engine | also counted as a clean win via GameState | `ST/nl_11910_strategy.gd:365-371`; `scripts/module/game_state/game_state.gd:5305-5316` |
| 11911 | nl_11911 | (LSS) | SizeModifier | as 11910, but only if the `has_assist` user tag == 1 | 11900 | DPC | – | no | engine | tag fetched async; before it resolves `cached_value() == -1`, so no protection | `ST/nl_11911_strategy.gd:62,362-370` |
| 11912 | nl_11912 | (LSS) | SizeModifier | 11900, then clamp to [2, max(rmax,2)] when L ≥ 31 and today's wins ≥ 10 (L ≤ 100) / ≥ 20 | 11900 | DPC | – | no | engine | upper clamp never binds; floor 2 only bites 31-50 strategy 1 | `ST/nl_11912_strategy.gd:34-41,168-183` |
| 11913 | nl_11913 | (LSS) | SizeModifier | 11912 + day-2+ gate | 11900 | DPC | – | no | engine | – | `ST/nl_11913_strategy.gd:162-167,177-178` |
| 11914 | nl_11914 | (LSS) | SizeModifier | 11912 with floor 3 | 11900 | DPC | – | no | engine | at 31-50 it forces strategy 3 exactly; overrides the R2 draw | `ST/nl_11914_strategy.gd:25,162` |
| 11915 | nl_11915 | (LSS) | SizeModifier | 11914 + day-2+ gate | 11900 | DPC | – | no | engine | – | `ST/nl_11915_strategy.gd:26,160-165,173-174` |
| 11916 | nl_11916 | (LSS) | SizeModifier | "G4 pressure": at L ≥ 6 with L%10 == 3, if any tool stock > 10 and today's tool+revive < 4 → strategy = **rmax (up to 6, past the cap 4)** + exact single count 0; deferral logic | 11900 + exact filter | DPC; on forced bypass `since_lk` treated as 0 (no lk_mod) | deferred pressure can **skip a special level** (e.g. 314 after 313) | no | engine | supp dead (target 0); AB filter off on G4 levels; marks a DDA-exclusion G4 level | `ST/nl_11916_strategy.gd:148,156,195,237-273,279-299,304-318,391-396,571-577` |
| 11917 | nl_11917 | (LSS) | SizeModifier | 11900 (GameState: promotion needs full HP) | 11900 | DPC | – | no | engine | file identical to 11900 except id and the `ignore_special` check | `ST/nl_11917_strategy.gd:82`; `scripts/module/game_state/game_state.gd:5184-5187` |
| 11918 | nl_11918 | (LSS) | SizeModifier | 11900 (GameState: win threshold 1 at 15-50) | 11900 | DPC | – | no | engine | identical to 11917 | `ST/nl_11918_strategy.gd:78`; `scripts/module/game_state/game_state.gd:5168-5172` |
| 11919 | nl_11919 | (LSS) | SizeModifier | 11900; ELO on ranks 3/4/5, fixed band E∈[0.4,0.6], init 400 | ELO sorted main pool → ELO aux (single-region, climax) → closest; then engine with ELO-band and style filters | sorted by eloRating from a random target; no transform on main | – | no | ELO: dedup retries, then the duplicate is accepted; selected-pid memory | relax ladder extended to 9 phases | `ST/nl_11919_strategy.gd:121-130,154-168,190-201,243-245,364-443,444-482,559-599` |
| 11920 | nl_11920 | (LSS) | SizeModifier | as 11919, but band by DDA state (0..3), new-player init −1 / old 750, K 48/32/16 for new players | as 11919 | as 11919 | – | no | as 11919 | band 0 (initial) has lower bound −∞, so aux is ineligible | `ST/nl_11920_strategy.gd:27-28,93,98,201-207,543-557`; `scripts/module/gameplay/core/elo_rating_math.gd:13-18,52-73` |
| 11921 | nl_11921 | (LSS) | SizeModifier | 11900 | SP_TT bank first at L ≥ 11, then every 3 levels after the last replacement; regular pools **without lk_mod** | SP_TT category rotation + per-category transforms | sp_tt replaces the level; not on special/DFLD/hard levels | no | sp_tt duplicate delivered immediately (no retry) | fires even with rank_override | `ST/nl_11921_strategy.gd:107-117,130,178-190,408-421,429-433` |
| 11922 | nl_11922 | (LSS) | SizeModifier | 11900 | 11900 **without lk_mod** (`include_lk_mod=false`, main-path drop kept) | DPC (lk branch never taken) | – | no | engine | – | `ST/nl_11922_strategy.gd:96,313,331` |
| 11923 | nl_11923 | (LSS) | server size; local → NL12100 | server qid strategy → rank/tier; hard = rank ≥ 4 with min gap 6 (L ≥ 21) | server queue (LevelRecManager); local fallback **delegated to NL12100** | server order (queue); transform from qid | special via local engine with modifiers | **yes**, L ≥ 21, no override, no DFLD | server: invalid/duplicate entries skipped; never delivers a duplicate | no fallback chain if the local path fails (legacy) | `ST/nl_11923_strategy.gd:137-163,231-256,276-303,306-371,378-392,397-438,443-460` |
| 11924 | nl_11924 | (LSS) | = 11923 | = 11923 | = 11923; rec model `standby` | = | = | yes | = | = | `ST/nl_11924_strategy.gd:103-113` |
| 11925 | nl_11925 | (LSS) | = 11923 | = 11923 | = 11923; rec model `standby-2` | = | = | yes | = | = | `ST/nl_11925_strategy.gd:103-113` |
| 12001 `RETURNEE_SPECIAL` | `ST/nl_12001_strategy.gd` | `NL12001Strategy` (`NL11900Strategy` → `LevelSelectionStrategy`), LEGACY | Same as baseline (`SizeModifier`). SP_TT swap keeps the baseline size. **Verified** | Same as baseline 11900. SP_TT swap keeps `_delivery_rank`. **Verified** | Returnee active: replaces a regular/lkstyle/gc baseline with an SP_TT entry (same size and rank, ≤ 1 single-cell region). Otherwise 11900 pools. **Verified** | SP_TT categories rotate from the category cursor. Transform 0 only. Skips buckets already rolled over (`t_pos > 0`). Scan capped at 300. **Verified** | 11900 specials. Baselines from sp/lk/lk_mod are never swapped and do not decrement the returnee count. **Verified** | None | Baseline: 11900 internal dedup. Swap: validated and inspected; an SP_TT duplicate is delivered as `duplicate_fallback` **in preference to a non-duplicate baseline**. **Verified** | Scan limit returns the baseline and discards `found_duplicate` (`:56-57`). On swap the baseline cursor slot is consumed via `super.on_delivery(_baseline_entry)`, but the baseline is never played. **Verified/Inferred** | `:14-94`, `:96-105`, `:107-121`; `GS:1938-1965`; `scripts/module/game_state/returnee_level_policy.gd:4-13` |
| 12002 `RETURNEE_EASY` | `ST/nl_12002_strategy.gd` | `NL12002Strategy` (`NL11900Strategy`), LEGACY | `SizeModifier.get_size`. **Verified** | Returnee: rank drawn from `[lower, ceiling-1]`. If upper = 3 and lower ≤ 2, draws R2/R3 at 30/70; otherwise uniform. The other ranks in range are tried in ascending order. **Verified** | 11900 pools at the chosen rank, tier "", v113 filtered, then `SingleRegionSuppProvider` (up to 16 skips). Requires **exactly 1** single-cell region. **Verified** | Sequential cursor (`DeliveryPacedCursor` ≥ 51, `BankCursor` below), at most 48 attempts per rank. Special lk_mod skip-ahead scan. **Verified** | Special levels (and `ignore_special` off) go to the 11900 baseline and are not counted against the returnee quota. **Verified** | None | Strict: duplicates are rejected and never delivered. All ranks failing returns `returnee_single_region_pool_empty` (legacy, so no fallback). **Verified** | The R4-weight branch (`:96-97`) is unreachable because upper ≤ 3 (`scripts/module/game/view/game_page.gd:2469`, `returnee_level_policy.gd:12-13`). Hard levels are not exempt: a returnee gets an easy rank on a XX0 level. The lk_mod skip loop has an off-by-one (see §4.3). **Verified/Inferred** | `:13-34`, `:36-76`, `:78-98`, `:103-120` |
| 12004 `DIGIT_MILESTONES` | `ST/nl_12004_strategy.gd` | `NL12004Strategy` (`NL11900Strategy`), LEGACY | Milestone uses the digit-SP entry's own size (9–12 per LEVEL_SYSTEM). Otherwise 11900. **Verified/Inferred** | Milestone uses the entry's `r` as `_bank_rank`. Otherwise 11900. **Verified** | `bankDataDigitsSP` entry whose `pattern == str(level)`. Levels 44 and 104 get the `SpecialProvider` entry for 40 / 100. **Verified** | Fixed (no cursor). **Verified** | 30 milestones (`:4-8`) override specials 40/100 and many hard XX0 levels (140, 150, 190, 300, …). `ignore_special` is ignored. **Verified** | None | `_deliver_special`: duplicate still delivered (`duplicate_fallback`). **Verified** | Missing pattern returns `missing_digit_sp_<n>` (legacy, so no fallback). Milestone hard levels lose the R5 hard treatment. **Verified** | `:15-35`, `:37-40`; `ST/nl_11900_strategy.gd:376-385` |
| 12005 `HARD_R4_RATING` | `ST/nl_12005_strategy.gd` | `NL12005Strategy` (`NL11900Strategy`), LEGACY | `SizeModifier`; always 10 on XX0 levels. **Verified** | Hard levels ≥ 110, non-special, no override: rank from `HardRatingSelector.rank_at(level, false)` = always R4, tier N. **Verified** | R4: `bankDataHardR4` filtered to r = 4, N, rating ≥ 7200, as the only (regular) pool. R5: build_pools strict-N filtered to rating 0–16454. **Verified** | `DeliveryPacedCursor(sz, rank, "N")`, budget = pool × 8 transforms. **Verified** | Hard levels < 110 and special levels use 11900 (R5). **Verified** | Validated and inspected. Duplicate accepted only on the last budget slot. **Verified** | Shares main-progress key `10_4` with ordinary 10×10 R4 N progress, so the cursor idx is shared across different pools. **Inferred** Empty budget returns a fail (legacy). **Verified** | `:12-59`; `ST/hard_rating_selector.gd:4-21` |
| 12006 `HARD_ALTERNATE_RATING` | `ST/nl_12006_strategy.gd` | `NL12006Strategy` (`NL12005Strategy`), LEGACY | As 12005 | `_alternate_hard() = true`: odd hard index gets R5, even gets R4. The index skips special XX0 levels ≥ 110 (200, 250). **Verified** | As 12005 | As 12005 | As 12005 | None | As 12005 | – | `:7-8`; `ST/hard_rating_selector.gd:4-11` |
| 12007 `DAILY_FIRST_CEILING_MINUS_ONE` | `ST/nl_12007_strategy.gd` | `NL12007Strategy` (`LevelSelectionStrategy`, a copy of 11900), LEGACY | `SizeModifier`. **Verified** | Daily-first available: **fixed** ceiling−1, no sampling (consumed only if ceiling > 1). Otherwise 11900 sampling. **Verified** | 11900 pools / relax ladder (identical code). **Verified** | 11900 cursor. **Verified** | Specials always served: **ignores `ignore_special`** (`:68`). **Verified** | 11900-style internal. **Verified** | The later `DailyFirstEasyModifier` is a no-op after consumption, so there is no double ease. **Verified** | `:128-155`, `:63`, `:68-71`, `:373-395` |
| 12008 `DAILY_FIRST_R4` | `ST/nl_12008_strategy.gd` | `NL12008Strategy` (`LevelSelectionStrategy`), LEGACY | As 12007 | Daily-first available and ceiling == 4: **fixed R4** (no ease); the flag is consumed and the level marked daily-first (settlement-exempt). Otherwise sample, then `DailyFirstEasyModifier` −1. **Verified** | As 12007 | As 12007 | As 12007 | None | As 12007 | – | `:128-142` |
| 12009 `DAILY_FIRST_COMBINED` | `ST/nl_12009_strategy.gd` | `NL12009Strategy` (`LevelSelectionStrategy`), LEGACY | As 12007 | Daily-first: ceiling 4 gives fixed R4; otherwise fixed ceiling−1. **Verified** | As 12007 | As 12007 | As 12007 | None | As 12007 | – | `:131-137` |
| 12100 `FUSION_BASE_V121` | `ST/nl_12100_strategy.gd` | `NL12100Strategy` (`LevelSelectionStrategy`), CANDIDATE_V1 | `SizeModifier`. Super-hard levels are 11×11. `_resolve_board_size` hook (identity). **Verified** | R1 for levels 1–5. Otherwise current strategy capped by segment (2 / 3 / 4), sampled if ≥ 3. Hard = R5N. Super-hard = bank entry's r/tier. **Verified** | 11900-like pools **without lk_mod** (`include_lk_mod = false`); all v113 dropped. lk_mod and SP_TT are served only in the "alt" stage. Super-hard uses the full SuperHard bank. **Verified** | Stage order: alt → special → regular. Alt = SP_TT/lk_mod blocks of 6, alternating source. First alt at level 11, then every ≥ 3 levels. SP_TT applies its category transforms. Regular uses the sequential cursor with 8-transform rollover. **Verified** | Special levels (unless super-hard: 55 and 75 become super-hard, V). Super-hard at ≥ 35, XX5. **Verified** | None (base `build_rec_request`, not rec-active per `NLC:946-953`) | Selector-level (candidate). Regular: up to `min(budget, recent+1)` dedup retries, then duplicate fallback. Special dup and **lk_mod alt dup** are delivered as `duplicate_fallback`. SP_TT alt dup scans the next SP_TT. **Verified** | Invalid special is fatal (`invalid_special`), so the selector bank fallback runs (`:198-200`). lk_mod alt dup clears the pending commit, so lk progress and the alt block do not advance and the same lk_mod is re-offered next level. **Inferred** The alt trigger does not check `rank_override`. **Verified** | `:65-100`, `:103-157`, `:185-242`, `:245-294`, `:302-338`, `:389-430`, `:578-591`, `:664-667` |
| 12101 `PASS_TIME_DDA_STRATEGY` | `ST/nl_12101_strategy.gd` | `NL12101Strategy` (`NL12100Strategy`) | As 12100 | From level 6, using the last 10 normal pass times vs median: ≥ 6 slow gives SLOW and the segment min; otherwise FAST and the segment max. Fewer than 10 records: no change. **Verified** | As 12100 | As 12100 | As 12100 | None | As 12100 | Override skipped if daily-first-easy fired this selection, or on hard / super-hard / override levels. Not applied to the alt / special stages. **Verified** | `:9-16`; `ST/nl_12100_strategy.gd:343-371`; `scripts/module/gameplay/core/pass_time_dda.gd:15-40` |
| 12102 `PASS_TIME_DDA_SIZE` | `ST/nl_12102_strategy.gd` | `NL12102Strategy` (`NL12100Strategy`) | From level 51: FAST gives size +1, SLOW gives −1, clamped 8–10. Applied only to the regular stage. **Verified** | As 12100 | As 12100 at the adjusted size | As 12100 | As 12100 | None | As 12100 | Alt (SP_TT/lk_mod) uses the unadjusted size because it runs before `_begin_regular_search`. **Verified** | `:9-16`; `ST/nl_12100_strategy.gd:165-174`; `pass_time_dda.gd:42-47` |
| 12103 `V6_HARD_RATING` | `ST/nl_12103_strategy.gd` | `NL12103Strategy` (`NLV6DifficultyStrategy` → `NL12100Strategy`) | Parent | `_variant() = VARIANT_HARD_RATING` (1). Hard rating caps: levels 101–200 ≤ 15133, 201–400 ≤ 15838, 401–600 ≤ 16454. **Verified** (rules); parent in §2.6 | Parent | Parent | Parent | None | Parent | – | `:12-13`; `scripts/module/gameplay/core/difficulty_v6_rules.gd:4-35` |
| 12104 `V6_R4_EARLY_MILD` | `ST/nl_12104_strategy.gd` | `NL12104Strategy` (`NLV6DifficultyStrategy`) | Parent | Variant 2: R4 cap reached at level 41; alternate from 51; constraint window to 70. **Verified** (rules) | Parent | Parent | Parent | None | Parent | – | `:14-15`; `difficulty_v6_rules.gd:21-62` |
| 12105 `V6_R4_EARLY_AGGRESSIVE` | `ST/nl_12105_strategy.gd` | `NL12105Strategy` (`NLV6DifficultyStrategy`) | Parent | Variant 3: R4 cap at 31; alternate from 41; window to 70. **Verified** (rules) | Parent | Parent | Parent | None | Parent | – | `:14-15`; `difficulty_v6_rules.gd:21-62` |
| 12106 `HARD_PREV_EASE` | `ST/nl_12106_strategy.gd` | `NL12106Strategy` (`NL12100Strategy`) | As 12100 | If the next level (lv+1) is hard or super-hard and the sampled strategy == segment cap, use cap−1. **Verified** | As 12100 | As 12100 | Hard test uses the number rule only, so neighbours of special XX0 levels are eased too. **Verified** | None | As 12100 | Sets `_hard_neighbor_eased` on the entry, which goes into the retry params. **Verified** | `:17-42`; `S/delivery/retry_puzzle_builder.gd:8,67` |
| 12107 `HARD_NEXT_EASE` | `ST/nl_12107_strategy.gd` | `NL12107Strategy` (`NL12100Strategy`) | As 12100 | As 12106 but tests lv−1 (the level after a hard one). **Verified** | As 12100 | As 12100 | As 12106 | None | As 12100 | As 12106 | `:26-42` |
| 12108 `HARD_BOTH_EASE` | `ST/nl_12108_strategy.gd` | `NL12108Strategy` (`NL12100Strategy`) | As 12100 | As 12106 for lv±1. **Verified** | As 12100 | As 12100 | As 12106 | None | As 12100 | As 12106 | `:27-44` |
| (abstract) | `ST/nl_122xx_candidate_strategy.gd` | `NL122xxCandidateStrategy` (`NL12100Strategy`) | As 12100 | As 12100 | As 12100 | Adds an "ordered" stage between the cursor build and the regular scan (hooks `_ordered_available`, `_next_ordered_candidate`, `_apply_ordered_check`, `_reset_ordered_state`). **Verified** | As 12100 | None | As 12100. Ordered-candidate checks are routed to the hook. **Verified** | Unlike 12100, an invalid special continues to regular instead of being fatal (`:177-179`). **Verified** | `:33-75`, `:161-204`, `:276-286` |
| 12201 `RATING_SORTED` | `ST/nl_12201_strategy.gd` | `NL12201Strategy` (`NL122xxCandidateStrategy`) | As 12100 | Rank as 12100. When rank ∈ {3, 4, 5}, tier ≠ H, not super-hard, and the `RatingBandTable` band is valid (level ≥ 21; R5 only from level 101), selection walks a **rating-sorted** order. This includes hard R5N levels ≥ 101. **Verified** | Current regular/lkstyle/gc pools sorted by `rating` (then pid) | 6 ordered stages: style-on {in-band fresh, in-band restart, above-band}, then style-off {same}. Never below `band.x`. Transform 0; the main cursor is **not advanced**. Style filter: recent 14 levels, ≤ 2 same-style groups, 400 ms / 100-comparison budget. **Verified** | As 12100 | None | Ordered dup / invalid / not-accepted silently goes to the next ordered item (never `duplicate_fallback`). Afterwards, regular as 12100. **Verified** | A long ordered walk counts toward the 800-check cap, so it can reach `candidate_loop_overflow` and the selector bank fallback. **Inferred** | `:45-132`, `:134-138`; `scripts/module/gameplay/core/rating_band_table.gd:4-60`; `S/provider/rating_sorted_pick_provider.gd:8-101` |
| 12202 `RATING_SORTED_NO_STYLE` | `ST/nl_12202_strategy.gd` | `NL12202Strategy` (`NL12201Strategy`) | As 12201 | As 12201 | As 12201 | Starts at stage 3, so stages 0–2 (style-on) are unreachable. **Verified** | As 12100 | None | As 12201 | – | `:11-12`; `ST/nl_12201_strategy.gd:93-101` |
| 12203 `DYNAMIC_SIZE_LATE` | `ST/nl_12203_strategy.gd` | `NL12203Strategy` (`NL122xxCandidateStrategy`) | Level ≥ 51, non-hard, non-super-hard: XX1 resets to 8; XX9 and XX0 are 10; otherwise the persisted x (8–10). If x equals the last delivered size with a streak ≥ 2, a random other size from {8, 9, 10}. Settlement: promote gives x−1, demote gives x+1, tool use freezes x. **Verified** | As 12100 | As 12100 at the dynamic size (also used by alt) | As 12100 | As 12100 | None | As 12100 | The streak is tracked at selection time (`_begin_context`), not at delivery, so reselects or retries can inflate it. **Inferred** Uses the `bsz11802_*` GameState keys. **Verified** | `:34-72`, `:78-107` |
| 12204 `SUPER_HARD_R4_ONLY` | `ST/nl_12204_strategy.gd` | `NL12204Strategy` (`NL122xxCandidateStrategy`) | As 12100 (11 on super-hard) | Super-hard difficulty from a bank of SuperHard r = 4 entries plus `bankDataSuperHardR4`, so always R4. **Verified** | That combined bank (cached). Falls back to the full bank if empty. **Verified** | `SuperHardBankCursor` over the combined bank | As 12100 | None | As 12100 | Also flags `is_super_hard_stale_fixed_rank_active` (`NLC:991-992`, consumer `scripts/module/game/stale_endgame_gate.gd:28`). **Verified** | `:11-27` |
| 12205 `SUPER_HARD_LATE` | `ST/nl_12205_strategy.gd` | `NL12205Strategy` (`NL122xxCandidateStrategy`) | As 12100 | Super-hard only from level 55 (55, 65, …); 35 and 45 are normal. **Verified** | As 12100 | As 12100 | Special levels 55 and 75 are still replaced by super-hard. **Verified** | None | As 12100 | Stale gate as 12204. **Verified** | `:9-10` |
| 12206 `SUPER_HARD_NEXT_SMALL` | `ST/nl_12206_strategy.gd` | `NL12206Strategy` (`NL122xxCandidateStrategy`) | Level ≥ 35 with level % 10 == 6, super-hard anchor set, not hard / super-hard / special: board 8. **Verified** | As 12100 | As 12100 | As 12100 | As 12100 | None | As 12100 | Stale gate as 12204. **Verified** | `:11-20` |
| 12207 `ELO_V2_TIME` | `ST/nl_12207_strategy.gd` | `NL12207Strategy` (`LevelSelectionStrategy`; a standalone copy of the 12100/122xx stages), CANDIDATE_V1 | As 12100 (11 on super-hard via the full bank) | As 12100. ELO applies at levels ≥ 21, rank ∈ {3, 4, 5}, not super-hard. Target = random rating inside the player's band; bounds from `band_for_state`. **Verified** | Regular pools as 12100. Ordered = `EloSortedPickProvider` "main" order (entries with `eloRating` and ≤ 1 single-cell region), restricted to the **source of the cursor's scheduled entry**. Alt SP_TT/lk_mod picks are also ELO-sorted per bucket. **Verified** | Ordered sequence: in-band from target upward (skip selected) → in-band retry incl. selected → band left side → nearest outside, alternating. Uses the cursor's transform. The first ordered candidate advances the main cursor once. Style window = recent *won* ELO-v2 styles. **Verified** | As 12100. Specials are not ELO deliveries. **Verified** | None | Candidate. Ordered dup / invalid goes to the next item. Elsewhere as 12100. **Verified** | `_normal_level_override` / `_pass_time_verdict` are dead (no subclass). **Verified** Settlement score from time vs median. | `:76-118`, `:121-188`, `:657-747`, `:829-853`, `:1030-1059`; `scripts/module/gameplay/core/elo_rating_math.gd:37-92`; `scripts/module/gameplay/core/elo_v2_performance.gd:4-29` |
| 12208 `ELO_V2_BEHAVIOR` | `ST/nl_12208_strategy.gd` | `NL12208Strategy` (`LevelSelectionStrategy`) | As 12207 | As 12207 | As 12207 | As 12207 | As 12207 | None | As 12207 | Byte-identical to 12207 except id and `elo_v2_performance_score` = behaviour score (death → 0, perfect → 1, else 0.5). **Verified** | `:1030-1036`; `elo_v2_performance.gd:18-23` |
| 12210 `ELO_ORIGINAL_FUSION` | `ST/nl_12210_strategy.gd` | `NL12210Strategy` (`LevelSelectionStrategy`), CANDIDATE_V1 | As 12100 | 11900 sampling (fixed R1 ≤ 5). ELO as 12207, but K from the 11920 policy (`k_for_group`). Initial rating −1 for the "new" cohort (current level < 100 at first check) or 750 otherwise. **Verified** | As 12207 (main order, same-source restriction) | As 12207. Style window = all recent puzzles. Relax ladder has 9 phases (adds "ELO off" and "style off"). **Verified** | Alt / special always considered: **ignores `ignore_special`** (`:184-189`). Super-hard skips `count_delivery`. **Verified** | None | As 12207 | Relax phases 4–5 only toggle flags that the regular scan never reads, so they amount to plain rescans. **Inferred** Not in `FUSION_BASE_V121_GROUPS` but in the lk-mod-boost and super-hard-harder lists (`NLC:963-965,988-989`). **Verified** | `:124-166`, `:184-189`, `:391-430`, `:580-643`, `:787-788`, `:835-839` |
| 12209 `ASSIST_TOOL_WIN_PROMOTE` | `ST/nl_12209_strategy.gd` | `NL12209Strategy` (`NL122xxCandidateStrategy`) | As 12100 | As 12100. No selection change. **Verified** | As 12100 | As 12100 | As 12100 | None | As 12100 | Only calls `HasAssistUserTag.refresh_async()`. The effect is in DDA: a tool-assisted win counts as a clean win when the tag is 1 (`GS:5305-5316`). **Verified** | `:8-11`; `scripts/module/user_tag/config/has_assist_user_tag.gd:46-76` |
| 12300 `FUSION_BASE_V123` | `ST/nl_12300_strategy.gd` | `NL12300Strategy` (`NL12100Strategy`), CANDIDATE_V1 | As 12100 | As 12100. Plus a per-selection **target single-cell-region count**: 0 at 30 %, 1 at 70 % (forced to 1 at R1). **Verified** | 12100 pools with `force_include_regular` while the exact filter is on, so 10×10 R3/R4 regular comes back. A/B single-region filter off. Supplement from `SingleRegionSuppProvider` (target 1 only) when the inner scan is exhausted. **Verified** | As 12100. The exact-count filter rejects in scan. The first relax step drops the exact filter, then the 12100 ladder. **Verified** | As 12100. SP_TT alt skips `banned_pattern` ids. **Verified** | None | As 12100, plus: a non-exact regular dup disables the exact filter. **Verified** | After the relax drops the exact filter, later `_switch_pool` rebuilds exclude 10×10 R3/R4 regular again. **Verified** A supp entry's cursor advance consumes one main-pool slot. **Inferred** | `:10`, `:76-157`, `:173-225`, `:309-392`, `:426-439`; `level_data.gd:277` |
| 12301 `SUPPLY_DENSE_055` | `ST/nl_12301_strategy.gd` | `NL12301Strategy` (`NLRegularSupplyStrategy` → `NL12300Strategy`) | Parent | Parent | R2: regular + Dense0.55. R3/R4: lkstyle + Dense0.55. R5: regular + lkstyle. **Verified** | Parent (ordered supply stage; §2.6) | Parent | None | Parent | – | `:12-13`; `S/provider/regular_supply_provider.gd:17-26` |
| 12302 `SUPPLY_HIDDEN_SINGLE_L1_V2` | `ST/nl_12302_strategy.gd` | `NL12302Strategy` (`NLRegularSupplyStrategy`) | Parent | Parent | R2: regular + HiddenSingleL1v2. R3/R4: lkstyle + HSL1v2. R5: regular + lkstyle. **Verified** | Parent | Parent | None | Parent | – | `:12-13`; `regular_supply_provider.gd:27-34` |
| 12303 `SUPPLY_CLIMAX_FILTERS` | `ST/nl_12303_strategy.gd` | `NL12303Strategy` (`NLRegularSupplyStrategy`) | Parent | Parent | R2: regular. R3/R4: lkstyle + ClimaxFilter. R5: regular + lkstyle. **Verified** | Parent | Parent | None | Parent | – | `:12-13`; `regular_supply_provider.gd:35-42` |
| 12304 `SUPPLY_ALL` | `ST/nl_12304_strategy.gd` | `NL12304Strategy` (`NLRegularSupplyStrategy`) | Parent | Parent | R2: regular + Dense + HSL1v2. R3/R4: lkstyle + Dense + HSL1v2 + Climax. R5: regular + lkstyle. **Verified** | Parent | Parent | None | Parent | – | `:12-13`; `regular_supply_provider.gd:43-50` |
| 12305 `DDA_V6_NO_CONSECUTIVE_R4` | `ST/nl_12305_strategy.gd` | `NL12305Strategy` (`NL12300Strategy`) | As 12300 | At level ≥ 51, with a sampled R4, an R4 streak ≥ 3, and no daily-first pending: re-draw R2/R3 at 2:3. Streak = consecutive won R4 non-hard levels. **Verified** | As 12300 | As 12300 | With streak ≥ 3, specials at level ≥ 51 that are not hard or super-hard (62, 123, 314, 456) are suppressed via a temporary `ignore_special`; this also blocks the alt stage. **Verified** | None | As 12300 | Streak reset when cap < 4, or a non-R4 win with rank > 0. **Verified** | `:14-57` |
| 12306 `DDA_V6_FIX_RANGE` | `ST/nl_12306_strategy.gd` | `NL12306Strategy` (`NL12300Strategy`) | As 12300 | Clamps and **persists** the current strategy to [min, max]: max = segment cap (1 / 2 / 3 / 4), min = 2 if the cap is ≥ 4, else 1. Overrides `max_strategy_at`, so the global DDA ceiling never exceeds 4 (base allows 5–6 from 101). **Verified** | As 12300 | As 12300 | As 12300 | None | As 12300 | – | `:11-24`; `ST/level_selection_strategy.gd:109-121` |
| 12307 `DIFFICULTY_V7_DELAYED_1_50` | `ST/nl_12307_strategy.gd` | `NL12307Strategy` (`NL12300Strategy`) | As 12300 | As 12300 | Levels 1–50: entries flagged `delayed1_50` (or in an 87-pid list) are pushed to the tail and blocked while the guard is on. **Verified** | Levels 1–50 use `TailSortedLegacyBankCursor` (good entries first, then delayed). Guard drops when all good entries have been scanned, or on the first relax. **Verified** | As 12300 | None | As 12300 | Bank-index rewind writes key `sz_rank_N` for tier N, but GameState reads `sz_rank` (tier N has no suffix), so the **rewind is a no-op for tier-N**. **Verified** | `:16-135`; `scripts/module/gameplay/core/difficulty_v7_rules.gd:118-127`; `GS:4536-4538` |
| 12308 `DIFFICULTY_V7_RATING_CAP` | `ST/nl_12308_strategy.gd` | `NL12308Strategy` (`NL12300Strategy`) | As 12300 | R4 at levels 51–400, size 8 / 9 / 10: regular/lkstyle/gc filtered to `rating ≤ cap` (8: 7070 / 7120 / 7360; 9: 7030 / 7170 / 7210; 10: 7080 / 7130 / 7420 by segment). **Verified** | Capped pools with a dedicated `V6FilteredPoolCursor` (key `v7_<sz>_<r>_<tier>_<cap>`). The supplement is also rating-capped. **Verified** | `V6FilteredPoolCursor` (no lk_mod interleave; 8-transform rollover). The first relax removes the cap. **Verified** | As 12300 | None | As 12300 | Empty capped pool with target 1 goes straight to the capped supplement. **Verified** | `:15-99`; `difficulty_v7_rules.gd:10-26,129-153`; `S/cursor/v6_filtered_pool_cursor.gd:7-47` |
| 12309 `FUSION_BASE_V123_UNFILTERED_SP_TT` | `ST/nl_12309_strategy.gd` | `NL12309Strategy` (`NL12300Strategy`) | As 12300 | As 12300 | As 12300 | As 12300 | SP_TT alt does **not** skip banned patterns. **Verified** | None | As 12300 | – | `:11-12` vs `ST/nl_12300_strategy.gd:426-429` |
| 12310 `SERVER_REC_V4_ACTIVE` | `ST/nl_12310_strategy.gd` | `NL12310Strategy` (`LevelSelectionStrategy`), CANDIDATE_V1 by default | Server: as sent. Local: `NL12300` | Server: as sent. Hard = (server/special rank ≥ 4, or no preview and XX0 at ≥ 21), with a gap of at least 6 since the last hard level. Local: 12300 (its hard flag resolves through 12310). **Verified** | Server queue (`LevelRecManager`, model "active"). Local fallback: a private `NL12300Strategy` instance. **Verified** | Server FIFO, skipping invalid and duplicate entries; a preview skips known-bad heads. **Verified** | Specials are always fixed (`ignore_special` ignored). Local fallback for: level < 21, `rank_override`, daily-first available, queue empty or exhausted. **Verified** | **Yes**: `ab_test_group_id = "12310"`, `next_has_pre_cat` set for ≥ 21 when pre-cat is pending (hard / struggle). **Verified** | Server path filters duplicates itself, then the selector re-checks. A **duplicate special** is returned every iteration (select ignores the candidate check), so it runs to 800 checks, then `candidate_loop_overflow` and the bank fallback. **Inferred** | Super-hard: 12310's own `is_super_hard_level` is false, but local NL12300 serves 11×11 super-hard at XX5 ≥ 35, so the two disagree. **Inferred** `_mark_if_hard` runs at select time for server/special entries. **Verified** | `:55-69`, `:90-116`, `:185-256`, `:259-324`, `:331-348`, `:353-394`, `:399-416`; `NLC:946-953` |
| 12311 `SERVER_REC_V4_STANDBY` | `ST/nl_12311_strategy.gd` | `NL12311Strategy` (`LevelSelectionStrategy`) | As 12310 | As 12310 | Model `REC_MODEL_STANDBY` | As 12310 | As 12310 | Yes, `ab_test_group_id = "12311"` | As 12310 | Differs from 12310 only in strings and model (diff verified) | `:56,66` |
| 12312 `SERVER_REC_V4_STANDBY_2` | `ST/nl_12312_strategy.gd` | `NL12312Strategy` (`LevelSelectionStrategy`) | As 12310 | As 12310 | Model `REC_MODEL_STANDBY_2` | As 12310 | As 12310 | Yes, `"12312"` | As 12310 | Same as 12311 | `:56,66` |

---

## 4. Per-strategy notes

### 4.1 Control and 115xx–119xx

All of these extend `LSS` directly; there is no inheritance between them. "Overrides" means differences from the copy-pasted control/11900 text, found with `diff -B -w`.


#### 0 — NLControlStrategy (`ST/nl_control_strategy.gd`)
- This is the reference engine in §2.3. LEGACY (:47-48). `_apply_strategy` = `StrategyModifier.apply_normal` (:133-134), which uses the uniform reasoning draw.
- It uses the plain `BankCursor.create` cursor (MainBankCursor on L ≥ 51), so `since_lk` advances on every scanned candidate (`S/cursor/main_bank_cursor.gd:43-47`). **Verified.**
- `request.ignore_special` is not consulted (:78). **Verified.**
- Dead: `_is_too_dispersed` (:211-219), because `_dispersion_enabled` is never true. Relax phase 1 (:240-241) has no effect. **Verified.**

#### 11510 — NL11510Strategy, LK-mod frequency boost ("G2")
- **The only CANDIDATE_V1 strategy below 12100** (:87-88). Stages: `lk_mod` → `special` → `regular` (:102-124, :170-180).
- **lk_mod trigger** (`_evaluate_lk_mod_trigger` :277-288):
  - target = 11 if never replaced, else last+3.
  - It needs L ≥ target and the level must not be special, DFLD or hard.
  - The trigger is evaluated after the modifiers (:93-95), so a DFLD consumed this level blocks it (`scripts/module/game_state/game_state.gd:1321-1323,3981-3982`). **Verified.**
- **lk_mod candidate** (:292-312):
  - It uses `build_pools(...strict=false, include_lk_mod=true)["lk_mod"]` and matches on `maxR == ctx.rank`, sequential through the persistent `lkmod_progress`. It returns `{}` when exhausted.
  - No transform (:308). It is committed on delivery through `GameState.commit_lk_mod_g2_delivery` (:500-507; `game_state.gd:4711-4714`).
  - It therefore runs on **L 11–50 too**, where control has no lk_mod. **Verified.**
- **Regular stage:** pools are built with `include_lk_mod=false, is_main_path=L≥51` (:189). The main-path 10x10 r3/r4 regular drop still applies, and the interleaved lk_mod of control is gone. **Verified.**
- **Candidate feedback** (`_apply_candidate_check` :203-249):
  - Invalid lk_mod advances the lk progress and moves on.
  - Invalid special returns `invalid_special`, which reaches the selector fallback chain (`S/level_selector.gd:134-136`).
  - AB-filter rejection decrements the budget.
  - Duplicate lk_mod advances the lk progress and retries lk_mod.
  - **Duplicate special is silently replaced by a regular puzzle** (:240-242); control would deliver the duplicate.
  - Duplicate regular retries up to the cap, then `duplicate_fallback`. **Verified.**
- The AB single-region limit is applied as `accepted` *before* validation (:258-273, :124).
- Since `ignore_special` is not honoured (:173), special levels stay special for returnee/endgame flows. **Verified.**
- Dedup bypass: the fallback chain (§2.1 step 4). **Verified.**

#### 11516 — Chain periodic ("五关一个", one in five)
- Diff vs control: `_chain_trigger_active = _evaluate_chain_trigger(lv)` runs after the modifiers (:99-105).
- Trigger (:166-178): L ≥ 22 for the first time, else L ≥ last+6; not special, not DFLD, not hard.
- While the filter is active:
  - `build_pools(..., force_include_regular=true)` (:118, :344), so 10x10 r3/4 regular is kept.
  - The scan rejects entries without `isChainedStrategy` (:227).
  - Relax step 0 first drops the chain filter (:290-298). **Verified.**
- `on_delivery` (:389-414): a chained delivery sets `last = L` and tags the entry with `_chain_forced`.
  - Otherwise, if `last != 0` and the level is special, DFLD or hard, `last += 1`. That postpones the next target by one.
  - This happens **for any such level, even one that is not on the target** (there is no `lv ≥ target` check). Hard levels inside the cooldown (every 10th level) therefore stretch it. **Verified.**
- Data: `isChainedStrategy` exists in regular r1-r4 (r4 ≈ 1/3), lkstyle r2 (all) and lkstyle r3 (most); it is absent from all r5 and lkstyle r4/r5 (decoded banks, **Verified**).
- With R4 at sizes 8-10, the only chained candidates are about 100 regular entries each. Chain levels can never be r5; hard levels are excluded anyway. **Inferred.**
- Edge: when the inner scan budget runs out, `_scan_current_pool` returns the last *rejected* (non-chained) entry before relax (§2.3 item 8). The level is then delivered unchained, with no state change. **Inferred.**

#### 11517 — Chain protect ("降/保级触发", trigger on demote/hold)
- Overrides vs 11516: no level target (`ENGAGE_MIN_LEVEL=6`, :35).
- `on_level_won_settlement` (:178-187): if L ≥ 6, the strategy was **not promoted** (`ctx.strategy ≤ strategy_before_all`), and next−last ≥ 6 (or `last == 0`), it sets `chain_g2_pending`.
- `select` consumes the pending flag (:93) and cancels it on special, DFLD or hard levels (:99-104). The pending flag is lost in that case. **Verified.**
- The rest, including `on_delivery`'s `last+1` postponement, is identical to 11516 (:394-). **Verified.**

#### 11518 — Chain on max-rank streak ("三连最高难度", three in a row at max difficulty)
- Trigger (:189-204): L ≥ 21, not hard, not special, not DFLD; `ctx.rank == _segment_cap(L)`; `chain_g3_streak ≥ 2`; cooldown 6.
- Segment caps (:174-185): 2 for 6-20, 3 for 21-50, 4 for 51-100, 5 for 101-200, 6 for ≥ 201.
- `on_delivery` (:418-448): a chain delivery resets the streak to 0 and sets `last`. A non-chain delivery at cap rank increments the streak.
- **Below-cap deliveries do not reset the streak** (:434-435 return early). "Streak" is really a cumulative count since the last chain. **Verified.**
- **Unreachable:** for L ≥ 101 the cap is 5 or 6. Non-hard rank is ≤ 4 (§2.3 item 3) and hard levels are excluded, so the condition is never true.
  - The only exception is `rank_override = 5` at 101-200.
  - At ≥ 201, cap 6 exceeds every rank (max rank 5), so it is fully dead.
  - **Verified** (code) / **Inferred** (reachability).
- Relax `_switch_pool` can change `_ctx.rank` before `on_delivery`, which affects the streak accounting. **Inferred.**

#### 11807 — Super-hard "harder"
- Overrides `is_super_hard_level` = `SuperHardSchedule.is_super_hard` (:74-75). That puts 11807 in `is_super_hard_harder_active` (config :988-989), so GameState excludes super-hard levels from DDA and treats them as "hard" for pre-cat (`game_state.gd:5155-5162,5327-5338`).
- `select`: `SuperHardModifier.apply` (:102-104; `S/context/super_hard_modifier.gd:32-64`) sets size 11 and takes the strategy from the scheduled bank entry: r4→4, r5 N→6, r5 H→7.
  - The decoded bank has 7 r4, 10 r5 N and 258 r5 H entries, so super-hard levels are about 94% strategy 7 (r5 H). **Inferred** (data).
  - The anchor is the first super-hard level reached (`game_state.gd:4568-4572`).
- `_apply_strategy` is skipped on super-hard levels (:108).
- Specials are skipped on super-hard levels (:121). **Specials 55 and 75 are replaced by super-hard puzzles.** **Verified.**
- Pools = `LevelData.build_super_hard_pools()` with `SuperHardBankCursor` (:131-137, :357-366). `_strict_rank=true`.
- Non-super-hard levels use the control engine, but with **weighted** reasoning (own `_pick_untagged`, :179-218, weights :46-47 equal the shared ones).
- **Dedup is ineffective on super-hard levels.** The cursor's `advance` is a no-op, so every retry returns the same scheduled entry, and once `_dedup_retries` hits the cap the duplicate is delivered (control-engine loop + `S/cursor/super_hard_bank_cursor.gd:53-54`). **Inferred** (strong).
- Relax phase 4+ calls `_switch_pool`, which clears `_use_super_hard_pool` (:342). The super-hard level would then fall to normal pools at size 11 (gc11 / lkstyle11 / lk_mod size 11). **Verified** (code path); it is rarely reached.
- With `rank_override`, super-hard is disabled for that level (`super_hard_modifier.gd:38-40`). **Verified.**

#### 11900 — Fusion base
- Engine + weighted reasoning (:157-174).
- `_create_cursor` uses DeliveryPacedCursor on the main path (:179-182), and `on_delivery` calls `count_delivery` (:392-393).
- `_filter_v113` (:286-296) drops every `batch=="v113"` regular entry. It is a **no-op on shipped banks** (0 such entries; **Verified** by script).
- **The only 115xx–119xx strategy that honours `request.ignore_special`** (:98). That flag is set by the returnee flow (12001/12002 only, `scripts/module/game_state/returnee_level_policy.gd:4-7`) and by the endgame "stale new easier" and super-hard-restart paths (`scripts/module/game/view/game_page.gd:2476-2477,2663-2668`).
  - For value 11900 itself the returnee branch cannot fire. Only the endgame paths can set it. **Inferred.**
- `game_page.gd:4843-4845` ignores cached retry puzzles from `digit_sp`, or `sp` at levels 44/104, when nl == 11900 (cleanup after a 12004 switch). **Verified.**

#### 11901 — Climax late
- Diff vs 11900: `ignore_special` is dropped (:102).
- After the special check: if there is no override, the level is not hard and rank ∈ {3,4} → `_try_climax_delivery(single_count=1)` (:108-113).
- `_try_climax_delivery` (:190-206) probes `ClimaxFilterProvider.next_entry(sz, rank, 1, skip)` for skip = 0..recent+1. It validates and dedup-inspects, **skips duplicates**, and commits the provider progress **before** `_finalize`. It returns `{}` if nothing fits, and the engine then runs. **Verified.**
- There is no segment gate, so every non-hard rank 3/4 level (L ≥ 21) becomes a climax puzzle until the bucket's 8 transform passes are used up (`S/provider/climax_filter_provider.gd:33-37`). **Inferred.**

#### 11902 — Climax early + hard single-region
- (a) **Climax** (:143-149): no override, not hard, rank 3/4, `ctx.strategy == _max_strategy_for_level(L)` (:233-238), and a 50% roll → climax with singleCount 0.
  - Because `_apply_strategy` caps the strategy at 4, the condition can be true only for L 21-50 (strategy 3) and 51-100 (strategy 4).
  - **At L ≥ 101 climax is unreachable.** **Inferred** from :143-146 and :212-229.
- (b) **Hard branch** (:129-134): on non-override hard levels, an exact single-count filter with target 0 (80%) or 1 (20%).
  - Pools are built with `force_include_regular` (:154-161). That flag only affects ranks 3/4 and hard levels are rank 5, so it is a **no-op here**. **Inferred.**
  - The AB filter is off while the exact filter is on (:166).
  - Scan rejection uses the exact filter (:303-304). On inner-budget exhaustion it returns a `SingleRegionSuppProvider` entry (:309-318), which only works for target 1 and 10x10 r5 in the shipped data.
  - **Target 0 supplementation is dead.** **Verified** (`single_region_supp_provider.gd:23-24`).
  - A duplicate that does not match disables the exact filter (:199-200). Relax step 0 drops the exact filter (:388-397).
  - `_mark_climax_kind` (:477-480) tags `_bank_single_count`. `on_delivery` commits the supp progress (:501-505).
- Side effect: `_next_candidate` calls `_cursor.advance(supp_entry)`, which bumps the *main* `idx` for a supplementary pick (DeliveryPacedCursor :14-16). **Inferred.**

#### 11903 — Climax both
- = 11902, except the climax roll is replaced by "always at segment max". It picks a primary single count of 0 or 1 at 50/50 and falls back to the other (:133-142).
- The same L ≥ 101 dead zone applies. The hard branch is identical (:119-124). **Verified.**

#### 11904 — Single-region v3 "all one"
- The exact filter "single regions == 1" is on for **every** level: hard, override and rank 1 included (:134). `force_include_regular` (:140) and AB filter off (:152).
- Data: every lkstyle entry has 0 single regions, so on the main path only regular (now kept for 10x10 r3/4) or supp entries can match. **Verified** (decoded banks: lkstyle singles histogram is all-0).
- The supplement uses target 1 (:301). Relax step 0 drops the filter (:395-403).
- The weighted reasoning copy is `_pick_untagged` (identical weights). `_log_single_region` only prints. **Verified.**

#### 11905 / 11906 — Single-region v3 alternate (30/70) / conservative (50/50)
- The target is drawn per level with `TARGET_WEIGHTS` (11905 :124, weights 30/70; 11906 :59, 50/50). It is drawn **before** the size/modifiers, so it consumes RNG even on special levels.
- Rank 1 with target 0 is clamped to 1 (11905 :154-156; 11906 :91), because rank 1 has no 0-single candidates.
- Otherwise the strategy matches 11904, plus the 11902-style "disable the exact filter on a non-matching duplicate" (11905 :227).
- 11906 uses the shared `pick_untagged_reasoning`; 11905 uses its own logging copy. **Verified.**

#### 11907 — Single-region by DDA
- `on_level_won_settlement` stores the pending state: `(ctx.strategy, promoted?)` (:230-232).
- `_apply_strategy` picks weights by the pending strategy 2/3/4 (:206-225):
  - promoted: [70/30], [40/60], [30/70].
  - hold/down: [80/20], [70/30], [50/50].
  - Index 0 means target 0, index 1 means target 1.
- Any other pending value gives no filter.
- The filter is active only on normal (non-hard, non-override) levels; `_exact_filter_enabled=false` is reset at :88. Pools use `force_include_regular` only when the filter is on (:119-125). **Verified.**
- Edge: DFLD runs after `_apply_strategy` and can drop the rank to 1 with target 0, which has no candidates; relax then handles it. **Inferred.**

#### 11908 — Single-region by strategy
- Weights depend on the final `ctx.rank` (:109-118, :213-217): r5 [30/70]; r2-4 [30/70] if `rank == _cap_before_draw` (cap recorded before the reasoning draw, :203), else [50/50]; r1 none.
- It applies to hard levels (r5) and to `rank_override` levels, where `_cap_before_draw` = 0 so they are "not hardest". **Verified.**

#### 11909 — Single-region by pre-cat
- If L > 20 and rank ≥ 2 and `PreCatDecider.hit_scenarios(hard, rank, struggle, demote)` is non-empty, the exact filter targets 0 (:113-121).
- `hit_scenarios`: hard-next needs `rank ≥ 3`; struggle and demote come from `request.pre_cat_pend` (`scripts/module/gameplay/core/pre_cat_decider.gd:29-38`).
- The supplement (target 0) is dead. **Verified.**

#### 11910 / 11911 — Tool/revive no-demote
- Both are 11900 plus `on_level_won_settlement`: if not a DFLD level and a tool or revive was used → `ctx.strategy = max(ctx.strategy, strategy_before_all)`. This undoes any demotion (11910 :365-371).
- 11911 adds the gate `HasAssistUserTag.cached_value() == 1` (:362-363), with an async refresh on every select (:62). While the tag is unresolved (`-1`) there is no protection (`scripts/module/user_tag/config/has_assist_user_tag.gd:38-56`).
- GameState also counts tool-without-revive and non-retried wins as clean wins for these values (`game_state.gd:5305-5316`). **Verified.**

#### 11912–11915 — Daily win-count raise
- After the weighted draw, when L ≥ 31 and today's win count ≥ 10 (L ≤ 100) or ≥ 20 (L > 100), the strategy is clamped to `[CLAMP_FLOOR, max(rmax, CLAMP_FLOOR)]`. CLAMP_FLOOR is 2 for 11912/11913 and 3 for 11914/11915 (11912 :168-174, :180-183; constants :34-41).
- 11913 and 11915 add `ProtectScheme.days_since_first_open() ≥ 1` (11913 :177-178).
- **The upper bound never binds,** because the strategy is already capped at 3/4 ≤ rmax. The effect is floor-only:
  - floor 2 changes only strategy 1 at L 31-50.
  - floor 3 turns every R2 draw into R3, and at L 31-50 forces exactly 3.
  - **Inferred.**

#### 11916 — Tool-hoard pressure ("G4")
- In `_apply_strategy` (:237-273):
  - A deferred pressure level is consumed first: force `rmax`, set `_g4_active`, and if it collides, set `_g4_force_bypass_exempt`.
  - Otherwise, at L ≥ 6 with `L%10 == 3`, `_pressure_condition_met` (:279-288) checks: any cloud tool count > 10 and today's tool+revive < 4.
    - If DFLD will fire, the pressure is deferred.
    - Else if `_pressure_target_collides` (special level, or main-path lk_mod due: since_lk ≥ 4 and lk entries remain; :304-318), the strategy is set to `rmax` and the pressure is deferred (two Rmax levels in a row).
    - Else `rmax` and `_g4_active`.
- **`rmax` comes from `_max_strategy_for_level`, up to 6** (strategy 5 = r4H, 6 = r5N). This is the only path below 12000 that puts non-hard levels above strategy 4. **Verified.**
- G4 levels use the exact filter "0 single regions" with force-include regular (:156-162), and the AB filter is off (:195).
- When bypassing, `_scan_pos` forces `since_lk=0` to suppress lk_mod (:391-396) and the special check is skipped (:148). For example, 313 → deferred → 314 (lk special) is replaced. **Inferred** from :148, :237-242, :304-307.
- `on_delivery` marks `GameState.mark_g4_pressure_level` (:571-574), which excludes the level from DDA (`game_state.gd:5160-5162`).
- The supplement with `TARGET_SINGLE_COUNT=0` is dead (:80, :371). **Verified.**

#### 11917 / 11918 — Full-HP rank / lower promote threshold
- The selection code is **identical to 11900**, except that `ignore_special` is not honoured (11917 :82; 11918 :78). **Verified** by diff.
- The behaviour lives in GameState:
  - 11917: a clean win counts only when `full_hp` (`game_state.gd:5184-5187`).
  - 11918: `win_threshold = 1` for levels 15-50 (`game_state.gd:5168-5172`).
  - **Verified.**

#### 11919 — ELO fixed band
- ELO is on when `ctx.rank ∈ {3,4,5}` (:121), hard r5 included. player rating = `GameState.get_elo_rating(rank)`. The band is E∈[0.4,0.6], giving `puzzle_rating_bounds` and a random target (:122-127; `elo_rating_math.gd:45-46,81-92`).
- Ratings are initialised to 400 in `_apply_strategy` (:222, :243-245), which runs only on normal levels. **Verified.**
- Before the engine (:154-168), three tries run in order:
  1. `_try_sorted_pick`: the main pool sorted by ELO; the lk_mod order is used when an lk is due.
  2. `_try_elo_aux_delivery`: the SingleRegion and Climax ELO orders, only when the lower bound > 0 and the source is "main".
  3. `_try_closest_elo_delivery`: a combined order, nearest allowed (:364-443).
- The validation closure (:378-395) validates, applies the style filter (`LevelSimilarity.creates_excess_groups`, window 14 levels, max 2 groups, a 400 ms / 100-comparison budget, :51-54), and rejects duplicates until the retry cap. After that, **duplicates are accepted** and delivered as `duplicate_fallback`.
- ELO picks **do not advance the sequential cursor**. `EloAuxProvider.commit_entry` records the aux progress (:407).
- The engine's main loop adds ELO-band and style filters (:190-201). Relax gets phases 4 (ELO off) and 5 (style off), for 9 phases total (:444-482).
- `on_delivery` records the active ELO delivery (:559-567).
- `on_level_won_settlement` updates the rating with K = 32 (<10 games) or 16 and S from the fish consumed, +0.1 if a tool was used (:580-599; `elo_rating_math.gd:10-42`). **Verified.**
- Data: regular r5 and regular/lkstyle r2 have no `eloRating`. `_outside_elo_band` passes entries without a rating (:315-319), so for r5 the band only filters lkstyle. **Verified** (code + decoded data).

#### 11920 — ELO DDA band
Diff vs 11919:
- Initialisation runs at the top of every select (:93). It covers a cohort: new player (current level < 100 at first evaluation) → rating −1, else 750. It skips if r3 is already initialised (:201-207; `game_state.gd:2338-2352`).
- The band comes from `band_for_state(get_elo_band(rank))`: 0 → [0.9,1.0], 1 → [0.55,0.8], 2 → [0.4,0.6], 3 → [0.4,0.5] (:98; `elo_rating_math.gd:52-58`).
- After settlement the band moves ±1 with the strategy delta, clamped to 1..3 (:554-557; `elo_rating_math.gd:66-73`).
- K = 48/32/16 for new players (`elo_rating_math.gd:13-18`).
- Edge: band 0 gives lower bound `−∞`, because log10(0) at E = 1.0. `_elo_aux_eligible` is then false, and a random target can be `−∞` when `randf_range` returns exactly 1.0. That state only lasts until the first settlement. **Inferred.**

#### 11921 — SP_TT retest
- The sp_tt trigger (:178-190) has the same shape as the 11510 lk trigger: first at 11, cooldown 3, not special, not DFLD, not hard. It is evaluated after the modifiers and **before** the special check (:107-117).
- `rank_override` is not excluded, so override levels can be replaced. **Verified.**
- `_deliver_sp_tt` (:408-421) validates, then delivers **even on duplicate**, with no retry. The provider commits on delivery (:429-433).
- Regular pools exclude lk_mod (`include_lk_mod=false`, :130, :364). `sp_tt` is exempt from the single-region filters (:272, :284). **Verified.**

#### 11922 — LK-mod removed
- = 11900 with `build_pools(..., include_lk_mod=false, is_main_path)` (:96, :313, :331). The main-path 10x10 r3/4 regular drop is kept.
- With DeliveryPacedCursor the lk branch is never taken. **Verified.**

#### 11923 / 11924 / 11925 — Server recommendation v3 (active / standby / standby-2)
- The three files are identical except for `get_rec_model_name` (`REC_MODEL_ACTIVE` / `STANDBY` / `STANDBY_2`, :103-104) and the hard-coded `ab_test_group_id` "11923"/"11924"/"11925" in `build_rec_request` (:106-113). **Verified** by diff.
- `select` (:306-371) runs in this order:
  1. **Special levels** use a local context with `StrategyModifier.apply_normal` (uniform draw), then deliver the special. An invalid special returns `{}`, which is a legacy failure (:311-327).
  2. **L < 21** delegates to `_local_fallback` (:333-336).
  3. **rank_override** delegates to `_local_fallback` (:341-344).
  4. **DFLD available** delegates to `_local_fallback` (:346-349).
  5. Otherwise the server queue (`ServerProvider`, `S/provider/server_provider.gd:22-84`) is used, with `_try_server` (:397-438):
     - A cached preview skip count dequeues and discards the first `skip` entries (:403-414).
     - Then entries are dequeued: invalid ones are reported and skipped, **duplicates are skipped** (never delivered), and the first clean one is delivered.
     - An empty or exhausted queue delegates to `_local_fallback` (:362-371).
- **Rank/size:** size, region map and solution come from the server raw data. `_bank_rank` and `_bank_tier` come from the qid's strategy field (`1-4` → r1-4, `5` → r4H, `6` → r5, `7` → r5H; `server_provider.gd:7-15,53-69`). **Verified.**
- **Hard:** `is_hard_level` is overridden (:137-163). For L < 21 it uses the base rule. Otherwise:
  - If a locked retry puzzle exists, hard = `bank_rank ≥ 4`.
  - Else: special → special rank ≥ 4; queue preview → the first valid non-duplicate entry's rank ≥ 4; otherwise the `%10` rule.
  - All of these are gated by `_apply_hard_gap`: no hard within 6 levels after the last hard level (:231-237).
  - `_mark_if_hard` records delivered hard levels (:378-392).
  - Hard here therefore means "rank ≥ 4", which is a different semantics from the base (r5 every 10th level). **Verified.**
- **Local fallback** = `NL12100Strategy` (§3, §4.3) through `LevelSelector.select_candidate_for_delegate` (:443-452; `S/level_selector.gd:209-214`). It gets candidate-loop dedup, but **no selector fallback chain**: the outer protocol is LEGACY, so a failure goes to `_fail_and_restore`. **Verified.**
  - Inside the delegate, `HardLevelModifier` calls `LevelSelector.is_hard_level`, which resolves to **11923's** `is_hard_level` (server-preview based). Meanwhile NL12100's own `is_super_hard_level` (`ST/nl_12100_strategy.gd:62-63,134-137`) still builds x5 super-hard levels.
  - GameState's DDA/pre-cat super-hard checks see `LevelSelector.is_super_hard_level` → base → false. Super-hard puzzles in the local fallback are therefore not DDA-excluded. **Inferred** (cross-module; the same mismatch is confirmed for 12310–12312 in §4.3).
- `on_delivery` forwards to the delegate only for local deliveries (:456-460). Pre-cat is disabled for these values (`normal_level_config.gd:957-959`; `game_page.gd:4925`). **Verified.**

### 4.2 120xx–123xx: family patterns

#### 120xx: legacy-protocol experiments on the 11900 baseline

**Shared traits (V):**
- All are `SELECT_PROTOCOL_LEGACY`.
  - 12001/12002/12004/12005/12006 inherit it (`ST/nl_11900_strategy.gd:67-68`).
  - 12007/12008/12009 are verbatim copies of 11900 that declare it (`ST/nl_12007_strategy.gd:37-38`).
- None has alt SP_TT/lk_mod blocks or a super-hard schedule.
- Any failure becomes `_fail_and_restore` with no bank fallback (`LS:104-107`).

**What each group tests:**
- **Returnee treatment** (12001 vs 12002). This applies to players returning after a gap of at least the configured number of days, at level > 30, for 10 counted deliveries (`scripts/module/game/view/game_page.gd:2451-2470`, `GS:1913-1919`, `returnee_level_policy.gd:4-13`).
  - 12001 replaces regular puzzles with SP_TT special-shape puzzles at the same size and rank.
  - 12002 lowers the rank by one step and forces exactly one single-cell region.
- **Milestone digit puzzles** (12004).
- **Late hard-level difficulty** (12005: hard levels ≥ 110 use rating-filtered R4; 12006: alternate R4/R5).
- **Daily-first-easy semantics** (12007: fixed ceiling−1; 12008: R4 kept at ceiling 4; 12009: both).

**What varies:** only the overridden `select` / `_apply_strategy` / `on_delivery`. Pools, cursors, the relax ladder and dedup are the 11900 code.

#### 121xx: candidate-protocol "fusion base v121" (12100) and DDA tweaks

**12100 introduces (V):**
- candidate-protocol stages: alt → special → regular (`ST/nl_12100_strategy.gd:65-100`);
- SP_TT/lk_mod alternation in blocks of 6, with a 3-level cooldown starting at level 11 (`:22-24`, `:389-430`);
- the super-hard schedule with an anchor (`:62-63`, `:133-138`);
- regular pools without lk_mod, and all v113 dropped (`:522-528`, `:578-584`);
- a "fusion" settlement that restores the pre-ease strategy (`:376-387`);
- a `_normal_level_override` hook applied once before the regular search, and skipped when daily-first-easy fired (`:165-169`, `:343-357`).

**Variants (V):**
- **Pass-time DDA:** forced strategy (12101) or ±1 board size (12102).
- **v6 difficulty curves** (12103–12105, via `NLV6DifficultyStrategy`; see §2.6).
- **One-step easing next to hard / super-hard levels:** 12106 before, 12107 after, 12108 both.

#### 122xx: `NL122xxCandidateStrategy` (ordered stage) and ELO

- **Base (V).** `NL122xxCandidateStrategy` re-implements the 12100 loop. It adds an optional "ordered" candidate source and makes an invalid special non-fatal (`ST/nl_122xx_candidate_strategy.gd:33-75,177-179`).
- **Rating-sorted ordering (V):** 12201 with style diversity, 12202 without.
- **Dynamic board size (V):** 12203.
- **Super-hard tuning (V):**
  - 12204: R4-only bank;
  - 12205: start at 55;
  - 12206: 8×8 on XX6 after super-hard.
- **Assist-tool DDA tag (V):** 12209, no selection change.
- **ELO family (V).** 12207/12208/12210 do not extend the 122xx base; they are standalone copies with their own ordered ELO stage.
  - 12207 and 12208 ("ELO v2") differ only in the performance score (time vs behaviour).
  - 12210 fuses the older 11920 ELO policy (K table, cohort-based initial rating, fish-based S) with the fusion base.

#### 123xx: "fusion base v123" (12300) and difficulty / supply / server variants

**12300 = 12100 plus (V):**
- an exact single-cell-region target (0 or 1);
- 10×10 R3/R4 regular re-enabled;
- a single-region supplement bank;
- banned SP_TT patterns skipped in alt.

**Variants (V):**

| Group | Values | What changes |
|---|---|---|
| Supply source mixes | 12301–12304 (via `NLRegularSupplyStrategy`) | Which extra banks are used per rank |
| DDA guards | 12305 | No more than 3 consecutive R4 |
| DDA guards | 12306 | DDA range fixed to the segment caps |
| v7 difficulty | 12307 | Delayed puzzles in 1–50 |
| v7 difficulty | 12308 | R4 rating caps for 51–400 |
| SP_TT filter | 12309 | Banned-pattern filter removed |
| Server recommendation v4 | 12310 / 12311 / 12312 | active / standby / standby_2 models, with a private NL12300 instance as local fallback |

The v4 server groups differ from v3 (11923–11925) mainly in the fallback base: NL12300 instead of NL12100 (diff `ST/nl_11923_strategy.gd` vs `ST/nl_12310_strategy.gd`; line 33 `var _base: NL12300Strategy`).

### 4.3 120xx–123xx: per-strategy notes

#### 12001: returnee SP_TT swap (`ST/nl_12001_strategy.gd`)

**Selection steps (V):**
1. Always runs the 11900 baseline first (`:20`).
2. Swaps only when `GameState.get_returnee_remaining(12001) > 0` (`:21`). That requires `_returnee_group == 12001` (`GS:1938-1939`).
3. Skips the swap when the baseline source is sp/lk/lk_mod (`:25-26`), or when the size or `_delivery_rank` is ≤ 0 (`:29-30`). `_delivery_rank` is set by `FinalLevelValidator` (`S/delivery/final_level_validator.gd:70,92`).
4. Groups SP_TT entries matching size and `r == _delivery_rank` into buckets by `shapeCategory`, with 1-based ordinals (`:33-47`).
5. Scans categories from `get_sp_tt_category_cursor()` (`:48-51`). It skips buckets whose persisted `t_pos > 0` and ordinals ≤ the persisted idx (`:62-66`).
6. Validates and inspects each candidate (`:74-78`).

**Eligibility (V).** The region count must equal the size, and there may be at most one single-cell region (`:100-105`). Banned-pattern ids are **not** filtered here, unlike the 12300 alt stage (**Inferred**: `SpTtProvider.banned_pattern_ids` is never referenced in 12001).

**Delivery commit (V):**
- calls `super.on_delivery(_baseline_entry)`, so the baseline's `since_lk` / delivery count is booked even though the baseline is not played;
- commits SP_TT progress `{idx: ordinal, t_pos: 0}` and advances the category cursor;
- calls `mark_returnee_delivery(12001, lvl, false)` (`:107-116`).

**Non-swap deliveries (V):** marked fixed when the source is sp/lk/lk_mod (`:118-121`). Fixed deliveries do not decrement the quota (`returnee_level_policy.gd:9-10`).

**Duplicates (V).** `found_duplicate` (a duplicate SP_TT) wins over the non-duplicate baseline (`:89-93`). Reaching `SP_TT_SCAN_LIMIT = 300` returns the baseline even when a duplicate was found (`:56-57`).

#### 12002: returnee easy rank, exactly one single-cell region (`ST/nl_12002_strategy.gd`)

**Rank range (V).** The range comes from `begin_returnee_event`:
- lower = `level_min_rank` (2 if level ≥ 51, else 1);
- upper = `max(lower, ceiling − 1)`, where ceiling = DDA strategy capped at 2 / 3 / 4 (`game_page.gd:2467-2470`, `GS:1918-1919`).

**Rank draw (V).** `draw_easy_rank` uses the R3 weights (2 + {0: 30, 1: 70}) when upper = 3. Otherwise it draws uniformly (`:91-98`). The R4-weight branch is **unreachable**, because upper ≤ 3 (**Verified**).

**Per-rank search (V):**
- fresh `_ctx`, tier "", **no `HardLevelModifier` and no `DailyFirstEasyModifier`** (`:39-43`);
- 11900 pools (lk_mod included from level 51);
- up to `min(48, budget)` cursor steps;
- then `SingleRegionSuppProvider` with skips 0–15 (`:68-75`).

**lk_mod skip-ahead off-by-one (V mechanics / I effect).** After `_cursor.advance` the lk progress is L+1. The loop then tests `pos().lk_idx + skip` with skip ≥ 1 (`:60-61`). Effects:
- index L+1 is never tested;
- the last iteration indexes past the lk_mod pool, so `pick_at` falls through to the regular entry (`level_data.gd:344-349`);
- on delivery the progress becomes `(L+1) + skip`, which is the delivered index itself, so the next lk_mod pick re-offers it (`:108-111`).

**Specials (V).** At special levels the strategy uses the baseline and books the level as `fixed_sp` (`:18-22,104-106`). In that case `count_delivery` is skipped (`:104-106` returns before super), even if the special provider fell through to a regular entry (**Inferred**).

#### 12004: digit milestones (`ST/nl_12004_strategy.gd`)

- Milestones are 40, 67, 100, 111, 140, 150, 190, 222, 300, 333, 400, 500, 555, 600, 700, 777, 900, 1000, 1100, 1111, 1500, 2000, 2026, 2222, 2500, 3000, 3333, 4000, 4444, 5000 (`:4-8`).
- The lookup is a linear scan for `pattern == str(level)` (`:19-20`).
- Levels 44 and 104 replay the original special of 40 and 100 (`:29-34`) using a bare context (only `level_num` is set). This is sufficient because `SpecialProvider.next_entry` reads only `level_num` (`special_provider.gd:31-52`).
- `on_delivery` skips `count_delivery` for these deliveries (`:37-39`).
- The bank has 30 entries ([LEVEL_SYSTEM.md](LEVEL_SYSTEM.md) bank table). The decoded `D:\research2\decoded_levels\bankDataDigitsSP.json` has exactly one entry per milestone, with no extras. Sizes are 9–11, except 1111, which is 12×12; ranks are mostly 4 (67 and 500 are rank 2, 222 rank 5, 4444 rank 3). So the `missing_digit_sp_<n>` failure cannot fire on shipped data. **Verified** (script over the decoded bank).

#### 12005 / 12006: hard-rating banks (`ST/nl_12005_strategy.gd`, `ST/hard_rating_selector.gd`)

**Gate (V).** `rank_override == 0`, level ≥ 110, `is_hard_level`, not special (`:15-17`).

**Rank index (V).** `rank_at` uses `(level−110)/10`, minus the special XX0 levels in [110, level), i.e. 200 and 250. When `alternate` is set and the index is odd, the rank is R5; otherwise R4 (`hard_rating_selector.gd:4-11`).

**R4 path (V).** HardR4 bank, filtered to r = 4, N, rating ≥ 7200 (`hard_rating_selector.gd:13-21`).

**R5 path (V).** Strict N pools from `build_pools`, v113-filtered, then rating 0–16454 (`:35-39`).

**Cursor (V).** `DeliveryPacedCursor(sz, rank, "N")`, which keys GameState main progress as `"10_4"` / `"10_5"` (`GS:4549-4553`). The same key serves ordinary 10×10 R4 N delivery in 11900 (lkstyle + lk_mod pools, since 10×10 R4 regular is emptied at `level_data.gd:277`). So one idx is shared across two different pools (**Inferred**).

**Effect.** 12005 makes hard levels from 110 *easier* (R4 instead of R5), with a rating floor of ≥ 7200 (**Verified**).

#### 12007 / 12008 / 12009: daily-first variants

- These are full copies of 11900 (`select`, relax ladder, cursor helpers). Only `_apply_strategy` (`:128-142`) and the logging `on_delivery` (`:373-395`) differ (**Verified**).
- Unlike 11900 (`ST/nl_11900_strategy.gd:98`), special levels are served even when `ignore_special` is set (`ST/nl_12007_strategy.gd:68`) (**Verified**).
- Hard levels skip `_apply_strategy` (`:59`), so there is no daily-first behaviour on hard levels (**Verified**).

#### 12100: fusion base v121

**Context build (V).** `_begin_context` runs, in order: size → hard → super-hard (anchor persisted on first super-hard) → `_resolve_board_size` → override or `_apply_strategy` → daily-first → tier fallback (`:103-149`).

**Alt trigger (V).** Level ≥ (11, or last replacement + 3); not special; not daily-first level; not hard or super-hard (`:389-400`). `rank_override` is **not** checked.

**Alt sources (V):**
- The block source comes from GameState (default `"sp_tt"`, `GS:128`).
- SP_TT goes through `SpTtProvider.next_entry` (categories 1–6, per-category transforms: none / rotate / all 8) (`S/provider/sp_tt_provider.gd:17-102`).
- lk_mod reads `lkmod_progress` idx (`:269-294`).
- On delivery the provider is committed and the block count advances; the source flips every 6 deliveries (`:405-430`).

**Super-hard (V).** One fixed puzzle per super-hard level:
- `SuperHardBankCursor.advance` is a no-op (`super_hard_bank_cursor.gd:53-54`), so retries re-offer the same entry.
- A duplicate is eventually delivered as `duplicate_fallback`, or relax switches to normal pools (`_switch_pool` clears `_use_super_hard_pool`, `:566-572`) (**Verified/Inferred**).

**lk_mod alt duplicate (V mechanics / I effect).** `_apply_alt_duplicate` clears `_alt_pending_commit` before returning `duplicate_fallback` (`:229-232`). The selector delivers the duplicate (`LS:159-167`). `_commit_alt_delivery` then returns false (`:406-407`), so lk progress, `last_replaced_level` and the block count are not updated. The alt stage fires again on the next level with the same lk_mod entry.

#### 12101 / 12102: pass-time DDA

- `PassTimeDda.evaluate` needs ≥ 10 records; ≥ 6 slower than the median is SLOW, otherwise FAST (`pass_time_dda.gd:15-23`) (**Verified**).
- Segment bounds (`:25-32`) (**Verified**):

| Levels | Bounds |
|---|---|
| ≤ 5 | [1, 1] |
| 6–20 | [1, 2] |
| 21–50 | [1, 3] |
| ≥ 51 | [2, 4] |

- A FAST verdict at level ≥ 51 forces strategy 4 (R4N) and bypasses the R2/R3/R4 random draw (**Verified**).
- The median table and how records are populated are in §2.10. **Verified.**

#### 12106 / 12107 / 12108: hard-neighbour easing

- Easing fires only when the sampled strategy equals the segment cap (`:30-31`) (**Verified**). Since `strategy_to_rank` is the identity for strategies 2–4, the result is one rank lower.
- The flag reaches `RetryPuzzleBuilder` as `KEY_HARD_NEIGHBOR_EASED` (`retry_puzzle_builder.gd:67`). Its downstream use is outside scope.

#### 12201 / 12202: rating-sorted

**Band table (V).** `RatingBandTable.band(level, rank)` uses level segments ≤ 50 / 100 / 200 / 400 / 600 / 800 / 1000 / > 1000 with per-rank ranges (`rating_band_table.gd:8-54`). R5 has no band below level 101 (`:31-33`).

**Selected-pid tracking (V).** Selected pids are persisted with `persist = false` and capped by `RATING_SELECTED_MAX` (`GS:2559-2566`).

**No cursor advance (V).** Ordered picks never call `_cursor.advance` (`ST/nl_12201_strategy.gd:103-126`). While the ordered stage keeps delivering, the sequential main cursor stays put, and only `since_lk` grows through `count_delivery` (`delivery_paced_cursor.gd:38-41`) (**Inferred**).

#### 12203: dynamic size

- The size rule runs in `_begin_context`, so alt SP_TT/lk_mod use the dynamic size too (`ST/nl_122xx_candidate_strategy.gd:113`) (**Verified**).
- Settlement: promotion → x−1, demotion → x+1, pure tool use (no revive) → freeze (`:78-100`) (**Verified**).

#### 12207 / 12208 / 12210: ELO

**Ratings (V).**
- Expected score E = 1 / (1 + 10^((puzzle − player) / 400)).
- Bounds come from band E-ranges: state 0 = [0.9, 1.0], 1 = [0.55, 0.8], 2 = [0.4, 0.6], 3 = [0.4, 0.5] (`elo_rating_math.gd:37-92`).

**Ordered sequence (V).**
- It is restricted to the *source* of the cursor's next scheduled entry (`ST/nl_12207_strategy.gd:693-711`).
- It covers the whole order (every remaining item is appended as "nearest", `:737-747`), so the ordered stage only ends after every same-source item has been tried.
- The main cursor advances exactly once (`:676-678`).

**Settlement and initialisation (V).**
- 12207/12208 initialise at 1200 (`elo_v2_performance.gd:4`, `ST/nl_12207_strategy.gd:855-858`).
- 12210 initialises at −1 or 750 by cohort (`ST/nl_12210_strategy.gd:291-295`, `GS:2345-2349`) and settles with `s_from_fish` (`:627-643`).
- `init_elo_rating` is idempotent (`GS:2380-2382`).
- The scale of `eloRating` in the banks, and the meaning of −1 as an initial value, are **Unknown**.

#### 12300 family

- The exact filter is `_count_single_regions == _target_single_count`. lk_mod, sp, lk and sp_tt are exempt (`ST/nl_12300_strategy.gd:366-373`) (**Verified**).
- The supplement is used only when the inner scan reaches its last step and the entry fails the exact match (`:352-359`). `SingleRegionSuppProvider` supports only target 1 (`S/provider/single_region_supp_provider.gd:23-24`), so a target-0 selection never gets a supplement (**Verified**).

**12305 (V).** Suppressing specials also suppresses the alt stage, because both `_initial_stage` checks require `not request.ignore_special` (`ST/nl_12300_strategy.gd:159-165`).

**12307 (V / I).** `_record_good_step_and_check_exhausted` resets the dedup and outer budgets once all good entries have been scanned. It then tries to rewind `bank_progress` to `initial_idx − 1` when the initial idx was already inside the tail (`:64-82`).
- Key format: `"%d_%d_%s"` with tier, giving e.g. `10_3_N` (`:76-77`).
- GameState reads `"%d_%d%s"` with a suffix only for H (`GS:4537`).
- Result: for tier N (the default) the write goes to an orphan key and the rewind has no effect (**Verified**). The intent of the rewind is **Inferred**.

**12308 (V).** The capped pool uses its own persisted progress (`GS get/set_nl_v6_pool_progress` via `v6_filtered_pool_cursor.gd:14,26`), separate from main progress.

#### 12310–12312: server recommendation v4

**Hard flag (V).** `is_hard_level` (`:90-116`) is evaluated through `LevelSelector.is_hard_level` by every `HardLevelModifier` call, including the one inside the private NL12300 fallback instance (`hard_level_modifier.gd:11`, `LS:394-399`). In order:
1. Levels < 21 use the base rule.
2. A cached retry puzzle is used if present.
3. Otherwise the rank of the *previewed* server entry (or the special) decides: rank ≥ 4 is hard. With no preview, the XX0 rule applies.
4. A minimum gap of 6 levels since the last hard level is enforced.

**Super-hard mismatch (I).** `is_super_hard_level` is not overridden (base false). The NL12300 fallback still uses its own `SuperHardSchedule` (`ST/nl_12100_strategy.gd:62-63`), so local fallback at XX5 ≥ 35 delivers 11×11 super-hard puzzles while global queries (`LS:410-415`, `GS:5327-5329`) report "not super-hard".

**Candidate loop (V).** `select` never reads `request.candidate_check` / `rebuild_selection` on the server and special paths (`:259-324`). Server entries are pre-filtered (`:371-391`), so this matters only for special duplicates or a pathological server path.

---

## 5. Cross-cutting answers

### 5.1 Does it change difficulty?

| Mechanism | Strategies | How | Label |
|---|---|---|---|
| Segment cap + random reasoning draw | all | Strategy capped at 2 (< 21), 3 (21–50), 4 (≥ 51). Control draws uniformly in [2, cap]; everything from 11807/11900 on uses 20/30/50 (cap 4) or 30/70 (cap 3) weights. | Verified |
| Hard levels | all | Default XX0 at ≥ 21 → rank 5 N. 11923–11925 / 12310–12312 redefine "hard" as "rank ≥ 4 with a 6-level gap". 12005/12006 make XX0 ≥ 110 rank 4 (or alternating 4/5). | Verified |
| Super-hard | 11807, 12100 and every subclass, 12204–12206, 12207/12208/12210 | 11×11 at L ≥ 35 and L % 10 = 5 (12205: from 55); rank from the scheduled bank entry; 12204 rank 4 only | Verified |
| Daily-first-easy | all (variants 12007–12009) | −1 step on the day's first eligible level; 12007 fixed ceiling−1; 12008 keeps R4 at ceiling 4 | Verified |
| DDA tweaks | 11910–11918, 12101, 12106–12108, 12209, 12305, 12306 | Settlement rules (no demotion, thresholds), pass-time forcing, easing next to hard levels, R4-streak breaker, fixed range | Verified |
| Rating / ELO targeting | 11919, 11920, 12201, 12202, 12207, 12208, 12210, 12005, 12006, 12103–12105, 12308 | Pick within rating bands or ELO bands instead of sequential order | Verified |
| Board size | 11807 et al. (11 on super-hard), 12102 (±1, 8–10), 12203 (dynamic 8–10), 12206 (8 after super-hard), 12004 (milestone size 9–12) | — | Verified |
| Single-cell-region shaping | 11902–11909, 11916, 12002, 12300 family | Exact count 0 or 1 | Verified |

### 5.2 Does it change board orientation?

All transforms are the 8 dihedral symmetries applied by `LevelData.apply_transform` in `pick_at` (`scripts/module/gameplay/model/level_data.gd:360-372`). **Verified** unless noted.
- **Main bank rollover** (`MainBankCursor`, L ≥ 51): transform = (t + 1) % 8 each time the (size, rank, tier) bank is exhausted (`S/cursor/main_bank_cursor.gd:75-84`). Used by control, 11510–11518, 11807 (normal levels), 12100 and later. `DeliveryPacedCursor` (119xx/120xx) and `V6FilteredPoolCursor` (12103–12105, 12308) roll over the same way.
- **Levels < 51** (`LegacyBankCursor`): never transformed.
- **lk_mod**: never transformed (`level_data.gd:344-346`).
- **SP_TT**: category 1 none, categories 2–3 rotations only, 4–6 all 8 (`S/provider/sp_tt_provider.gd:18-19, 94-102`). 12001's swap uses transform 0 only.
- **Climax bank** (11901–11903): one pass per transform, exhausted after 8 (`S/provider/climax_filter_provider.gd:33-37`).
- **Super-hard**: transform = (seq / total) % 8 from the schedule (`scripts/module/gameplay/core/super_hard_schedule.gd:22-61`).
- **ELO / rating ordered picks**: 11919/11920 main-pool picks are untransformed (`S/provider/elo_sorted_pick_provider.gd:190-192`); 12201/12202 use transform 0; 12207/12208/12210 use the cursor's current transform.
- **Server rec**: the transform is read from the qid; whether the server pre-applies it is **Unknown**.

### 5.3 Does it change puzzle ordering?

- **Sequential** (bank order) for control and every legacy engine; skipped entries are consumed permanently because the index is persisted.
- **Interleaved** lk_mod (main path): control every ~5 scanned picks; 119xx every 5 delivered levels; 11510 forced every 3 levels from 11; 12100 family alternates SP_TT/lk_mod blocks of 6, every ≥ 3 levels from 11; 11922 and 11921 remove it.
- **Re-ordered**: rating-sorted (12201/12202), ELO-sorted (11919, 11920, 12207, 12208, 12210), tail-sorted (12307, 1–50), ordered supply (12301–12304), server FIFO (11923–11925, 12310–12312), schedule-indexed (super-hard), fixed (specials, 12004 milestones).

### 5.4 Can it produce duplicate puzzles?

**Definition (Verified).** `PuzzleDeduplicator.inspect` (`S/delivery/puzzle_deduplicator.gd:10-16`) flags a puzzle id that is in the last 100 recent puzzles (`GS:645`, `GS:4888-4893`) under a different level. The id is `size + _pid_h + _pid_s[transform]` (`:29-45`), so a transformed copy of an already-seen puzzle is a **different id** and is not a duplicate. **Inferred** consequence: after a bank rollover the same layouts return rotated or mirrored without being flagged.

**Paths that knowingly deliver a duplicate:**

| Path | Strategies | Evidence | Label |
|---|---|---|---|
| Retry cap exhausted → `duplicate_fallback` | every legacy engine; 12100 family regular stage; 12300 supply | `ST/nl_control_strategy.gd:120-127, 143-144`; `LS:159-167` | Verified |
| Special level delivered even when duplicate | all except 11510 (which swaps in a regular puzzle) | `ST/nl_control_strategy.gd:310-319`; `ST/nl_11510_strategy.gd:240-242` | Verified |
| Super-hard cursor cannot advance | 11807, 12100 family, 122xx, 12207/12208/12210 | `S/cursor/super_hard_bank_cursor.gd:53-54` | Inferred (strong) |
| Selector bank fallback (always index 0, no dedup) | CANDIDATE_V1 strategies | `LS:300-365` | Verified |
| SP_TT delivered on duplicate without retry | 11921; 12001 prefers a duplicate SP_TT over a fresh baseline | `ST/nl_11921_strategy.gd:408-421`; `ST/nl_12001_strategy.gd:89-93` | Verified |
| lk_mod alt duplicate delivered and re-offered next level | 12100 family | `ST/nl_12100_strategy.gd:229-232, 406-407` | Verified mechanics / Inferred effect |
| ELO retry cap exhausted → accepted | 11919, 11920 | `ST/nl_11919_strategy.gd:378-395` | Verified |
| Duplicate special in a candidate loop → 800 checks → bank fallback | 12310–12312 | `ST/nl_12310_strategy.gd:259-324` | Inferred |

**Paths that never deliver a duplicate:** the server queue path of 11923–11925 and 12310–12312 (duplicates are skipped), 12002 (fails instead), and the ordered stages of 12201/12202/12207/12208/12210 (they skip to the next item, but the later regular stage can still fall back). **Verified.**

### 5.5 Dead, unreachable or ineffective code (consolidated)

| Item | Where | Label |
|---|---|---|
| Dispersion filter never enabled; relax phase 1 is a no-op | every legacy engine, e.g. `ST/nl_control_strategy.gd:89, 176, 241`; `ST/nl_11900_strategy.gd:110, 224, 306` | Verified |
| 11518 chain trigger at L ≥ 101 (cap 5/6 > max non-hard rank 4) | `ST/nl_11518_strategy.gd:174-204` | Verified code / Inferred reachability |
| 11902/11903 climax at L ≥ 101 (`ctx.strategy == 5/6` impossible after cap 4) | `ST/nl_11902_strategy.gd:143-149, 213-238` | Verified code / Inferred reachability |
| Target-0 single-region supplement | 11902, 11909, 11916, 12300 family; `S/provider/single_region_supp_provider.gd:23-24` | Verified |
| 12002 R4-weight branch (upper ≤ 3) | `ST/nl_12002_strategy.gd:96-97`; `game_page.gd:2467-2469` | Verified |
| 12307 bank-index rewind for tier N (key `sz_rank_N` vs read key `sz_rank`) | `ST/nl_12307_strategy.gd:76-81`; `GS:4536-4538` | Verified |
| 12202 style-on stages 0–2 | `ST/nl_12202_strategy.gd:11-12` | Verified |
| 12207 `_normal_level_override` / `_pass_time_verdict` (no subclass) | `ST/nl_12207_strategy.gd` | Verified |
| 12210 relax phases 4–5 toggle flags the regular scan never reads | `ST/nl_12210_strategy.gd:391-430` | Inferred |
| `NormalLevelConfig.is_chain_strategy_active` has no caller | `NLC:974-977` | Verified (grep) |
| `_filter_v113` drops `batch == "v113"` entries; there are none in the shipped banks | `ST/nl_11900_strategy.gd:286-296` | Verified |
| `single_region_num` A/B value ignored | §2.8 | Verified |
| All `VALUE_IOS_*` and retired 113xx–118xx values → control | `NLC:102-926`; resolver | Verified |
| 12x12 regular bank and 11×11 normal pools | Only reached through 12004's milestone 1111 (12×12) and super-hard relax (`_switch_pool` → size-11 normal pools) | Verified |

---

## 6. Unknowns

1. **Live A/B assignment.** Which value real users receive, whether the live config matches the bundled snapshot (§1.2), how native code orders `v6_strategy` priorities, and whether iOS users are served `VALUE_IOS_*` (which would run control). **Unknown.**
2. **Server recommendation queue** (11923–11925, 12310–12312). Contents, ordering, prefetch, preview stability, and whether entries are pre-transformed. `LevelRecManager` internals were not traced. **Unknown.**
3. **Rating scales.** The numeric scale of `eloRating` vs `rating`, and why 11920/12210 initialise new players at −1. **Unknown.**
4. **Progress-snapshot coverage.** Whether `GS.get_level_selection_progress_snapshot` restores every cursor touched during a failed legacy selection (climax/SP_TT progress committed before finalize, `lkmod_progress` advanced by 11510 on a duplicate). **Unknown.**
5. **Design intent** of DFLD being consumed on special levels, of the L ≥ 101 dead zones (11518, 11902, 11903), and of the 12307 rewind. Code is verified; intent is **Unknown**.
6. **Runtime frequencies.** How often `fallback_*` deliveries, 800-check overflows (12201, 12207, 12310) and the repeated lk_mod alt duplicate occur. Needs runtime logs. **Unknown.**
7. **V6 rules beyond the caps.** `DifficultyV6Rules` caps and windows are cited, but `NLV6DifficultyStrategy`'s required-single pools were only skimmed. **Untraced.**

---

## 7. Resolved in this pass and verification log

**Resolved (previously open in the partial analyses or in UNKNOWN_COMPONENTS.md):**

| Question | Answer | Evidence |
|---|---|---|
| What happens when a LEGACY strategy fails? | Game returns to Home; no fallback | `game_page.gd:1461-1466, 2134-2136` |
| Does the digit-SP bank cover all 30 milestones? | Yes. 29 entries are 9–11×11 rank 2–5; milestone 1111 is 12×12 | `decoded_levels/bankDataDigitsSP.json`, checked against `ST/nl_12004_strategy.gd:4-8` |
| Per-level A/B single-region limit | Constant 1 regardless of value | `single_region_num_config.gd:46-47` |
| `LevelSimilarity` semantics | §2.9 | `level_similarity.gd:4-147` |
| `LevelPassTimeMedian` values | §2.10 | `assets/cfg/level_pass_time_median.json` |
| Are 11×11 / 12×12 normal pools reachable? | 12×12 only via 12004 at level 1111; size-11 normal pools only via super-hard relax | §5.5 |
| How does the A/B value reach the selector? | §1.1 | `abtest_manager.gd:922-923, 1247-1292` |

**Re-verified claims from the two partial analyses** (opened this session; all matched):
- Resolver: 72 values / 72 paths; unknown → `normal_level_0` (`ST/level_selection_strategy_resolver.gd:10-117, 134-218`); 75 `nl_*` files.
- Candidate loop: 800 checks, validate → dedup, duplicate held until `duplicate_fallback` (`LS:141-205`); fallback chain without dedup (`LS:300-365`); legacy failure path (`LS:97-114, 368-377`).
- Dedup rule (`puzzle_deduplicator.gd:10-16`); recent limit 100 (`GS:645`).
- Size cycles (`S/context/size_modifier.gd:4-12`); `apply_normal` caps and uniform draw (`S/context/strategy_modifier.gd:29-49`); weights 30/70 and 20/30/50 (`S/level_selection_random.gd:6-7, 61-73`); 18 special levels (`S/provider/special_provider.gd:4-23`).
- Dispersion flag never set true (control and 11900).
- 11518 segment caps and trigger (`ST/nl_11518_strategy.gd:174-204`); 11902 climax condition and cap 4 (`ST/nl_11902_strategy.gd:143-149, 213-238`).
- 12307 key format vs `get_bank_index` (`ST/nl_12307_strategy.gd:76-81`; `GS:4536-4538`).
- 12002 `draw_easy_rank` and the `upper` cap (`ST/nl_12002_strategy.gd:91-98`; `game_page.gd:2467-2469`).
- 12005 gate and `HardRatingSelector` (`ST/nl_12005_strategy.gd:12-17`; `ST/hard_rating_selector.gd:4-21`).
- 12310 private `NL12300Strategy` base and no `is_super_hard_level` override (`ST/nl_12310_strategy.gd:33`; `ST/nl_12100_strategy.gd:62`).
