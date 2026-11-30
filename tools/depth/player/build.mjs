/* Builds the Pond Tracer Player page, or with --width the Pond Width Player
   (both published as artifacts, 2026-11-12): records three real ponds with
   tools/depth/record.mjs — the same solve as trace.mjs, move by move, checked
   against it (and, for width, every stall's settleable cells, checked against
   trace.mjs options) — and writes them into template.html / width_template.html.
   usage: node tools/depth/player/build.mjs [--width] [out.html] */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const src = (f) => import(pathToFileURL(resolve(HERE, '../../../src', f)).href);
const { record } = await import(pathToFileURL(resolve(HERE, '../record.mjs')).href);
const B = await src('bank.js');
const LB = await src('lateBank.js');
const { regionTints } = await src('tints.js');
const { PALETTE } = await src('palette.js');
const WIDTH = process.argv.includes('--width');
const args = process.argv.slice(2).filter((a) => a !== '--width');

const decode = (n, e) => { const cell = (i) => [(i / n) | 0, i % n]; const regions = []; [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); }); return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) }; };
const waves = (r) => r.frames.filter((f) => f.k === 'wave');
const has = (r, t) => waves(r).some((w) => w.t === t);

function pond(name, blurb, n, e) {
  const lv = decode(n, e);
  const rec = record(lv, { width: WIDTH });
  const tints = regionTints(lv);
  const owner = [...e.g].map((ch) => parseInt(ch, 36));
  return { name, blurb, n, owner, colours: owner.map((p) => PALETTE[tints[p]]), frog: e.f, flower: e.w,
    locked: [...new Set([...e.a, ...e.p])], route: e.s, frames: rec.frames, summary: rec.summary };
}
function find(list, n, ok) {
  for (const e of list) { try { const r = record(decode(n, e)); if (ok(r)) return e; } catch { /* next */ } }
  throw new Error('no pond fits');
}

const ponds = [
  pond('Small pond', '6×6 · ponds 21–50 · R3', 6, B.BANK['6_3'][4]),
  pond('HARD pond', '7×7 · HARD 30/40/50 · R4', 7, find(B.BANK['7_4'], 7, (r) => has(r, 4) && waves(r).length >= 5 && waves(r).length <= 9)),
  pond('Standard R5', '9×9 · pond 51+ · R5', 9, find(LB.LATE_BANK['9_5'], 9, (r) => has(r, 5) && has(r, 4) && waves(r).length >= 12 && waves(r).length <= 17)),
];
const html = readFileSync(resolve(HERE, WIDTH ? 'width_template.html' : 'template.html'), 'utf8').replace('__DATA__', JSON.stringify(ponds).replace(/<\//g, '<\/'));
writeFileSync(args[0] ?? resolve(HERE, WIDTH ? 'pond-width-player.html' : 'pond-tracer-player.html'), html);
for (const p of ponds) {
  const w = p.frames.filter((f) => f.k === 'width').map((f) => f.cells.length);
  console.log(`${p.name}: ${p.frames.length} frames, ${p.summary.waves} waves, L = ${p.summary.padWaves}${WIDTH ? `, widths ${w.join(',')}, W = ${(w.reduce((a, c) => a + c, 0) / w.length).toFixed(1)}` : ''}`);
}
