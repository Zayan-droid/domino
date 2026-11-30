/* Domino Path — the rules for ponds from 51 on (agreed with Zayan 2026-11-11).
   -----------------------------------------------------------------------------
   Shared by the ladder (src/ladder.js) and the tool that builds the late banks
   (tools/late/build_late.mjs), so a pond is ranked and floored the same way when
   it is made and when it is dealt.

   RANK = HOW MUCH THE BOARD GIVES AWAY. Recorded play showed the technique rank
   (tools/lib/grade.mjs) does not predict how long a pond takes, and Zayan's own
   read of his play was: the fewer pads already down, the harder it is. So a late
   pond's rank is its locked share — frog, flower and every locked pad, over the
   cells of the route:

       R1 > 45 %   R2 > 35 %   R3 > 28 %   R4 > 22 %   R5 ≤ 22 %

   and R4-H is the harder end of R4, at 25 % or less.

   THE FLOOR. From pond 51 nothing below R3 is dealt, and every pond leaves at
   least FLOOR_PADS pads to find for its size and stretch of the ladder. The
   difficulty adjustment, the easier first pond of the day, the pre-pad and the
   bank fallback all choose among ponds that pass it.

   BOARD SIZE. From pond 51 every board is one size up from the cycle's: the
   everyday 7×7 becomes 8×8, the 6×6 breathers 7×7, and HARD ponds join Super
   Hard on 9×9 (lateSize). On recorded play only the bigger boards reached the
   1.5-minute average. The 7×7 breathers are 8×8 too, so every late pond is 8×8 or 9×9 (ladder.js
   sizeAt, BREATHER_8_FROM — the flow check's NO CLIFFS fix).

   THE MIX. Normal ponds draw R3 / R4 / R4-H / R5 from LATE_WEIGHTS; each step the
   difficulty adjustment sits below its ceiling shifts the mix one class easier,
   never below R3.

   THE STANDARD (Zayan, 2026-11-12). R5 and R4-H are no longer a locked-share
   band: they are measured against the two "hardest ponds" of the experiment
   (tools/experiment/), which Zayan played and set as the bar. Every R5 is close
   to them, R4-H a little short of them, and both are always dealt on 9×9
   (sizeForClass) — the smaller boards cannot hold that many pads to find.
     R5    9×9, 32–40 pads to find, at most 16 % locked, solver needs Try twice
     R4-H  9×9, 28–31 pads to find, at most 25 % locked, solver needs Try it
   The two experiment ponds: 33 and 38 to find, about 13 % locked, both R5.
   R3 and R4 keep the locked-share rule above.
   The two ponds also have 3 and 9 two-cell patches (a free hop each), against
   the cap of 2 the ladder keeps from Meowdoku (ladder.js MAX_FORCED). Zayan
   played them as the bar, so the standard banks follow them:
   STANDARD_MAX_FORCED instead of MAX_FORCED. */

export const LATE_FROM = 51;

/** Board size from pond 51, given the cycle's size and whether the pond is HARD or Super Hard. */
export function lateSize(cycleSize, bossPond) {
  return bossPond ? 9 : Math.min(9, cycleSize + 1);
}

export const STANDARD_SIZE = 9;
export const STANDARD = {
  R5: { find: [32, 40], maxShare: 0.16, tech: 5 },
  R4H: { find: [28, 31], maxShare: 0.25, tech: 4 },
};
/** Two-cell patches a standard pond may have (the most either experiment pond has). */
export const STANDARD_MAX_FORCED = 9;

/** The board size a class is dealt on: R5 and R4-H always on the standard's 9×9. */
export const sizeForClass = (cls, n) => (cls === 'R5' || cls === 'R4H' ? STANDARD_SIZE : n);

/** 'R5' | 'R4H' | null: which standard a 9×9 entry meets, given its solver rank
    (tools/lib/grade.mjs) — R5 is tried first. */
export function standardClass(e, n, tech) {
  if (n !== STANDARD_SIZE) return null;
  const find = padsToFind(e), share = lockedShare(e);
  for (const cls of ['R5', 'R4H']) {
    const s = STANDARD[cls];
    if (find >= s.find[0] && find <= s.find[1] && share <= s.maxShare + 1e-9 && tech >= s.tech) return cls;
  }
  return null;
}

/** Locked share of a bank entry: locked cells over route cells. */
export function lockedShare(e) {
  return new Set([...e.a, ...e.p, e.f, e.w]).size / e.s.length;
}

/** Pads left for the player to find (route cells that are not locked). */
export function padsToFind(e) {
  return e.s.length - new Set([...e.a, ...e.p, e.f, e.w]).size;
}

export const SHARE_BANDS = [[1, 0.45], [2, 0.35], [3, 0.28], [4, 0.22]];   // [rank, share above which it is that rank]
export const R4H_SHARE = 0.25;

/** Rank by locked share. */
export function rankOfShare(g) {
  for (const [r, above] of SHARE_BANDS) if (g > above + 1e-9) return r;
  return 5;
}

/** The share band of rank r as [lo, hi] (lo exclusive, hi inclusive). */
export function shareBand(r) {
  const hi = r === 1 ? 1 : SHARE_BANDS[r - 2][1];
  const lo = r === 5 ? 0 : SHARE_BANDS[r - 1][1];
  return [lo, hi];
}

/* Pads to find, at least, by board size and stretch. It rises at the same
   points the ladder's own ceiling does (51, 101, 201). */
const FLOOR_PADS_TABLE = {
  6: [9, 9, 10],
  7: [12, 13, 14],
  8: [15, 16, 17],
  9: [18, 19, 20],
};
const stretch = (L) => (L >= 201 ? 2 : L >= 101 ? 1 : 0);
export function floorPads(n, L) {
  const row = FLOOR_PADS_TABLE[n];
  return row ? row[stretch(L)] : 0;
}

/** Does a pond pass the floor at level L? (`extra` = pads handed over on top, e.g. a pre-pad) */
export function passesFloor(e, n, L, extra = 0) {
  if (L < LATE_FROM) return true;
  const locked = new Set([...e.a, ...e.p, e.f, e.w]).size + extra;
  return rankOfShare(locked / e.s.length) >= 3 && e.s.length - locked >= floorPads(n, L);
}

/* The mix on normal ponds, as [class, weight]; class = 'R3' | 'R4' | 'R4H' | 'R5'.
   Zayan asked for R4-H and R5 to carry more of it than first proposed. */
export const LATE_CLASSES = ['R3', 'R4', 'R4H', 'R5'];
export const LATE_WEIGHTS = [
  { from: 51, w: { R3: 0.30, R4: 0.40, R4H: 0.20, R5: 0.10 } },
  { from: 101, w: { R3: 0.20, R4: 0.30, R4H: 0.30, R5: 0.20 } },
  { from: 201, w: { R3: 0.10, R4: 0.25, R4H: 0.35, R5: 0.30 } },
];

/** The mix at level L, shifted `easier` classes down (never below R3). */
export function lateMix(L, easier = 0) {
  let w = { ...LATE_WEIGHTS.filter((x) => L >= x.from).pop().w };
  for (let s = 0; s < easier; s++) {
    w = { R3: w.R3 + w.R4, R4: w.R4H, R4H: w.R5, R5: 0 };
  }
  return w;
}

/** A class drawn from a mix with a uniform roll in [0, 1). */
export function drawClass(mix, roll) {
  for (const c of LATE_CLASSES) { roll -= mix[c]; if (roll < 0) return c; }
  return 'R3';
}
