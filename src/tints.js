/* Which colour each reed patch gets.
 *
 * THE PALETTE (2026-11-25, Zayan: "not too much disparity amongst the colors in
 * a board in a single level and each color region is distinguishable"): twelve
 * hues in three tones, Soft / Anchor / Strong — src/palette.js, written by
 * tools/colours/build_palette.mjs. A board is one tone, Anchor, while it has no
 * more patches than hues; past 12 patches the rest take Soft, the tone beside
 * Anchor, so no board mixes Soft with Strong. Every patch still gets its own
 * colour (2026-11-12, Zayan: "the same or very similar colour is being used for
 * more than one region … clearly avoid it") — up to 24 patches, every bank.
 *
 * Twelve hues cannot all be far apart: Lilac / Purple, Green / Sage, Blue /
 * Slate Blue and Coral / Terracotta are near twins, and a hue's Soft is near its
 * Anchor. So colours are placed by how close the patches are on the board, in
 * this order of importance:
 *   1. touching patches clearly different (CIEDE2000 CLEAR_TOUCH or more);
 *   2. no twins on patches with one patch between them (CLEAR_NEAR);
 *   3. no twins anywhere on the board, while the board allows it (CLEAR_FAR);
 *   then the closest touching pair, the closest pair one patch apart, all the
 *   touching pairs, and the closest pair further apart, each as far as it goes.
 * Start: the patch with the most neighbours picks first, taking the colour
 * furthest from its coloured neighbours (from ANCHOR's first k, then SOFT's);
 * then colours are swapped between patches, or traded for an unused colour of
 * the same tone, while that raises the score. Distances are precomputed in
 * palette.js. Deterministic: the same pond always gets the same colours.
 */

import { PALETTE, ANCHOR, SOFT, DIST } from './palette.js';

/** The colours, by tint index (.tint-N in styles.css). */
export const TINTS = PALETTE;

/** How different two tints look (CIEDE2000). */
export function tintDistance(a, b) {
  return DIST[a][b];
}

/** Which patches touch which, as a set of neighbours per patch. */
export function regionAdjacency(level) {
  const owner = new Map();
  level.regions.forEach((cells, i) => {
    for (const [r, c] of cells) owner.set(`${r},${c}`, i);
  });
  const adj = level.regions.map(() => new Set());
  level.regions.forEach((cells, i) => {
    for (const [r, c] of cells) {
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = owner.get(`${r + dr},${c + dc}`);
        if (j !== undefined && j !== i) { adj[i].add(j); adj[j].add(i); }
      }
    }
  });
  return adj;
}

/** How many patches apart every two patches are (1 = touching). */
function patchHops(adj) {
  return adj.map((_, s) => {
    const d = new Array(adj.length).fill(Infinity);
    d[s] = 0;
    const queue = [s];
    for (let q = 0; q < queue.length; q++) {
      for (const v of adj[queue[q]]) if (d[v] === Infinity) { d[v] = d[queue[q]] + 1; queue.push(v); }
    }
    return d;
  });
}

/* "Clearly different" for touching patches, for patches one apart, and for any
   two on the board. Every Anchor pair but the four twins is 12 or more apart;
   the twins are 8.3–10.7. */
const CLEAR_TOUCH = 16;
const CLEAR_NEAR = 12;
const CLEAR_FAR = 12;
/* Pairs past these count as fully apart in the sums, so the swaps spend their
   effort on the pairs that are actually close. */
const ENOUGH_TOUCH = 30;
const ENOUGH_NEAR = 20;

/**
 * The tint index for every patch in a pond, as an array parallel to
 * `level.regions`. Every patch a different colour while the palette lasts.
 */
