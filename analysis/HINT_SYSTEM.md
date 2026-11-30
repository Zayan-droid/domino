# Meowdoku hint system: full lifecycle

Scope: the in-game **Hint** booster (lamp icon), from the button press to the board mutation, plus its cost, persistence and side effects, and how it overlaps with Locate, Mouse and the idle/dead-board "prop highlight".
All paths are relative to `D:\research2\recovered\`. Line numbers are those of the recovered (comment-stripped) files. I opened every cited range.

Labels: **Verified** means read directly in code at the cited lines. **Inferred** means a reasoned conclusion from verified code that is not stated literally. **Unknown** means the code cannot answer it.

Abbreviations: `BGP` = `scripts/module/game/view/base_game_page.gd`, `HE` = `scripts/module/gameplay/core/hint_engine.gd`, `GS` = `scripts/module/game_state/game_state.gd`, `GP` = `scripts/module/game/view/game_page.gd`, `HO` = `scripts/module/game/view/hint_overlay.gd`.

---

## 0. Summary

- One handler, `BGP:10083 _on_hint_btn_pressed`, serves both the main game (`GamePage`) and the daily game (`DailyGamePage`); both extend `BaseGamePage`. The tutorial has its own free implementation. **Verified**
- Hints are **deductive**: a technique engine (`HintEngine`, R1 to R5) runs on the current board. The stored solution is used for only three things: correcting the player's **wrong X marks** (X on a solution cell), Locate, and Mouse. **Verified**
- A hint is a two-phase interaction. **Show** (button press) highlights cells and opens a banner, and this is when stock is consumed. **Apply** (the banner's "Apply" button) mutates the board with `ChangeSource.HINT`. **Verified**
- One stock unit is consumed per *shown* hint. When stock is 0, the press opens a rewarded ad that grants +1 and does not show the hint. The `reward_unlock_level` A/B value can make hints free. **Verified**
- Any hint use marks the level dirty. This blocks the clean-win counter that promotes difficulty (DDA), except under specific `normal_level` A/B arms. **Verified**

---

## 1. Request: UI, signal chain and guards

### 1.1 Scenes and nodes
| Item | Location | Label |
|---|---|---|
| Hint button node | `scripts/module/game/ui/compont/bottom_tools.tscn:48` `HintCtrl`, `:53` `HintBtn` (instance of `assets/prefab/tool_button.tscn`, ext id 4 at `:6`) | Verified |
| Button → BottomTools | `bottom_tools.tscn:95` `[connection signal="pressed" from="HintCtrl/HintBtn" … method="_on_hint_btn_pressed"]` → `scripts/module/game/view/bottom_tools.gd:380-381` emits `hint_pressed` (declared `:28`) | Verified |
| BottomTools → page (main) | `scripts/module/game/ui/game_page.tscn:1788` (BottomTools instance), `:1950` `hint_pressed` → `_on_hint_btn_pressed` | Verified |
| BottomTools → page (daily) | `scripts/module/daily/ui/daily_game_page.tscn:1732` | Verified |
| Hint overlay scene | `scripts/module/game/ui/hint_overlay.tscn:41` `HintOverlay` (CanvasLayer); `Banner/StrategyLabel :65`, `Banner/DescLabel :76`, `Banner/DetailBtn :87`, `BtnGroup/ApplyBtn :116`, `BtnGroup/DismissBtn :123`; connections at `:133-135` | Verified |
| Overlay → page | `game_page.tscn:1954-1955` (`hint_applied` → `_on_hint_applied`, `hint_dismissed` → `_on_hint_dismissed`); daily `daily_game_page.tscn:1736-1737`; `hint_detail_requested` is connected in code at `GP:525` and `scripts/module/daily/view/daily_game_page.gd:63` | Verified |
| Overlay script | `HO:18-20` signals; `HO:35 show_hint`; `HO:127 _on_apply_btn_pressed`; `HO:131 _on_dismiss_btn_pressed`; `HO:135 _on_detail_btn_pressed` | Verified |
| Tool button state/badge | `bottom_tools.gd:306 sync_from_state` (HAS_TOOL/NO_TOOL/FREE), `:325 refresh_kind`; driven by `GameState.tool_count_changed` → `BGP:892 _on_tool_count_changed` | Verified |

### 1.2 Guards in `BGP:10083 _on_hint_btn_pressed` (in execution order)
1. `_locate_phase != NORMAL` → return (`:10084`). **Verified**
2. Overlay already visible → return (`:10086`). **Verified**
3. `_entry_anim_playing or _tool_btns_locked or _hint_cooldown or _mouse_tool_busy` → return (`:10088`). `_hint_cooldown` is set for 0.5 s after an apply, or 0.8 s after a placed-cat (R1) apply (`:10292-10301`); it is declared at `:362`. **Verified**
4. Side effects that run *before* the remaining guards: `ABTestManager.dye_at_hint_use()` (A/B "dye"/assignment trigger, `scripts/module/abtest/abtest_manager.gd:1160`), `Tracker.track_btn_click(Btn.HINT)`, `_reset_idle_hint()` (`:10090-10092`). **Verified**
5. `_draft_mode` → return (`:10096`). **Verified**
6. `_is_complete or _wrong_guess_pending` → return (`:10098`). **Verified**
7. Stock: if `not _is_free_kind(HINT) and GameState.get_tool_count("hint") <= 0` → `_request_reward_for_tool(HINT)` and return (`:10101-10103`). **Verified**
8. Stats `hint_used` and `hint_used_total` are incremented *before* the hint is computed (`:10104-10105`). So a press that finds no hint is still counted. **Verified**

Tutorial: `scripts/module/tutorial/view/tutorial_page.gd:1373` only works in `StepMode.FREE_PLAY` with `nu_guide.is_new_guide_flow()`. It calls `scripts/module/tutorial/model/tutorial_g2_copy.gd:58 find_next_hint`, a copy of the legacy order, on a hard-coded 4×4 `TUTORIAL_SOLUTION`. It consumes no stock and does not mark the level dirty (`tutorial_page.gd:1381-1405`). **Verified**

---

## 2. Deciding what to reveal

### 2.1 Dispatcher `BGP:9993 _compute_next_hint`
- It reads `ABTestManager.hint_func.value()` and builds or reuses `HintPipelineFactory.create_for_value(value)` (`:9994-9998`). **Verified**
- **Pipeline path** (when `is_configured()`, i.e. for values 4-9): the context is `{size, board = get_cell_state_folded_board(), raw_board = get_board(), regions, solution}` (`:10000-10005`). The result is memoised in `_hint_pending_result`, keyed by `JSON.stringify([context, value, locale])` (`:10006-10010`). **Verified**
- **Legacy path** (values 0-3, `HintPipeline.new()` is empty, factory `:31`), at `:10016-10043`. The order is:
  1. `find_mark_hint(include_region = hint_func.has_color_exclude())`
  2. wrong-mark scan against `solution` (one cell)
  3. `find_r1_hint`
  4. `find_r2_hint`
  5. `find_r3_r4_hint(enable_reverse = has_reverse_set_locking())`
  6. `find_chain_hint`

  **Verified**
- Folded board (`scripts/module/gameplay/view/board_view.gd:1194-1209`): ERROR and LOCKED_MARK count as MARK, and draft states count as EMPTY. **Verified**

### 2.2 `hint_func` values (`scripts/module/abtest/config/hint_func_config.gd:17-57`, default 0)
| Value | Name | Pipeline (factory `scripts/module/game/core/hint/hint_pipeline_factory.gd:13-31`) |
|---|---|---|
| 0 | CONTROL | legacy; mark hint without region; R3/R4 without reverse |
| 1 | COLOR_EXCLUDE | legacy; mark hint also marks the cat's colour region |
| 2 | REVERSE_SET_LOCKING | legacy; adds R3b/R4b |
| 3 | BOTH | legacy; 1 + 2 |
| 4 | REVERSE_ORDER | `[correction, chain, set_locking, region_line(R2), single(R1), basic]`: hardest first |
| 5 | RANDOM_ORDER | `[correction, basic, single, region_line, set_locking, chain]`, `random_from = 1`: correction first, then a uniform random pick among *all* steps that found something (`hint_pipeline.gd:26-46`, RNG `BGP:10046`, `:361`) |
| 6 | CUSTOM_ORDER | `[correction, region_line, set_locking, chain, basic, single]` |
| 7 | BATCH_CORRECTION | same as 4, but correction may fix up to 3 wrong marks at once |
| 8 | SET_INTERSECTION | `[basic, correction, single, region_line, SetLocking(include_intersection), chain]` |
| 9 | AFTER_SET_INTERSECTION | `[basic, correction, single, region_line, set_locking, R3h, chain]` |
All **Verified**. In first-hit mode (`random_from < 0`) the first step that returns `found` wins (`hint_pipeline.gd:20-25`). **Verified**

### 2.3 Step scripts (`scripts/module/game/core/hint/steps/`), all thin wrappers
| Step | Calls | Lines |
|---|---|---|
| `basic_mark_step.gd` "BasicMark" | `HE.find_mark_hint(board,size,regions)` (no region) | 3-4 |
| `single_candidate_step.gd` "R1" | `HE.find_r1_hint` | 3-4 |
| `region_line_step.gd` "R2" | `HE.find_r2_hint` | 3-4 |
| `set_locking_step.gd` "SetLocking" | `HE.find_r3_r4_hint` (no reverse); with `include_intersection`, any result other than R3/R3b is replaced by `find_r3h_hint` when that finds something | 12-18 |
| `same_color_intersection_step.gd` "R3h" | `HE.find_r3h_hint` | 3-4 |
| `contradiction_step.gd` "Chain" | `HE.find_chain_hint` | 3-4 |
| `correction_step.gd` "Correction" | **solution-based**: cells with `solution == true` and `raw_board == MARK`. The limit is 1; in batch mode it is 3, or 1 once at least 90% of cells are CAT or cross (`:32-41`). Strategy `""` (single) or `"wrong_mark_batch"` | 11-30 |
All **Verified**. Base class: `hint_step.gd:5-9`. Note: the pipeline steps never enable R3b/R4b, and only legacy values 2 and 3 use the reverse form. **Verified**

### 2.4 HintEngine techniques (`HE`, all `static`, pure deduction on `board` + `regions`)
Shared primitive `_can_place` (`HE:202-217`): a cell is a candidate if it is EMPTY, its row, column and region have no cat, and none of its 8 neighbours holds a cat. **Verified**

| Strategy id (UI badge) | Function | Deduction encoded | Output / apply effect | Label |
|---|---|---|---|---|
| `R1_mark` (R1) | `find_mark_hint` `HE:124-174` | For the first placed cat: every EMPTY cell in its row, column and 8-neighbourhood is impossible (with `include_region`, also its colour region; text `HINT_R1_MARK_COMBINE`). | `cat_cell` plus `unit_cells` to X. Apply marks them all. | Verified |
| `R1_mark` (colour) | `find_region_mark_hint` `HE:180-199` | Same, but region only (`HINT_COLOR_EXCLUDE`). **No caller found** outside HE. | | Verified / unused (grep) |
| `R1`/"" (R1) | `find_r1_hint` `HE:13-107` | In order: (a) **full line**: a row made entirely of one colour crossing a column of that same colour, so the intersection is forced (`:27-56`); (b) **naked single in a row** (`:59-71`); (c) **in a column** (`:74-86`); (d) **in a region** (`:89-105`). | `cell` = a cat to place. Apply places a CAT. | Verified |
| `R2` (R2) | `find_r2_hint` `HE:556-655` | Pointing/claiming between a colour and a line: **r2a_row/col**: all candidates of a colour lie in one row (column), so other colours in that row (column) are excluded (`:578-611`). **r2b_row/col**: all candidates of a row (column) share one colour, so that colour is excluded elsewhere (`:614-653`). | `highlight_cells` = candidates. Apply marks via `BGP:10197 _apply_r2_hint`. | Verified |
| `R3` (k≤3) / `R4` (k 4-6) | `find_r3_r4_hint` `HE:255-467` | **Set locking**: k unplaced colours whose candidates together span exactly k rows (columns), so those rows (columns) are reserved for them and other colours there are excluded. k runs from 2 to `min(unplaced-1, 6)` (`:300-378`). | `regions`, `locked_rows/cols`, `highlight_cells`. Apply: `BGP:5153 _apply_r3_r4_hint` / `:5161` marks non-set colours in locked lines. | Verified |
| `R3b` (k<4) / `R4b` | same function, `enable_reverse` (`HE:380-465`, name `:525-526`) | **Reverse set locking**: k free rows (columns) whose candidates use exactly k colours, so those colours are confined there and excluded in other rows (columns). | Apply: `BGP:5183 _apply_r3_r4b_hint` / `:5191`. | Verified |
| `R3h` (shown as "R3") | `find_r3h_hint` `HE:473-518` | **Same-colour intersection**: for an unplaced colour with at least 2 candidates, any EMPTY cell outside it that conflicts (same row, same column or adjacent, `:520-522`) with *every* candidate is excluded. | `mark_cells`. Apply marks the blank ones (`BGP:10250-10256`, `:10062`). | Verified |
| `R4_chain` (depth ≤2) / `R5_chain` (depth >2) | `find_chain_hint` `HE:819-844` | **Contradiction / forcing chain**: for each candidate, hypothetically place a cat and propagate naked singles (row, then column, then region) until some row, column or region has 0 candidates (`_chain_try_contradiction` `:961-1032`). The candidate with the *shallowest* contradiction is chosen. `_chain_try_contradiction_detail` (`:847-922`) records the steps and the failing unit. | `cell` = the cell to **exclude** (X). Apply marks it (`BGP:10265-10271`). "Detail" shows the chain (`BGP:9889-9972`). | Verified |

**r1-r5 meaning.** These are the technique tiers above. `HE:1168 compute_puzzle_difficulty` replays the solve from an empty board (`_replay_hint_result` `HE:1223-1271`: mark → R1 → R2 → R3/4 → chain) and counts the steps per tier: `"1".."4"`, `"4c"` → r4, `"5c"` → r5 (`HE:1192-1219`). The debug strategy panel labels R1..R5 as unique candidate / region constraint / set locking / advanced locking / deep chain (`BGP:10386-10397`). **Verified.** Whether the bank's baked `r1..r5` fields were produced by this exact replay is **Inferred** (the names match, and `GP:2308` replays them for debug only).

Other HE consumers that are not part of the button flow, all **Verified**:
- `compute_cell_ranks` (`HE:1043`), used by Locate "hardest" (`BGP:4821`) and `scripts/module/gameplay/core/pre_cat_decider.gd:73`.
- `compute_r4_plus_cells` (`HE:1282`), which feeds the "blow trumpet" praise for hard cats (`BGP:3746`, `:3797`).
- `compute_is_hidden_single_l1` (`HE:673`); its caller was not traced.

### 2.5 Presentation (highlight) vs. application
- On **show**, `BGP:10113-10131` sets the board focus:
  - `R1_mark`: focus on `cat_cell`.
  - hints with a `cell`: focus on that cell, or on an existing CAT among `unit_cells`.
  - otherwise: `highlight_cells`.

  `_build_hint_highlights` (`BGP:4926`, about 4926-5003) then spawns temporary overlay cells: `play_hint` on key or candidate cells, `play_r2_preview` (a ghost X) on the cells that would be marked, and `play_prompt_cat` on the chain hypothesis. **No board state changes on show.** **Verified**
- Depth-0 chain (no steps): the page computes the contradicting unit's blank cells and replaces the description with `HINT_CONTRA_FULL` (`BGP:10139-10179`). **Verified**
- `_enrich_hint_description` (`BGP:9808-9849`) localises the text. It overrides HE's hard-coded Chinese R2 strings (`HE:592`, `:610`, …). **Verified**
- `_hint_targets_marked_cell` (`BGP:10074-10081`): for a placement-type hint whose cell is currently MARK, the hint is relabelled as a wrong-mark hint. **Verified**
- The banner (`HO:35-123`): the strategy label is visible only in debug mode (`HO:110-111`). Apply is always visible. Detail is shown only for chains that have steps. **Dismiss is hidden** (`HO:105-107`) until the chain detail has been opened (`BGP:9905` → `HO:159`). So outside that case the only exit is Apply. **Verified** (the full-screen `Overlay` ColorRect may block other input; **Inferred**)
- On **apply**, `BGP:10231 _on_hint_applied` dispatches by strategy. Every mutation uses `set_cell_state(..., ChangeSource.HINT)`:

| Strategy | Effect | Lines |
|---|---|---|
| `R1_mark` | X the blank `unit_cells` | 10236-10243 |
| `R3`/`R4` | `_apply_r3_r4_hint` | 10244-10245 |
| `R3b`/`R4b` | `_apply_r3_r4b_hint` | 10246-10247 |
| `R2` | `_apply_r2_hint` | 10248-10249 |
| `R3h` | X the intersection cells | 10250-10256 |
| `wrong_mark_batch` | clear the cells to EMPTY | 10257-10264 |
| `R4_chain`/`R5_chain` | X the hypothesis cell | 10265-10271 |
| else (`R1`, `""`) | a wrong mark is cleared to EMPTY; otherwise a CAT is placed and `_record_correct_cat(...HINT_R1_APPLY)` runs | 10272-10285 |

  Afterwards: `_count_board_step("hint_apply")`, cleanup, cooldown, and a banner ad if eligible (`:10286-10305`). **Verified**

---

## 3. Solution vs. deduction

| Path | Uses `_puzzle.solution`? | Where | Label |
|---|---|---|---|
| R1/R2/R3/R4/R3b/R4b/R3h/chain/mark | **No**. They take only `board, size, regions` | `HE` signatures `:13, :124, :255, :473, :556, :819` | Verified |
| Wrong-mark correction (legacy) | **Yes**: `sol[r][c] and state == MARK` | `BGP:10020-10032` | Verified |
| Correction step (pipeline) | **Yes** | `correction_step.gd:14-22` | Verified |
| Tutorial hint | Yes, for wrong marks only | `tutorial_g2_copy.gd:68-79` | Verified |
| Locate | **Yes**: candidates are solution cells | `scripts/module/game/core/locate/locate_context.gd:31-33`; `BGP:4541-4545` | Verified |
| Mouse | **Yes** | `scripts/module/game/mouse_tool_selector.gd` `select_targets` | Verified |

Why pure deduction is safe:
- A wrong cat can never exist on the board. A double-tap on a non-solution cell becomes an X plus a mistake (`BGP:6385-6391` → `do_wrong_guess_mark` `:6519-6552`). **Verified**
- So every cat on the board is a solution cat. The only false premises can be the player's wrong X's, and every configuration runs the solution-based correction before any cat-placing technique (legacy `:10018-10036`; factory orders `:22-30`). **Inferred**, from the verified ordering.
- The R1 apply sets a CAT without a solution check (`BGP:10281`). **Verified**

---

## 4. Cost model

| Mode | Mechanism | Label |
|---|---|---|
| **Stock** | Starting value 5 (`GS:222`; load default `GS:6001`; reset `GS:6360`); cap 999,999 (`GS:218`, clamp `GS:2662`). Decremented in `BGP:910 _consume_tool`: `count-1` → `_save_tool_count` → `GameState.set_tool_count` (`BGP:934-939`, `BGP:905-907`) → `GS:2637`, which writes the field, sets `_has_used_tool`, calls `_save_data()` and emits `tool_count_changed` (`GS:2638-2650`). It also sends `Tracker.track_prop_use("hint", scr, 1, left)` (`BGP:948-950`) and runs `GameState.inc_tool_use_count` (`BGP:956`, `GS:2933`). | Verified |
| **When it is charged** | At **show**, `BGP:10132`, after a hint was found. A no-hint press is not charged (`:10108-10112`). Dismiss gives no refund (`BGP:3155-3162`). | Verified |
| **Free** | `_is_free_kind(HINT)` (`BGP:970-980`): `_is_free_tool_zone()` = `not reward_unlock_level.is_reward_required_at(current_level)` (`BGP:994-995`, `scripts/module/abtest/config/reward_unlock_level_config.gd:28-29`, default 0, so never free unless remote config raises it), or the debug `debug_force_free_tool`. The free path skips the decrement and track_prop_use (`BGP:916-928`), and the button shows the FREE state (`bottom_tools.gd:319-320`). | Verified |
| **Rewarded ad** | At 0 stock: `BGP:1538 _request_reward_for_tool`. It is ignored within 800 ms of depletion (`:1539`) and checks validity/readiness (`:1519-1533`). If the ad is not ready it shows a toast (`:1553-1558`, `_tool_ad_toast_key` `:1062`). Otherwise it shows the ad at position `props_normal_hint` (`BGP:3294-3301`) or `props_daily_hint` (`daily_game_page.gd:1290-1297`). On reward it runs `_grant_tool_reward` (`:1597-1610`) → `AwardManager.dispatch([hint×1], DIRECT, "hint_reward_ad")` → `scripts/module/award/award_manager.gd:213-215` `set_tool_count(+1)` and `track_prop_get`. The hint is **not** auto-shown; the player must press again. | Verified |
| **VIP daily gift** | +1 (Base) or +2 (Pro) hint *and* locate per day (`scripts/module/purchase/purchase_define.gd:184-192`; `scripts/module/purchase/purchase_manager.gd:564-590`; `scripts/module/purchase/view/vip_daily_gift_flow.gd:57-60`). | Verified |
| **Other grants** | Daily-streak chest 2 (`scripts/module/daily_streak/model/streak_data.gd:9`); rank podium (`scripts/module/rank_activity/model/rank_activity_config.gd:255-259`); landmark chest (`scripts/module/result/model/landmark_reward_rules.gd:54-59`); ad-reward restore (`scripts/common/unikit_manager.gd:1199-1200`); A/B-switch popup (`scripts/module/ab_switch_popup/view/ab_switch_popup.gd:167`); cheat `cheat_commands.gd:679`. | Verified |
| **Direct IAP of hint packs** | None found: `Prop.HINT` appears in purchase code only for the VIP gift (grep of `scripts/module/purchase`). | Inferred (negative search) |
| **Persistence** | `user://save_store/save_a.cfg` / `save_b.cfg` (`GS:9-11`), key `progress/tool_hint` (`GS:5767` write, `GS:6001` read). Cloud: `export_cloud_data` writes `tool_hint` (`GS:5621`, `:5639`); `merge_cloud_data` (`GS:5652`) **overwrites** the local count whenever the values differ (`GS:5678-5686`). | Verified |

