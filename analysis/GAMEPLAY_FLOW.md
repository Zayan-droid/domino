# Meowdoku: Gameplay Flow (Puzzle Lifecycle)

Source: decompiled Godot 4.6 project in `D:\research2\recovered\` (GDRE Tools). Comments were stripped. All citations are `path:line` relative to `recovered/`, followed by the function name. Shorthand used below:

- `BGP` = `scripts/module/game/view/base_game_page.gd` (class `BaseGamePage`, 10,639 lines)
- `GP` = `scripts/module/game/view/game_page.gd` (class `GamePage extends BaseGamePage`, the main-mode page)
- `DGP` = `scripts/module/daily/view/daily_game_page.gd` (class `DailyGamePage extends BaseGamePage`)
- `GS` = `scripts/module/game_state/game_state.gd` (autoload `GameState`)
- `BV` = `scripts/module/gameplay/view/board_view.gd` (class `BoardView`)
- `QC` = `scripts/module/gameplay/core/queendoku_core.gd` (class `QueendokuCore`)
- `LS` = `scripts/module/gameplay/selector/level_selector.gd` (class `LevelSelector`)

Every finding is labelled **Verified** (I read the code at the cited line) or **Assumption** (inferred, not confirmed by reading).

---

## 0. Key architectural facts (read first)

1. **Levels come from pre-built banks. They are not generated at runtime.** **Verified.** `PuzzleGenerator` is referenced only by debug pages and by `GP`'s debug-config entry. That entry pushes an error when the generator is not in the build: `GP:2045 _setup_entry_debug_config`. `LevelGenerator` is used only to build colour maps (`BV:412` `_apply_setup`, `GP:5422` `_compute_color_map_for_current`, `DGP:292` `on_show`).
2. **The game is solution-driven, not rule-driven.** **Verified.** The board refuses a CAT on any cell that is not the stored solution cell: `BV:917-921 set_cell_state` (it calls push_error and returns). A double-tap on a non-solution cell becomes a "wrong guess": the cell is marked X/ERROR and the player loses a life (`BGP:6385-6391 _consume_double_tap`). So the rule engine in `QueendokuCore` is used to *classify and explain* the mistake. It does not decide whether a move is accepted.
3. **A/B config `normal_level` selects one of about 70 level-selection strategies.** **Verified.** `LS:71-72 select` → `LevelSelectionStrategyResolver.resolve_by_value` (`scripts/module/gameplay/selector/strategy/level_selection_strategy_resolver.gd:100`). The default value is `VALUE_CONTROL = 0` (`scripts/module/abtest/config/normal_level_config.gd:100, 937-938 _init`), which maps to `nl_control_strategy.gd` (`resolver:11,135`). Unknown values also fall back to the control strategy (`resolver:102-116`).
4. **There is no undo feature that I could confirm.** **Verified (negative).** `BoardView.ChangeSource.UNDO` exists (`BV:73`), and `UndoBtnConfig` exists (`scripts/module/abtest/config/undo_btn_config.gd:2,18`). But no `.gd` file outside the config references `UndoBtnConfig`/`undo_btn`, and nothing emits a cell change with source `UNDO`. Only comparisons against it exist (`BGP:7008, 7149`).

---

## 1. Level selection

### 1.1 Entry routing (main mode)
- The Home page opens the game with `{"level_index": GameState.get_current_level()}`: `scripts/module/home/view/home_page.gd:1081, 1181, 2346`. **Verified.**
- `GP:1247 on_show` runs these steps in order:
  - A/B dyeing: `GP:1266`.
  - Level-kind resolution: golden fish first (`GP:1305-1308`, `GoldenFishGate.resolve_kind`), then colour challenge (`GP:1310-1313`, `ColorChallengeGate.resolve_kind`).
  - Daily-first-easy bookkeeping: `GP:1356-1401`.
  - Endgame-snapshot restore: `GP:1404 _try_consume_endgame_snapshot`.
  - Retry-cache replay: `GP:1408-1428` (recursive `on_show` with the cached params).
  - Dispatch by `EntryMode`: `GP:1459-1461`. **Verified.**
- `GP:564 _resolve_entry_mode` returns BANK/BANK_SP when `bank_mode` is set, DEBUG_CONFIG or DEBUG_PREBUILT when debug params are present, and NORMAL otherwise. The handlers are mapped at `GP:515-521` (`_ready`). **Verified.**
- Level kinds are defined at `scripts/module/gameplay/model/level_kind.gd:27`: `enum {MAIN=1, GOLDEN_FISH_HARD=2, GOLDEN_FISH_INSERT=3, COLOR_CHALLENGE=4}`. GOLDEN_FISH_INSERT and COLOR_CHALLENGE do not occupy a level number (`level_kind.gd:47 occupies_level_number`). **Verified.**

### 1.2 Normal entry → selector
- `GP:2122 _setup_entry_normal` → `GP:2134` `_select_entry_for_level` (`GP:2079`). **Verified.** That function branches as follows:
  - **Returnee:** if returnee mode is active, or `ignore_special` is set → `LevelSelector.select` (`GP:2083-2086`).
  - **Colour challenge:** `ColorChallengeSelector.select`, falling back to main if it returns nothing (`GP:2098-2106`).
  - **Main:** `LevelSelector.select(level_index, rank_override, pre_cat_pend)` (`GP:2107-2108`).
  - **Golden-fish insert:** `GoldenFishSelector.select`, falling back to main (`GP:2109-2119`).
- `LS:67 select` takes a progress snapshot, resolves the strategy, and builds a `LevelSelectRequest`. It then runs either:
  - the **legacy protocol** (`LS:97`, a single `strategy.select`), or
  - the **candidate protocol** (`LS:141 _run_candidate_loop`, up to `MAX_CANDIDATE_CHECKS = 800`, `LS:16`). Each candidate goes through `FinalLevelValidator.validate` and `PuzzleDeduplicator.inspect` (`LS:175, 186`).

  If that fails, `LS:300 _deliver_fallback` tries three sources in order:
  1. a regular bank entry of the same size and rank (`LS:321`);
  2. a fixed 10×10 R3 entry (`LS:329`);
  3. a built-in level (`LS:336`).

  **Verified.**
- `LS:237 _finalize` then does the following. **Verified.**
  - calls `strategy.on_delivery` (`LS:247`);
  - builds the retry params with `RetryPuzzleBuilder.build`, which also computes the prefill (`LS:249`);
  - writes `_puzzle_id`, `_prefill_positions` and `_strategy_steps` (r1..r5 counts) onto the entry (`LS:259-261`);
  - persists the selection with `GameState.finalize_selected_puzzle` (`LS:279`).

### 1.3 Control strategy (normal_level = 0)
`scripts/module/gameplay/selector/strategy/nl_control_strategy.gd:50 select`. **Verified.**

- **Board size** comes from `SizeModifier.get_size(lv)` (`nl_control_strategy.gd:59`):
  - levels 1–10 use the table `[4,5,6,6,8,6,7,8,9,7]`;
  - levels 11 and up cycle through `[8,10,10,9,10,10,9,10,10,10]`.

  Source: `scripts/module/gameplay/selector/context/size_modifier.gd:4-12 get_size`.
- **Hard levels** (`nl_control_strategy.gd:64`, `HardLevelModifier.apply`) are levels ≥21 with `lv % 10 == 0` by default. Source: `scripts/module/gameplay/selector/strategy/level_selection_strategy.gd:91-92 is_hard_level`. A hard level forces rank 5, tier "N" (`scripts/module/gameplay/selector/context/hard_level_modifier.gd:13`).
- **Rank from DDA "strategy"** (`StrategyModifier.apply_normal`, `scripts/module/gameplay/selector/context/strategy_modifier.gd:29-46`):
  - start from `GameState.get_current_strategy()`;
  - cap at 2 for levels <21, 3 for levels 21–50, 4 for levels ≥51;
  - if the result is ≥3, pick randomly in `[2, strategy]` (`strategy_modifier.gd:44`).
- **Strategy → rank/tier mapping:** `scripts/module/gameplay/model/level_data.gd:11-23` (`strategy_to_rank` / `strategy_to_tier`). Strategy 5 = R4 tier H, 6 = R5 N, 7 = R5 H.
- **Other modifiers:** `DailyFirstEasyModifier` and `TierFallbackModifier` (`nl_control_strategy.gd:73-74`).
- **Special levels:** fixed levels are served from `SpecialProvider.SPECIAL_LEVELS` (`nl_control_strategy.gd:78-81`).
- **Pool build and scan:**
  - `LevelData.build_pools` builds the regular, lkstyle, gc and lk_mod pools (`level_data.gd:262-298`).
  - The bank cursor is `BankCursor.create`: `MainBankCursor` for levels ≥51, otherwise `LegacyBankCursor` (`scripts/module/gameplay/selector/cursor/bank_cursor.gd:9-12`).
  - Picking is `LevelData.pick_at` (`level_data.gd:324-403`). On the main path, an lk_mod entry is inserted after ≥4 non-lk picks (`level_data.gd:344`), and one of 8 symmetry transforms is applied (`level_data.gd:360-372`, `apply_transform` at `level_data.gd:98`).
- **Candidate filters:**
  - single-region limit: `nl_control_strategy.gd:115, 172`;
  - validation: `nl_control_strategy.gd:104`;
  - de-duplication against recent puzzles: `nl_control_strategy.gd:120-127`.

### 1.4 Other strategies and their influence (sample)
- `nl_12312_strategy.gd:259 select` (**Verified**):
  - levels below 21 → local fallback to `NL12300Strategy` (`nl_12312_strategy.gd:286-289, 399-407`);
  - rank override or a daily-first-easy level → local fallback;
  - otherwise uses the **server recommendation queue** (`ServerProvider`, `LevelRecManager`): `nl_12312_strategy.gd:306-316, 353-394`.
- **ELO, rating bands, similarity and pass-time DDA** are used only inside specific strategies. **Verified** by grep:
  - `EloRatingMath`: nl_11919/11920/12207/12208/12210;
  - `RatingBandTable`: `rating_sorted_pick_provider.gd`, nl_12201;
  - `LevelSimilarity`: nl_11919/11920/12201/12207/12208/12210;
  - `PassTimeDda`: nl_12100/12101/12102/12207/12208;
  - `SuperHardSchedule`: `super_hard_modifier.gd`, `super_hard_bank_cursor.gd`, nl_11807/12100/12206/12207;
  - `DifficultyV6Rules` / `DifficultyV7Rules`: nl_v6_difficulty/12103-12105 and nl_12307/12308/`single_region_supp_provider`.

  The default control group uses none of these. **Verified** for `nl_control_strategy.gd` by reading `select`. **Assumption:** none of them is reachable indirectly from the control strategy.

### 1.5 Daily challenge
- `DGP:93 on_show` → `DGP:171 _compute_dc_day_offset` (`DGP:1849`; the epoch is 2026-10-26 when the DC bank is used, `DGP:1850-1853`) → `DGP:174 _select_dc_level_and_puzzle` (`DGP:1744`). **Verified.**
- Pool selection (**Verified**):
  - if `ABTestManager.dc_level` override is on → DC / GC / regular bank (`DGP:1750-1758`);
  - otherwise the pool depends on the player's main level: ≤100 → `bankData10x10` R3; ≤200 → 10×10 R4; above that → LKStyle 12×12 R4 tier N (`DGP:1760-1772`).
- The puzzle index is deterministic: `virtual_idx = day_offset % (pool_size*8)`, `transform = virtual_idx / pool_size` (`DGP:1778-1782`). The result is checked with `QueendokuCore.validate_solution_entry`; on failure it advances to the next index (`DGP:1805-1812`). There is no prefill (`DGP:1842-1843`). **Verified.**

---

## 2. Puzzle data loading (bank file → entry)

| Step | Code | Status |
|---|---|---|
| Lazy-load a size: `LevelBankIO.load_json("bankData%dx%d.json")`; top-level dict keyed by rank `"1".."5"` → array of entries | `scripts/module/bank/model/bank_data.gd:39-53 _load_size`, `bank_data.gd:77-79 get_levels` | Verified |
| Runtime maps `bankData*.json` (except `.pace.json`) → `.bin` | `scripts/module/bank/model/bank_binary_format.gd:12-15 runtime_filename` | Verified |
| Read bytes, XOR with key `meowdoku-2026-bank-secret` (byte i ^= key[i % len]) | `scripts/module/bank/model/level_bank_io.gd:11, 25-31 _load_runtime_json, 65-70 _xor_inplace` | Verified |
| `.bin` layout: "MDBK" magic, u32 version=1 @4, u32 payload size @8, SHA-256 of compressed data @12..44, zstd payload @44 → `bytes_to_var` | `bank_binary_format.gd:5-9, 44-63 decode` | Verified |
| Fallback: XOR'd text JSON → `JSON.parse_string` → `compact_bank` | `level_bank_io.gd:50-62 _load_text_json` | Verified |
| Compact storage: regionMap → flat `PackedByteArray` (row-major), solution → `PackedByteArray`, stepHist → `PackedInt32Array`, stepOrderZ → `PackedFloat64Array` | `scripts/module/bank/model/bank_level_codec.gd:40-96` | Verified |
| Materialise: flat regionMap → `size×size` 2D array of floats (size = sqrt(len)); vectors → Array | `bank_level_codec.gd:21-28 materialize_entry, 106-121 _expand_regions` | Verified |
| Validator: int-casts regionMap/solution, checks bounds, runs `QC.validate_solution_entry` | `scripts/module/gameplay/selector/delivery/final_level_validator.gd:6-89 validate` (rules check at :88) | Verified |
| Entry → game structures: `_puzzle = {"regions": int 2D, "solution": bool 2D}` (solution converted from "column per row" to a bool grid); `_level_config` dict with level/size/rank/bank_source/rating/ELO fields | `GP:2141-2215, 2251 _setup_entry_normal` | Verified |

Decoded copy check: `D:\research2\decoded_levels\bankData6x6.json` has keys `"1".."5"`. A sample entry has a flat 36-element `regionMap`, `solution` `[5,2,0,3,1,4]` (column per row), and fields `r, steps, r1..r5, _pid_h, _pid_s, isChainedStrategy`. **Verified** by reading the file.

**Retry / replay path.** `RetryPuzzleBuilder.build` packs the delivered puzzle into BANK-mode params (`bank_mode: true`, `prebuilt_regions`, `prebuilt_solution`, `prefill_positions`): `scripts/module/gameplay/selector/delivery/retry_puzzle_builder.gd:14-73`. On later entries for the same level, `GP:1413-1427` replays them through `on_show`, which goes to `_setup_entry_bank` (`GP:1839`; it reads `prebuilt_solution` at about `GP:1847`). **Verified.** This means restarts and retries keep the same puzzle.

---

## 3. Board initialisation

- Lives (**Verified**):
  - main levels: `ABTestManager.health_points_rule.lives_for_level(level, size)` (`GP:1516-1527`). The default is 3 (`scripts/module/abtest/config/health_points_rule_config.gd:27, 44-56`). The DSL can also set the count to "board size" or infinite;
  - golden fish: 1 life (`GP:1521`).
- Colour map: `GP:1645 _compute_color_map_for_current` → `BV.setup(sz, _puzzle["regions"], color_map, pattern_regions, true)` at `GP:1660`. **Verified.**
- `BV:351 setup` → `BV:373 _apply_setup` stores `_puzzle_size`, `_regions` and `_color_map`. Region colours depend on the `ABTestManager.region_color` palette variants v5/v6/v8/warm/cool/v13 (`BV:396-460`). Most variants recompute the colour map with `LevelGenerator.compute_color_map_for_rgb/lab[_with_pattern]`. **Verified.**
- `BV:966 set_solution(sol_1d)` is called from `GP:1666`. It stores the solution columns that `set_cell_state` uses to block non-solution cats. **Verified.**
- **Pre-cat (prefill decision).**
  - `GP:1470 _resolve_pre_cat` (`GP:4856`) → `PreCatDecider.hit_scenarios(hard, rank, struggle, demote)` (`GP:4964`) and `PreCatDecider.decide(...)` (`GP:4974`) → `_append_pre_cat_prefill(pos)` (`GP:4988`). **Verified.**
  - Pending flags are set at win time: struggle (≥2 fails, or a revive), hard-next, demote (`GS:5132, 5155, 5267`). **Verified.**
  - Early levels: a static prefill applies to levels 1–10 (`level_data.gd:55-82 compute_prefill`). Levels ≥7 prefer a size-1 region; otherwise a region with more than one cell. **Verified.**
- **Prefill applied:** `GP:1697 _prefill_hints` → `GP:5082 _board_view.set_cell_state(row, col, CAT, false, show_cat, ChangeSource.PREFILL)`. **Verified.**
- **Restore:** a partial board is restored from the endgame snapshot at `GP:1700 _restore_partial_board`. Full-mark units are seeded at `GP:1706`. **Verified.**
- Entry animation and interstitial ads gate input: `GP:1748-1822`. The board is hidden and `mouse_filter` set to IGNORE until the intro finishes (`GP:1749-1750`). **Verified.**

---

## 4. In-memory representation

- **Cell state enum:** `scripts/module/gameplay/model/cell_state.gd:34`, `enum {EMPTY, CAT, MARK, ERROR, DRAFT_CROSS, DRAFT_CAT, LOCKED_MARK}` = 0..6. **Verified.** Helpers:
  - `is_blank` = EMPTY / DRAFT_CROSS / DRAFT_CAT (`cell_state.gd:38`);
  - `is_cross` = MARK / ERROR / LOCKED_MARK (`cell_state.gd:49`).
- **Storage:** each cell's state lives inside a `CellView` node. `BV._cells` is a 2D array of `CellView` (`BV:119`). There is no separate model array. `get_board()` builds an `Array[Array[int]]` on demand (`BV:1182-1190`). The folded view (ERROR/LOCKED_MARK → MARK, drafts → EMPTY) is `get_cell_state_folded_board` (`BV:1194-1213`). **Verified.**
- **Coordinates:** the logic layer uses `Vector2i(row, col)`. Examples: `QC:21` `pieces.append(Vector2i(r, c))`, and `QC:39` conflict keys `"r,c"`. The gesture and pointer layer uses `Vector2i(col, row)`: `SwipeAxisGuard._raw_cell` returns `Vector2i(col, row)` (`scripts/module/gameplay/core/swipe_axis_guard.gd:170-174`), and the recogniser reads `row = cell.y, col = cell.x` (`scripts/module/game/input/board_gesture_recognizer.gd:78-80`). **Verified.**
- **Regions:** `_puzzle["regions"]` is `regions[r][c] = region id (0..size-1)`. The id range is enforced at `final_level_validator.gd:36`. **Verified.**
- **Solution:** `_puzzle["solution"]` is a bool 2D grid (`GP:2145-2152`). BoardView keeps it as a 1D column-per-row array (`BV:966`). **Verified.**
- **Cell change sources:** `BV:73`, `enum ChangeSource{USER_ACTION, RESTORE, LOCATE, HINT, UNDO, PREFILL, AUTO_COMPLETE, DRAFT_APPLY, INTEGRITY_HEAL, MOUSE, DRAFT_ROLLBACK, FULL_MARK_AUTO_CROSS}`. Every change emits `cell_state_changed(row, col, state, source)` (`BV:290, 933-934`). **Verified.**
- **Integrity heal:** after any CAT is placed, every CAT not on the solution and every ERROR on a solution cell is reset to EMPTY (`BV:972-1003 _scan_and_heal_board_integrity`). **Verified.**

---

## 5. Player input

Pipeline: `BGP:5303 _input` (raw events, pointer lock, multitouch) → `BGP:5618 _on_board_cell_drag_start` / `BGP:5655 _on_board_cell_drag_over` / `BGP:5674 _on_board_cell_drag_end` → the per-pointer `BoardTouchSlot`, whose recogniser is a `SwipeGuardRecognizer` (`BGP:5729-5747 _ensure_slot`). The recogniser returns `CellAction[]`, which `BGP:6179 _consume_board_actions` applies. **Verified.**

| Gesture | Normal scheme | Draft scheme | Code |
|---|---|---|---|
| Single tap | blank → MARK (X); MARK → EMPTY; tap on CAT does nothing (cats are permanent) | blank EMPTY → DRAFT_CROSS, else → EMPTY | `scripts/module/game/input/operations/normal_tap_operation.gd:7-26 on_tap`; `scripts/module/game/input/operations/draft_tap_operation.gd:9-22` |
| Double tap (2nd tap within the window, default 0.35 s) | emits `DOUBLE_TAP` → place-cat attempt | toggles DRAFT_CAT | `scripts/module/game/input/operations/normal_double_tap_operation.gd:7-12`; `scripts/module/game/input/operations/draft_double_tap_operation.gd:8-17`; `board_gesture_recognizer.gd:11, 90-92` |
| Swipe/drag | paints the first cell's target state (MARK or EMPTY) onto every cell crossed; skips CAT and ERROR | paints the draft state | `scripts/module/game/input/operations/normal_swipe_operation.gd:7-22 on_paint`; `board_gesture_recognizer.gd:132-156 on_drag_over` |

- Schemes are built at `scripts/module/game/input/board_input_scheme.gd:19-31` (`create_normal`/`create_draft`) and switched by `BGP:5719 _switch_input_scheme` (draft mode `BGP:2527 _enter_draft_mode`). **Verified.**
- Double-tap promotion paths (**Verified**):
  - pending tap: `board_gesture_recognizer.gd:90`;
  - cross-pointer (two fingers): `board_gesture_recognizer.gd:96-103`;
  - promote provider: `board_gesture_recognizer.gd:105-110`;
  - "autofix", which snaps to an adjacent unfound solution cell when the A/B test enables it: `board_gesture_recognizer.gd:115-121`, `BGP:6114-6143 _resolve_autofix_target`.
- **Swipe axis guard.** `SwipeGuardRecognizer` resolves each pointer position through `SwipeAxisGuard.process` (`scripts/module/game/input/swipe_guard_recognizer.gd:58-59`). After a straight run of `LOCK_THRESHOLD = 4` cells (`swipe_guard_recognizer.gd:23`), the stroke locks to that row or column so jitter cannot paint neighbouring lines (`swipe_axis_guard.gd:149-164 process`, `179-215 _advance_run`). The guard only arms when the stroke target is not EMPTY, i.e. while painting X (`swipe_guard_recognizer.gd:65-67`). Optional "target colour" protection is gated by `ABTestManager.swipe_protect` (`swipe_guard_recognizer.gd:87-92`). **Verified.**
- **Applying actions:** in `BGP:6229-6336`, SET_STATE goes through `_board_view.set_cell_state` (`BGP:6300`), and SET_DRAFT goes through `_set_cell_draft` (`BGP:6254`). If anything was applied, `_validate_board()` and `_update_remaining()` run (`BGP:6334-6336`). **Verified.**
- **Auto-X marking.** Two mechanisms are **Verified**:
  - (a) **Full-mark auto-cross:** when the remaining unmarked cells are few enough, the rest are set to MARK with source `FULL_MARK_AUTO_CROSS` (`BGP:7854-7867 _emit_full_mark_achieved_if_any`, `BGP:7889-7898 _play_full_mark_feedback`; detector `scripts/module/gameplay/core/full_mark_detector.gd:74-78 is_full_mark`). Gated by `ABTestManager.full_mark_feedback`.
  - (b) **Post-win bonus:** after a win, an "auto-cross bonus" fills the remaining cells as part of the score animation (`BGP:8772 _play_auto_cross_bonus_sequence`, gated by `auto_x_fill_mode` / win-encourage).

  There is **no** automatic X-ing of row, column, region or neighbours when a cat is placed. **Assumption**: I did not find one in `do_place_cat` (`BGP:6418-6456`). `QC.cells_excluded_by_cat` (`QC:110`) exists, but I did not trace its callers.
- **Undo:** not implemented, or not reachable (see §0.4).
- **Other tools:** `ToolKind` LOCATE / HINT / MOUSE / DRAFT (`scripts/module/gameplay/model/tool_kind.gd:29-42`). Tools are consumed through `BGP:910 _consume_tool`. **Verified.**

---

## 6. Valid vs invalid moves

- **Placing a cat** (`BGP:6354 _consume_double_tap`): `is_correct = _is_solution_cell(row, col)` (`BGP:6385`). **Verified.**
  - Correct → `do_place_cat` (`BGP:6418`) → `set_cell_state(..., CAT, ...)`. The cat streak increments (`BGP:6438`) and positive feedback is arbitrated (like-hand, clap, trumpet: `BGP:6448-6455`).
  - Wrong → `do_wrong_guess_mark` (`BGP:6519`). Optionally, touch is then locked for a cooldown (`BGP:6392-6395`).
- **Wrong guess** (`BGP:6519-6552`): the cell is set to MARK (`BGP:6541`). The rule is classified with `_try_emit_rule_violation` → `_classify_violation_at` → `QC.classify_violation` (`BGP:4207-4226`). The priority is SAME_COLOR > SAME_LINE > NO_TOUCH (`QC:9, 46-53, 59-70`). `GP:4819 _on_rule_violated` → `_play_rule_highlight` highlights the matching rule in the rule bar. Then `_on_wrong_guess` runs. **Verified.**
- **`_on_wrong_guess`** (`BGP:4307`; `GP:3796` overrides and adds life warnings). **Verified.**
  - Counters and combo: `_mistake_count += 1`; the combo resets (`BGP:4308-4314`).
  - Lives: `_lives -= 1` unless lives are infinite; the "fish consumed" ELO stat increments (`BGP:4324-4328`).
  - Wrong-cat counters per kind: `BGP:4337-4341`.
  - **Misplace reaction** (A/B `misplace_reaction.is_conflict_reaction`). It finds the blocking cat with `_find_conflict_cat` → `QC.find_priority_conflict_cat` (`BGP:6602-6615`, `QC:76-105`) and plays a conflict-line animation (`BGP:4346-4378`, `BGP:6621 _play_misplace_conflict_anim`).
  - Error feedback: `BV.play_error_feedback` turns the cell into ERROR (`BGP:4387`; `BV:1050-1065`, which refuses solution cells).
  - Effects: the life-bar animation and screen shake (`BGP:4436-4439`). If `_lives <= 0`, `_on_game_fail()` runs after 0.6 s (`BGP:4459-4494`).
- **`QC.find_conflicts`** (`QC:14-42`) does a pairwise check of all CATs for same row/column, adjacency, or same region. It is used through `is_complete`. Because cats can only sit on solution cells, it is effectively always empty during play. **Assumption** (logical consequence of `BV:917-921`).
- **Fail screen:** `GP:4066 _on_game_fail` → `GameState.on_level_failed` (`GP:4101`) → `UIManager.show_ui(UiName.FAIL, {...retry_params...})` (`GP:4130`). A revive restores lives to the cap and flags the DDA revive (`GP:4156-4191 _on_revive_requested`). **Verified.**
- **Dead-board idle hint:** `DeadBoardDetector.is_visibly_dead` (a fully crossed line, or conflicting single-cell regions when more than 70% of cells are crossed) drives a tool suggestion. It does not end the game. Sources: `BGP:2406-2408 _is_board_visibly_dead`, `scripts/module/gameplay/core/dead_board_detector.gd:17-68`. **Verified.**

---

## 7. Completion detection

- After every applied action: `BGP:4066 _validate_board` → `QC.is_complete(_board_view.get_cell_state_folded_board(), sz, regions)` (`BGP:4078`). `QC.is_complete` requires `cat_count == size` and `find_conflicts` empty (`QC:121-129`). On success it calls `_emit_full_mark_achieved_if_any`, snapshots perfect / full_hp, then `_on_game_win()` (`BGP:4079-4090`). **Verified.**
- The level is checked offline at delivery: `QC.validate_solution_entry` (`QC:138-155`), via `FinalLevelValidator` (`final_level_validator.gd:88`) and DailyGamePage (`DGP:1805`). **Verified.**
- **`LastCatJudge`** is a *stat/feedback* judge, not a completion check. `is_hit(cat_streak, cross_at_first_cat, n)` is true when cats were placed n times in a row with at least `n*(n-2)` crosses at the first cat (`scripts/module/gameplay/core/last_cat_judge.gd:16-29`). It is used for tracking at `BGP:7088-7090 _last_cat_at_last_flag` and in GP logging (`GP:6250`). **Verified.**
- **`FullMarkDetector` / `FullMarkTracker`** handle "almost all X'd" feedback and auto-cross. `_will_full_mark_take_over` also requires `QC.is_complete` (`BGP:7845-7850`). **Verified.**
- `_run_auto_complete` (`BGP:7431`) is reached only from the cheat command `_cmd_win` (`GP:5680-5689`). **Verified.**

---

## 8. After completion: rewards, result screen, progression, difficulty, hints

### 8.1 Win sequence (`GP:4269 _on_game_win`), all **Verified**
1. Re-entry guard (`GP:4277-4279`); `GameState.on_game_finished()`; today's stats (`GP:4287-4292`).
2. `Tracker.track_game_end` (`GP:4310`); `_record_normal_pass_time` (`GP:4311`, `GP:4255-4267`). MAIN, non-hard, normal-source levels only (`scripts/module/gameplay/core/pass_time_dda.gd:10-13`); stored via `GS:4748-4757 record_normal_pass_time`.
3. Rank-activity collect: `_commit_rank_win` → `RankActivityManager.set_level_collect(map_collect(size, lives, ...))` (`GP:4453-4461`).
4. Board replay animation (`GP:4345`).
5. **Progress persisted:** `_persist_win_progress` (`GP:4465`) does the following:
   - `_capture_daily_first_main_win`;
   - `_grant_landmark_reward`: a chest via `AwardManager.dispatch` on landmark levels when the A/B test enables it (`GP:4482-4509`);
   - `GameState.on_level_won(level, kind, rank, diffi, full_hp)` (`GP:4468`);
   - golden fish / colour challenge settlement (`GP:4470-4473`);
   - clears the endgame snapshot (`GP:4474`).
6. Effects: auto-cross bonus, SE fly, rank flight, win toast, rank flow, landmark badge, streak (`GP:4369-4437`). Then `UIManager.show_ui(UiName.WIN, {level_config, board_view, ...})` (`GP:4445-4449`). `UiName.WIN` → `res://scripts/module/result/ui/game_win_page.tscn` (`scripts/module/ui/ui_registry.gd:29`).
7. **Result page "next":** `scripts/module/result/view/game_win_page.gd:1444 _go_next_level` → `UIManager.show_ui(UiName.GAME, {"level_index": _next_level_index()})`. The next index is `lv + 1`, or `lv` for non-occupying kinds (`game_win_page.gd:1422-1440`).

