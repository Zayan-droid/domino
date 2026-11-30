/* Colour every pond in every bank the way the board does (src/tints.js) and check
   that no two patches on a board share a colour, and how close the closest two
   colours on a board — and the closest two TOUCHING patches — come.
   usage: node tools/colours/check_tints.mjs        (exits 1 if any board repeats a colour) */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const load = (f) => import(pathToFileURL(resolve(HERE, '../../src', f)).href);
const { regionTints, regionAdjacency, tintDistance } = await load('tints.js');

const sets = [];
const add = (name, list, nOf) => sets.push({ name, list, nOf });
const B = await load('bank.js');
const LB = await load('lateBank.js');
const sizeOfKey = (k) => Number(k.split('_').at(-2));
for (const [k, list] of Object.entries(B.BANK)) add(`bank ${k}`, list, () => sizeOfKey(k));
for (const [k, list] of Object.entries(B.SPECIAL_BANK ?? {})) add(`special ${k}`, list, () => sizeOfKey(k));
for (const [k, list] of Object.entries(B.VARIETY_BANK ?? {})) add(`variety ${k}`, list, () => sizeOfKey(k));
add('super (old)', B.SUPER_BANK, (e) => e.n ?? 9);
for (const [k, list] of Object.entries(LB.LATE_BANK)) add(`late ${k}`, list, () => Number(k.split('_')[0]));
add('late super', LB.LATE_SUPER, (e) => e.n);
add('playtest', (await load('playtestBank.js')).PLAYTEST, (e) => e.n);
add('experiment', (await load('experimentBank.js')).EXPERIMENT, (e) => e.n);
add('10×10 set', (await load('tenBank.js')).TEN, (e) => e.n);

function level(e, n) {
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push([(i / n) | 0, i % n]); });
  return { n, regions: regions.filter(Boolean) };
}

let repeats = 0, total = 0, worstAll = Infinity, worstTouch = Infinity, slowest = 0;
const hist = {};
for (const { name, list, nOf } of sets) {
  let sAll = Infinity, sTouch = Infinity, maxK = 0;
  for (const e of list) {
    const lv = level(e, nOf(e));
    const t0 = performance.now();
    const t = regionTints(lv);
    slowest = Math.max(slowest, performance.now() - t0);
    total++;
    const k = lv.regions.length;
    maxK = Math.max(maxK, k);
    if (new Set(t).size !== k) repeats++;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) sAll = Math.min(sAll, tintDistance(t[i], t[j]));
    const adj = regionAdjacency(lv);
    let mt = Infinity;
    adj.forEach((s, i) => s.forEach((j) => { mt = Math.min(mt, tintDistance(t[i], t[j])); }));
    sTouch = Math.min(sTouch, mt);
    const b = Math.floor(mt / 5) * 5;
    hist[b] = (hist[b] ?? 0) + 1;
  }
  worstAll = Math.min(worstAll, sAll); worstTouch = Math.min(worstTouch, sTouch);
  console.log(`${name.padEnd(18)} ${String(list.length).padStart(5)} ponds, up to ${String(maxK).padStart(2)} patches: closest colours ${sAll.toFixed(1)}, closest touching ${sTouch.toFixed(1)}`);
}
console.log(`\n${total} ponds: ${repeats} with a repeated colour. Closest two colours on any board ${worstAll.toFixed(1)}; closest two touching patches ${worstTouch.toFixed(1)} (CIEDE2000).`);
console.log('closest touching pair per pond: ' + Object.keys(hist).map(Number).sort((a, b) => a - b).map((b) => `${b}-${b + 5}: ${hist[b]}`).join('  '));
console.log(`slowest board to colour: ${slowest.toFixed(1)} ms`);
process.exit(repeats ? 1 : 0);
