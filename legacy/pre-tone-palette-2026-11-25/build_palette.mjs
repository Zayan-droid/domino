/* Domino Path — the patch palette: one colour per patch, every colour clearly
   different from every other.
   usage: node tools/colours/build_palette.mjs [--write]

   Why (Zayan, 2026-11-12, "code red"): the 12-colour Meowdoku palette ran out on
   our boards — 8×8 ponds have up to 17 patches and 9×9 up to 23 — so from pond
   51 almost every pond showed the same colour on two or more patches, and two of
   the 12 were near-twins already (purple / dark blue, olive / yellow).

   This builds PALETTE_SIZE colours that keep as far apart as CIEDE2000 allows
   (tools/colours/colour.mjs): it starts from the Meowdoku 12 so the early, small
   ponds keep their look, adds colours one at a time furthest from the rest, then
   keeps moving whichever new colour sits closest to a neighbour to the spot that
   raises its nearest distance most, until nothing improves.

   THE 12 ARE EXACT (Zayan, 2026-11-24: restore "the exact original 12 colors
   rather than the modified versions"). Colours 0–11 are Meowdoku's client-default
   hexes as its board_view.gd resolve_region_palette returns them
   (D:/research2/meowdoku_report/colours_palettes.json, "default"); Meowdoku paints
   a region as a flat fill of that hex, and so does our board. They are never
   moved, so the closest pair among them stays Meowdoku's own (purple / dark blue,
   14.0); tints.js keeps that pair off touching patches where it can.

   HARMONY (Zayan, 2026-11-12: the new colours must "follow and be in harmony
   with the colour properties of the existing colours"; 2026-11-24: "consistent
   with the original palette's tone", then: the extras were "dull and dark").
   Past the 12, Meowdoku's OWN colours come first: its other shipped palettes
   (MEOWDOKU_MORE), each taken while it is clearly different (MEOWDOKU_MIN) from
   every colour already in. The rest are made up, held to Meowdoku's tone:
   - lightness and chroma inside the region Meowdoku's region colours cover on
     the lightness–chroma plane (their convex hull, plus TONE_MARGIN);
   - HSV saturation and brightness inside the region the 12 cover on that plane,
     the olive left out (it is the one pure screen colour among them): never
     brighter than their orange or yellow and never on the edge of the screen's
     gamut (no neon), never dusty;
   - bright and clean: no darker than Meowdoku's bright colours (all bar the dark
     blue, dark green and brown) and no greyer than their light blue.
   Meowdoku's own extras pass the same tone rules. And no new colour comes nearer
   the red the game uses for a mistake than the nearest of the 12 does.

   ORDER is the palette in farthest-first order — the 12 first, so a small pond
   keeps the Meowdoku look, then the rest — and a pond with k patches uses the
   first k, as spread out as k colours can be in that order.

   --write  writes src/palette.js and the .tint-N block in src/styles.css. */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { hexToLab, de2000 } from './colour.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PALETTE_SIZE = 24;     // the most patches any pond in the banks has is 23 (24 in the retired SUPER_BANK)
const BASE = ['#CDA400', '#D36F8F', '#8979DA', '#F89BE5', '#FA9D5C', '#FBD983',
  '#5076A5', '#A5C6E7', '#38A9C0', '#2A8C53', '#8BD57D', '#A86D4A'];
