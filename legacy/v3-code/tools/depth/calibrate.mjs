/* Does a difficulty measure predict real play? — measure only.
   usage: node tools/depth/calibrate.mjs

   Zayan's recorded run of the playtest set (2026-11-11, Bandicam, one frame a
   second): seconds from a pond's first frame to its win card. Pond 1 was played
   before the recording started. Each measure is scored by Spearman rank
   correlation against those times: 1 = it orders the ponds exactly as he took
   them, 0 = no relation. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { play } from './tracer.mjs';
import { trace, summarize } from './trace.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { PLAYTEST } = await import(pathToFileURL(resolve(HERE, '../../src/playtestBank.js')));

// playtest pond number -> seconds (recordings 14-13-56 and 14-24-08)
export const SECONDS = { 2: 250, 3: 152, 4: 71, 5: 39, 6: 86, 7: 81, 8: 59, 9: 61, 10: 100, 11: 28 };

export function levelOf(e, n = 7) {
  const cell = (i) => [(i / n) | 0, i % n];
  const regions = [];
  [...e.g].forEach((ch, i) => { (regions[parseInt(ch, 36)] ||= []).push(cell(i)); });
  return { n, regions, anchors: e.a.map(cell), lilies: e.p.map(cell), solution: e.s.map(cell), start: cell(e.f), goal: cell(e.w) };
}

const ranks = (xs) => {
  const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  return r;
};
export function spearman(a, b) {
  const ra = ranks(a), rb = ranks(b);
  const m = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const ma = m(ra), mb = m(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return num / Math.sqrt(da * db);
}

const ponds = Object.keys(SECONDS).map(Number);
const secs = ponds.map((p) => SECONDS[p]);
const rows = ponds.map((p) => {
  const e = PLAYTEST[p - 1];
  const lv = levelOf(e);
  const s = summarize(trace(lv));
  const look = play(lv, { look: true });
  const blind = play(lv, { look: false });
  const stop = play(lv, { look: true, aim: 'stop' });
  return { p, k: e.k, secs: SECONDS[p], hard: s.hardPadWaves, toFind: s.toFind, look, blind, stop };
});

console.log('pond  kind            secs | solver hard | tracer(look): effort lifted tries from   | tracer(blind): effort lifted');
for (const r of rows) {
  console.log(`${String(r.p).padStart(4)}  ${r.k.padEnd(14)} ${String(r.secs).padStart(5)} | ${String(r.hard).padStart(11)} | ` +
    `${r.look.effort.toFixed(1).padStart(13)} ${r.look.lifted.toFixed(1).padStart(6)} ${r.look.tries.toFixed(1).padStart(5)} ${r.look.from.padEnd(6)} | ` +
    `${r.blind.effort.toFixed(1).padStart(15)} ${r.blind.lifted.toFixed(1).padStart(6)}${r.look.solved && r.blind.solved ? '' : '  (unsolved run!)'}`);
}

const score = (label, f) => {
  const all = spearman(rows.map(f), secs);
  const late = rows.filter((r) => r.p >= 4);
  const after = spearman(late.map(f), late.map((r) => r.secs));
  console.log(`${label.padEnd(36)} all 10: ${all.toFixed(2).padStart(5)}   ponds 4-11 (after warm-up): ${after.toFixed(2).padStart(5)}`);
};
console.log('\nSpearman rank correlation with your seconds:');
score('solver hard pad steps (old)', (r) => r.hard);
score('pads to find', (r) => r.toFind);
score('tracer aiming at locked pads: effort', (r) => r.stop.effort);
score('tracer, glance on: effort', (r) => r.look.effort);
score('tracer, glance on: pads lifted', (r) => r.look.lifted);
score('tracer, glance off: effort', (r) => r.blind.effort);
score('tracer, glance off: pads lifted', (r) => r.blind.lifted);
score('tracer, from frog only, glance on', (r) => r.look.frog.effort);
score('tracer, from flower only, glance on', (r) => r.look.flower.effort);
