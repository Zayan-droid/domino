/* Domino Path — regrade every main-bank and Super Hard pond under the lab rule.
   Run:  node tools/lab/regrade_all.mjs
   For each pond: blank the patches the route does not cross, then grade it
   (a) with the blanking alone and (b) with "every patch holds a hop" known too.
   Prints old rank → new rank counts per board size. Reads only; writes nothing. */
import { BANK, SUPER_BANK } from '../../src/bank.js';
import { grade } from './grade_lab.mjs';

const rows = new Map();   // "n" -> { old: [..], blank: {old->new counts}, hop: {...} }
const hardest = [];
function one(e, n, src) {
  const cell = (i) => [(i / n) | 0, i % n];
  const owner = [...e.g].map((ch) => parseInt(ch, 36));
  const patches = [];
  owner.forEach((p, i) => (patches[p] ||= []).push(i));
  const route = new Set(e.s);
  const live = patches.map((cells) => cells.some((c) => route.has(c)));
  const lv = {
    n,
    regions: patches.filter((_, p) => live[p]).map((cells) => cells.map(cell)),
    anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell),
    start: cell(e.f), goal: cell(e.w),
    dry: owner.map((p, i) => (live[p] ? null : cell(i))).filter(Boolean),
  };
  const blank = grade(lv), hop = grade(lv, { hop: true });
  const row = rows.get(n) ?? rows.set(n, { blank: {}, hop: {} }).get(n);
  const k = (g) => `r${e.r}→${g ? 'r' + g.r : 'none'}`;
  row.blank[k(blank)] = (row.blank[k(blank)] ?? 0) + 1;
  row.hop[k(hop)] = (row.hop[k(hop)] ?? 0) + 1;
  if (hop) hardest.push({ src, n, old: e.r, r: hop.r, rating: hop.rating, steps: hop.steps.join() });
}
for (const [key, list] of Object.entries(BANK)) list.forEach((e, i) => one(e, Number(key.split('_')[0]), `${key}#${i}`));
SUPER_BANK.forEach((e, i) => one(e, e.n ?? 9, `super#${i}`));

const show = (o) => Object.keys(o).sort().map((k) => `${k}:${o[k]}`).join('  ');
for (const [n, row] of [...rows].sort((a, b) => a[0] - b[0])) {
  console.log(`\n${n}×${n}`);
  console.log('  blanked only      ', show(row.blank));
  console.log('  blanked + hop rule', show(row.hop));
}
const tally = {};
for (const h of hardest) tally['r' + h.r] = (tally['r' + h.r] ?? 0) + 1;
console.log('\nnew-rule ranks, all ponds:', show(tally), ' of', hardest.length);
hardest.sort((a, b) => b.rating - a.rating);
console.table(hardest.slice(0, 16));