// Meowdoku's other shipped region palettes, the A/B arms control, v5, v6, v8, v13 and
// v14 (colours_palettes.json): real Meowdoku cell colours, used before any made-up one
// wherever they are clearly different from every colour already in.
const MEOWDOKU_MORE = [
  '#E6A8C1', '#C1658A', '#9179D1', '#FEA0EC', '#FFA96C', '#E3BA46', '#6182B5', '#A6BED8', '#69BCE6', '#46B3B0', '#ACD994', '#AB6D46',
  '#AC7147', '#F19E80', '#C36A8A', '#AFB4D2', '#C58CED', '#A4D987', '#6584B3', '#E4BC4A', '#FEA3E9', '#4BB5B1', '#DE7E34', '#89C4E6',
  '#C9A779', '#CA6666', '#686DBF', '#9684EC', '#CA7849', '#4ABA34', '#9DE1E3', '#4CABDB', '#DC5599', '#F4A4E7', '#7EE388', '#DBBC48',
  '#D3D551', '#D86C90', '#767AE4', '#E57EE0', '#E76F58', '#DCCF95', '#7284B3', '#C0D1DC', '#399295', '#459A5E', '#99DBB1', '#A67B63',
  '#AED994', '#FAB4D0', '#E4BB49', '#A7BFD7', '#6BBCE7', '#D57374', '#AD6F48', '#5B75B2', '#9778D6', '#48B5B2', '#FFAA6D', '#EB85B7',
  '#F9D96A', '#FAAF5C', '#D47363', '#EE92A7', '#F9B0F7', '#80DB8C', '#C7C94A', '#46B4A9', '#81D8E9', '#77AFDE', '#A590DD', '#6862A8',
];
const MEOWDOKU_MIN = 12;     // a Meowdoku colour joins only this far (CIEDE2000) from every colour already in
// the mistake colours (styles.css --warn, and --warn-soft that a wrong cell is mixed toward)
const WARN = [hexToLab('#FF6B5C'), hexToLab('#FFC7BE')];
// a new colour comes no nearer the mistake colours than the nearest of the 12 does (their orange, 18.2)
const MIN_FROM_WARN = Math.min(...BASE.flatMap((h) => WARN.map((w) => de2000(hexToLab(h), w))));
const TONE_MARGIN = 0;                        // lightness / chroma units outside the 12's hull still allowed
const PURE_SAT = 0.75;                         // HSV saturation above this = a pure screen colour (only the olive, 1.0)

const hsv = (h) => {
  const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(...v), mn = Math.min(...v);
  return [mx ? (mx - mn) / mx : 0, mx];
};
const hsvSat = (h) => hsv(h)[0];
const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('');
const chroma = ([, a, b]) => Math.hypot(a, b);
const hueOf = ([, a, b]) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

/* Convex hull (counter-clockwise) of points on a plane, and how far inside it a point lies. */
function hullOf(points) {
  const pts = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half([...pts].reverse())];
}
/** Signed distance inside the hull (negative = outside), in the plane's units. */
function insideHull(hull, p) {
  let d = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    d = Math.min(d, (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / Math.hypot(ex, ey));
  }
  return d;
}
/* The tone family: every region colour Meowdoku ships (the 12 and its other
   palettes) on the (lightness, chroma) plane, and the soft 11 of the 12 (all bar the
   olive, the one pure screen colour) on the (HSV saturation, HSV brightness) plane.
   The other palettes are left out of the second because their greyest colours are
   dusty (low saturation at middling brightness), which the 12 never are. */
const toneHull = hullOf([...BASE, ...MEOWDOKU_MORE].map((h) => { const l = hexToLab(h); return [l[0], chroma(l)]; }));
const svHull = hullOf(BASE.filter((h) => hsvSat(h) <= PURE_SAT).map(hsv));
/* And no new colour is dark or dull (Zayan, 2026-11-24: the extras were "dull and
   dark"): it is as bright as Meowdoku's BRIGHT colours, the 12 bar their dark blue,
   dark green and brown (HSV brightness BRIGHT_V or more, and lightness no lower than
   the darkest of those nine, their purple), and no greyer than the greyest of the
   12, their light blue (HSV saturation 0.29). */
const BRIGHT_V = 0.75;
const BRIGHT = BASE.filter((h) => hsv(h)[1] >= BRIGHT_V);
const BRIGHT_L = Math.min(...BRIGHT.map((h) => hexToLab(h)[0]));
const CLEAN_S = Math.min(...BASE.map(hsvSat));
/** How far inside the lightness–chroma family (lightness / chroma units). */
const toneInside = (lab) => insideHull(toneHull, [lab[0], chroma(lab)]);
/** How far inside the saturation–brightness family (percentage points). */
const svInside = (h) => 100 * insideHull(svHull, hsv(h));

