# Meowdoku level system (Phase 4)

**Scope.** This covers level data, puzzle identity, difficulty, solution format, progression, selection, and progress storage in the recovered Godot 4.6 project at `D:\research2\recovered\`. It also covers the 61 decoded bank copies in `D:\research2\decoded_levels\`.

**Evidence rules.**
- Code citations use `path:line`, relative to `D:\research2\recovered\scripts\module\` unless the path starts with `assets/` or `.godot/`. Line numbers come from the recovered files, which have their comments stripped.
- **Verified** means I read the code at the cited lines, or I computed the result from the decoded data with the scratch scripts listed in §10.
- **Assumption** means an inference that the code or data does not prove.

---

## 0. Executive summary

1. **Data path.** Each `bankData*.json` request is remapped to `bankData*.bin` (`bank/model/bank_binary_format.gd:12-15`, `runtime_filename`). The `.bin` bytes are XOR'd with `meowdoku-2026-bank-secret` (`bank/model/level_bank_io.gd:11,65-70`). `decode` then checks the `MDBK` header (v1), the SHA-256 and the zstd payload (`bank_binary_format.gd:44-63`). `.pace.json` and `levels-7x7.json` are plain XOR'd JSON (`level_bank_io.gd:50-62`). **Verified.**
2. **Loader.** All bank loading goes through one class, `BankData` (`bank/model/bank_data.gd`). 23 filename literals or patterns there account for 58 of the 61 files. **Three files are never referenced:** `bankDataGCSample6x6.json`, `bankDataGCSample7x7.json` and `levels-7x7.json`. **Verified** by grep (§9).
3. **Puzzle encoding.** A puzzle is `regionMap` (N×N region ids, stored flat) plus `solution` (`solution[row] = column`; see `daily/view/daily_game_page.gd:1822-1829`).
   - I checked all 57,983 bank puzzles against the rules: one cat per row, column and region, and no touching.
   - **57,920 pass (99.89%).** The 63 failures are all in `bankDataGC11x11` (55) and `bankDataGC8x8` (8), where the stored `solution` has N−1 entries. Those region maps still have exactly one solution (brute-force check), but the runtime validator rejects the entries (`gameplay/selector/delivery/final_level_validator.gd:77-78`).
   - A 1,904-puzzle sample (up to 60 per bank) was **100% uniquely solvable.**
4. **Puzzle identity.** A puzzle ID is `"<N>_<sha256(min of 8 symmetric serialisations)[:16]>[_<suffix>]"` (`gameplay/model/level_data.gd:159-194`). The bank fields `_pid_h` and `_pid_s` are a precomputed copy of that ID. My Python re-implementation reproduced `_pid_h` on **1,904 of 1,904** sampled entries and `_pid_s[t]` on **15,232 of 15,232** transform checks.
5. **Difficulty.**
   - `r` is the highest solving technique (R1–R5) needed. `r1`–`r5` are step counts per technique, and `steps = Σ r_k`. All three relations hold on 100% of the main banks; only the SP, LKModified and GC10x10 banks have a handful of exceptions (§3.1).
   - `rating` is precomputed offline. It is ≈ `1000·(2^(r−1)−1)` plus a within-rank offset (bands 1000 / 3000–4747 / 7000–10803 / 15002–25816).
   - The client also uses `eloRating`, `stepHist`/`stepOrderZ` (style similarity) and `tier` N/H.
   - `ratingV2` ships but no code reads it.
6. **Main-level selection.**
   - Board size comes from a fixed cycle (`gameplay/selector/context/size_modifier.gd:4-12`).
   - Rank comes from a per-player DDA "strategy" (1–7), promoted on clean wins and demoted on fails (`game_state/game_state.gd:5160-5227`).
   - The bank entry comes from a **persistent sequential cursor** per (size, rank, tier). It advances by one per delivery, and once a pool is exhausted it rolls over to the next of 8 symmetry transforms (`gameplay/selector/cursor/main_bank_cursor.gd:34-84`).
   - Randomness enters only through: the rank draw `randi_range(2, cap)`, some A/B providers, and optional server recommendations.
7. **A/B system.** About 75 selection strategies are keyed by the remote-config value `normal_level` (default 0 = control, `abtest/config/normal_level_config.gd:936-938`; resolver `gameplay/selector/strategy/level_selection_strategy_resolver.gd:10-117`). The value actually served to players is server-side and unknown.
8. **Server recommendations.** The rec API delivers complete puzzles, not bank indices (`gameplay/selector/provider/server_provider.gd:37-84`). Below level 21, or when its queue is empty, the strategy falls back to the local NL12100 strategy (`gameplay/selector/strategy/nl_11923_strategy.gd:63,333-371,443-452`).
9. **Pace sidecars.** In this build the `.pace.json` files (`r_seq`, `hint_click_seq`, `g1`–`g4`) are only read for non-release logging (`game/view/game_page.gd:1972-1974`, `ui/panel/launcher.gd:906-907`) and by `BankSorter`, which nothing live calls. **Verified.**
10. **Progress storage.** Progress is saved to `user://save_store/save_a.cfg` / `save_b.cfg`, an encrypted ConfigFile with A/B slots, a flag file and a hard-coded password (`game_state/game_state.gd:9-17,1118`; `game_state/save_store.gd`). Cloud sync uploads only `current_level`, `current_strategy`, tool counts and companion data (`game_state/game_state.gd:5601-5644`), not the bank cursors.

---

## 1. File structure and data schema

### 1.1 Container formats (Verified)

| Layer | Detail | Code |
|---|---|---|
| Filename remap | A request for `bankDataX.json` (but not `.pace.json`) is redirected to `bankDataX.bin` at runtime. In the editor, plain JSON is read from `res://assets/editor/levels`. | `bank/model/bank_binary_format.gd:12-15`; `bank/model/level_bank_io.gd:12-13,19-37` |
| XOR | The key `meowdoku-2026-bank-secret` is XOR'd byte by byte (`unicode_at(i % len)`) over the whole file, header included. | `bank/model/level_bank_io.gd:11,65-70` |
| `.bin` header (44 B) | `"MDBK"` (4 B), u32 LE version = 1, u32 LE uncompressed size, 32 B SHA-256 of the compressed payload. Size is capped at 128 MiB. | `bank/model/bank_binary_format.gd:5-9,33-41,44-58` |
| Payload | zstd(`var_to_bytes(Dictionary)`); the root must be a Dictionary or Array. | `bank/model/bank_binary_format.gd:28,55-63` |
| Compaction | `regionMap` is stored as a PackedByteArray of N² values. `solution` is a PackedByteArray. `stepHist` is a PackedInt32Array. `stepOrderZ` is a PackedFloat64Array. | `bank/model/bank_level_codec.gd:4,40-96` (`_compact_entries`) |
| Expansion | `materialize_entry` turns `regionMap` back into N rows of floats and turns the `VECTOR_FIELDS` (`solution`, `stepHist`, `stepOrderZ`) back into Arrays. Every consumer calls it before use. | `bank/model/bank_level_codec.gd:21-28,106-132` |
| Text JSON | `.pace.json` and `levels-7x7.json` are XOR'd UTF-8 JSON. If the name maps to a `.bin`, `compact_bank` is also applied. | `bank/model/level_bank_io.gd:50-62` |

The decoded copies store `regionMap` flat (row-major, N² values), as in the `.bin`. Every reader uses `isqrt(len)`.

### 1.2 Top-level layouts per family (Verified, data)

