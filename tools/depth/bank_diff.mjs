/* What the player SEES, old bank file against new — per bank, side by side.
   usage: node tools/depth/bank_diff.mjs old.js new.js [keys, e.g. 7_3,7_5,super]
          (bank.js or lateBank.js; super = SUPER_BANK or LATE_SUPER)

   Run before any bank deploy (memory: diff what the player sees, not just the
   proofs). Reports, per bank: ponds, route cells, pads to find, locked pads,
   patches, patches the route skips, two-cell patches, detour, share of the board
   the pads to find cover, and how many entries carry a pre-pad. */

import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [oldFile, newFile, keyArg] = process.argv.slice(2);
const load = async (f) => import(pathToFileURL(resolve(f)).href + `?t=${Date.now()}`);
const A = await load(oldFile), B = await load(newFile);

const banks = (m) => ({ ...(m.BANK ?? m.LATE_BANK), super: m.SUPER_BANK ?? m.LATE_SUPER });   // bank.js or lateBank.js
const sizeOf = (k, e) => (k === 'super' ? e.n : +k.split('_')[0]);

function visible(k, e) {
  const n = sizeOf(k, e);
  const on = new Set(e.s);
  const locked = new Set([...e.a, ...e.p, e.f, e.w]);
  const patches = new Map();
  [...e.g].forEach((ch, i) => { if (!patches.has(ch)) patches.set(ch, []); patches.get(ch).push(i); });
  const cells = [...patches.values()];
  const man = Math.abs(((e.f / n) | 0) - ((e.w / n) | 0)) + Math.abs((e.f % n) - (e.w % n));
  return {
    route: e.s.length,
    find: e.s.length - locked.size,
    locked: locked.size,
    patches: cells.length,
    idle: cells.filter((c) => !c.some((x) => on.has(x))).length,
    two: cells.filter((c) => c.length === 2).length,
    detour: e.s.length / (man + 1),
    cover: (e.s.length - locked.size) / (n * n),
    pre: e.pc ? 1 : 0,
    rank: e.r,
  };
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const row = (label, list, k) => {
  if (!list?.length) { console.log(label.padEnd(14) + '     -'); return; }
  const v = list.map((e) => visible(k, e));
  const f = (key, d = 1) => avg(v.map((x) => x[key])).toFixed(d).padStart(7);
  console.log(label.padEnd(14) + String(list.length).padStart(6) + f('route') + f('find') + f('locked') + f('patches') + f('idle') + f('two') + f('detour', 2) +
    (Math.round(100 * avg(v.map((x) => x.cover))) + '%').padStart(7) + (Math.round(100 * avg(v.map((x) => x.pre))) + '%').padStart(7));
};

const keys = keyArg ? keyArg.split(',') : [...new Set([...Object.keys(banks(B)), ...Object.keys(banks(A))])].filter((k) => /^[789]_|^super$/.test(k));
console.log('bank           ponds  route   find locked patches  idle    two detour  cover pre-pad');
for (const k of keys.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
  row(`${k} old`, banks(A)[k], k);
  row(`${k} NEW`, banks(B)[k], k);
}