const inTone = (c) => svInside(c.h) >= 0 && toneInside(c.lab) >= -TONE_MARGIN
  && hsv(c.h)[1] >= BRIGHT_V && c.lab[0] >= BRIGHT_L - 1e-9 && hsvSat(c.h) >= CLEAN_S - 1e-9
  && !WARN.some((w) => de2000(c.lab, w) < MIN_FROM_WARN);
// the candidate colours: a 3-step sRGB grid inside the tone family, bright
const cands = [];
for (let r = 0; r < 256; r += 3) for (let g = 0; g < 256; g += 3) for (let b = 0; b < 256; b += 3) {
  const h = hex(Math.min(255, r + 1), Math.min(255, g + 1), Math.min(255, b + 1));
  if (svInside(h) < 0) continue;
  const c = { h, lab: hexToLab(h) };
  if (inTone(c)) cands.push(c);
}

// the 12 exactly as Meowdoku has them; only the made-up colours are chosen and moved
let pal = BASE.map((h) => ({ h, lab: hexToLab(h) }));
const nearest = (lab, skip) => {
  let d = Infinity;
  pal.forEach((p, i) => { if (i !== skip) d = Math.min(d, de2000(lab, p.lab)); });
  return d;
};
// then Meowdoku's own other colours, furthest first, while one is clearly different from the rest
const more = MEOWDOKU_MORE.map((h) => ({ h, lab: hexToLab(h), meowdoku: true })).filter(inTone);
while (pal.length < PALETTE_SIZE) {
  let best = null, bd = -1;
  for (const c of more) { if (pal.includes(c)) continue; const d = nearest(c.lab, -1); if (d > bd) { bd = d; best = c; } }
  if (!best || bd < MEOWDOKU_MIN) break;
  pal.push(best);
}
const FIXED = pal.length;     // the 12 and Meowdoku's own extras never move
// grow to PALETTE_SIZE, each new colour the candidate furthest from the rest
while (pal.length < PALETTE_SIZE) {
  let best = null, bd = -1;
  for (const c of cands) { const d = nearest(c.lab, -1); if (d > bd) { bd = d; best = c; } }
  pal.push(best);
}
// improve: move the new colour with the closest neighbour to where its nearest distance is largest
for (let pass = 0; pass < 120; pass++) {
  const near = pal.map((p, i) => nearest(p.lab, i));
  const order = near.map((d, i) => [d, i]).filter(([, i]) => i >= FIXED).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  let moved = false;
  for (const i of order.slice(0, 6)) {
    let best = null, bd = near[i];
    for (const c of cands) { const d = nearest(c.lab, i); if (d > bd + 0.05) { bd = d; best = c; } }
    if (best) { pal[i] = best; moved = true; break; }
  }
  if (!moved) break;
}

// farthest-first order from colour 0, the 12 first, so the first k colours are spread for any k
const ORDER = [0];
while (ORDER.length < pal.length) {
  let best = -1, bd = -1;
  pal.forEach((p, i) => {
    if (ORDER.includes(i)) return;
    if (ORDER.length < BASE.length && i >= BASE.length) return;
    const d = Math.min(...ORDER.map((j) => de2000(p.lab, pal[j].lab)));
    if (d > bd) { bd = d; best = i; }
  });
  ORDER.push(best);
}
const minAmong = (idx) => {
  let d = Infinity;
  for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) d = Math.min(d, de2000(pal[idx[a]].lab, pal[idx[b]].lab));
  return d;
};