| Family | Root shape | How the code indexes it |
|---|---|---|
| Regular `bankData{4,5,6,7,8,9,10,12}x…` | `{"1".."5": [entries]}`, keyed by rank `r` (12x12 has an empty `"1"`) | `bank_data.gd:39-53` caches each under the key `"<sz>_<rank>"` |
| `bankDataLKStyle{7..12}x…` | `{"2".."5"}` (11x11 also has `"1"`), keyed by rank | `bank_data.gd:137-154` |
| `bankDataGC{6,8,9,10,11,12}x…` | `{"levels": [...]}`, filtered by `r` at access time. GC12x12 also has a stray key `"4"` with 1 entry, which the loader ignores because it only reads `"levels"` (`bank_data.gd:217`). | `bank_data.gd:210-258` |
| `OneFish`, `HardR4`, `DC*`, `SP`, `DigitsSP`, `SuperHard*`, `SP_TT`, `SingleRegion`, `ClimaxFilters` (+`description`, `count`), `Dense0_55`, `HiddenSingleL1v2`, `ColorChallenge`, `LKModified` | `{"levels": [...]}` | `bank_data.gd:296-705` |
| `bankDataLK.json` | bare `[entries]` | `bank_data.gd:121-128` (`data is Array`) |
| `*.pace.json` | Same keys as the main file (`"1".."5"` or `"levels"`), with one entry per main entry at the same index | `bank_data.gd:732-918` |
| `levels-7x7.json` | bare list of generator configs (no `regionMap`) | **unreferenced** |

### 1.3 Puzzle-entry fields (meaning tied to the code that reads it)

| Field | Type | Present in | Meaning and consumer | Status |
|---|---|---|---|---|
| `regionMap` | N×N ints in 0..N−1 (flat in storage) | all except levels-7x7 | Colour region per cell. Expanded by `bank_level_codec.gd:106-121`. Validated as N rows of N ids in `[0, N)` by `final_level_validator.gd:18-39`. Every bank has exactly N distinct regions (computed: regions min = median = max = N per file, except SP/LK specials). | Verified |
| `solution` | N ints | all | `solution[r]` = column of the cat in row `r`. Built into a 2-D grid at `daily/view/daily_game_page.gd:1822-1829`; transformed by `gameplay/model/level_data.gd:98-137`; validated at `final_level_validator.gd:73-89` (length must equal N). | Verified |
| `seed` | float int | most | Offline generator seed. Copied into the level config (`game/view/game_page.gd:2170`, `daily/view/daily_game_page.gd:1836`) and coerced to int by the validator (`final_level_validator.gd:45-52`). No selection logic uses it. | Verified (read); purpose is an Assumption |
| `r` | int 1..5 | all | Rank = highest technique needed. Pools are keyed or filtered by it (`bank_data.gd:241-258`, `gameplay/model/level_data.gd:294`). Equals `max{k : r_k > 0}` on 100% of the main banks (§3.1). | Verified |
| `r1`..`r5` | ints | all | Number of solver steps per technique. Copied into the level's `_strategy_steps` (`gameplay/selector/level_selector.gd:252-261`; `daily/view/daily_game_page.gd:1816-1820`). `r1 == N` in every regular bank (the final N placements). | Verified |
| `steps` | int | most | Equals `Σ r1..r5` in 100% of the banks that have it, except one SP and one LKModified entry. Used in logs and the HUD. | Verified |
| `rating` | float | most (not ClimaxFilters) | Offline difficulty score. Range per rank: r2 = 1000; r3 3000–4747; r4 7000–10803; r5 15002–25816. Read by the rating caps (`gameplay/core/difficulty_v6_rules.gd:64-67`, `gameplay/core/difficulty_v7_rules.gd:129-140`), `gameplay/core/rating_band_table.gd`, `gameplay/selector/provider/rating_sorted_pick_provider.gd` and `gameplay/selector/strategy/hard_rating_selector.gd`. No runtime code computes it. | Verified |
| `ratingV2` | float | regular, LKStyle, SP, SP_TT, SingleRegion, ClimaxFilters, LKModified | **0 references in code.** | Verified (unused) |
| `eloRating` | float | same families | Puzzle Elo, sorted ascending by `gameplay/selector/provider/elo_sorted_pick_provider.gd:45-61` and used by the ELO strategies 11919/11920/12207/12208/12210 | Verified |
| `stepHist` | 5 ints | 8x8/9x9/10x10 regular, GC 8/9/10, LKStyle 8/9/10, SingleRegion, SuperHardR4, SP_TT, LK/LKModified | Style "composition" vector (5 dims). Matches `[r1..r5]` exactly in SingleRegion and SuperHardR4 but only in 18–90% of the others. Used for cosine similarity at `gameplay/core/level_similarity.gd:32,49-61` and recorded per delivery (`gameplay/selector/level_selector.gd:274`). | Verified |
| `stepOrderZ` | 8 floats | as stepHist | Z-scored "order" vector (8 dims) for `order_similarity` (`gameplay/core/level_similarity.gd:33,66-71`). Puzzles count as the same style at a combined similarity ≥ 0.932 (`:31,75-86`). | Verified |
| `_pid_h`, `_pid_s` | 16-hex string, 8 ints | all except ClimaxFilters and levels-7x7 | Precomputed puzzle-ID table (§2) | Verified |
| `tier` | `"N"`/`"H"` | subsets | Normal vs Hard sub-pool within a rank. Read through `get_*_levels_by_tier` (`bank_data.gd:86-97,190-201,265-274`). Strategies 5 and 7 map to tier H (`gameplay/model/level_data.gd:19-39`). | Verified |
| `isChainedStrategy` | bool | regular, LK*, DC*, Dense, HiddenSingle | Filtered on only by the chain A/B strategies 11516/11517/11518 (`gameplay/selector/strategy/nl_11516_strategy.gd:227,398`) | Verified |
| `isHiddenSingleL1` | bool | many | **0 code reads.** The HiddenSingleL1v2 bank is selected by file instead. | Verified (unused) |
| `leadR1` | float | regular, LKStyle | Only a debug log reads it (`game/view/game_page.gd:2293`) | Verified |
| `delayed1_50` | bool | a few regular/GC/LKStyle | Marks puzzles to hold back in levels 1–50 (v7 rules). A hard-coded `_pid_h` list duplicates the flag (`gameplay/core/difficulty_v7_rules.gd:8,28-127`). | Verified |
| `transform` | int | GC, LKModified | Not read from the entry; the runtime transform lives in cursor state (`_bank_transform`). | Assumption: offline provenance |
| `size` | int | flat-pool banks | Board size used for filtering (`gameplay/selector/provider/regular_supply_provider.gd:353,361,369`; `bank_data.gd:692`) | Verified |
| `maxR`, `label`, `date`, `id` | – | LK, LKModified (`id`/`seq` also in SP/SP_TT/DigitsSP) | LK "LinkedIn-style" daily archive. `maxR` is the rank used for `lk_mod` pool membership when not strict (`gameplay/model/level_data.gd:294`) and the special-level rank (`gameplay/selector/provider/special_provider.gd:50`). | Verified |
| `spRegion`, `pattern`, `patternRegions`, `colorMap` | – | SP, DigitsSP, SP_TT, LK* | Special-shape levels: highlighted region and digit pattern (`game/view/game_page.gd:1639-1640,1997,2189`; `gameplay/selector/strategy/nl_12004_strategy.gd:20`) | Verified |
| `shapeCategory`, `banned_pattern` | int, bool | SP_TT | Category rotation and exclusion (`gameplay/selector/provider/sp_tt_provider.gd:115,133`) | Verified |
| `singleCount`, `rank`, `diffE`, `seq`, `filter` | – | ClimaxFilters | Single-region bucket (`gameplay/selector/provider/climax_filter_provider.gd:67-82`). `diffE` stands in for `rating` when it is missing (`gameplay/selector/provider/regular_supply_provider.gd:180-181`). `filter` (filter1–4 × 1500) has 0 reads. Computed: `singleCount` equals the actual number of 1-cell regions in 6000/6000. | Verified |
| `maxRegionFrac`, `_source_file` | – | SingleRegion | 0 reads | Verified (unused) |
| levels-7x7 fields: `size`, `seed`, `regionSeed`, `bias`, `needsPrefill`, `prefillCount`, `prefillPositions`, `score`, `maxTech`, `steps`, `tier` (hard/expert) | – | levels-7x7 | Look like inputs to the debug generator `PuzzleGenerator.generate_puzzle` (`gameplay/core/puzzle_generator.gd:658-663`: `seed`, `region_seed`, `bias`). That generator is used only by debug pages (`debug/view/generator_page.gd:303`, `debug/view/debug_page.gd:407`). No code loads the file. | Verified unreferenced; generator link is an Assumption |

