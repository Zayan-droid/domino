/* Domino Path — board generator (Node port of dominogen.make_level +
   build_pool.build_base). Python cannot run here, and the banks need sizes the
   old pool is thin on (4×4 for the very first pond, more 8×8 for the late Daily).

   A board is a random partition into connected patches, one of its solutions
   picked at random, frog and flower on the two loose ends furthest apart, and
   just enough anchors (cells of that solution) to make it the only one. */

import { solve, verifySolution, components, nbrIdx, farthestPair, trailEnds } from './board.mjs';

/** Small seeded PRNG (mulberry32) so a bank build is reproducible. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (xs) => xs[Math.floor(next() * xs.length)],
    shuffle: (xs) => {
      for (let i = xs.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [xs[i], xs[j]] = [xs[j], xs[i]];
      }
      return xs;
    },
  };
}

/** Carve the board into connected patches of minSize..maxSize cells. */
export function randomPartition(n, R, minSize = 2, maxSize = 6) {
  const nb = nbrIdx(n);
  const owner = new Int16Array(n * n).fill(-1);
  const regions = [];
  for (const seed of R.shuffle([...Array(n * n).keys()])) {
    if (owner[seed] >= 0) continue;
    const target = R.int(minSize, maxSize);
    const reg = [seed];
    owner[seed] = regions.length;
    const frontier = nb[seed].filter((x) => owner[x] < 0);
    while (reg.length < target && frontier.length) {
      const pick = frontier.splice(Math.floor(R.next() * frontier.length), 1)[0];
      if (owner[pick] >= 0) continue;
      owner[pick] = regions.length;
      reg.push(pick);
      for (const x of nb[pick]) if (owner[x] < 0) frontier.push(x);
    }
    regions.push(reg);
  }
  // absorb undersized patches into their smallest neighbour
  for (let changed = true; changed;) {
    changed = false;
    regions.forEach((reg, i) => {
      if (!reg.length || reg.length >= minSize) return;
      const touching = new Set();
      for (const cell of reg) for (const x of nb[cell]) if (owner[x] !== i && regions[owner[x]].length) touching.add(owner[x]);
      if (!touching.size) return;
      const j = [...touching].sort((a, b) => regions[a].length - regions[b].length)[0];
      for (const cell of reg) owner[cell] = j;
      regions[j].push(...reg);
      regions[i] = [];
      changed = true;
    });
  }
  const out = regions.filter((r) => r.length);
  if (out.some((r) => r.length < 2 || components(n, r, nb).length !== 1)) return null;
  return out.map((r) => r.sort((a, b) => a - b).map((x) => [(x / n) | 0, x % n]));
}

const toCells = (n, flat) => flat.map((x) => [(x / n) | 0, x % n]);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

/** Greedily add solution cells as anchors until the board has one solution. */
function pickAnchors(level, R, maxAnchors) {
  const anchors = level.anchors.slice();
  for (let i = 0; i <= maxAnchors; i++) {
    const sols = solve({ ...level, anchors }, { limit: 2 });
    if (!sols) return null;
    if (sols.length === 1) return anchors;
    const pool = R.shuffle(level.solution.filter((c) => !anchors.some((a) => same(a, c)))).slice(0, 14);
    let best = null, bestCount = Infinity;
    for (const c of pool) {
      const s = solve({ ...level, anchors: [...anchors, c] }, { limit: 6 });
      if (!s || !s.length) continue;
      if (s.length < bestCount) { best = c; bestCount = s.length; }
      if (bestCount === 1) break;
    }
    if (!best) return null;
    anchors.push(best);
  }
  return null;
}

/**
 * One verified board, or null (just try again). Same shape as the pool entries:
 * { n, regions, anchors, solution, start, goal }.
 */
