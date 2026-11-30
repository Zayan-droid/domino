/* Domino Path — the patch palette.
   usage: node tools/colours/build_palette.mjs [--write]

   THE PALETTE (Zayan, 2026-11-25): twelve hues, each in three tones, Soft /
   Anchor / Strong — "ensure there is not too much disparity amongst the colors
   in a board in a single level and each color region is distinguishable". It
   replaces the Meowdoku 12 + 12 grown colours (kept in
   legacy/pre-tone-palette-2026-11-25/, with this tool's old version).

   How a board uses it (src/tints.js):
   - ANCHOR is the board's tone. A pond with up to 12 patches is all Anchor,
     every patch a different hue.
   - A pond with more patches than hues (13–24) adds the SOFT tone of a hue for
     the rest, so every patch still has its own colour. Soft, not Strong: the
     two tones sit either side of Anchor and look as far from it, but a hue's
     Soft stands further from its Anchor than its Strong does (Teal 6.9 against
     3.9, Gold 9.1 against 5.6), and Coral Strong is nearly the red the game
     uses for a mistake (4.4). Soft and Strong never share a board — that is
     the widest gap in the table.
   - STRONG is in the palette for completeness; no board uses it.

   Four pairs of hues are near twins in every tone (Lilac / Purple, Green / Sage,
   Blue / Slate Blue, Coral / Terracotta); tints.js keeps twins off touching
   patches, and off the board altogether while it can.

   ANCHOR and SOFT are farthest-first orders (CIEDE2000, tools/colours/colour.mjs):
   a pond with k patches starts from the first k, as spread out as k colours can
   be in that order.

   --write  writes src/palette.js and the .tint-N block in src/styles.css. */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { hexToLab, de2000 } from './colour.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// hue, Soft, Anchor, Strong — exactly as given
const TABLE = [
  ['Lilac', '#D7CEEE', '#B4A0E9', '#9575E9'],
  ['Coral', '#F1CECB', '#F0A39C', '#F17B70'],
  ['Blue', '#CDDFEF', '#9DC6EB', '#70B1EC'],
  ['Teal', '#9ECCD0', '#70C2C9', '#48BCC6'],
  ['Green', '#B8DAB2', '#91D185', '#6FCD5E'],
  ['Gold', '#E5D3A2', '#E8C66A', '#ECBC3B'],
  ['Pink', '#EDC7D9', '#E995BD', '#EB68A6'],
  ['Sage', '#BDCAAA', '#A5BC83', '#92B261'],
  ['Peach', '#EDD7C5', '#EABA92', '#ECA264'],
  ['Purple', '#D7BCE0', '#C68FD8', '#B967D4'],
  ['Terracotta', '#D1B1A5', '#C88E78', '#C37151'],
  ['Slate Blue', '#B7C5DA', '#8CA8CF', '#6790C9'],
];
// tint index = tone * 12 + hue: 0–11 Anchor, 12–23 Soft, 24–35 Strong
const TONES = ['Anchor', 'Soft', 'Strong'];
const COLUMN = { Soft: 1, Anchor: 2, Strong: 3 };
const HUES = TABLE.map((r) => r[0]);
const H = HUES.length;
const pal = TONES.flatMap((t) => TABLE.map((r) => r[COLUMN[t]]));
const lab = pal.map(hexToLab);
const dist = (i, j) => de2000(lab[i], lab[j]);
const tone = (t) => HUES.map((_, h) => t * H + h);
const name = (i) => `${HUES[i % H]} ${TONES[Math.floor(i / H)]}`;

const minAmong = (idx) => {
  let d = Infinity;
  for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) d = Math.min(d, dist(idx[a], idx[b]));
  return d;
};
/** Farthest-first order of `idx`, starting from `first`, measured against `seed` too. */
function farthestFirst(idx, first, seed = []) {
  const order = first === undefined ? [] : [first];
  const inn = [...seed, ...order];
  while (order.length < idx.length) {
    let best = -1, bd = -1;
    for (const i of idx) {
      if (order.includes(i)) continue;
      const d = inn.length ? Math.min(...inn.map((j) => dist(i, j))) : 0;
      if (d > bd) { bd = d; best = i; }
    }
    order.push(best);
    inn.push(best);
  }
  return order;
}
// ANCHOR: the start whose first k stay furthest apart, summed over k = 4..12
let ANCHOR = null, bestSum = -1;
for (const s of tone(0)) {
  const o = farthestFirst(tone(0), s);
  let sum = 0;
  for (let k = 4; k <= H; k++) sum += minAmong(o.slice(0, k));
  if (sum > bestSum) { bestSum = sum; ANCHOR = o; }
}
// SOFT: each next Soft the one furthest from every Anchor and every Soft already in
const SOFT = farthestFirst(tone(1), undefined, ANCHOR);