### 1.4 `.pace.json` sidecars

- **Schema.** Each sidecar entry has `r_seq` (array of length N, 100% of entries), `hint_click_seq` (variable length, ≥ `steps` in 99.6%), `g1` (int 1–5) and `g2`/`g3`/`g4` (floats; g2 > 0, g3 < 0, g4 < 0).
- **Pairing with the main bank.** Entry *i* of the sidecar belongs to entry *i* of the main bank. The loader **requires equal counts per rank key** and otherwise marks the sidecar invalid (`bank_data.gd:847-895`). Counts matched in all 18 files (computed).
- **Which banks have sidecars.** Regular sizes, LKStyle, GC 6/8/9/10/11/12 and LKModified.
- **Consumers (Verified):**
  - `BankData.get_pace_entry` (`bank_data.gd:775-782`).
  - `gameplay/selector/cursor/pace_log_seq_lookup.gd:18-27`, called only inside `if not OS.has_feature("rel")` at `game/view/game_page.gd:1972-1974` (a log line).
  - `BankData.prewarm_pace`, called only when not a release build (`ui/panel/launcher.gd:906-907`).
  - `bank/model/bank_sorter.gd:23-58,64-88`: `get_sorted_indices_*` sorts by `g{ab_group}` descending and shuffles ties with `hash(key)`. Both functions have **no callers** outside `bank_sorter.gd`; only `BankSorter.clear_cache()` is called, from cheat commands (`cheat/cheat_commands.gd:3015,3086`).
  - The A/B constants `VALUE_PACE_G1..G4 = 11308–11311` (`abtest/config/normal_level_config.gd:118-123`) are not in the resolver map, so those values fall back to control (`gameplay/selector/strategy/level_selection_strategy_resolver.gd:100-117`).
  - **Conclusion:** pace data is dormant in release builds.
- **Meaning (Assumption).**
  - `r_seq[i]` is the technique level used to place cat *i*. Its max equals `r` in 77–100% of entries depending on the bank.
  - `hint_click_seq` is the technique per hint click.
  - `g1`–`g4` are four alternative "pace/pick" scores for the four pace A/B groups.

---

## 2. Puzzle identification

- **Canonical ID (Verified).** `LevelData.compute_puzzle_id(sz, regionMap)` works as follows (`gameplay/model/level_data.gd:159-194`):
  1. Relabel the regions in first-appearance order (`_normalize_region_map`, `:226-239`).
  2. Serialise the map as `"a,b,c,…"` (`:242-247`).
  3. Repeat for the 8 symmetries (`_apply_region_transform`, `:197-223`: t = mirror·4 + rot with mirror ∈ {0,1}, rot = clockwise quarter turns) and take the lexicographic minimum as `canonical_str`.
  4. `hash16 = sha256(canonical_str)[:16]`.
  5. The suffix is the transform that maps the canonical map back to the input; its name comes from `_SUFFIX_NAMES` = `["", r90, r180, r270, h, hr90, hr180, hr270]` (`:154-157`).
  6. The result is `"<sz>_<hash16>"` or `"<sz>_<hash16>_<suffix>"` (`:191-194`).
- **Precomputed table (Verified).** `PuzzleDeduplicator.resolve_puzzle_id` uses `_pid_h` + `_pid_s[t]` when present, where `t = _bank_transform` (0 for `lk_mod`). Without them it falls back to `compute_puzzle_id`; ClimaxFilters always does. In non-release builds it recomputes the ID and logs `PID_TABLE_STALE` on a mismatch (`gameplay/selector/delivery/puzzle_deduplicator.gd:29-71`).
- **Python check (Verified).** I re-implemented the algorithm in `verify.py`. It matched `_pid_h` on 1904/1904 sampled entries and `_pid_s[t]` on 15,232/15,232 (entry, t) pairs. The sample was up to 60 random entries from each of the 41 banks that carry pids.
- **Uniqueness across banks (Verified, data).**
  - 55,020 pid-carrying entries hold 53,531 distinct `_pid_h`.
  - Pairs of banks that share puzzles:

    | Banks | Shared puzzles |
    |---|---|
    | GC10x10 ↔ OneFish10x10 | 575 |
    | GC8x8 ↔ OneFish8x8 | 329 |
    | GC9x9 ↔ OneFish9x9 | 307 |
    | LK ↔ LKModified | all 169 |
    | GC11x11 ↔ SuperHard | 97 |
    | LKStyle11x11 ↔ SuperHard | 9 |
    | 7x7 ↔ LKStyle7x7 | 3 |

  - Duplicates inside one file: GC10x10 (1163 entries / 1088 unique), GC11x11 (1500 / 1477), GC12x12 (903 / 895), GC6x6, LKStyle8x8, SP.
- **Duplicate avoidance (Verified).**
  - Each delivery is appended to `recent_puzzles` (capped at 100; `game_state/game_state.gd:645,4906-4923`).
  - A candidate counts as a duplicate if its puzzle_id appears there for a different level (`gameplay/selector/delivery/puzzle_deduplicator.gd:10-16`).
  - The control strategy retries up to `min(cursor budget, recent+1)` times and then delivers the duplicate anyway (`gameplay/selector/strategy/nl_control_strategy.gd:120-127,143-144`).
- **Level number to bank entry (Verified).** There is no static table, except for special levels:
  - `SpecialProvider.SPECIAL_LEVELS` maps 18 level numbers to fixed entries (`gameplay/selector/provider/special_provider.gd:4-23`): levels 10, 20 … 100 (step 10), plus 55, 62, 75, 123 and 456, come from `bankDataSP.json`; 200, 250 and 314 come from `bankDataLK.json`.
  - All other levels resolve through (size cycle, DDA rank, tier) plus a persistent cursor (§5, §6).
  - Each delivered entry is tagged with `_bank_source`, `_bank_idx` (1-based), `_bank_rank`, `_bank_tier` and `_bank_transform` (`gameplay/model/level_data.gd:373-402`).
  - The server rec qid has the form `"<size>_<source>_<strategy>_<idx>_<transform>"` (`gameplay/selector/provider/server_provider.gd:87-97`).