export function makeBoard(n, R, { minSize = 2, maxSize = 6, maxAnchors = 0, partition = null } = {}) {
  const regions = partition ? partition(n, R) : randomPartition(n, R, minSize, maxSize);
  if (!regions) return null;
  // Enough clues to pin the board down. The bigger the pond the more patches
  // there are to disambiguate, so a fixed 8 silently failed every 9×9 board;
  // build_banks walks the clues back DOWN afterwards to reach the harder ranks.
  const cap = maxAnchors || Math.max(8, Math.round(regions.length * 0.8));
  const sols = solve({ n, regions, anchors: [] }, { limit: 40, budget: 600_000 });
  if (!sols || !sols.length) return null;
  const solution = toCells(n, R.pick(sols));
  const base = { n, regions, solution, anchors: [] };
  if (trailEnds(base).length < 2) return null;
  const [start, goal] = farthestPair(base);
  base.start = start;
  base.goal = goal;
  base.anchors = [start, goal];
  const anchors = pickAnchors(base, R, cap);
  if (!anchors) return null;
  const level = { ...base, anchors: anchors.sort((a, b) => a[0] - b[0] || a[1] - b[1]) };
  const final = solve(level, { limit: 2 });
  if (!final || final.length !== 1) return null;
  if (!verifySolution(level, toCells(n, final[0]))) return null;
  return level;
}

/* ===========================================================================
   VARIETY PONDS — the two flavours that fill Meowdoku's variety slots.
   ---------------------------------------------------------------------------
   30 % of Meowdoku's levels are not normal boards. They come from two banks that
   alternate in blocks of six (nl_12100_strategy.gd):

     SP_TT  "special tiling": a big uniform background region with small shaped
            regions set into it, so the board reads as DESIGNED rather than
            random (its `shapeCategory` runs 1–6).
     LK     the "LinkedIn-style" bank: the same rules on a board whose regions
            are far larger than usual, so each region has many candidate cats.

   Ours are the same two ideas in Domino's terms:

     shape  a silhouette (heart, star, leaf, crescent, fish, diamond) carved into
            small 2–4 cell patches, with the water around it in large 6–12 cell
            patches. The silhouette is traced by the patch borders — the small
            patches inside against the big ones outside make it read.
     open   the whole pond in large 7–12 cell patches. One hop in a wide stretch
            of water: few patches, many hops each, so the deductions come from
            the route and the 2×2 rule rather than from a patch being cramped.

   Both are graded by the same ladder as every other board, so they take their
   place in the (size, rank) banks exactly as Meowdoku's variety banks do. */

/* Six silhouettes on the variety size (6×6). `#` is inside the shape. Bold and
   coarse on purpose: a 36-cell grid is all the resolution there is. */
export const SHAPES = {
  /* The notch between the lobes is two cells DEEP on purpose. maskedPartition
     absorbs any component too small to hold a patch, so a one-cell notch is
     swallowed into the shape and the heart comes out a rounded blob. */
  heart: [
    '.##.##',
    '.##.##',
    '.#####',
    '.####.',
    '..##..',
    '......',
  ],
  star: [
    '..##..',
    '..##..',
    '######',
    '.####.',
    '.#..#.',
    '......',
  ],
  leaf: [
    '....##',
    '...###',
    '..####',
    '.####.',
    '###...',
    '##....',
  ],
  crescent: [
    '.###..',
    '##.##.',
    '##....',
    '##....',
    '##.##.',
    '.###..',
  ],
  fish: [
    '......',
    '.####.',
    '####.#',
    '####.#',
    '.####.',
    '......',
  ],
  diamond: [
    '..##..',
    '.####.',
    '######',
    '######',
    '.####.',
    '..##..',
  ],
};

/** Meowdoku's shapeCategory: 1-based, in a fixed order, so it is stable. */
export const SHAPE_NAMES = Object.keys(SHAPES);

/** A shape as a flat-index Set, scaled from its 6×6 art onto an n×n board. */
export function shapeMask(n, name) {
  const art = SHAPES[name];
  if (!art) return null;
  const h = art.length, w = art[0].length;
  const mask = new Set();
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      // nearest-neighbour scale: the art is sampled, never interpolated, so the
      // silhouette keeps hard edges whatever size the board is
      const ar = Math.min(h - 1, Math.floor((r * h) / n));
      const ac = Math.min(w - 1, Math.floor((c * w) / n));
      if (art[ar][ac] === '#') mask.add(r * n + c);
    }
  }
  return mask;
}

