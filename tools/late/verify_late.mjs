/* Re-prove every late-bank entry (src/lateBank.js or --file x.js) — the gate
   before a deploy. Each entry must: follow the rules (full hop in every patch the
   route uses, induced, frog to flower, no 2×2), have every locked pad on the
   route, be proven the only route at full budget (also with its pre-pad down),
   carry the rank its locked share gives (R4-H at 25 % or less), leave at least
   the pond-51 floor of pads to find, and have no more than two 2-cell patches.
   A 9×9 entry (R5 and R4-H since 2026-11-12) is held to THE STANDARD instead
   (src/lateRules.js): re-graded by tools/lib/grade.mjs, its class must be the one
   it is filed under, with up to STANDARD_MAX_FORCED 2-cell patches.
   A v4 entry (one with `v4: [rank, L, score]`, DIFFICULTY_V4.md) is held to the
   v4 criteria instead: it passes every gate of its rank under all 8 turns
   (tools/lib/criteria.mjs classify), its pre-pad keeps the rank below, and it
   leaves the pond-51 floor of pads to find.
   usage: node tools/late/verify_late.mjs [--file path] */

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { cpus } from 'node:os';
import { nbrIdx, components } from '../lib/board.mjs';
import { provesOneRoute } from '../lib/route.mjs';
import { lockedErrors } from '../lib/pins.mjs';
import { grade } from '../lib/grade.mjs';
import { classify, prePadHolds, TWO_CELL_MAX } from '../lib/criteria.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rules = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);

function decode(n, e) {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
}

function check(n, e) {
  const lv = decode(n, e);
  const nb = nbrIdx(n);
  const on = new Set(e.s);
  for (const reg of lv.regions) {
    const inside = reg.map(([r, c]) => r * n + c).filter((i) => on.has(i));
    if (inside.length === 1 || inside.length > 2) return 'a patch on the route without a full hop';
    if (inside.length === 2 && !nb[inside[0]].includes(inside[1])) return 'a hop whose pads do not touch';
    if (components(n, reg.map(([r, c]) => r * n + c), nb).length !== 1) return 'a patch in pieces';
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if ([0, 1, n, n + 1].every((d) => on.has(r * n + c + d))) return 'the route closes a 2×2';
  if (components(n, e.s, nb).length !== 1) return 'the route is in pieces';
  if (e.s.some((i) => nb[i].filter((x) => on.has(x)).length > 2)) return 'the route is not induced';
  const ends = e.s.filter((i) => nb[i].filter((x) => on.has(x)).length === 1).sort((a, b) => a - b);
  if (ends.join() !== [e.f, e.w].sort((a, b) => a - b).join()) return 'the route does not run frog to flower';
  const wrong = lockedErrors(lv, lv.lilies);
  if (wrong.length) return wrong.join('; ');
  if (e.a.some((i) => !on.has(i))) return 'an anchor off the route';
  const locked = [...lv.anchors, ...lv.lilies];
  if (provesOneRoute(lv, locked, lv.solution) !== true) return 'not proven one route';
  if (e.pc) {
    if (e.pc.some((i) => !on.has(i))) return 'pre-pad off the route';
    if (provesOneRoute(lv, [...locked, ...e.pc.map((i) => [(i / n) | 0, i % n])], lv.solution) !== true) return 'not one route with the pre-pad down';
  }
  const two = lv.regions.filter((r) => r.length === 2).length;
  if (rules.padsToFind(e) < rules.floorPads(n, rules.LATE_FROM)) return `only ${rules.padsToFind(e)} pads to find`;
  if (rules.isV4(e)) {
    const c = classify(lv, { late: true });
    if (!c.ok) return `fails v4: ${c.failed.join(', ')}`;
    if (c.rank !== e.v4[0]) return `v4 rank ${c.rank}, filed ${e.v4[0]}`;
    if (e.pc && !prePadHolds(lv, e.pc, e.v4[0])) return 'pre-pad breaks the rank below';
    if (two > TWO_CELL_MAX(n, true)) return `${two} 2-cell patches`;
    return null;
  }
  if (n === rules.STANDARD_SIZE) {
    const gr = grade(lv);
    if (!gr) return 'the solver cannot finish it';
    const cls = rules.standardClass(e, n, gr.r);
    const filed = e.r === 5 ? 'R5' : e.r === 4 && e.h ? 'R4H' : `R${e.r}`;
    if (cls !== filed) return `meets ${cls ?? 'no standard'} (solver R${gr.r}, ${rules.padsToFind(e)} to find, ${(100 * rules.lockedShare(e)).toFixed(1)}% locked), filed ${filed}`;
    if (two > rules.STANDARD_MAX_FORCED) return `${two} 2-cell patches`;
    return null;
  }
  const share = rules.lockedShare(e);
  if (rules.rankOfShare(share) !== e.r) return `locked share ${(100 * share).toFixed(1)}% is R${rules.rankOfShare(share)}, filed R${e.r}`;
  if (!!e.h !== (e.r === 4 && share <= rules.R4H_SHARE + 1e-9)) return 'tier H does not match the share';
  if (two > 2) return 'more than two 2-cell patches';
  return null;
}

if (!isMainThread) {
  parentPort.on('message', (jobs) => parentPort.postMessage(jobs.map((j) => ({ where: j.where, bad: check(j.n, j.e) }))));
} else {
  const i = process.argv.indexOf('--file');
  const file = i > 0 ? resolve(process.argv[i + 1]) : resolve(HERE, '../../src/lateBank.js');
  const m = await import(pathToFileURL(file).href + `?t=${Date.now()}`);
  const jobs = [];
  for (const [k, list] of Object.entries(m.LATE_BANK)) list.forEach((e, j) => jobs.push({ where: `${k} #${j}`, n: +k.split('_')[0], e }));
  m.LATE_SUPER.forEach((e, j) => jobs.push({ where: `super #${j}`, n: e.n, e }));
  const W = Math.max(2, cpus().length - 2);
  const t0 = Date.now();
  const parts = Array.from({ length: W }, (_, w) => jobs.filter((_, j) => j % W === w));
  const res = (await Promise.all(parts.map((p) => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    w.on('message', (r) => { ok(r); w.terminate(); });
    w.on('error', bad);
    w.postMessage(p);
  })))).flat();
  const fails = res.filter((r) => r.bad);
  for (const f of fails.slice(0, 30)) console.log(`${f.where}: ${f.bad}`);
  console.log(fails.length ? `${fails.length} of ${res.length} late entries FAILED` : `all ${res.length} late entries proven: rule-valid, one route (also with the pre-pad), rank = locked share (9×9: the standard; v4 entries: the v4 criteria), floor met  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  process.exit(fails.length ? 1 : 0);
}