### 8.2 Progression and DDA (`GS:5107 _apply_level_won`), all **Verified**
- `_current_level = max(_current_level, level+1)` for occupying kinds (`GS:5122-5125`).
- Strategy (difficulty tier) DDA applies only to non-excluded kinds and levels ≥6 (`GS:5160-5162`, `GS:5301-5302`).
  - **Promotion.** A "clean win" means the level was never dirty (no tool use or fail). It increments `_consecutive_clean_wins`, which promotes the strategy by 1 at the threshold (1 win for levels ≥51, otherwise 2), up to `max_strategy_at` (`GS:5164-5191`).
    - `max_strategy_at`: 2 below level 21, 3 for 21–50, 4 for 51–100, 5 for 101–200, 6 for ≥201 (`level_selection_strategy.gd:109-118`).
    - The `VALUE_FULLHP_RANK` group also requires full HP.
  - **Demotion on fails:** `_consecutive_fails` ≥ threshold (2 for levels ≥21, else 1) → strategy −1 (`GS:5200-5203`). The fail counter is incremented in `GS:5377-5416 _apply_level_failed`.
  - **Retried levels:** retrying 2 consecutive levels at the same strategy also demotes (`GS:5208-5224`).
  - **Retry/revive used on this level** → demote now, or defer when the next level is hard/special (`GS:5423-5456 _dda_apply_demote_on_won`).
  - **Strategy-specific settlement:** `GS:5480-5528 _dispatch_normal_level_settlement` → `LevelSelector.apply_won_settlement(ctx)` (`LS:225`) → `strategy.on_level_won_settlement`. For example:
    - nl_11919 classic ELO with S from the fish count: `nl_11919_strategy.gd:581-599`, using `scripts/module/gameplay/core/elo_rating_math.gd:10-42`;
    - nl_12207 ELO v2 time-based score: `nl_12207_strategy.gd:1030-1059`, using `scripts/module/gameplay/core/elo_v2_performance.gd:6-29`.

    The rating is committed through `GS:2391 commit_elo_settlement`, or via `ctx.elo_v2_settlement` → `elo_rating_committed.emit` (`GS:5285-5286`).