---

## 5. Side effects of hint use

| Effect | Detail | Where | Label |
|---|---|---|---|
| Level dirty → no clean-win promotion | `GameState.mark_current_level_dirty()` runs on every shown hint, free or paid (`BGP:10134`). In `_apply_level_won`, `clean_win = not _current_level_dirty or _tool_no_demote_counts_as_clean_win()` gates `_consecutive_clean_wins` and `_current_strategy += 1` (`GS:5177-5191`). The flag also sets `_last_level_clean_win` (`GS:5239`), which feeds the start-toast choice (`GP:3623`). | `GS:3956`, `GS:5107` | Verified |
| DDA tool flag | `mark_dda_tool_or_revive_used()` + `inc_today_tool_consumed()` when `consumed` (`BGP:10135-10137`). `consumed` is true on both paid and free paths (`BGP:928`, `:957`). The flag is exported to the settlement context (`GS:5491`). `_tool_no_demote_counts_as_clean_win` (`GS:5305-5316`) treats a tool-only win as clean under `normal_level` = TOOL_NO_DEMOTE (always) or the ASSIST variants (when the user has the assist tag). Several `nl_*_strategy.gd` files branch on `ctx.tool_or_revive_used` (e.g. `scripts/module/gameplay/selector/strategy/nl_11910_strategy.gd:368`, `nl_12203_strategy.gd:82`). The daily cap uses today's tool count (`nl_11916_strategy.gd:287`). | | Verified |
| ELO | `EloRatingMath.s_from_fish(fish, used_tool)` **adds +0.1** to the performance score when a tool or revive was used (`scripts/module/gameplay/core/elo_rating_math.gd:22-34`). It is called with `is_dda_tool_or_revive_used()` at `GP:6291-6292` and `nl_12210_strategy.gd:636`; ELO v2 resume facts at `GP:6348`, `:6399`. `_record_elo_v2_action("tool")` is a no-op stub (`BGP:959-960`). Why using a tool *raises* S is **Unknown** (design intent). | | Verified (mechanics) |
| Lives | No life change anywhere in the hint path (`BGP:10083-10305`). Hints cannot cause a wrong guess, because `_on_wrong_guess` is reached only from user double-tap or draft apply (`BGP:6391`, `:3022`). | | Verified |
| Score / combo | A hint-placed CAT goes through `_on_board_cell_state_changed_for_se`, which skips only PREFILL/RESTORE (`BGP:8644-8648`). It therefore earns score-encourage gain and `_se_count` (`BGP:8649-8690`), and the step accounting counts HINT as a pending step source (`BGP:8634-8640`). `_count_board_step("hint_apply")` breaks the cat streak (`BGP:6800-6812` → `_break_cat_streak_from_non_gesture` `:7075-7077`) and increments `step_used`/`step_total`. | | Verified |
| Praise ("like hand") | An R1 apply triggers `_record_correct_cat(...LikeHandTrigger.HINT_R1_APPLY)` (`BGP:10283`). Hint-made X cells are recorded (`BGP:3718-3719`), and those cells are excluded from the "missed cross" praise (`BGP:3842-3844`). | | Verified |
| Perfect win | `is_perfect_win` depends on lives and mistakes only, not on hints (`BGP:3279-3282`). | | Verified |
| Analytics | `btn_click` hint / hint_apply / hint_stop / hint_detail (`BGP:10091`, `:10232`, `:3156`, `:9893`; consts `scripts/module/tracker/tracker.gd:176-185`). `prop_use` (`tracker.gd:839-846`, `EVT_PROP_USE :22`). `prop_get` on grants (`award_manager.gd:215`). Stats `hint_used`, `hint_apply_used`, `hint_stop_used`, `hint_detail_used`, `hint_cross_count` (`BGP:6509-6511`). Solution-step log `HINT_SHOW` / `HINT_APPLY_MARK|ERASE|SIGN` / `HINT_STOP` (`BGP:7360-7383`, `:3158`; consts `tracker.gd:408-412`). All are reported in `game_end` (`GP:6177 _build_game_end_params`, `:6199-6230`). `tools_used = hint_used + locate_used` is put in level config at win (`GP:4407`). | | Verified |
| Ads | After apply or dismiss, `_show_banner_if_eligible` runs (`BGP:10305`, `:3162`); the banner is destroyed before show (`:10191`). | | Verified |