const baseMin = minAmong(BASE.map((_, i) => i));
const newNear = Math.min(...pal.map((p, i) => (i < BASE.length ? Infinity : nearest(p.lab, i))));
if (pal.some((p, i) => i < BASE.length && p.h !== BASE[i])) throw new Error('one of the Meowdoku 12 moved');
if (new Set(pal.map((p) => p.h)).size !== pal.length) throw new Error('a colour appears twice in the palette');
console.log(`the Meowdoku 12 (exact): closest pair ${baseMin.toFixed(1)}`);
console.log(`${pal.length}-colour palette: closest pair ${minAmong(pal.map((_, i) => i)).toFixed(1)}; every new colour at least ${newNear.toFixed(1)} from every other`);
console.log('closest pair among the colours a pond with k patches uses:');
console.log('  ' + [4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 23, 24].map((k) => `k=${k}: ${minAmong(ORDER.slice(0, k)).toFixed(1)}`).join('  '));
console.log('tone of every colour (lightness, chroma, hue, HSV saturation / brightness; inside = how far inside the family of the 12, L–C and S–V):');
pal.forEach((p, i) => { const [s, v] = hsv(p.h); console.log(`  ${String(i).padStart(2)} ${p.h} L ${p.lab[0].toFixed(0).padStart(3)} C ${chroma(p.lab).toFixed(0).padStart(3)} h ${hueOf(p.lab).toFixed(0).padStart(3)}  S ${(100 * s).toFixed(0).padStart(3)} V ${(100 * v).toFixed(0).padStart(3)}  inside ${toneInside(p.lab).toFixed(1).padStart(5)} / ${svInside(p.h).toFixed(1).padStart(5)}${i < BASE.length ? '  Meowdoku 12' : p.meowdoku ? '  Meowdoku, other palettes' : '  new'}`); });
{
  const pairs = [];
  for (let i = 0; i < pal.length; i++) for (let j = i + 1; j < pal.length; j++) pairs.push([de2000(pal[i].lab, pal[j].lab), i, j]);
  pairs.sort((a, b) => a[0] - b[0]);
  console.log('closest pairs: ' + pairs.slice(0, 6).map(([d, i, j]) => `${pal[i].h}/${pal[j].h} ${d.toFixed(1)}`).join('  '));
}
console.log('palette:', pal.map((p, i) => `${i}:${p.h}`).join('  '));

if (process.argv.includes('--write')) {
  const DIST = pal.map((p) => pal.map((q) => Math.round(de2000(p.lab, q.lab) * 10) / 10));
  writeFileSync(resolve(HERE, '../../src/palette.js'), `/* Domino Path — the patch palette. GENERATED by tools/colours/build_palette.mjs; do not edit.
   ${pal.length} colours: 0–11 are Meowdoku's client-default 12, exact; ${FIXED > BASE.length ? `${BASE.length}–${FIXED - 1} are from its other palettes; ` : ''}${FIXED}–${pal.length - 1} are
   grown in its tone, bright, as far apart as CIEDE2000 allows (closest pair ${minAmong(pal.map((_, i) => i)).toFixed(1)}; the 12's own ${baseMin.toFixed(1)}).
   MIRRORS the .tint-N block in styles.css (also written by the tool).
   ORDER = farthest-first: a pond with k patches uses ORDER's first k.
   DIST = CIEDE2000 between every two colours. */
export const PALETTE = ${JSON.stringify(pal.map((p) => p.h))};
export const ORDER = ${JSON.stringify(ORDER)};
export const DIST = ${JSON.stringify(DIST)};
`);
  const cssFile = resolve(HERE, '../../src/styles.css');
  const css = readFileSync(cssFile, 'utf8');
  const start = css.indexOf('/* Reed-patch tints');
  const end = css.indexOf('* { box-sizing: border-box; }');
  if (start < 0 || end < 0) throw new Error('tint block not found in styles.css');
  const block = `/* Reed-patch tints — GENERATED by tools/colours/build_palette.mjs (src/palette.js):
   ${pal.length} colours, one per patch, every two clearly different. 0–11 are
   Meowdoku's client-default 12, exact; then Meowdoku's own other colours, then
   bright ones grown in its tone. The art team replaces them through that tool. */
${pal.map((p, i) => `.tint-${i}${' '.repeat(i < 10 ? 2 : 1)}{ --tint: ${p.h}; }`).join('\n')}

`;
  writeFileSync(cssFile, css.slice(0, start) + block + css.slice(end));
  console.log('wrote src/palette.js and the .tint block in src/styles.css');
}