/**
 * Split the board in two along `mask` and partition each side with its own patch
 * size range. Any component too small to hold a patch is handed to the other
 * side first, so a silhouette with a thin waist or a stranded corner still
 * yields a legal board instead of being thrown away.
 */
export function maskedPartition(n, R, mask, inside, outside) {
  const nb = nbrIdx(n);
  const inSet = new Set(mask);
  // settle the two sides: absorb any component that cannot hold one patch
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (const side of [true, false]) {
      const cells = [];
      for (let i = 0; i < n * n; i++) if (inSet.has(i) === side) cells.push(i);
      for (const comp of components(n, cells, nb)) {
        if (comp.length >= 2) continue;
        for (const x of comp) { if (side) inSet.delete(x); else inSet.add(x); }
        moved = true;
      }
    }
    if (!moved) break;
  }

  const regions = [];
  for (const side of [true, false]) {
    const cells = [];
    for (let i = 0; i < n * n; i++) if (inSet.has(i) === side) cells.push(i);
    if (!cells.length) continue;
    const [lo, hi] = side ? inside : outside;
    for (const comp of components(n, cells, nb)) {
      const got = partitionCells(n, R, comp, lo, hi, nb);
      if (!got) return null;
      regions.push(...got);
    }
  }
  if (regions.length < 2) return null;
  /* The silhouette comes back with the regions. The patch sizes either side of it
     are close enough that the border between them is lost among all the others —
     making the contrast big enough to SEE costs most of the difficulty (6x6 with
     6-12 cell patches outside grades R1 on 70 % of boards). So the shape is
     carried as data and the pond draws it in the water instead. */
  return {
    regions: regions.map((r) => r.sort((a, b) => a - b).map((x) => [(x / n) | 0, x % n])),
    mask: [...inSet].sort((a, b) => a - b),
  };
}

/**
 * Carve one connected set of cells into connected patches of lo..hi cells.
 * The same growth-then-absorb as randomPartition, restricted to `cells`.
 * Returns flat-index patches, or null if a patch cannot reach `lo`.
 */
export function partitionCells(n, R, cells, lo, hi, nb = nbrIdx(n)) {
  const allowed = new Set(cells);
  const owner = new Map();
  const regions = [];
  for (const seed of R.shuffle([...cells])) {
    if (owner.has(seed)) continue;
    const target = R.int(lo, hi);
    const reg = [seed];
    owner.set(seed, regions.length);
    const frontier = nb[seed].filter((x) => allowed.has(x) && !owner.has(x));
    while (reg.length < target && frontier.length) {
      const pick = frontier.splice(Math.floor(R.next() * frontier.length), 1)[0];
      if (owner.has(pick)) continue;
      owner.set(pick, regions.length);
      reg.push(pick);
      for (const x of nb[pick]) if (allowed.has(x) && !owner.has(x)) frontier.push(x);
    }
    regions.push(reg);
  }
  for (let changed = true; changed;) {
    changed = false;
    regions.forEach((reg, i) => {
      if (!reg.length || reg.length >= lo) return;
      const touching = new Set();
      for (const cell of reg) {
        for (const x of nb[cell]) {
          const j = owner.get(x);
          if (j !== undefined && j !== i && regions[j].length) touching.add(j);
        }
      }
      if (!touching.size) return;
      const j = [...touching].sort((a, b) => regions[a].length - regions[b].length)[0];
      for (const cell of reg) owner.set(cell, j);
      regions[j].push(...reg);
      regions[i] = [];
      changed = true;
    });
  }
  const out = regions.filter((r) => r.length);
  if (!out.length) return null;
  if (out.some((r) => r.length < 2 || components(n, r, nb).length !== 1)) return null;
  return out;
}