---

## 6. When no valid hint exists

| Situation | Behaviour | Label |
|---|---|---|
| Board complete | Rejected at guard `BGP:10098` (no stats). `_validate_board` sets the win on completion (`BGP:4066-4090`); the win path calls `_cleanup_hint()` (`GP:4352`). | Verified |
| Wrong-guess animation pending | Rejected (`BGP:10098`). | Verified |
| Engine/pipeline returns `found:false` | Returns silently: no charge, no highlight, no toast. But `hint_used` stats were already incremented (`BGP:10104-10112`). Exception: **bank_sp** levels fall back to `_on_locate_btn_pressed()` (`:10110-10111`), which may charge a Locate. | Verified |
| Player's wrong X marks (contradiction caused by the player) | Handled by correction (legacy `:10018-10034`; pipeline `correction_step.gd`). It is shown as `HINT_WRONG_MARK(_BATCH)`, and apply clears the cell(s). | Verified |
| Misplaced cats | Impossible (see §3). | Inferred |
| Chain search finds no contradiction | `find_chain_hint` returns `found:false` (`HE:844`). This happens only for puzzles that need deeper reasoning than singles propagation; `compute_puzzle_difficulty` classifies them as `"X"`/unclassifiable (`HE:1201-1202`, `:1269`). | Verified |
| Pipeline random callback invalid / bad index | `push_error` and `found:false` (`hint_pipeline.gd:39-45`). | Verified |
| Malformed solution in correction | `found:false` if `solution.size() != size` (`correction_step.gd:17-18`). | Verified |
| Reverse-strategy replay misuse | `_apply_r3_marks` refuses `*b` strategies with `push_error` (`HE:1354-1358`). This is a replay-only path. | Verified |

