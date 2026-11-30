/* Writes the opening, src/openingBank.js: ponds 1–25, the same boards for every
   player, dealt before the ladder's banks (Zayan, 2026-11-28: "use 3x3 for the
   first 3 levels and 4x4 for the next 5 levels and rework the curve for the
   first 25"; the slower climb to 7×7 and the gentle ramp to R3 were his picks).
   -----------------------------------------------------------------------------
   usage: node tools/build/install_opening.mjs [--dry]

   CURVE is the whole design: a size and a slot rank per pond.
     - 3×3 ponds come from an exhaustive search of every 3×3 pond (patches of
       two or more cells, three or four patches, every frog and flower): one
       route from the first frame — with at most one locked pad, as the banks'
       ponds have, only where the route is the longer one — Basics only, a full
       hop in every patch the route uses, and no board the tutorial already
       showed (tutorialLessons.js).
     - 4×4 to 7×7 ponds are taken from the ladder's banks (src/bank.js), which
       already hold them to the v4 gates: lightest first — fewest pads to find,
       then the lowest v4 Score, fewest patches, shortest route — spread over
       the lighter part of each bank so a stretch of one size still climbs. R1
       leaves out tier H, and no board with more than one two-cell patch.
       The ladder never deals these boards again (src/ladder.js pool).
   Every pond is re-checked before anything is written: the one-route proof with
   its locked pads down, the rank by grade.mjs, every locked pad on the route,
   a full hop in every patch the route uses, and from 4×4 criteria.mjs classify
   under all 8 turns at the v4 class of its slot. One failure and nothing is
   written. */

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { puzzleId } from '../lib/board.mjs';
import { provesOneRoute, minimalRoutes } from '../lib/route.mjs';
import { grade } from '../lib/grade.mjs';
import { lockedErrors } from '../lib/pins.mjs';
import { classify, levelOf } from '../lib/criteria.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const src = (f) => import(pathToFileURL(resolve(HERE, '../../src', f)).href);
const { BANK } = await src('bank.js');
const { LESSONS } = await src('tutorialLessons.js');
const DRY = process.argv.includes('--dry');
const OUT = resolve(HERE, '../../src/openingBank.js');

/* size, slot rank (R1 See it · R2 Think ahead · R3 Think ahead tier H) */
const CURVE = [
  [3, 1], [3, 1], [3, 1],                         //  1– 3  3×3
  [4, 1], [4, 1], [4, 1], [4, 1], [4, 1],         //  4– 8  4×4
  [5, 1], [5, 1],                                 //  9–10  5×5, the hearts arrive on 9
  [5, 2], [5, 2], [5, 2], [5, 2], [5, 2],         // 11–15  5×5, Think ahead
  [6, 2], [6, 2], [6, 2], [6, 2], [6, 2],         // 16–20  6×6
  [6, 3], [6, 2],                                 // 21–22  the first R3, then a breather
  [7, 2], [7, 3], [7, 3],                         // 23–25  7×7, as the ladder from 26
];
const SPREAD = 0.35;  // bank picks come from the lightest 35 % of each bank

const toFind = (e) => e.s.length - new Set([...e.a, ...e.p, e.f, e.w]).size;
const twoCell = (e) => [...new Set(e.g)].filter((ch) => [...e.g].filter((x) => x === ch).length === 2).length;
const weight = (e) => [toFind(e), e.v4?.[2] ?? 0, new Set(e.g).size, e.s.length];
const lighter = (a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return a.id < b.id ? -1 : 1; };

/* ------------------------------------------------------------- 3×3 ponds */
function threes() {
  const n = 3, N = 9;
  const rc = (i) => [(i / n) | 0, i % n];
  const adj = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
  const parts = [];
  const g = new Array(N).fill(0);
  (function rec(i, max) {
    if (i === N) { parts.push(g.slice()); return; }
    for (let v = 0; v <= max + 1; v++) { g[i] = v; rec(i + 1, Math.max(max, v)); }
  })(1, 0);
  const connected = (cells) => {
    const seen = new Set([0]); const q = [0];
    while (q.length) { const a = cells[q.pop()]; cells.forEach((b, j) => { if (!seen.has(j) && adj(a, b)) { seen.add(j); q.push(j); } }); }
    return seen.size === cells.length;
  };
  const taught = new Set(LESSONS.map((l) => puzzleId(l.pond)));
  const out = [];
  for (const p of parts) {
    const regions = [];
    p.forEach((v, i) => (regions[v] ||= []).push(rc(i)));
    if (regions.length < 3 || regions.length > 4 || !regions.every((c) => c.length >= 2 && connected(c))) continue;
    const id = puzzleId({ n, regions });
    if (taught.has(id)) continue;
    for (let f = 0; f < N; f++) for (let w = 0; w < N; w++) {
      if (f === w) continue;
      const F = rc(f), W = rc(w);
      const level = { n, regions, anchors: [F, W], start: F, goal: W };
      const res = minimalRoutes(level, [F, W], { limit: 12 });
      if (!res) continue;
      for (const route of res.routes) {
        // a full hop in every patch the route uses
        const per = new Map();
        for (const i of route) { const k = p[i]; per.set(k, (per.get(k) ?? 0) + 1); }
        if ([...per.values()].some((c) => c !== 2)) continue;
        // no locked pad when the route is the only one; else one, on a longer route
        const pins = res.routes.length === 1 ? [[]] : route.length > 4 ? route.filter((i) => i !== f && i !== w).map((i) => [i]) : [];
        for (const pin of pins) {
          if (pin.length) {
            const one = minimalRoutes(level, [F, W, ...pin.map(rc)], { limit: 2 });
            if (!one || one.routes.length !== 1 || one.routes[0].join() !== route.join()) continue;
          }
          const lv = { ...level, solution: route.map(rc), lilies: [W, ...pin.map(rc)] };
          const gr = grade(lv);
          if (!gr || gr.r !== 1) continue;
          out.push({ n, g: p.map((v) => v.toString(36)).join(''), a: [f, w], p: [w, ...pin], s: [...route].sort((a, b) => a - b), f, w, r: 1, x: 0, v4: [1, 0, 0], id });
        }
      }
    }
  }
  // pond 1 the shortest route on the fewest patches; pond 2 another short one,
  // its frog and flower elsewhere; pond 3 the first longer route
  out.sort((a, b) => a.s.length - b.s.length || a.p.length - b.p.length || new Set(a.g).size - new Set(b.g).size
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : a.f - b.f || a.w - b.w));
  const one = out.find((e) => e.s.length === 4 && e.p.length === 1);
  const two = out.find((e) => e.s.length === 4 && e.p.length === 1 && e.id !== one.id && e.f !== one.f && e.w !== one.w);
  const three = out.find((e) => e.s.length === 6 && e.id !== one.id && e.id !== two.id);
  return [one, two, three];
}