---

## 3. Difficulty classification

### 3.1 Per-entry metrics (Verified, data: `invariants.py`)

- **`r` is the highest technique used.** `r == max{k : r_k > 0}` holds in 100% of entries for every bank except:

  | Bank | Matching entries |
  |---|---|
  | GC10x10 | 1142 / 1163 |
  | SP | 44 / 57 |
  | LKModified | 168 / 169 |

- **`steps == Σ r_k`** in 100% of entries, except SP (56 / 57) and LKModified (168 / 168 with `steps`).
- **Rating band by rank** (all banks pooled; computed):

  | r | n | rating min / median / max |
  |---|---|---|
  | 2 | 4061 | 1000 / 1000 / 1000 |
  | 3 | 14687 | 3000 / 3003 / 4747.6 |
  | 4 | 24987 | 7000 / 7104.4 / 10803.2 |
  | 5 | 5861 | 15002 / 16441 / 25816 |

  r1 entries have no `rating`.
  - **Assumption:** rating = 1000·(2^(r−1)−1) plus a fine-grained offset inside the rank. No client code writes `rating`; the `ClimaxFilters` description names an absent offline tool, `precompute_climax_pattern.gd`.

### 3.2 Strategy ↔ rank/tier mapping (Verified)

The DDA "strategy" runs from 1 to 7 and maps to (rank, tier) as follows (`gameplay/model/level_data.gd:11-39`; the same table is in `gameplay/selector/provider/server_provider.gd:7-15`):

| Strategy | Rank | Tier |
|---|---|---|
| 1–4 | same as strategy | N |
| 5 | 4 | H |
| 6 | 5 | N |
| 7 | 5 | H |

- **Caps by level:**
  - `max_strategy_at`: 2 below level 21; 3 from 21; 4 from 51; 5 from 101; 6 from 201.
  - `min_strategy_at`: 2 when the max is ≥ 5, otherwise 1 (`gameplay/selector/strategy/level_selection_strategy.gd:109-121`).
- **Control strategy cap and draw** (`gameplay/selector/context/strategy_modifier.gd:29-49`):
  - Levels 1–5 are forced to strategy 1 (`gameplay/model/level_data.gd:405-410`).
  - From level 51 the strategy is at least 2.
  - The cap is 2 below level 21, 3 for levels 21–50 and 4 from level 51.
  - If the capped value is ≥ 3, the actual strategy is drawn uniformly with `randi_range(2, cap)` (`gameplay/selector/level_selection_random.gd:15-24`).
- **Hard levels.** Levels ≥ 21 with `lv % 10 == 0` are hard and forced to rank 5, tier N (`gameplay/selector/strategy/level_selection_strategy.gd:91-92`; `gameplay/selector/context/hard_level_modifier.gd:7-14`). Most of these are overridden by special levels (10, 20 … 100).

### 3.3 Rule tables (Verified)

- **Difficulty v6** (`gameplay/core/difficulty_v6_rules.gd`):
  - Hard-level rating caps: 15133 for levels 101–200, 15838 for 201–400, 16454 for 401–600 (`:15-35`).
  - R4 node level: 51 in control, 41 (mild) or 31 (aggressive) (`:8,21-45`).
  - R4 rating cap 7032 and single-region-count requirements up to level 70; from the alternate level on, the required count alternates by `delivered % 2` (`:10-62`).
  - Filtering and nearest-pick helpers (`:91-121`).
  - Used by the v6 strategies 12103–12105 through `gameplay/selector/strategy/nl_v6_difficulty_strategy.gd`.
- **Difficulty v7** (`gameplay/core/difficulty_v7_rules.gd`):
  - Holds back `delayed1_50` puzzles in levels 1–50: 88 hard-coded `_pid_h` values (`:28-127`).
  - R4 rating caps from level 51, by size and level segment (`:10-26,129-140`). For example, 8x8: 7070 / 7120 / 7360 for levels 51–100 / 101–200 / 201–400.
  - Used by 12307 and 12308.
- **Rating bands** (`gameplay/core/rating_band_table.gd:4-60`): target rating windows for ranks 3/4/5, from level 21, over level segments ending at 50/100/200/400/600/800/1000. R5 has no band before level 101.
- **ELO** (`gameplay/core/elo_rating_math.gd:10-94`): K-factor by games played, score from fish consumed and tool use, expected score, a target band, and a random target rating within the band. The player rating is saved per rank (`elo_rating_r3`, `elo_rating_r4`, `elo_rating_r5`; `game_state/game_state.gd:5773-5791`).
- **Pass-time medians** (`assets/cfg/level_pass_time_median.json`, loaded by `gameplay/model/level_pass_time_median.gd:4`): per-size and per-rank median first-win times, used by the pass-time DDA variants 12101 and 12102. Examples: 10x10 R4 = 156 s, 11x11 R5 = 282 s.

### 3.4 Per-bank distributions (Verified, data: `profile.py` / `table.py`)

The full table is in §9. Highlights:

- **Regular 6–10.** About 200 puzzles per rank, rating median about 7070–7105, steps median 8 (6x6) to 14 (10x10).
- **Rating floors.**
  - `DC10x10R3`: 3004–3037.
  - `DC10x10R4`: 7096–8693 (median 7154.5).
  - `DC12x12R4`: 7118–8933.
  - `HardR4`: 7200–9391.
  - `SuperHardR4`: 7004–8445.
  - `SuperHard` is the hardest bank: 11x11, 268 of 275 entries are r5, median rating 17448, steps median 46.
- **Hardest bank overall.** `LKStyle10x10` reaches rating 25816 and 86 steps.

---

## 4. Solution representation and rule check

- **Format (Verified).** `solution` is a length-N array with `solution[row] = col`.
  - The runtime builds `row[sol_1d[r]] = true` (`daily/view/daily_game_page.gd:1822-1829`).
  - Transforms remap it (`gameplay/model/level_data.gd:98-137`).
  - Runtime validation is in `QueendokuCore.validate_solution_entry` (`gameplay/core/queendoku_core.gd`), called from `final_level_validator.gd:88` and `daily/view/daily_game_page.gd:1805`.
- **Python check (`verify.py`, all entries).** For every bank entry with a `regionMap` and `solution`, I checked:
  - the solution length is N;
  - the columns form a permutation (one cat per row and column);
  - the regions under the cats are all distinct and there are exactly N regions;
  - `|sol[r] − sol[r+1]| > 1` for each pair of adjacent rows (no touching, including diagonals; same-row and same-column touching is already excluded by the permutation).
- **Result.**

  | Scope | Pass rate |
  |---|---|
  | All 57,983 entries in 42 bank files | **57,920 / 57,983 = 99.89%** |
  | 40 of the 42 files | 100% |
  | `bankDataGC11x11` | 1445 / 1500 (55 failures, indices 1275–1342, all r5) |
  | `bankDataGC8x8` | 870 / 878 (8 failures, indices 870–877, all r1 / tier N) |

  - Every failure is a stored solution of length N−1.
  - For all 63, a brute-force solver finds that the region map has **exactly one** valid solution, and it does not match the stored array (`trunc.py`). These are corrupted solution fields.
  - The runtime rejects them as `invalid_solution_length` (`final_level_validator.gd:77-78`) and moves on, so they are never delivered. GC8x8 is not used by main levels in any case (§5).