- Pass-time DDA is read at selection time, not at win time: `nl_12100_strategy.gd:359-371 _pass_time_verdict` → `PassTimeDda.evaluate`. The rule is "SLOW if at least 6 of the last 10 times exceeded the median" (`pass_time_dda.gd:6-23`). The forced strategy and size come from `pass_time_dda.gd:34-47` (used by nl_12101/12102). **Verified.**
- Super-hard schedule: `level >= 35 and level % 10 == 5` (`scripts/module/gameplay/core/super_hard_schedule.gd:22-31`). It applies only in strategies that use it (§1.4). **Verified.**

### 8.3 Hints, all **Verified**
- `BGP:10083 _on_hint_btn_pressed`:
  - guards (locate phase, overlay visible, draft mode, complete, wrong-guess pending);
  - with no tool count it triggers a reward ad (`BGP:10101-10103`);
  - otherwise `_compute_next_hint` (`BGP:10107`) → highlight cells → `_consume_tool(HINT)` (`BGP:10132`) → `GameState.mark_current_level_dirty()` (`BGP:10134`, which blocks a clean-win promotion) → `mark_dda_tool_or_revive_used` → `_hint_overlay.show_hint` (`BGP:10192`).
- `BGP:9993 _compute_next_hint`:
  - if the `hint_func` A/B value configures a pipeline, it uses `HintPipelineFactory.create_for_value` (`scripts/module/game/core/hint/hint_pipeline_factory.gd:13-31`). The pipelines are ordered lists of steps: correction, basic_mark, single_candidate, region_line, set_locking, contradiction (chain), same_color_intersection. They run first-hit, or as a random choice after `random_from` (`scripts/module/game/core/hint/hint_pipeline.gd:19-46`);
  - otherwise it uses the legacy order (`BGP:10016-10043`): `HintEngine.find_mark_hint` → wrong-mark correction → `find_r1_hint` → `find_r2_hint` → `find_r3_r4_hint` → `find_chain_hint`.