/* -------------------------------------------------------------- bank picks */
function bankPicks(n, r, count) {
  const list = (BANK[`${n}_${r}`] ?? [])
    .filter((e) => (r !== 1 || !e.th) && twoCell(e) <= 1)
    .sort(lighter);
  if (list.length < count) throw new Error(`${n}_${r}: ${list.length} boards, ${count} wanted`);
  const top = Math.max(count, Math.floor(list.length * SPREAD));
  return Array.from({ length: count }, (_, i) => list[count === 1 ? 0 : Math.round((i * (top - 1)) / (count - 1))]);
}

const opening = [];
const three = threes();
const wanted = new Map();
for (const [n, r] of CURVE) if (n > 3) wanted.set(`${n}_${r}`, (wanted.get(`${n}_${r}`) ?? 0) + 1);
const picks = new Map([...wanted].map(([k, c]) => [k, bankPicks(+k.split('_')[0], +k.split('_')[1], c)]));
let t = 0;
for (const [n, r] of CURVE) opening.push(n === 3 ? three[t++] : { n, ...picks.get(`${n}_${r}`).shift() });

/* ------------------------------------------------------------------ checks */
const fails = [];
opening.forEach((e, k) => {
  const L = k + 1;
  const [n, r] = CURVE[k];
  const say = (m) => fails.push(`pond ${L} (${n}×${n} R${r}, ${e?.id}): ${m}`);
  if (!e) { say('no board'); return; }
  const lv = levelOf(n, e);
  if (provesOneRoute(lv, [...lv.anchors, ...lv.lilies], lv.solution, { budget: 20_000_000 }) !== true) say('one-route proof');
  // slot R1 is solved by Basics; R2 and R3 (Think ahead, tier H for R3) need a
  // Pairs or a Short check (grade 2–3), the v4 class Think ahead
  const gr = grade(lv);
  if (!gr || (r === 1 ? gr.r !== 1 : gr.r < 2 || gr.r > 3)) say(`graded ${gr ? 'R' + gr.r : 'unsolved'}`);
  if (r === 3 && !e.th) say('an R3 slot without tier H');
  for (const m of lockedErrors(lv, lv.lilies)) say(m);
  const owner = new Map(); [...e.g].forEach((ch, i) => owner.set(i, ch));
  const per = new Map(); for (const i of e.s) per.set(owner.get(i), (per.get(owner.get(i)) ?? 0) + 1);
  if ([...per.values()].some((c) => c !== 2)) say('a patch on the route without a full hop');
  if (n >= 4) {
    const c = classify(lv);
    const want = r === 1 ? 1 : 2;
    if (!c.ok || c.m?.R !== want) say(`classify ${c.ok ? 'class ' + c.m?.R : c.failed.join(',')}`);
  }
});
if (new Set(opening.map((e) => e?.id)).size !== opening.length) fails.push('a board is used twice');

console.log(' L  size rank  find patches route  id');
opening.forEach((e, k) => e && console.log(`${String(k + 1).padStart(2)}  ${e.n}×${e.n}  R${e.r}    ${String(toFind(e)).padStart(2)}    ${String(new Set(e.g).size).padStart(2)}     ${String(e.s.length).padStart(2)}   ${e.id}`));
if (fails.length) { console.error('\nNOT WRITTEN:\n  ' + fails.join('\n  ')); process.exit(1); }

const body = opening.map((e, k) => {
  const { n, g, a, p, s, f, w, r, x, v4, id, th } = e;
  return `  ${JSON.stringify({ n, g, a, p, s, f, w, r, x, v4, id, ...(th ? { th } : {}) })}, // ${k + 1}  ${n}×${n} R${r}`;
}).join('\n');
const file = `/* GENERATED by tools/build/install_opening.mjs — never hand-edit.
   The opening: ponds 1–25, the same boards for every player, dealt before the
   ladder's banks (src/ladder.js FIXED_TO). Fields as src/bank.js, plus n. */
export const OPENING = [
${body}
];
`;
if (DRY) console.log('\n--dry: nothing written');
else { writeFileSync(OUT, file); console.log(`\nwrote ${OUT}`); }