- **Uniqueness (sampled).** I ran a backtracking counter (stops at 2) on a random sample of up to 60 entries per bank (1,904 total, all sizes 4–12). **All 1,904 have exactly one solution.**

---

## 5. Level progression and unlock conditions

### 5.1 Main levels (control strategy `normal_level_0`, Verified)

- **Linear progression.** Winning level L sets `current_level = max(current_level, L+1)` (`game_state/game_state.gd:5122-5125`). Main levels have no other unlock gate.
- **Size cycle.**
  - Levels 1–10: `[4,5,6,6,8,6,7,8,9,7]`.
  - Level 11 on: `[8,10,10,9,10,10,9,10,10,10][(L−11)%10]` (`gameplay/selector/context/size_modifier.gd:4-12`).
  - Sizes 11 and 12 are therefore never used for normal main levels. The 4x4 and 5x5 banks serve only levels 1 and 2.
- **Pools.** `LevelData.build_pools` (`gameplay/model/level_data.gd:262-298`):
  - `regular` comes from `bankData<sz>x<sz>` and `lkstyle` from `bankDataLKStyle<sz>`, for the same (rank, tier). If neither has the tier, the tier filter is dropped.
  - **For sz 10 with rank 3 or 4 on the main path, the regular bank is excluded** (`:277-278`).
  - `gc` comes from `bankDataGC` only when (sz 10, rank 1) or sz 11 (`:280-284`).
  - `lk_mod` comes from `bankDataLKModified` when `include_lk_mod` is set (the main path, level ≥ 51). It is filtered by `size` and by `r` (strict) or `maxR`, and skips the 1-based `LK_MOD_RESERVED` ids `[20,30,53,71,72,75,114,141,164]` (`:85,286-297`), which include the special-level LK indices 30, 75 and 141.
- **Delivery order inside the control strategy** (`gameplay/selector/strategy/nl_control_strategy.gd:50-130`):
  1. size;
  2. hard modifier;
  3. strategy draw (or rank override);
  4. daily-first-easy (strategy − 1 once per day; `gameplay/selector/context/daily_first_easy_modifier.gd:11-21`);
  5. tier fallback (`gameplay/selector/context/tier_fallback_modifier.gd`);
  6. special level, if listed;
  7. pools plus cursor, with filters for more than 2 single-cell regions and the A/B single-region limit, then validation and dedup;
  8. relaxation in 7 phases: drop filters, drop tier, try lower ranks, then higher ranks (`:236-272`).
- **Final fallbacks** (`gameplay/selector/level_selector.gd:300-339`): regular bank at the cycle size and current rank, then 10x10 rank 3, then a built-in entry (`gameplay/selector/delivery/level_selection_fallback.gd`).

### 5.2 DDA (Verified, `game_state/game_state.gd:5160-5227`)

DDA applies from level 6 (`_strategy_engagement_min_level`, `:5301-5302`).

- **Promotion.** Promote by one after `win_threshold` consecutive clean wins: 2 clean wins below level 51, 1 from level 51 (or 1 for levels 15–50 in A/B value 11918). Promotion is capped by `max_strategy_at`.
- **Demotion.**
  - After 1 consecutive fail below level 21, or 2 from level 21, as long as the strategy stays above `min_strategy_at`.
  - After 2 consecutive retried levels at the same strategy, from level 21.
- **Exclusions.** Super-hard levels and some A/B groups are excluded from DDA (`:5160-5162`).

### 5.3 Super-hard schedule (Verified)

- **Schedule.** `SuperHardSchedule.is_super_hard(L)` is true for `L ≥ 35 and L % 10 == 5`, i.e. levels 35, 45, 55 … (`gameplay/core/super_hard_schedule.gd:22-31`).
- **Bank position.** `bank_pos = posmod(ordinal(L) − ordinal(anchor), total)` and `transform = (seq / total) % 8` (`:54-61`). The anchor is the first super-hard level the player reached, saved as `super_hard_anchor` (`game_state/game_state.gd:4568-4572`).
- **Who uses it.** The base and control strategies return false (`gameplay/selector/strategy/level_selection_strategy.gd:106-107`). NL12100 and its descendants enable it (`gameplay/selector/strategy/nl_12100_strategy.gd:62-63,134-137`). It is also active whenever `is_super_hard_harder_active()` (11807, 12210 or any of the FUSION_BASE_V121 groups; `abtest/config/normal_level_config.gd:988-989`).
- **Board and bank.** The board is fixed at 11x11 (`gameplay/selector/context/super_hard_modifier.gd:23,36-64`) and uses `bankDataSuperHard.json`. Strategy 12204 uses only its r4 subset plus `bankDataSuperHardR4.json` (`gameplay/selector/strategy/nl_12204_strategy.gd:11-27`).

### 5.4 Other modes and unlock gates (Verified)

| Mode | Unlock | Bank and selection |
|---|---|---|
| **Daily Challenge** | `current_level ≥ 21` (`daily/model/daily_entry_state.gd:25,36`) | Control: 10x10 rank 3 from the regular bank (current level ≤ 100), 10x10 rank 4 (≤ 200), otherwise LKStyle 12x12 rank 4 tier N (`daily/view/daily_game_page.gd:1760-1772`). The entry is chosen deterministically from the local date: `day_offset = JDN(today) − JDN(2026-04-21)`, or −JDN(2026-10-26) for the DC-bank variant (`:1849-1856`); then `virtual = day_offset % (pool·8)`, `transform = virtual / pool`, `idx = virtual % pool` (`:1778-1782`). A/B `dc_level` values 1–5 change size and rank. Value 5 (`RATING_FLOOR`) uses `bankDataDC10x10R3` / `DC10x10R4` / `DC12x12R4`; values 1–4 use GC for 10x10 (and for 12x12 on odd days) (`abtest/config/dc_level_config.gd:30-107`). |
| **Golden fish ("OneFish") insert** | From level 51 (early-unlock variant 31), every 4 levels (`golden_fish/core/golden_fish_gate.gd:32-58`) | `bankDataOneFish<sz>`. The first insert uses 7x7, after which sizes cycle through `[8,9,10]` (or the upsized cycle). Rank is 3–4 (5 with diff-ext). Selection is sequential or shuffled, with a transform per cycle round (`golden_fish/selector/golden_fish_selector.gd:112-200`; `golden_fish/core/golden_fish_gate.gd:68-108,254-296`). |
| **Colour Challenge** | After 4 golden-fish wins (`color_challenge/core/color_challenge_gate.gd:51`) | `bankDataColorChallenge.json`. Index 0 is the fixed first level (8x8); the rest are filtered by size `[8,9,10]` and rank 3/4, with a cursor and transform per (size, rank) (`bank_data.gd:654-694`; `color_challenge/selector/color_challenge_selector.gd:118-175`). |
| **Special levels** | Fixed level numbers | `bankDataSP.json` / `bankDataLK.json` (`gameplay/selector/provider/special_provider.gd:4-52`). Strategy 12004 swaps in `bankDataDigitsSP` entries whose `pattern` equals the level number (`gameplay/selector/strategy/nl_12004_strategy.gd:19-20`). |

### 5.5 A/B variants that change the bank used (Verified)

