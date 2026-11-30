/* Domino Path — what tools/build/build.mjs makes, one recipe per run (v4).
   -----------------------------------------------------------------------------
   DIFFICULTY_V4.md. Every pond here must pass tools/lib/criteria.mjs classify()
   for the rank it climbed for before it is kept.

     n          board size
     classes    { rank: boards wanted } — 1 See it, 2 Think ahead, 3 Work it out, 4 Boss
     late       dealt from pond 51 (locked-share cap, at least a Short check)
     setting    route-first board: route cells, patch-on-route size, idle patch size
     partition  patches-first board instead: [smallest, largest] patch
     minPatch   smallest patch a climb move may leave
     maxTwoCell most two-cell patches a kept board may have (never above the
                ladder's own cap, criteria.mjs TWO_CELL_MAX)
     seedFrom   { rank: { from: [[file, key]…], share } }: that share of the rank's climbs
                start from a pre-v4 pond (legacy/v3-code/src) that already needs the
                trick, instead of a random board
     maxPatches most patches a board may have (seed boards with more are redrawn)
     file       the bank file the ladder reads it from: 'bank' or 'lateBank';
                'tenBank' is the developer-mode 10×10 set (tools/build/install_ten.mjs)
     slot(rank, tier)
                where a pond goes once its tier is known: [bank key, slot rank].
                The ladder keeps its six slots (R1 … R5 and tier H), so the
                keys keep their old names (src/ladder.js CLASS_PICK, strategyToRank):
                  R1 See it · R2 Think ahead · R3 Think ahead, tier H ·
                  R4 Work it out · R4-H Work it out, tier H · R5 Boss
                Super Hard (from pond 125) is Boss tier H on 9×9: key 'super'.

   COUNTS cover ponds 1–500 with no board met twice (tools/build/bank_needs.mjs,
   2026-11-16: the most any simulated player drew from each key, plus a margin).
   A class whose tier H fills a slot of its own (early R3, Super Hard) is built
   about 1 / 0.3 times that slot's need. From pond 51 the R3 and R4-H slots take
   their whole class (src/ladder.js CLASS_PICK), so nothing built there is idle.
   Boss below 9×9 is not built: ponds 1–50 never deal it (a HARD there is Work
   it out), and 8×8 for ponds 1–50 only backs up the Daily (late 8×8 serves it). */

const early = (n) => (rank, tier) => {
  if (rank === 1) return [`${n}_1`, 1];
  if (rank === 2) return tier === 'H' ? [`${n}_3`, 3] : [`${n}_2`, 2];
  return [`${n}_${rank + 1}`, rank + 1];       // Work it out → n_4, Boss → n_5 (tier in `th`)
};

export const RECIPES = {
  early4: {
    n: 4, late: false, classes: { 1: 15, 2: 10 },
    partition: [2, 4], minPatch: 2, maxTwoCell: 2, file: 'bank', slot: early(4),
  },
  early5: {
    n: 5, late: false, classes: { 1: 40, 2: 55 },
    partition: [2, 5], minPatch: 2, maxTwoCell: 2, file: 'bank', slot: early(5),
  },
  early6: {
    n: 6, late: false, classes: { 1: 50, 2: 270, 3: 30 },
    partition: [3, 6], minPatch: 3, maxTwoCell: 0, file: 'bank', slot: early(6),
    seedFrom: { 3: { from: [['bank', '6_4'], ['bank', '6_5']], share: 0.7 } },
  },
  early7: {
    n: 7, late: false, classes: { 1: 40, 2: 500, 3: 60 },
    partition: [3, 7], minPatch: 3, maxTwoCell: 0, file: 'bank', slot: early(7),
    seedFrom: { 3: { from: [['bank', '7_4'], ['bank', '7_5']], share: 0.7 } },
  },
  early8: {
    n: 8, late: false, classes: { 2: 200, 3: 120, 4: 40 },
    partition: [3, 8], minPatch: 3, maxTwoCell: 0, file: 'bank', slot: early(8),
  },
  // from pond 51 a Think ahead pond is at least a Short check (criteria LATE_MIN_TRICK),
  // so the whole class can serve the R3 slot; the R4 slot takes the whole Work it out class
  late8: {
    n: 8, late: true, classes: { 2: 290, 3: 140 },
    setting: { len: [26, 30], grow: [4, 6], idle: [3, 6] }, minPatch: 3, maxTwoCell: 2,
    file: 'lateBank', slot: (rank) => (rank === 2 ? ['8_3', 3] : ['8_4', 4]),
  },
  // the R4-H slot draws all of 9_4; Super Hard takes the Boss tier H, the R5 slot tier N
  standard: {
    n: 9, late: true, classes: { 3: 230, 4: 210 },
    setting: { len: [36, 44], grow: [4, 6], idle: [3, 6] }, minPatch: 2, maxTwoCell: 9,
    seedFrom: {
      3: { from: [['lateBank', '9_4'], ['lateBank', '9_5']], share: 0.6 },
      4: { from: [['lateBank', '9_5'], ['lateSuper', 'all']], share: 0.8 },
    },
    file: 'lateBank', slot: (rank, tier) => (rank === 3 ? ['9_4', 4] : tier === 'H' ? ['super', 5] : ['9_5', 5]),
  },
  // 10×10 R4-H (Work it out) and R5 (Boss) for the developer-mode set, never dealt by the
  // ladder (src/lateRules.js V4_P_RANGE_10). No pre-v4 10×10 ponds exist to start from, so
  // every climb starts from a fresh route-first board; at most 24 patches, one per colour.
  // (Boss on 46–48-cell routes only, to clear its 39-pad floor more easily, kept 0 of 88
  // climbs against 3 of 60 on 44–48: a longer route needs more locks, and failed the
  // 16 % cap instead. 2026-11-24.)
  ten: {
    n: 10, late: true, classes: { 3: 40, 4: 40 },
    setting: { len: [44, 48], grow: [5, 7], idle: [4, 8] }, minPatch: 2, maxTwoCell: 9, maxPatches: 24,
    file: 'tenBank', slot: (rank) => (rank === 3 ? ['10_4', 4] : ['10_5', 5]),
  },
};