---

## 7. Overlapping boosters

| Booster | Trigger | What it does | Solution? | Cost / guards | Label |
|---|---|---|---|---|---|
| **Locate** | `BGP:4506 _on_locate_btn_pressed` | Places one **solution cat** directly (`_commit_locate_target` `BGP:4541-4568`, `ChangeSource.LOCATE`). The target comes from `LocateStrategyFactory` (`scripts/module/game/core/locate/locate_strategy_factory.gd:5-12`, A/B `scripts/module/abtest/config/locate_func_config.gd`): CONTROL = the region with the fewest open cells (`locate_strategy.gd:5-14`); SELECT_COLOR = the player picks a colour (`BGP:4592`); RECENT = the last operated colour (`locate_recent_strategy.gd`); HARDEST = the highest `compute_cell_ranks` tier (`locate_hardest_strategy.gd`, `BGP:4798-4825`). No explanation. | Yes | Same stock/ad/free model; also dirty + DDA (`BGP:4547-4551`). | Verified |
| **Mouse** | `BGP:4503` → `BGP:1326 _try_start_mouse_tool` | Requires the `prop_mouse` A/B to be enabled (`scripts/module/abtest/config/prop_mouse_config.gd:26-42`) and level ≥ 21 (`BGP:1315-1323`). `MouseToolSelector.select_targets` X-es up to 3 random **non-solution** blank cells (unsolved regions first), or, if none remain, places one solution cat (`scripts/module/game/mouse_tool_selector.gd`). Animated (`BGP:1393-1453`). | Yes | Stock (start 2, `GS:224`); one-off free chance `_mouse_free_chance` (`BGP:971-972`); dirty + DDA (`BGP:1364-1366`). | Verified |
| **Prop highlight** (idle nudge) | `prop_highlight` A/B (`scripts/module/abtest/config/prop_highlight_config.gd:45-93`, default RANDOM_ONCE_PER_ROUND) | After 20 s idle (`BGP:496`, `:2311-2313`) it animates the Hint or Locate button (`_select_idle_tool_kind` `BGP:2322-2330`), once per round (`BGP:3231`). DEAD_BOARD arm: fires after 5 s of a visibly dead board (`DeadBoardDetector`), or after 20 s when the next hint is R4/R4b/R4_chain/R5_chain or a correction (`BGP:2377-2418`, `:518`). OPENING_QUIET suppresses the nudge early in a level (`BGP:2421-2426`). It never reveals content. | No (except via `_compute_next_hint` for the hard-hint check) | Free | Verified |
| **Draft** | `BGP:2463` | A sandbox mode. Hints are blocked while it is active (`BGP:10096`). | – | Stock | Verified |