- The r1..r5 bank fields are per-technique step counts. They feed `_strategy_steps` (`GP:2248-2250`, `retry_puzzle_builder.gd:22-33`). **Assumption:** they correspond to the HintEngine technique tiers R1..R5, an inference from naming and from `HintEngine.replay_hint_steps` at `GP:2308`.

---

## 9. Lifecycle sequence diagram

```mermaid
sequenceDiagram
    participant Home as HomePage
    participant GP as GamePage(on_show)
    participant LS as LevelSelector
    participant ST as Strategy(nl_*)
    participant BD as BankData/LevelBankIO
    participant BV as BoardView
    participant IN as Gesture/Operations
    participant QC as QueendokuCore
    participant GS as GameState
    participant WIN as GameWinPage

    Home->>GP: show_ui(GAME,{level_index})  home_page.gd:2346
    GP->>GP: resolve kind / snapshot / retry cache  GP:1305-1428
    GP->>LS: _setup_entry_normal→select()  GP:2108, LS:67
    LS->>ST: resolve_by_value(normal_level) → select(request)  LS:72,86
    ST->>BD: build_pools / pick_at → load_json(.bin XOR+zstd)  level_data.gd:262,324; level_bank_io.gd:25
    BD-->>ST: materialize_entry (regionMap 2D, solution)  bank_level_codec.gd:21
    ST->>QC: FinalLevelValidator→validate_solution_entry  final_level_validator.gd:88
    LS->>GS: _finalize→finalize_selected_puzzle(retry params)  LS:279
    LS-->>GP: entry → _puzzle/_level_config  GP:2166,2251
    GP->>GP: _resolve_pre_cat (PreCatDecider)  GP:1470,4974
    GP->>BV: setup(size,regions,color_map); set_solution  GP:1660,1666
    GP->>BV: _prefill_hints → set_cell_state(CAT,PREFILL)  GP:5082
    loop each touch
        IN->>GP: drag_start/over/end → CellAction[]  BGP:5618-5674
        alt tap/swipe
            GP->>BV: set_cell_state(MARK/EMPTY)  BGP:6300
        else double tap
            GP->>GP: _consume_double_tap: is_solution_cell?  BGP:6385
            alt correct
                GP->>BV: do_place_cat → CAT  BGP:6421
            else wrong
                GP->>QC: classify_violation / find_priority_conflict_cat  BGP:4226,6615
                GP->>GP: _on_wrong_guess: lives-1, ERROR, fail if 0  BGP:4307-4494
            end
        end
        GP->>QC: _validate_board → is_complete(folded board)  BGP:4078
    end
    GP->>GS: _on_game_win → on_level_won (level+1, DDA, strategy settlement)  GP:4468, GS:5107
    GS->>ST: apply_won_settlement (ELO etc.)  GS:5522, LS:225
    GP->>WIN: show_ui(WIN,{level_config})  GP:4445
    WIN->>GP: _go_next_level → show_ui(GAME,{level_index:lv+1})  game_win_page.gd:1450
```