- **Source of the value.** `normal_level` is read from remote config through `UniKitManager.get_ab_int` (`abtest/config/ab_config_base.gd:167-178`; `abtest/abtest_manager.gd:922-923`). A local debug override can replace it (`abtest/debug_ab_override_store.gd:4-5`).
- **Value to strategy file.** `level_selection_strategy_resolver.gd:10-98,134-207` maps about 75 values to `nl_<value>_strategy.gd`; unknown values fall back to control.
- **Strategies that use special banks** (grep of provider usage):

  | Bank / provider | Strategies (NL value) |
  |---|---|
  | `HardR4` | 12005 (`gameplay/selector/strategy/nl_12005_strategy.gd:32`) |
  | `DigitsSP` | 12004 |
  | `SuperHardR4` | 12204 |
  | `SP_TT` (via `SpTtProvider`) | 11921, 12001, 12100 and descendants, 12207/12208/12210, 122xx, 12300, v6 |
  | `SingleRegion` (via `SingleRegionSuppProvider`) | 11902–11909, 11916, 12002, 12300, 12307, 12308 |
  | `SingleRegion` (via `EloAuxProvider`) | 11919, 11920 |
  | `ClimaxFilters` | 11901–11903 (`ClimaxFilterProvider`), 11919/11920 (`EloAuxProvider`), 12303/12304 (`RegularSupplyProvider`) |
  | `Dense0_55` | 12301 and 12304 |
  | `HiddenSingleL1v2` | 12302 and 12304 (`gameplay/selector/provider/regular_supply_provider.gd:348-376`) |

- **Assumption.** Strategy *N* maps to bank *X* only according to the provider grep above. I did not trace every strategy's per-level gating.

---

## 6. Random vs sequential selection

- **Sequential by default (Verified).**
  - **Levels below 51:** `LegacyBankCursor` keeps the index `bank_progress["<sz>_<rank>[_H]"]`, takes `idx % total` over regular + lkstyle + gc, and adds 1 per delivery (`gameplay/selector/cursor/legacy_bank_cursor.gd:13-35`; `game_state/game_state.gd:4536-4546`).
  - **Level 51 and up:** `MainBankCursor` keeps `{idx, since_lk, transform}` in `main_bank_progress`, plus `lkmod_progress[sz_rank].idx`.
    - Every 4 non-LK deliveries (`since_lk ≥ 4`) the next pick comes from `lk_mod` (`gameplay/model/level_data.gd:343-346`).
    - When `idx` reaches the pool total, it resets to 0 and `transform = (transform+1) % 8` (`gameplay/selector/cursor/main_bank_cursor.gd:75-84`).
    - The first use is seeded from the legacy index (`:63-73`).
  - The cursor is per (size, rank, tier), so two players in the same A/B group see the same order of puzzles for a given (size, rank).
- **Randomness (Verified).**
  - Strategy draw: `randi_range(2, cap)` with Godot's global RNG (`gameplay/selector/level_selection_random.gd:15-24`). Weighted reasoning picks use 30/70 and 20/30/50 weights (`:6-7,61-73`).
  - Golden-fish rank draw: uniform (`golden_fish/selector/golden_fish_selector.gd:169-174`), plus an optional shuffle cursor.
  - The SP_TT and NL11701 shuffle seeds are persisted (`nl11701_shuffle_seed`, `game_state/game_state.gd:5735`).
  - BankSorter's seeded tie shuffle is dead code.
- **ELO / rating picks (Verified).**
  - `EloSortedPickProvider` sorts the pool by `eloRating` (ties broken by pid). It skips non-`lk_mod` entries with more than one single-cell region, and remembers selected pids in `elo_selected_pids` (`gameplay/selector/provider/elo_sorted_pick_provider.gd:27-70,120-121`).
  - `RatingSortedPickProvider` does the same keyed on `rating` (12201).
  - The player's target rating comes from `EloRatingMath.random_target_rating` within the band.
- **Daily (Verified).** Deterministic by date (§5.4), with no RNG.
- **Server rec (Verified).**
  - Active for `normal_level` ∈ {11923, 11924, 11925, 12310, 12311, 12312} (`abtest/config/normal_level_config.gd:946-953`).
  - `LevelRecManager` prefetches a queue from `https://meowdoku-rec-api.dailyinnovation.biz` (dev: `-dev`; `core/net/api_config.gd:31-32`). Requests are MD5-signed (`level_rec/net/rec_http.gd:26-40`) and carry recent play history (`level_rec/level_rec_manager.gd:258-342`). The queue is saved in `user://save_store/rec_state.cfg` (`:13`).
  - Each queued item carries the whole puzzle (`region_map`, `solution`, `r`, …) plus a qid (`gameplay/selector/provider/server_provider.gd:37-84`).
  - **Fallback:** below level 21, with a rank override, on daily-first-easy, or when the queue is empty, the strategy delegates to `NL12100Strategy` locally (`gameplay/selector/strategy/nl_11923_strategy.gd:63,333-371,443-452`).
  - The delivered qid is reported back through `LevelRecManager.mark_delivered` (`gameplay/selector/level_selector.gd:286-288`).

---

## 7. How player progress is stored

- **Main save (Verified).**
  - `GameState` writes the `ConfigFile` with `save_encrypted_pass` to `user://save_store/save_a.cfg` or `save_b.cfg`, alternating. `user://save_store/flag.txt` records the last good slot. There is a legacy fallback to `user://save.cfg` (`game_state/game_state.gd:9-17,1118`; `game_state/save_store.gd:23-127`).
  - Writes are atomic (`.tmp`, verify, rename), and loads fall back through primary → backup → legacy.
  - The password is a hard-coded constant at `game_state/game_state.gd:17` (not reproduced here).
- **Endgame snapshot.** `user://save_store/endgame.cfg` (single slot) holds the board snapshots and stats (`game_state/game_state.gd:14,1119,5012-5023`).
- **Level-system keys** in the `[progress]` section (`_save_data`, `game_state/game_state.gd:5708-5849`; loaded from `:5941` on):
  - Level and DDA state: `current_level`, `current_strategy`, `consecutive_clean_wins`, `consecutive_fails`, `consecutive_retry_levels`, `last_hard_level`.
  - Cursors: `bank_progress`, `main_bank_progress`, `lkmod_progress`, `super_hard_anchor`.
  - SP_TT / LK-mod rotation: `sp_tt_*`, `lk_mod_g2_last_replaced_level`.
  - Provider progress: `single_region_supp_progress`, `climax_filter_progress`, `elo_aux_*_progress`, `regular_supply_*`.
  - V6 strategy state: `nl_v6_*`, `nl12305_r4_streak`.
  - ELO: `elo_rating_r3`/`r4`/`r5`, `elo_games_*`, `elo_band_*`, `elo_selected_pids`, `rating_selected_pids`, `elo_v2_*`.
  - History and retry: `recent_puzzles` (up to 100 records with puzzle_id, nl, src, iso_sig, style vectors and cursor snapshots), `normal_pass_time_records`, `retry_puzzle_level`/`retry_puzzle_params`.
  - Daily: `daily_index`, `daily_completed_date`, `daily_first_easy_date`.
- **Cloud sync (Verified).**
  - `DataSyncManager` builds a root object from every registered savable (`data_sync/data_sync_manager.gd:400-412`) and uploads it with conflict retry on `sync_code` (`:302-344`). Local state goes to `user://data_sync_state.cfg` (`:23`).
  - GameState's block id is `"core"` (`game_state/game_state.gd:5601-5602`). It exports **only** `current_level`, `current_strategy`, `tool_locate`/`hint`/`draft`/`mouse` and companion keys (`:5633-5644`). On merge it overwrites those fields when the merge context chooses the cloud copy (`:5652-5699`).
  - **The bank cursors, ELO state and recent_puzzles are not synced.** A restored account therefore resumes at the same level and DDA rank but restarts the bank cursors.