Other A/B configs: `hint_cat` (`scripts/module/abtest/config/hint_cat_config.gd`, icon variants) is registered (`abtest_manager.gd:111`, `:451`) but is read nowhere else. `hint_ue` (`scripts/module/abtest/config/hint_ue_config.gd`, NEW_FLOW / CLOSE_BTN) is **not instantiated** in `ABTestManager` (grep). `prop_position` (`scripts/module/abtest/config/prop_position_config.gd`) only swaps the Hint/Locate button order. **Verified** (grep-based)

---

## 8. Sequence diagram

```mermaid
sequenceDiagram
    actor P as Player
    participant TB as ToolButton HintBtn (bottom_tools.tscn:53)
    participant BT as BottomTools (bottom_tools.gd:380)
    participant BGP as BaseGamePage
    participant GS as GameState
    participant AD as UniKit/AwardManager
    participant HP as HintPipeline / HintEngine
    participant BV as BoardView
    participant HO as HintOverlay

    P->>TB: tap
    TB->>BT: pressed → _on_hint_btn_pressed
    BT->>BGP: hint_pressed → _on_hint_btn_pressed (BGP:10083)
    BGP->>BGP: guards: locate phase, overlay, anim/lock/cooldown/mouse, draft, complete (10084-10098)
    alt stock 0 and not free
        BGP->>AD: _request_reward_for_tool (1538) → show_reward
        AD-->>BGP: ad_rewarded → _grant_tool_reward (1597)
        AD->>GS: set_tool_count(hint,+1) (award_manager.gd:214)
    else has stock or free
        BGP->>BGP: inc_stat hint_used (10104)
        BGP->>HP: _compute_next_hint (9993)
        HP-->>BGP: hint dict / found:false
        alt not found
            BGP-->>P: nothing (bank_sp → locate) (10108-10112)
        else found
            BGP->>BV: set_hint_cells (10113-10131)
            BGP->>GS: _consume_tool → set_tool_count(n-1) + save (910-957, GS:2637)
            BGP->>GS: mark_current_level_dirty, mark_dda_tool_or_revive_used (10134-10137)
            BGP->>HO: show_hint (10192) + _build_hint_highlights (4926)
            P->>HO: Apply
            HO->>BGP: hint_applied → _on_hint_applied (10231)
            BGP->>BV: set_cell_state(MARK/CAT/EMPTY, ChangeSource.HINT)
            BGP->>BGP: _validate_board, _count_board_step, cooldown 0.5/0.8s (10286-10301)
        end
    end
```