export function regionTints(level) {
  // a pond that names its own colours keeps them (the tutorial's boards, whose
  // route patches keep one colour from board to board)
  if (level.tints) return level.tints;
  const adj = regionAdjacency(level);
  const n = adj.length;

  // more patches than colours (not in any bank today): never a colour a neighbour has
  if (n > ANCHOR.length + SOFT.length) return overflowTints(adj);

  // every pair of patches, by how far apart they are: touching, one between, further
  const hops = patchHops(adj);
  const touch = [], near = [], far = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) (hops[i][j] === 1 ? touch : hops[i][j] === 2 ? near : far).push(i, j);
  }

  // the patches with most neighbours take Anchor, the rest Soft
  const anchors = Math.min(n, ANCHOR.length);
  const tones = [ANCHOR, SOFT];
  const toneOf = (t) => (t < ANCHOR.length ? 0 : 1);
  const chosen = new Array(n).fill(-1);
  const order = [...adj.keys()].sort((a, b) => adj[b].size - adj[a].size || a - b);
  const left = [new Set(ANCHOR.slice(0, anchors)), new Set(SOFT.slice(0, n - anchors))];
  order.forEach((i, rank) => {
    const pool = left[rank < anchors ? 0 : 1];
    let best = -1, bestScore = -1;
    for (const t of pool) {
      let d = Infinity;
      for (const j of adj[i]) if (chosen[j] >= 0) d = Math.min(d, DIST[t][chosen[j]]);
      if (d > bestScore) { bestScore = d; best = t; }
    }
    chosen[i] = best;
    pool.delete(best);
  });

  const closest = (pairs) => {
    let min = Infinity;
    for (let k = 0; k < pairs.length; k += 2) min = Math.min(min, DIST[chosen[pairs[k]]][chosen[pairs[k + 1]]]);
    return min;
  };
  const total = (pairs, cap) => {
    let sum = 0;
    for (let k = 0; k < pairs.length; k += 2) sum += Math.min(DIST[chosen[pairs[k]]][chosen[pairs[k + 1]]], cap);
    return sum;
  };
  const score = () => {
    const t = closest(touch), nr = closest(near), f = closest(far);
    return [Math.min(t, CLEAR_TOUCH), Math.min(nr, CLEAR_NEAR), Math.min(f, CLEAR_FAR),
      t, nr, total(touch, ENOUGH_TOUCH), f, total(near, ENOUGH_NEAR)];
  };
  const better = (a, b) => {
    for (let k = 0; k < a.length; k++) {
      if (a[k] > b[k] + 1e-9) return true;
      if (a[k] < b[k] - 1e-9) return false;
    }
    return false;
  };

  // swap colours between patches, or trade one for an unused colour of its tone, while the score rises
  let cur = score();
  const inUse = new Set(chosen);
  for (let pass = 0; pass < 30; pass++) {
    let improved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
        const s = score();
        if (better(s, cur)) { cur = s; improved = true; }
        else [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
      }
    }
    for (let i = 0; i < n; i++) {
      for (const t of tones[toneOf(chosen[i])]) {
        if (inUse.has(t)) continue;
        const was = chosen[i];
        chosen[i] = t;
        const s = score();
        if (better(s, cur)) { cur = s; improved = true; inUse.delete(was); inUse.add(t); }
        else chosen[i] = was;
      }
    }
    if (!improved) break;
  }
  return chosen;
}

/** Past the palette: reuse the colour furthest from the neighbours, never a neighbour's. */
function overflowTints(adj) {
  const all = [...ANCHOR, ...SOFT];
  const chosen = new Array(adj.length).fill(-1);
  const order = [...adj.keys()].sort((a, b) => adj[b].size - adj[a].size || a - b);
  for (const i of order) {
    const near = [...adj[i]].map((j) => chosen[j]).filter((t) => t >= 0);
    let best = all[0], bestScore = -1;
    for (const t of all) {
      if (near.includes(t)) continue;
      const d = near.length ? Math.min(...near.map((u) => DIST[t][u])) : 100;
      if (d > bestScore) { bestScore = d; best = t; }
    }
    chosen[i] = best;
  }
  return chosen;
}