const WARN = [['--warn', '#FF6B5C'], ['--warn-soft', '#FFC7BE']];
console.log('tone      L range   chroma range   closest pairs (CIEDE2000)');
TONES.forEach((t, ti) => {
  const idx = tone(ti);
  const L = idx.map((i) => lab[i][0]), C = idx.map((i) => Math.hypot(lab[i][1], lab[i][2]));
  const pairs = [];
  for (let a = 0; a < H; a++) for (let b = a + 1; b < H; b++) pairs.push([dist(idx[a], idx[b]), a, b]);
  pairs.sort((x, y) => x[0] - y[0]);
  console.log(`${t.padEnd(8)} ${Math.min(...L).toFixed(0)}–${Math.max(...L).toFixed(0)}`.padEnd(19)
    + `${Math.min(...C).toFixed(0)}–${Math.max(...C).toFixed(0)}`.padEnd(15)
    + pairs.slice(0, 5).map(([d, a, b]) => `${HUES[a]}/${HUES[b]} ${d.toFixed(1)}`).join('  '));
});
console.log('one hue, Anchor to Soft / Anchor to Strong: ' + HUES.map((h, i) => `${h} ${dist(i, H + i).toFixed(1)}/${dist(i, 2 * H + i).toFixed(1)}`).join('  '));
console.log('closest among the first k Anchor colours: ' + [4, 6, 8, 9, 10, 12].map((k) => `k=${k}: ${minAmong(ANCHOR.slice(0, k)).toFixed(1)}`).join('  '));
console.log('ANCHOR order: ' + ANCHOR.map(name).join(', '));
console.log('SOFT order:   ' + SOFT.map(name).join(', '));
console.log('nearest to the mistake colours: ' + WARN.map(([v, h]) => {
  const w = hexToLab(h);
  const near = pal.map((_, i) => [de2000(lab[i], w), i]).sort((a, b) => a[0] - b[0]).slice(0, 3);
  return `${v} ${near.map(([d, i]) => `${name(i)} ${d.toFixed(1)}`).join(', ')}`;
}).join('  |  '));

if (process.argv.includes('--write')) {
  const DIST = pal.map((_, i) => pal.map((__, j) => Math.round(dist(i, j) * 10) / 10));
  writeFileSync(resolve(HERE, '../../src/palette.js'), `/* Domino Path — the patch palette. GENERATED by tools/colours/build_palette.mjs; do not edit.
   ${H} hues in three tones (Zayan, 2026-11-25). Tint index = tone * ${H} + hue:
   0–${H - 1} Anchor, ${H}–${2 * H - 1} Soft, ${2 * H}–${3 * H - 1} Strong. A board is Anchor, plus Soft once it has
   more patches than hues; no board uses Strong (see the tool for why).
   MIRRORS the .tint-N block in styles.css (also written by the tool).
   ANCHOR, SOFT = farthest-first orders of the two tones a board uses.
   DIST = CIEDE2000 between every two colours. */
export const HUES = ${JSON.stringify(HUES)};
export const TONES = ${JSON.stringify(TONES)};
export const PALETTE = ${JSON.stringify(pal)};
export const ANCHOR = ${JSON.stringify(ANCHOR)};
export const SOFT = ${JSON.stringify(SOFT)};
export const DIST = ${JSON.stringify(DIST)};
`);
  const cssFile = resolve(HERE, '../../src/styles.css');
  const css = readFileSync(cssFile, 'utf8');
  const start = css.indexOf('/* Reed-patch tints');
  const end = css.indexOf('* { box-sizing: border-box; }');
  if (start < 0 || end < 0) throw new Error('tint block not found in styles.css');
  const block = `/* Reed-patch tints — GENERATED by tools/colours/build_palette.mjs (src/palette.js):
   ${H} hues in three tones, tint index = tone * ${H} + hue: 0–${H - 1} Anchor (every board),
   ${H}–${2 * H - 1} Soft (boards with more than ${H} patches), ${2 * H}–${3 * H - 1} Strong (unused).
   The art team replaces them through that tool. */
${pal.map((h, i) => `.tint-${i}${' '.repeat(i < 10 ? 2 : 1)}{ --tint: ${h}; }  /* ${name(i)} */`).join('\n')}

`;
  writeFileSync(cssFile, css.slice(0, start) + block + css.slice(end));
  console.log('wrote src/palette.js and the .tint block in src/styles.css');
}