---

## 10. State → script:function:line

| State / phase | Script : function : line | Status |
|---|---|---|
| A/B strategy resolution | `scripts/module/gameplay/selector/level_selector.gd : select : 67-92` | Verified |
| Default normal_level = 0 → control strategy | `scripts/module/abtest/config/normal_level_config.gd : _init : 937-938`; `level_selection_strategy_resolver.gd : resolve_by_value : 100-117` | Verified |
| Level kind decision | `scripts/module/game/view/game_page.gd : on_show : 1305-1313` | Verified |
| Entry mode dispatch | `game_page.gd : _resolve_entry_mode : 564`; `on_show : 1459-1461` | Verified |
| Main selection | `game_page.gd : _select_entry_for_level : 2079-2119` | Verified |
| Size / hard / rank | `size_modifier.gd : get_size : 7-12`; `level_selection_strategy.gd : is_hard_level : 91-92`; `strategy_modifier.gd : apply_normal : 29-46` | Verified |
| Daily pick | `scripts/module/daily/view/daily_game_page.gd : _select_dc_level_and_puzzle : 1744-1847` | Verified |
| Bank decode | `level_bank_io.gd : _load_runtime_json : 25-37`; `bank_binary_format.gd : decode : 44-63` | Verified |
| Entry materialise | `bank_level_codec.gd : materialize_entry : 21-28` | Verified |
| Entry validation | `final_level_validator.gd : validate : 6-89`; `queendoku_core.gd : validate_solution_entry : 138-155` | Verified |
| Puzzle dicts | `game_page.gd : _setup_entry_normal : 2166, 2251` | Verified |
| Lives set | `game_page.gd : on_show : 1516-1527` | Verified |
| Board setup | `board_view.gd : setup/_apply_setup : 351, 373` | Verified |
| Pre-cat / prefill | `game_page.gd : _resolve_pre_cat : 4856, 4974`; `_prefill_hints : 5060-5086`; `level_data.gd : compute_prefill : 60-82` | Verified |
| Cell enum | `cell_state.gd : enum : 34` | Verified |
| Cell write + non-solution CAT block | `board_view.gd : set_cell_state : 898-938 (block at 917-921)` | Verified |
| Input routing | `base_game_page.gd : _on_board_cell_drag_start/over/end : 5618, 5655, 5674` | Verified |
| Tap / double tap / swipe ops | `normal_tap_operation.gd : on_tap : 7`; `normal_double_tap_operation.gd : on_double_tap : 7`; `normal_swipe_operation.gd : on_paint : 7` | Verified |
| Axis lock | `swipe_axis_guard.gd : process : 149`; `swipe_guard_recognizer.gd : LOCK_THRESHOLD : 23` | Verified |
| Action apply | `base_game_page.gd : _consume_board_actions : 6179-6336` | Verified |
| Cat attempt | `base_game_page.gd : _consume_double_tap : 6354-6415` | Verified |
| Correct cat | `base_game_page.gd : do_place_cat : 6418` | Verified |
| Wrong cat | `base_game_page.gd : do_wrong_guess_mark : 6519`; `_on_wrong_guess : 4307` | Verified |
| Rule classification | `queendoku_core.gd : classify_violation : 59`; `_classify_pair : 46` | Verified |
| Completion | `base_game_page.gd : _validate_board : 4066-4090`; `queendoku_core.gd : is_complete : 121` | Verified |
| Fail | `game_page.gd : _on_game_fail : 4066`; `game_state.gd : _apply_level_failed : 5377` | Verified |
| Win | `game_page.gd : _on_game_win : 4269`; `_persist_win_progress : 4465` | Verified |
| Progress + DDA | `game_state.gd : _apply_level_won : 5107-5287` | Verified |
| Strategy settlement / ELO | `game_state.gd : _dispatch_normal_level_settlement : 5480`; `nl_11919_strategy.gd : on_level_won_settlement : 581` | Verified |
| Result screen | `game_page.gd : 4445`; `game_win_page.gd : _go_next_level : 1444` | Verified |
| Hint | `base_game_page.gd : _on_hint_btn_pressed : 10083`; `_compute_next_hint : 9993` | Verified |

