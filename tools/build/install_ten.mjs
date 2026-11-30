/* Puts a finished 10×10 build into the developer-mode set, src/tenBank.js.
   -----------------------------------------------------------------------------
   usage: node tools/build/install_ten.mjs [tools/build/.out/ten.json] [--dry]

   The 10×10 R4-H and R5 ponds (recipe `ten`, src/lateRules.js V4_P_RANGE_10) are
   played only from Home's "10×10 ponds" tester button (developer mode); the
   ladder never deals 10×10, so this never touches bank.js or lateBank.js.
   Every pond is re-checked before anything is written, as verify_late.mjs checks
   a late-bank entry:
     - the route keeps the rules: a full hop in every patch it uses, induced, one
       piece, frog to flower, no 2×2; every locked pad is on it;
     - the one-route proof passes at full budget (with the pre-pad down too);
     - criteria.mjs classify passes it at its own rank under all 8 turns, late,
       and that rank is its slot's (Work it out → R4-H, Boss → R5); its pre-pad
       keeps the rank below;
     - at most 24 patches (no colour repeats) and 9 two-cell patches.
   One failure and nothing is written. The old set is copied to legacy/ten-banks/
   first. The set is dealt R4-H, R5, R4-H, R5 …, each class in its build order
   (Score lowest first). */

import { readFileSync, writeFileSync, renameSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, basename } from 'node:path';
import { nbrIdx, components } from '../lib/board.mjs';
import { provesOneRoute } from '../lib/route.mjs';
import { lockedErrors } from '../lib/pins.mjs';
import { classify, levelOf, prePadHolds, TWO_CELL_MAX, RANK_NAMES } from '../lib/criteria.mjs';
import { RECIPES } from './recipes.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rules = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const file = args.find((a) => a.endsWith('.json')) ?? resolve(HERE, '.out/ten.json');
const OUT = resolve(HERE, '../../src/tenBank.js');
const KEEP = resolve(HERE, '../../legacy/ten-banks');

const j = JSON.parse(readFileSync(resolve(file), 'utf8'));
if (j.recipe !== 'ten' || j.n !== 10) throw new Error(`${file}: not a 10×10 build (recipe ${j.recipe}, n ${j.n})`);
if (basename(file).includes('.sample.')) console.warn(`warning: ${file} is a trial (--sample) build`);
const n = 10;
// bank key → [label, v4 rank, slot rank]
const SLOT = { '10_4': ['R4-H', 3, 4], '10_5': ['R5', 4, 5] };
for (const [k, [name, rank]] of Object.entries(SLOT)) {
  const want = RECIPES.ten.classes[rank], got = j.entries[k]?.length ?? 0;
  if (got < want) console.warn(`warning: ${got} ${name} ponds in the build, the recipe wants ${want}`);
}