---

## 8. Debug-only paths (Verified)

- **Bank browser.** `BankPage` (`bank/view/bank_page.gd`) opens only from the cheat command `bank` (`cheat/cheat_commands.gd:2741-2742`) or from the game page's return-to-bank button (`game/view/game_page.gd:3672-3674`). It can open any bank, including GC6/8/9, via `bank_params` (`game/view/game_page.gd:6066-6100`).
  - **Assumption:** the cheat UI is unreachable in release builds.
- **Generator.** `PuzzleGenerator` is used only in debug pages. The game page checks whether the generator script exists and reports that it is not in the current package if it is missing (`game/view/game_page.gd:2042-2046`).

---

## 9. Summary of all 61 files

The "Referenced by" column lists the loader line and the main live consumer. "debug" means only the cheat/bank page or `OS.has_feature("rel") == false` paths. Stats are computed from `decoded_levels`.

| File | Puzzles | Grid sizes | Rating min / med / max | r distribution / tiers | Referenced by |
|---|---|---|---|---|---|
| bankData4x4.json | 36 | 4 | 3000 / 7048 / 15240 | r1:10 r2:8 r3:8 r4:7 r5:3 | `bank/model/bank_data.gd:43` (`_load_size`), sizes list `:57`; main level 1 via `gameplay/model/level_data.gd:265` |
| bankData5x5.json | 49 | 5 | 3000 / 7106.7 / 15384 | 10/9/10/10/10 | `bank_data.gd:43`; main level 2 |
| bankData6x6.json | 913 | 6 | 3000 / 7069.6 / 15848 | 199/196/193/167/158 | `bank_data.gd:43`; levels 3, 4, 6 |
| bankData7x7.json | 990 | 7 | 3000 / 7104 / 16173 | 200/199/200/198/193; N141 H57 | `bank_data.gd:43`; levels 7, 10 |
| bankData8x8.json | 1100 | 8 | 3000 / 7096 / 19976 | 200/200/200/300/200; N399 H101 | `bank_data.gd:43`; size cycle |
| bankData9x9.json | 909 | 9 | 3000 / 7067.6 / 18024 | 110/150/199/300/150; N387 H63 | `bank_data.gd:43`; size cycle |
| bankData10x10.json | 911 | 10 | 3000 / 7085 / 18520 | 14/199/198/300/200; N442 H58 | `bank_data.gd:43`; size cycle (r3/r4 excluded on main path, `gameplay/model/level_data.gd:277`); daily control `daily/view/daily_game_page.gd:1761,1765`; last-resort `gameplay/selector/level_selector.gd:329` |
| bankData12x12.json | 800 | 12 | 3000.9 / 7131.9 / 16973 | r2–r5: 200 each | `bank_data.gd:43,57`; no live path found that requests size 12 from it (the daily control uses LKStyle12) → effectively debug/A-B only (Assumption) |
| bankData{4,5,6,7,8,9,10,12}x….pace.json (8 files) | 36 / 49 / 913 / 990 / 1100 / 909 / 911 / 800 | sidecar | – | – | `bank_data.gd:735`; debug only (`ui/panel/launcher.gd:906-907`, `game/view/game_page.gd:1972-1974`); BankSorter uncalled |
| bankDataLKStyle7x7.json | 1472 | 7 | 3001 / 7024 / 16472 | r2:481 r3:488 r4:493 r5:10; N345 H148 | `bank_data.gd:141`; pools `gameplay/model/level_data.gd:267` |
| bankDataLKStyle8x8.json | 2368 | 8 | 3001 / 7196 / 20264 | 500/500/868/500; N785 H583 | `bank_data.gd:141`; pools |
| bankDataLKStyle9x9.json | 2502 | 9 | 3001 / 7166 / 22877 | 500/500/1002/500; N804 H698 | `bank_data.gd:141`; pools |
| bankDataLKStyle10x10.json | 2406 | 10 | 3000 / 7235 / 25816 | 500/500/809/597; N729 H677 | `bank_data.gd:141`; pools (the only 10x10 r3/r4 source on the main path) |
| bankDataLKStyle11x11.json | 70 | 11 | 3001 / 7574 / 23546 | 10/10/10/20/20; N20 H20 | `bank_data.gd:141`; reached only if `build_pools(sz=11)` is called; the size cycle has no 11 (Assumption: effectively unused) |
| bankDataLKStyle12x12.json | 726 | 12 | 3002 / 7190 / 23551 | r2:4 r3:5 r4:700 r5:17; N429 H200 | `bank_data.gd:141`; daily for level > 200, `daily/view/daily_game_page.gd:1769` |
| bankDataLKStyle{7..12}.pace.json (6 files) | 1472 / 2368 / 2502 / 2406 / 70 / 726 | sidecar | – | – | `bank_data.gd:737`; debug only |
| bankDataGC6x6.json | 121 | 6 | 3003 / 7277 / 7901 | r1:10 r2:6 r3:5 r4:100 | `bank_data.gd:214`; debug/bank page only (no live sz-6 GC path) |
| bankDataGC8x8.json | 878 | 8 | 3001 / 3009 / 19072 | 28/300/300/150/100; 8 corrupt solutions | `bank_data.gd:214`; debug only |
| bankDataGC9x9.json | 761 | 9 | 3001 / 3004 / 18493 | 30/301/300/110/20 | `bank_data.gd:214`; debug only |
| bankDataGC10x10.json | 1163 | 10 | 3001 / 3009 / 20670 | 100/300/418/135/210 | `bank_data.gd:214`; main pools for 10x10 r1 (`gameplay/model/level_data.gd:280`); daily `dc_level` 1–4 (`daily/view/daily_game_page.gd:1755-1756`) |
| bankDataGC11x11.json | 1500 | 11 | 3001 / 7139 / 23002 | r2:100 r3:500 r4:500 r5:400; 55 corrupt solutions | `bank_data.gd:214`; pools when sz = 11 (`gameplay/model/level_data.gd:280`) |
| bankDataGC12x12.json | 903 (902 in `levels` + 1 under stray key `"4"`) | 12 | 3001 / 7281 / 20369 | 100/100/401/302 | `bank_data.gd:214`; daily `dc_level` on odd days for 12x12 |
| bankDataGC{6,8,9,10,11,12}.pace.json (6 files) | 121 / 878 / 761 / 1163 / 1500 / 902 | sidecar | – | – | `bank_data.gd:739`; debug only |
| bankDataGCSample6x6.json | 23 | 6 | 3003 / 7081 / 7125 | – | **unreferenced** (no "GCSample" string in any script) |
| bankDataGCSample7x7.json | 11 | 7 | 7032 / 7080 / 7960 | – | **unreferenced** (`_GC_KNOWN_SIZES` includes 7 at `bank_data.gd:208`, but that builds `bankDataGC7x7.json`, which does not ship) |
| bankDataLK.json | 169 | 7–11 | 3000 / 7058 / 15325 | `maxR`/`label` | `bank_data.gd:125`; `gameplay/selector/provider/special_provider.gd:44` (levels 200, 250, 314) |
| bankDataLKModified.json | 169 | 7–11 | 3001 / 7066 / 7736 | r1:8 r2:41 r3:26 r4:94 | `bank_data.gd:112`; `lk_mod` pool `gameplay/model/level_data.gd:287` |
| bankDataLKModified.pace.json | 169 | sidecar | – | – | `bank_data.gd:902`; debug only |
| bankDataOneFish7x7.json | 3 | 7 | 3003 / 7032 / 16344 | r3–r5: 1 each | `bank_data.gd:304`; `golden_fish/selector/golden_fish_selector.gd:188` (first insert, size 7) |
| bankDataOneFish8x8.json | 1188 | 8 | 3001 / 7415 / 17672 | r3:300 r4:300 r5:588 | `bank_data.gd:304`; `golden_fish/selector/golden_fish_selector.gd:188` |
| bankDataOneFish9x9.json | 1184 | 9 | 3001 / 7334 / 17962 | 300/300/584 | same |
| bankDataOneFish10x10.json | 1021 | 10 | 3001 / 7170 / 18220 | 300/300/421 | same |
| bankDataHardR4.json | 3000 | 10 | 7200 / 7288 / 9391 | r4:3000 (N) | `bank_data.gd:358`; `gameplay/selector/strategy/nl_12005_strategy.gd:32` |
| bankDataDC10x10R3.json | 1000 | 10 | 3004 / 3007 / 3037 | r3:1000 | `bank_data.gd:371`; `daily/view/daily_game_page.gd:1754` (`dc_level`=5) |
| bankDataDC10x10R4.json | 1000 | 10 | 7096 / 7154.5 / 8693 | r4:1000 | same |
| bankDataDC12x12R4.json | 1000 | 12 | 7118 / 7219 / 8933 | r4:1000 | same |
| bankDataSP.json | 57 | 4–10 | 3000 / 7069 / 15386 | special | `bank_data.gd:396`; `gameplay/selector/provider/special_provider.gd:35` |
| bankDataDigitsSP.json | 30 | 9–12 | 1000 / 7076 / 16239 | r4:26 | `bank_data.gd:421`; `gameplay/selector/strategy/nl_12004_strategy.gd:19` |
| bankDataSuperHard.json | 275 | 11 | 7032 / 17448 / 24515 | r4:7 r5:268; H258 | `bank_data.gd:439`; `gameplay/selector/context/super_hard_modifier.gd:33`, `gameplay/selector/strategy/nl_12100_strategy.gd:300` |
| bankDataSuperHardR4.json | 2996 | 11 | 7004 / 7070 / 8445 | r4:2996 | `bank_data.gd:474`; `gameplay/selector/strategy/nl_12204_strategy.gd:19` |
| bankDataSP_TT.json | 432 | 6–10 | 3001 / 7065 / 20644 | 27/81/84/229/11 | `bank_data.gd:492`; `gameplay/selector/provider/sp_tt_provider.gd:112`, `gameplay/selector/strategy/nl_12001_strategy.gd:33` |
| bankDataSingleRegion.json | 6196 | 8, 9, 10 | 3001 / 7032 / 20461 | r3:2869 r4:3131 r5:196 | `bank_data.gd:523`; `gameplay/selector/provider/single_region_supp_provider.gd:73`, `gameplay/selector/provider/elo_aux_provider.gd:180` |
| bankDataClimaxFilters.json | 6000 | 8, 9, 10 | (`diffE` 3001 / 7004 / 9489) | r3:3000 r4:3000; filter1–4 ×1500; singleCount 0/1 ×3000 | `bank_data.gd:556`; `gameplay/selector/provider/climax_filter_provider.gd:72`, `gameplay/selector/provider/elo_aux_provider.gd:196`, `gameplay/selector/provider/regular_supply_provider.gd:366` |
| bankDataDense0_55.json | 8499 | 8, 9, 10 | 1000 / 3004 / 8157 | r2:2559 r3:2705 r4:3235 | `bank_data.gd:582`; `gameplay/selector/provider/regular_supply_provider.gd:350` |
| bankDataHiddenSingleL1v2.json | 4500 | 8, 9, 10 | 1000 / 3003 / 8440 | r2:1500 r3:1401 r4:1599 | `bank_data.gd:605`; `gameplay/selector/provider/regular_supply_provider.gd:358` |
| bankDataColorChallenge.json | 1801 | 8, 9, 10 | 3001 / 7003 / 7140 | r3:855 r4:946 | `bank_data.gd:660`; `color_challenge/selector/color_challenge_selector.gd:119,163` |
| levels-7x7.json | 37 configs | 7 | – (score 84 …) | tier hard:2 expert:35 | **unreferenced** (only `.godot/editor/filesystem_cache10:658`) |