---

## 11. Open questions / unknowns

1. **Undo.** `UndoBtnConfig` and `ChangeSource.UNDO` exist, but I found no button handler and no caller that sets the UNDO source. The feature may have been removed or may live in a `.tscn` signal connection. I did not grep `.tscn` files for undo buttons. **Unknown.**
2. **Which `normal_level` group live users get.** The default is 0 (control), but the server value comes from `ABTestManager.get_ab_int` (`scripts/module/abtest/config/ab_config_base.gd:174-178`). The real distribution cannot be determined from the client.
3. **Server recommendation path** (`ServerProvider`, `LevelRecManager`). I did not trace the request/response format or the endpoint.
4. **The roughly 65 other `nl_*` strategies.** I sampled nl_control, nl_12312, nl_12100, nl_11919 and nl_12207. The rest are unverified.
5. **`MainBankCursor` / `LegacyBankCursor`** ordering and transform rotation: not read in detail.
6. **Hint application.** I verified hint *display*. I did not fully trace the "apply" functions (`_apply_r2_hint` `BGP:10197`, `_apply_r3_r4_hint` `BGP:5153`) or the overlay button wiring that runs them.
7. **`HintEngine`** (1,375 lines): technique semantics were not read. The r1–r5 meaning is an **Assumption**.
8. **Score/combo model** (`scripts/module/gameplay/model/game_score_model.gd`), coin rewards and the reward contents on `GameWinPage` beyond the landmark chest: not traced.
9. **Golden-fish and colour-challenge selectors** (`GoldenFishSelector.select`, `ColorChallengeSelector.select`) and their banks: existence and calls are verified (`GP:2099, 2109`), internals are not.
10. **Tutorial flow** (`scripts/module/tutorial/view/tutorial_page.gd`): has its own board input (`tutorial_page.gd:155, 1537`). Not traced.
11. Whether `QC.cells_excluded_by_cat` drives any automatic X marking. Callers not checked.
12. `.pace.json` files and `_bank_pace_group` / pace-paced cursors (`delivery_paced_cursor.gd`): not traced.