/** What is wrong with an entry's board, or null. */
function boardErrors(e, k) {
  if (e.v4[0] !== SLOT[k][1] || e.r !== SLOT[k][2]) return `filed under ${k} with rank ${e.v4[0]}, slot ${e.r}`;
  const lv = levelOf(n, e);
  const nb = nbrIdx(n);
  const on = new Set(e.s);
  for (const reg of lv.regions) {
    const flat = reg.map(([r, c]) => r * n + c);
    const inside = flat.filter((i) => on.has(i));
    if (inside.length === 1 || inside.length > 2) return 'a patch on the route without a full hop';
    if (inside.length === 2 && !nb[inside[0]].includes(inside[1])) return 'a hop whose pads do not touch';
    if (components(n, flat, nb).length !== 1) return 'a patch in pieces';
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if ([0, 1, n, n + 1].every((d) => on.has(r * n + c + d))) return 'the route closes a 2×2';
  if (components(n, e.s, nb).length !== 1) return 'the route is in pieces';
  if (e.s.some((i) => nb[i].filter((x) => on.has(x)).length > 2)) return 'the route is not induced';
  const ends = e.s.filter((i) => nb[i].filter((x) => on.has(x)).length === 1).sort((a, b) => a - b);
  if (ends.join() !== [e.f, e.w].sort((a, b) => a - b).join()) return 'the route does not run frog to flower';
  const wrong = lockedErrors(lv, lv.lilies);
  if (wrong.length) return wrong.join('; ');
  if (e.a.some((i) => !on.has(i))) return 'an anchor off the route';
  if (e.p[0] !== e.w) return 'the flower is not the first locked pad';
  const locked = [...lv.anchors, ...lv.lilies];
  if (provesOneRoute(lv, locked, lv.solution) !== true) return 'not proven one route';
  if (e.pc && provesOneRoute(lv, [...locked, ...e.pc.map((i) => [(i / n) | 0, i % n])], lv.solution) !== true) return 'not one route with the pre-pad down';
  if (lv.regions.length > rules.MAX_PATCHES) return `${lv.regions.length} patches, more than the ${rules.MAX_PATCHES} colours`;
  const two = lv.regions.filter((reg) => reg.length === 2).length;
  if (two > TWO_CELL_MAX(n, true)) return `${two} two-cell patches`;
  const c = classify(lv, { late: true });
  if (!c.ok) return `classify fails ${c.failed.join(', ')}`;
  if (c.rank !== e.v4[0]) return `classify says rank ${c.rank}, filed ${e.v4[0]}`;
  if (e.pc && !prePadHolds(lv, e.pc, e.v4[0])) return 'the pre-pad breaks the rank below';
  return null;
}

const byClass = {};
let bad = 0;
const t0 = Date.now();
for (const [k, list] of Object.entries(j.entries)) {
  if (!SLOT[k]) throw new Error(`${file}: unexpected key ${k}`);
  for (const [i, e] of list.entries()) {
    const why = boardErrors(e, k);
    const P = rules.padsToFind(e);
    const locked = e.s.length - P;
    const patches = new Set(e.g).size;
    const label = `${SLOT[k][0]} · ${RANK_NAMES[e.v4[0]]} · ${P} to find · ${locked} locked · ${patches} patches`;
    console.log(`  ${k} #${i}: ${why ? 'FAIL ' + why : 'ok'}  (${label})`);
    if (why) { bad++; continue; }
    (byClass[k] ||= []).push({ ...e, n, k: `10×10 ${label}` });
  }
}
console.log(`${bad ? bad + ' FAILED' : 'all pass'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
if (bad) process.exit(1);

// R4-H, R5, R4-H, R5 …: a tester meets both classes from the first ponds
const a = byClass['10_4'] ?? [], b = byClass['10_5'] ?? [];
const TEN = [];
for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) TEN.push(a[i]); if (b[i]) TEN.push(b[i]); }
const count = `${a.length} R4-H + ${b.length} R5`;
if (!TEN.length) { console.error('no ponds: src/tenBank.js left as it was'); process.exit(1); }
if (DRY) { console.log(`would write ${OUT}: ${count}`); process.exit(0); }

if (existsSync(OUT)) {
  mkdirSync(KEEP, { recursive: true });
  const was = readFileSync(OUT, 'utf8').match(/built (\d{4}-\d\d-\d\d)/)?.[1] ?? 'undated';
  copyFileSync(OUT, resolve(KEEP, `tenBank.${was}.${Date.now()}.js`));
}
writeFileSync(OUT + '.tmp', `/* Domino Path — 10×10 ponds for testers. GENERATED by tools/build/install_ten.mjs; do not edit.
   ${count}, built ${j.built.slice(0, 10)} with tools/build/build.mjs --recipe ten (criteria ${j.criteria},
   src/lateRules.js V4_P_RANGE_10): R4-H = Work it out with 35–38 pads to find, R5 = Boss with
   39–46; at most 24 patches, so no colour repeats. Every pond has exactly ONE route
   (tools/lib/route.mjs) and passes its rank under all 8 turns. Dealt R4-H, R5, R4-H, R5 …
   Same fields as lateBank.js v4 entries, plus n (size) and k (the tester label).
   Opened only from Home's "10×10 ponds" button in developer mode; the ladder never
   reads this file. */
export const TEN = ${JSON.stringify(TEN)};
`);
renameSync(OUT + '.tmp', OUT);
console.log(`wrote ${OUT}: ${count} (the old set is in legacy/ten-banks/)`);
