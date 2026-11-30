/* Domino Path — what tools/build/build.mjs makes, one recipe per run.
   -----------------------------------------------------------------------------
   BUILDER_V3_PLAN.md. Every class here must pass its v3 row
   (tools/lib/criteria.mjs) before it is kept.

     n          board size
     classes    { class: boards wanted } — R3, R4, R4H, R5, as DIFFICULTY_CRITERIA.md
     late       dealt from pond 51 (G is a gate, P floor = the late floor)
     exactRank  ponds 1–50: the solver rank must equal the class (bank.js keeps
                one rank per bank and build_banks --verify checks it), not exceed it
     setting    route-first board: route cells, patch-on-route size, idle patch size
     partition  patches-first board instead: [smallest, largest] patch
     minPatch   smallest patch a climb move may leave
     maxTwoCell most two-cell patches a kept board may have (ladder.js caps a late
                8×8 pond at MAX_FORCED = 2 and a 9×9 standard pond at 9; 8×8 R4-H
                at 4 is the plan's proposal and needs the ladder to allow it)
     bank       where the ladder reads it: file and key per class (R4H on 8×8 is
                tier h inside 8_4, as CLASS_PICK reads it)

   Counts are today's bank sizes (plan, decision 3). */

export const RECIPES = {
  late8: {
    n: 8, late: true, classes: { R3: 250, R4: 300 },
    setting: { len: [26, 30], grow: [4, 6], idle: [3, 6] }, minPatch: 3, maxTwoCell: 2,
    bank: { file: 'lateBank', R3: '8_3', R4: '8_4' },
  },
  late8h: {
    n: 8, late: true, classes: { R4H: 250 },
    setting: { len: [28, 32], grow: [4, 6], idle: [3, 6] }, minPatch: 2, maxTwoCell: 4,
    bank: { file: 'lateBank', R4H: '8_4' },
  },
  standard: {
    n: 9, late: true, classes: { R4H: 300, R5: 500 },
    setting: { len: [36, 44], grow: [4, 6], idle: [3, 6] }, minPatch: 2, maxTwoCell: 9,
    bank: { file: 'lateBank', R4H: '9_4', R5: '9_5' },   // every third R5 goes to LATE_SUPER when written
  },
  early7: {
    n: 7, late: false, exactRank: true, classes: { R3: 300, R4: 514 },
    partition: [3, 7], minPatch: 3, maxTwoCell: 0,
    bank: { file: 'bank', R3: '7_3', R4: '7_4' },
  },
  early6: {
    n: 6, late: false, exactRank: true, classes: { R3: 150, R4: 200 },
    partition: [3, 6], minPatch: 3, maxTwoCell: 0,
    bank: { file: 'bank', R3: '6_3', R4: '6_4' },
  },
};

/** The class one step easier, for the pre-pad rule (null: no v3 row below). */
export const CLASS_BELOW = { R3: null, R4: 'R3', R4H: 'R4', R5: 'R4H' };
