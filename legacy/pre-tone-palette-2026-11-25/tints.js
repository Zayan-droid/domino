/* Which colour each reed patch gets.
 *
 * ONE COLOUR PER PATCH (2026-11-12, Zayan: "the same or very similar colour is
 * being used for more than one region … clearly avoid it"). The palette is
 * src/palette.js, written by tools/colours/build_palette.mjs: Meowdoku's
 * client-default 12, exact (restored 2026-11-24, Zayan), then Meowdoku's own
 * other colours and bright ones grown in its tone, every two of them clearly
 * different (CIEDE2000 about 12 or more; 14 among the 12, which is all a pond of
 * up to 16 patches ever shows). Meowdoku's boards never have more than 12 regions,
 * but ours have up to 23 (24 on the 10×10 tester set, every colour once), and a
 * 12-colour palette repeated colours on almost every pond from 51.
 *
 * A pond with k patches uses the first k colours in the original palette ORDER
 * (the Meowdoku-derived twelve first), and every patch gets a
 * different one. Which patch gets which: the patch with the most neighbours picks
 * first, taking the unused colour furthest from its coloured neighbours; then
 * colours are swapped between patches while that makes the closest pair of
 * TOUCHING patches more different (and, as a tie-break, all touching pairs).
 * Distances are CIEDE2000, precomputed in palette.js. Deterministic: the same
 * pond always gets the same colours.
 */

import { PALETTE, ORDER, DIST } from './palette.js';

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

/* Touching pairs past this distance count as fully apart in the tie-break, so
   the swaps spend their effort on the pairs that are actually close. */
const ENOUGH = 40;

/**
 * The tint index for every patch in a pond, as an array parallel to
 * `level.regions`. Every patch a different colour while the palette lasts.
 */
export function regionTints(level) {
  const adj = regionAdjacency(level);
  const n = adj.length;
  const edges = [];
  adj.forEach((s, i) => s.forEach((j) => { if (i < j) edges.push([i, j]); }));

  // more patches than colours (not in any bank today): never a colour a neighbour has
  if (n > PALETTE.length) return overflowTints(adj);

  const colours = ORDER.slice(0, n);
  const chosen = new Array(n).fill(-1);
  const used = new Set();
  const order = [...adj.keys()].sort((a, b) => adj[b].size - adj[a].size || a - b);
  for (const i of order) {
    const near = [...adj[i]].map((j) => chosen[j]).filter((t) => t >= 0);
    let best = -1, bestScore = -1;
    for (const t of colours) {
      if (used.has(t)) continue;
      const d = near.length ? Math.min(...near.map((u) => DIST[t][u])) : 0;
      if (d > bestScore) { bestScore = d; best = t; }
    }
    chosen[i] = best;
    used.add(best);
  }

  // swap colours between patches while the closest touching pair gets further apart
  const score = () => {
    let min = Infinity, sum = 0;
    for (const [i, j] of edges) {
      const d = DIST[chosen[i]][chosen[j]];
      if (d < min) min = d;
      sum += Math.min(d, ENOUGH);
    }
    return [min, sum];
  };
  const better = (a, b) => a[0] > b[0] + 1e-9 || (Math.abs(a[0] - b[0]) <= 1e-9 && a[1] > b[1] + 1e-9);
  let cur = score();
  for (let pass = 0; pass < 20; pass++) {
    let improved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
        const s = score();
        if (better(s, cur)) { cur = s; improved = true; }
        else [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
      }
    }
    if (!improved) break;
  }
  return chosen;
}

/** Past the palette: reuse the colour furthest from the neighbours, never a neighbour's. */
function overflowTints(adj) {
  const chosen = new Array(adj.length).fill(-1);
  const order = [...adj.keys()].sort((a, b) => adj[b].size - adj[a].size || a - b);
  for (const i of order) {
    const near = [...adj[i]].map((j) => chosen[j]).filter((t) => t >= 0);
    let best = ORDER[0], bestScore = -1;
    for (const t of ORDER) {
      if (near.includes(t)) continue;
      const d = near.length ? Math.min(...near.map((u) => DIST[t][u])) : 100;
      if (d > bestScore) { bestScore = d; best = t; }
    }
    chosen[i] = best;
  }
  return chosen;
}