---

## 9. Step → path:function:line

| # | Step | path : function : line |
|---|---|---|
| 1 | Button node | `scripts/module/game/ui/compont/bottom_tools.tscn` : `HintCtrl/HintBtn` : 48, 53, 95 |
| 2 | Re-emit | `scripts/module/game/view/bottom_tools.gd` : `_on_hint_btn_pressed` : 380-381 |
| 3 | Page wiring | `scripts/module/game/ui/game_page.tscn` : connections : 1950, 1954-1955 (daily `daily_game_page.tscn` : 1732, 1736-1737) |
| 4 | Handler + guards | `BGP` : `_on_hint_btn_pressed` : 10083-10103 |
| 5 | Free check | `BGP` : `_is_free_kind` / `_is_free_tool_zone` : 970-980 / 994-995 |
| 6 | Ad fallback | `BGP` : `_request_reward_for_tool` / `_grant_tool_reward` : 1538-1594 / 1597-1610 |
| 7 | Compute | `BGP` : `_compute_next_hint` : 9993-10044 |
| 8 | Pipeline build | `scripts/module/game/core/hint/hint_pipeline_factory.gd` : `create_for_value` : 13-31 |
| 9 | Pipeline run | `scripts/module/game/core/hint/hint_pipeline.gd` : `find_hint` : 19-46 |
| 10 | Correction | `scripts/module/game/core/hint/steps/correction_step.gd` : `find_hint` : 11-30 |
| 11 | Mark / R1 / R2 | `HE` : `find_mark_hint` / `find_r1_hint` / `find_r2_hint` : 124 / 13 / 556 |
| 12 | R3/R4/R3b/R4b, R3h, chain | `HE` : `find_r3_r4_hint` / `find_r3h_hint` / `find_chain_hint` : 255 / 473 / 819 |
| 13 | Highlight | `BGP` : `_on_hint_btn_pressed` / `_build_hint_highlights` : 10113-10131 / 4926 |
| 14 | Charge | `BGP` : `_consume_tool` : 910-957 (call 10132) |
| 15 | Persist | `GS` : `set_tool_count` / `_save_data` : 2637-2650 / 5708 |
| 16 | Dirty / DDA | `GS` : `mark_current_level_dirty` / `mark_dda_tool_or_revive_used` : 3956 / 3963 |
| 17 | Text | `BGP` : `_enrich_hint_description` : 9808-9849 |
| 18 | Analytics show | `BGP` : `_record_hint_show_solution_step` : 7360-7366 |
| 19 | Banner | `HO` : `show_hint` : 35-123 |
| 20 | Apply | `HO:127` → `BGP` : `_on_hint_applied` : 10231-10305 |
| 21 | Apply helpers | `BGP` : `_apply_r2_hint` 10197 / `_apply_r3_r4_hint` 5153 / `_apply_r3_r4b_hint` 5183 |
| 22 | Dismiss | `HO:131` → `BGP` : `_on_hint_dismissed` / `_cleanup_hint` : 3155 / 3164 |
| 23 | Chain detail | `HO:135` → `BGP` : `_on_chain_detail_requested` / `_show_chain_detail` : 9889 / 9908 |
| 24 | Promotion gate | `GS` : `_apply_level_won` : 5177-5191 |
| 25 | Cloud | `GS` : `export_cloud_data` / `merge_cloud_data` : 5639 / 5678-5686 |