**Totals.**
- 42 `.bin`-backed banks with 57,983 puzzles, 18 pace sidecars, and 1 generator-config list.
- 3 files are unreferenced.
- 15 more are referenced only by debug code: 14 pace sidecars plus GC6/GC8/GC9; pace sidecars are dormant in release.
- `bankData12x12` and `LKStyle11x11` have no live path that I could find (Assumption).

---

## 10. Reproduction (scratch scripts)

All scripts are in `C:\Users\zayan\AppData\Local\Temp\claude\C--Users-zayan--claude-spares-spare-8UwYNT\16e08a17-1ff8-4573-b20f-650b9e6e7fdb\scratchpad\level_analysis\`. Run each with `python -I <script> D:\research2\decoded_levels`.

| Script | What it does |
|---|---|
| `profile.py` | Field inventory and distributions; output in `profile.txt` |
| `table.py` | Builds the §9 stats; output in `table.md` |
| `verify.py` | Rule check on all entries, plus pid and uniqueness checks on a sample of 60 per bank; output in `verify.txt` |
| `trunc.py` | Analysis of the corrupt GC solutions |
| `invariants.py` | `steps`/`r`/`stepHist`/rating relations and pace pairing |

---

## Open questions / unknowns

1. **Which `normal_level` (and `dc_level`, golden-fish, colour-challenge) value players actually get.** These are server-assigned through UniKit remote config, and the default is 0 (control). The real-world bank mix depends on them.
2. **How `rating`, `ratingV2`, `eloRating`, `stepOrderZ`, `diffE` and `g1`–`g4` are computed.** They are made by offline tools that are not in the build (the ClimaxFilters description names `precompute_climax_pattern.gd`). The formula `1000·(2^(r−1)−1) + offset` is inferred from the data.
3. **Exact meaning of the pace fields** `r_seq`, `hint_click_seq` and `g1`–`g4`, and why the pace A/B values 11308–11311 are not in the resolver. Possibly the experiment was retired.
4. **The 63 corrupt GC solutions** (GC11x11 idx 1275–1342, GC8x8 idx 870–877). They are rejected at runtime, and the cause is unknown. GC11x11 is only reachable for sz 11, and the main size cycle never produces 11 outside super-hard, which uses its own bank. So they are probably harmless.
5. **Whether any A/B strategy builds pools for sz 11 or 12** and so reaches `bankData12x12`, `LKStyle11x11` or the GC11 pool. I grepped providers but did not trace all 75 strategies' per-level size logic.
6. **The stray `"4"` key in GC12x12** (1 entry) and the within-file duplicate pids in the GC banks: data-pipeline artefacts of unknown intent.
7. **The server rec model's logic**, which is not in the client. Only the request and response shape and the local fallback are known.
8. **Whether the cheat/bank page is stripped or gated in release.** It is reachable through `CheatBus`, and I did not confirm the gating.
9. **Purpose of `seed`, `transform` and `leadR1` in the bank entries.** They are present but unused for selection; my reading of them is an Assumption.
