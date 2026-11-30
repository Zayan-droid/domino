/* The v4 acceptance tests (DIFFICULTY_V4.md, "Acceptance tests") on a v4 bank.
   -----------------------------------------------------------------------------
   usage: node tools/test/v4_acceptance.mjs <file> [--sample k]
     <file>  a builder output (tools/build/.out/<recipe>.json) or a bank module
             (src/bank.js, src/lateBank.js). Only entries with `v4` are tested.

   Checks, per entry:
     - classify gives the same result twice (deterministic)
     - it passes every gate of its own rank, under all 8 turns, at that rank
     - rank 1 has no stuck moments
     - with its pre-pad down it still passes the rank below and the P minimum
     - no more two-cell patches than the ladder deals
   and per class (rank + size, one file): tier H holds 30 % (rounded).
   The one-route proofs are tools/late/verify_late.mjs and build_banks.mjs --verify;
   strict mode and the play log are checked in the game. */

import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { classify, measure, prePadHolds, levelOf, twoCellOf, TWO_CELL_MAX, H_SHARE } from '../lib/criteria.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node tools/test/v4_acceptance.mjs <file> [--sample k]'); process.exit(2); }
const i = process.argv.indexOf('--sample');
const SAMPLE = i > 0 ? +process.argv[i + 1] : 0;

/* [{ where, n, late, e }] from either file shape */
const jobs = [];
if (file.endsWith('.json')) {
  const j = JSON.parse(readFileSync(resolve(file), 'utf8'));
  const late = j.late ?? j.bankFile === 'lateBank';
  for (const [k, list] of Object.entries(j.entries)) list.forEach((e, x) => jobs.push({ where: `${k} #${x}`, n: j.n, late, e }));
} else {
  const m = await import(pathToFileURL(resolve(file)).href);
  const late = !!m.LATE_BANK;
  for (const [k, list] of Object.entries(m.LATE_BANK ?? m.BANK)) list.forEach((e, x) => jobs.push({ where: `${k} #${x}`, n: +k.split('_')[0], late, e }));
  (m.LATE_SUPER ?? []).forEach((e, x) => jobs.push({ where: `super #${x}`, n: e.n, late: true, e }));
}
const v4 = jobs.filter((j) => j.e.v4);
console.log(`${file}: ${v4.length} v4 entries of ${jobs.length}`);
if (!v4.length) process.exit(0);
const tested = SAMPLE ? v4.filter((_, x) => x % Math.max(1, Math.floor(v4.length / SAMPLE)) === 0) : v4;

const fails = [];
const t0 = Date.now();
for (const { where, n, late, e } of tested) {
  const level = levelOf(n, e);
  const rank = e.v4[0];
  const a = classify(level, { late }), b = classify(level, { late });
  if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(`${where}: classify is not deterministic`);
  if (!a.ok) fails.push(`${where}: fails ${a.failed.join(', ')}`);
  else if (a.rank !== rank) fails.push(`${where}: rank ${a.rank}, filed ${rank}`);
  if (rank === 1 && measure(level)?.S) fails.push(`${where}: rank 1 with stuck moments`);
  if (e.pc && !prePadHolds(level, e.pc, rank)) fails.push(`${where}: pre-pad breaks the rank below`);
  if (twoCellOf(level) > TWO_CELL_MAX(n, late)) fails.push(`${where}: ${twoCellOf(level)} two-cell patches`);
}

// tier H per class: rank + size, over the whole file
const classes = {};
for (const { n, e } of v4) (classes[`${n}×${n} rank ${e.v4[0]}`] ||= []).push(e);
for (const [c, list] of Object.entries(classes)) {
  const h = list.filter((e) => e.th).length, want = Math.round(list.length * H_SHARE);
  if (h !== want) fails.push(`${c}: ${h} tier H of ${list.length}, want ${want}`);
}

for (const f of fails.slice(0, 40)) console.log('  ' + f);
console.log(fails.length
  ? `${fails.length} FAILED (${tested.length} entries tested, ${((Date.now() - t0) / 1000).toFixed(0)} s)`
  : `all ${tested.length} entries pass: deterministic, own gates under 8 turns, rank 1 never stuck, pre-pad holds, two-cell caps; tier H = 30 % in ${Object.keys(classes).length} classes  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fails.length ? 1 : 0);
