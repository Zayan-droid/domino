/* How many dealt ponds pass the v3 criteria (tools/lib/criteria.mjs), per bank.
   A report, not a gate: it fails nothing. The verifiers (build_banks.mjs --verify,
   tools/late/verify_late.mjs) will gate on the same criteria.mjs once the v3 banks
   are built (BUILDER_V3_PLAN.md).
   usage: node tools/build/v3_report.mjs [--bank path] [--late path] [--sample k]

   Classes are read from where an entry is filed: bank.js 6_3 7_3 → R3, 6_4 7_4 →
   R4 (ponds 1–50, no G gate); lateBank.js 8_3 → R3, 8_4 → R4 or R4-H (tier h),
   9_4 → R4-H, 9_5 and LATE_SUPER → R5 (from pond 51, G is a gate). Banks that are
   not dealt (late 7×7, early 8×8, old R5) are left out. */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { measure, judge, levelOf, GATE, VERSION } from '../lib/criteria_v3.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };

const EARLY = { '6_3': 'R3', '6_4': 'R4', '7_3': 'R3', '7_4': 'R4' };
const LATE = { '8_3': 'R3', '8_4': 'R4', '9_4': 'R4H', '9_5': 'R5' };

if (!isMainThread) {
  parentPort.on('message', (jobs) => parentPort.postMessage(jobs.map((j) => {
    const m = measure(levelOf(j.n, j.e));
    return { group: j.group, ...(m ? judge(m, j.n, j.cls, { late: j.late }) : { ok: false, failed: ['solve'] }) };
  })));
} else {
  const t0 = Date.now();
  const sample = +arg('--sample', 0);
  const pick = (list) => (!sample || list.length <= sample ? list : Array.from({ length: sample }, (_, i) => list[Math.floor((i * list.length) / sample)]));
  const bank = await import(pathToFileURL(resolve(arg('--bank', resolve(HERE, '../../src/bank.js')))).href);
  const late = await import(pathToFileURL(resolve(arg('--late', resolve(HERE, '../../src/lateBank.js')))).href);
  const jobs = [];
  for (const [k, cls] of Object.entries(EARLY)) pick(bank.BANK[k] ?? []).forEach((e) => jobs.push({ group: `ponds 1–50  ${k} → ${k[0]}×${k[0]} ${cls}`, n: +k[0], cls, late: false, e }));
  for (const [k, base] of Object.entries(LATE)) {
    pick(late.LATE_BANK[k] ?? []).forEach((e) => {
      const cls = k === '8_4' && e.h ? 'R4H' : base;
      jobs.push({ group: `51+         ${k}${cls === 'R4H' && k === '8_4' ? 'H' : ''} → ${k[0]}×${k[0]} ${cls}`, n: +k[0], cls, late: true, e });
    });
  }
  pick(late.LATE_SUPER ?? []).forEach((e) => jobs.push({ group: '51+         super → 9×9 R5', n: 9, cls: 'R5', late: true, e }));

  const W = Math.max(2, cpus().length - 2);
  const parts = Array.from({ length: W }, (_, w) => jobs.filter((_, j) => j % W === w));
  const res = (await Promise.all(parts.map((p) => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    w.on('message', (r) => { ok(r); w.terminate(); });
    w.on('error', bad);
    w.postMessage(p);
  })))).flat();

  console.log(`v3 criteria (${VERSION}) — gate lines ${GATE.join(' ')}; G from pond 51 only\n`);
  const groups = [...new Set(jobs.map((j) => j.group))];
  for (const g of groups) {
    const rs = res.filter((r) => r.group === g);
    const pass = rs.filter((r) => r.ok).length;
    const fails = {};
    rs.forEach((r) => r.failed.forEach((f) => { fails[f] = (fails[f] ?? 0) + 1; }));
    const worst = Object.entries(fails).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([f, c]) => `${f} ${Math.round((100 * c) / rs.length)}%`).join(', ');
    console.log(`  ${g.padEnd(32)} ${String(pass).padStart(4)} / ${String(rs.length).padEnd(4)} pass (${String(Math.round((100 * pass) / Math.max(1, rs.length))).padStart(3)}%)   most failed: ${worst || '—'}`);
  }
  console.log(`\n${res.filter((r) => r.ok).length} of ${res.length} dealt ponds pass v3  (${((Date.now() - t0) / 1000).toFixed(0)} s, report only)`);
}