---

## Unknowns

1. **Remote values.** Live values of `hint_func`, `reward_unlock_level`, `prop_highlight` and `locate_func` come from remote config. Which pipeline real users get, and whether hints are free at low levels, is **Unknown**. Code defaults: `hint_func` = 0 (legacy), `reward_unlock_level` = 0 (always paid).
2. **Hint IAP.** No hint pack purchase was found. A server-side shop (or a product granting tools via a code path that does not use `Tracker.Prop.HINT`) cannot be excluded. **Unknown**
3. **ELO bonus.** It is unclear why `s_from_fish` *adds* +0.1 when a tool was used. The code is verified; the design intent is **Unknown**.
4. **Input blocking.** I did not verify whether the overlay's full-screen `Overlay` ColorRect blocks board input while a hint is shown. Dismiss is hidden except after the chain detail, so Apply may be effectively mandatory. **Inferred**, not confirmed in `hint_overlay.tscn` mouse_filter.
5. **Unused / untraced code.** `find_region_mark_hint` has no caller. The caller of `compute_is_hidden_single_l1` was not traced. `HintCatConfig` is registered but unused, and `HintUeConfig` is defined but never instantiated; they may be leftovers or used by data. **Unknown**
6. **Bank provenance.** That the level bank's baked `r1..r5` / `r` fields were generated by `compute_puzzle_difficulty` (rather than an offline tool with different rules) is **Inferred** only.
7. **Unproven deduction.** The R3h, set-locking and chain techniques assume the player's X marks are correct. Correction always runs before the R1/chain steps, but I did not prove every pipeline order is sound: for example, in RANDOM_ORDER a chain hint could be built on a stale wrong X if correction found nothing. That cannot happen by construction, because correction finds *every* X on a solution cell. Correctness is **Inferred**.
8. **Daily differences.** Beyond the ad position, daily-mode differences such as `_game_type` stats buckets were not traced in full. **Unknown**
