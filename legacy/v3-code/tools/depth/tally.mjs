/* What the player SEES: today's 7×7 banks against deepen.mjs output — measure only.
   usage: node tools/depth/tally.mjs deep.json [more.json ...]

   Re-proves every deep pond independently (one route, full hops, induced route,
   patches connected) and lists the visible shape of the answers side by side, so
   any change is raised before anything is shipped. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { nbrIdx, components } from '../lib/board.mjs';
import { provesOneRoute } from '../lib/route.mjs';
import { trace, summarize, median } from './trace.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { BANK } = await import(pathToFileURL(resolve(HERE, '../../src/bank.js')));

/** Flat pond { n, owner[], route[] (frog first or sorted), locked Set, f, w }. */
function fromBank(n, e) {
  return { n, owner: [...e.g].map((ch) => parseInt(ch, 36)), route: e.s, locked: new Set([...e.a, ...e.p, e.f, e.w]), f: e.f, w: e.w };
}
function fromDeep(m) {
  const { n, g, s, f, w, p } = m.level;
  const owner = new Array(n * n);
  g.forEach((cells, i) => cells.forEach((c) => { owner[c] = i; }));
  return { n, owner, route: s, locked: new Set([...p, f, w]), f, w };
}

function visible(P) {
  const { n, owner, route, locked } = P;
  const nb = nbrIdx(n);
  const on = new Set(route);
  const patches = new Map();
  owner.forEach((p, i) => { if (!patches.has(p)) patches.set(p, []); patches.get(p).push(i); });
  const sizes = [...patches.values()].map((c) => c.length);
  const used = [...patches.values()].filter((c) => c.some((x) => on.has(x)));
  const perPatch = used.map((c) => c.filter((x) => on.has(x)).length);
  // turns along the route, frog to flower
  const order = [P.f];
  const seen = new Set(order);
  for (let h = 0; h < order.length; h++) for (const x of nb[order[h]]) if (on.has(x) && !seen.has(x)) { seen.add(x); order.push(x); }
  let turns = 0;
  for (let i = 2; i < order.length; i++) if (order[i] - order[i - 1] !== order[i - 1] - order[i - 2]) turns++;
  return {
    route: route.length,
    toFind: route.length - locked.size,
    locked: locked.size,
    patches: patches.size,
    idle: patches.size - used.length,
    meanSize: sizes.reduce((a, b) => a + b, 0) / sizes.length,
    maxSize: Math.max(...sizes),
    twoCell: sizes.filter((s) => s === 2).length,
    padsNot2: perPatch.filter((k) => k !== 2).length,
    turns,
  };
}

/** Everything that must hold for a pond to be a legal one-route bank entry. */
function errors(P) {
  const { n, owner, route, locked } = P;
  const nb = nbrIdx(n);
  const on = new Set(route);
  const out = [];
  const patches = new Map();
  owner.forEach((p, i) => { if (!patches.has(p)) patches.set(p, []); patches.get(p).push(i); });
  for (const cells of patches.values()) {
    if (cells.length < 2) out.push('patch under 2 cells');
    if (components(n, cells, nb).length !== 1) out.push('patch not connected');
    const r = cells.filter((x) => on.has(x));
    if (r.length && (r.length !== 2 || !nb[r[0]].includes(r[1]))) out.push('route patch without a full hop');
  }
  for (const x of route) if (nb[x].filter((y) => on.has(y)).length > (x === P.f || x === P.w ? 1 : 2)) out.push('route not induced');
  for (const x of locked) if (!on.has(x)) out.push('locked pad off the route');
  const regions = [...patches.values()].map((c) => c.map((i) => [(i / n) | 0, i % n]));
  const cell = (i) => [(i / n) | 0, i % n];
  const lv = { n, regions, start: cell(P.f), goal: cell(P.w), solution: route.map(cell), anchors: [cell(P.f), cell(P.w)] };
  if (provesOneRoute(lv, [...locked].map(cell), [...route].sort((a, b) => a - b)) !== true) out.push('not one route');
  return [...new Set(out)];
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function row(label, ponds) {
  const v = ponds.map(visible);
  const f = (k, d = 1) => avg(v.map((x) => x[k])).toFixed(d).padStart(7);
  console.log(label.padEnd(18) + String(ponds.length).padStart(6) + f('route') + f('toFind') + f('locked') + f('patches') + f('idle') + f('meanSize') +
    String(Math.max(...v.map((x) => x.maxSize))).padStart(7) + f('twoCell') + f('turns') + String(v.reduce((a, x) => a + x.padsNot2, 0)).padStart(8));
}

const deep = process.argv.slice(2).flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))).filter((m) => m.deep);
let bad = 0;
for (const m of deep) {
  const e = errors(fromDeep(m));
  if (e.length) { bad++; console.log('seed', m.seed, e.join('; ')); }
}
console.log(`re-proved ${deep.length} deep ponds: ${deep.length - bad} pass, ${bad} fail\n`);
console.log('                   ponds  route toFind locked patches  idle meanSz maxSz 2-cell  turns  !=2pads');
for (const k of ['7_3', '7_4', '7_5']) row('today ' + k, BANK[k].map((e) => fromBank(7, e)));
row('deep (climbed)', deep.map(fromDeep));
