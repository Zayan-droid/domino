/* How today's banks look under the v4 criteria (tools/lib/criteria.mjs), per bank.
   -----------------------------------------------------------------------------
   usage: node tools/build/v4_report.mjs [--sample k] [--no-turns] [--json out.json]

   Rollout step 2 of DIFFICULTY_V4.md: for every pond, the v4 rank, P, L, D and
   Score, and whether it passes the gates of the v4 rank its slot stands for
   (n_1 See it, n_2 and n_3 Think ahead, n_4 Work it out, n_5 Boss; the late banks
   the same from pond 51). Measured on the pond as dealt, no pre-pad. --sample k
   spreads k ponds through each bank; --no-turns skips the 8-symmetry check. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { classify, judge, measure, levelOf, twoCellOf, VERSION } from '../lib/criteria.mjs';
import { median } from '../depth/trace.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const load = (f) => import(pathToFileURL(resolve(HERE, '../../src', f)).href);
const { BANK } = await load('bank.js');
const { LATE_BANK, LATE_SUPER } = await load('lateBank.js');

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const SAMPLE = +arg('--sample', 0);
const TURNS = !process.argv.includes('--no-turns');
const JSON_OUT = arg('--json', null);

/** The v4 rank a slot stands for: R1 1, R2/R3 2, R4 3, R5 4. */
const rankOfSlot = (r) => (r <= 1 ? 1 : r <= 3 ? 2 : r === 4 ? 3 : 4);

const banks = [];
for (const [k, list] of Object.entries(BANK)) {
  const [n, r] = k.split('_').map(Number);
  banks.push({ name: k, n, rank: rankOfSlot(r), late: false, list });
}
for (const [k, list] of Object.entries(LATE_BANK)) {
  const [n, r] = k.split('_').map(Number);
  if (n < 8) continue;   // late 7×7 banks are no longer dealt (every late pond is 8×8 or 9×9)
  banks.push({ name: 'L' + k, n, rank: rankOfSlot(r), late: true, list });
}
banks.push({ name: 'Lsuper', n: 9, rank: 4, late: true, list: LATE_SUPER });

const pick = (list) => {
  if (!SAMPLE || SAMPLE >= list.length) return list;
  return Array.from({ length: SAMPLE }, (_, i) => list[Math.floor((i * list.length) / SAMPLE)]);
};
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
const f2 = (x) => (x == null ? '-' : (+x).toFixed(2));

console.log(`v4 criteria (${VERSION}) on today's banks${SAMPLE ? `, ${SAMPLE} per bank` : ''}${TURNS ? '' : ', no symmetry check'}\n`);
console.log('bank      ponds  slot→rank  got rank 1/2/3/4/none   med P   med L  med D  med Score   pass  most common failing lines');
const rows = [];
for (const b of banks) {
  const t0 = Date.now();
  const list = pick(b.list);
  const got = [0, 0, 0, 0, 0];
  const why = {};
  const P = [], L = [], D = [], Sc = [];
  let pass = 0;
  for (const e of list) {
    const level = levelOf(b.n, e);
    const m = measure(level);
    got[m?.R ?? 0]++;
    if (m) { P.push(m.P); L.push(m.L); D.push(m.D); Sc.push(m.score); }
    let failed = judge(m, b.n, b.rank, { late: b.late, twoCell: twoCellOf(level) }).failed;
    if (!failed.length && TURNS) {
      const c = classify(level, { late: b.late });
      failed = c.failed;
    }
    if (!failed.length) pass++;
    for (const w of failed) why[w] = (why[w] ?? 0) + 1;
  }
  const top = Object.entries(why).sort((a, c) => c[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${pct(v, list.length)}`).join(', ');
  const row = {
    bank: b.name, ponds: list.length, rank: b.rank, got: { 1: got[1], 2: got[2], 3: got[3], 4: got[4], none: got[0] },
    medP: median(P), medL: median(L), medD: median(D), medScore: median(Sc), pass, passShare: list.length ? pass / list.length : 0, why,
  };
  rows.push(row);
  console.log(`${b.name.padEnd(9)} ${String(list.length).padStart(5)}  ${String(b.rank).padStart(9)}  ${[got[1], got[2], got[3], got[4], got[0]].join('/').padEnd(20)}`
    + `${String(median(P)).padStart(6)}  ${String(median(L)).padStart(6)}  ${f2(median(D)).padStart(5)}  ${String(median(Sc)).padStart(9)}  ${pct(pass, list.length).padStart(5)}  ${top || '—'}`
    + `   (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
if (JSON_OUT) { writeFileSync(JSON_OUT, JSON.stringify({ criteria: VERSION, sample: SAMPLE, turns: TURNS, rows }, null, 1)); console.log(`\nwrote ${JSON_OUT}`); }
