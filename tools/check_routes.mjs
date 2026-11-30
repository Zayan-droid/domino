/* Domino Path — an independent check that shipped ponds have one route.
   -----------------------------------------------------------------------------
   Run:  node tools/check_routes.mjs [count=200] [seed=1] [--file path/to/bank.js]

   The bank builder proves each pond with tools/lib/route.mjs, whose search leans
   on a theory of minimal routes (induced walks, cut vertices). This script uses
   none of it, so a mistake in that theory cannot hide here. It asks a plainer
   question for every unlocked route cell s:

     is there ANY legal pad set, with the locked pads down, that joins frog to
     flower without a pad on s?

   Any winning set holds a simple frog-to-flower path, and that path plus the
   locked pads is itself legal and winning (removing pads never breaks a rule).
   So it is enough to search simple paths that avoid s — no minimality, no
   induced-path pruning, only the three rules and a plain reachability bound. No
   such path for every s means every winning set contains the whole route.

   It also re-runs the builder's own search and checks it finds exactly one
   minimal route, equal to the stored one, and checks that every patch the route
   touches takes a full hop (two pads, never one). */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { minimalRoutes } from './lib/route.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2).filter((a, i, all) => a !== '--file' && all[i - 1] !== '--file');
const COUNT = +(args[0] ?? 200);
let seed = +(args[1] ?? 1);
const fileArg = process.argv.indexOf('--file');
const FILE = fileArg > 0 ? resolve(process.argv[fileArg + 1]) : resolve(HERE, '../src/bank.js');
const BUDGET = 20_000_000;

const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

/** Is there a legal simple frog→flower path (locked pads down) avoiding `ban`? */
function pathAvoiding(n, owner, locked, frog, flower, ban) {
  const N = n * n;
  const nb = [];
  for (let i = 0; i < N; i++) {
    const r = (i / n) | 0, c = i % n, a = [];
    if (r > 0) a.push(i - n);
    if (r < n - 1) a.push(i + n);
    if (c > 0) a.push(i - 1);
    if (c < n - 1) a.push(i + 1);
    nb.push(a);
  }
  const pad = new Uint8Array(N);
  for (const i of locked) pad[i] = 1;
  const onPath = new Uint8Array(N);
  const legalAdd = (x) => {
    // the patch cap: at most two pads, and two must touch
    const mine = [];
    for (let i = 0; i < N; i++) if (pad[i] && owner[i] === owner[x]) mine.push(i);
    if (mine.length >= 2) return false;
    if (mine.length === 1 && !nb[x].includes(mine[0])) return false;
    // no 2×2
    const r = (x / n) | 0, c = x % n;
    for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
      const q = [r0 * n + c0, r0 * n + c0 + 1, (r0 + 1) * n + c0, (r0 + 1) * n + c0 + 1];
      if (q.every((y) => y === x || pad[y])) return false;
    }
    return true;
  };
  let nodes = 0;
  const reach = (from) => {
    const seen = new Uint8Array(N);
    const q = [from];
    seen[from] = 1;
    for (let h = 0; h < q.length; h++) {
      for (const y of nb[q[h]]) {
        if (seen[y] || y === ban || onPath[y]) continue;
        if (y === flower) return true;
        if (pad[y] || legalAdd(y)) { seen[y] = 1; q.push(y); }
      }
    }
    return false;
  };
  const dfs = (v) => {
    if (++nodes > BUDGET) return null;
    if (v === flower) return true;
    if (!reach(v)) return false;
    for (const y of nb[v]) {
      if (y === ban || onPath[y]) continue;
      const wasPad = pad[y];
      if (!wasPad && !legalAdd(y)) continue;
      onPath[y] = 1; pad[y] = 1;
      const got = dfs(y);
      onPath[y] = 0; if (!wasPad) pad[y] = 0;
      if (got !== false) return got;
    }
    return false;
  };
  onPath[frog] = 1;
  return dfs(frog);
}

const mod = await import(pathToFileURL(FILE).href);
const all = [];
const push = (where, n, e) => all.push({ where, n, e });
for (const [k, list] of Object.entries(mod.BANK)) list.forEach((e, i) => push(`bank ${k} #${i}`, +k.split('_')[0], e));
for (const [k, list] of Object.entries(mod.SPECIAL_BANK)) list.forEach((e, i) => push(`special ${k} #${i}`, +k.split('_')[0], e));
mod.SUPER_BANK.forEach((e, i) => push(`super #${i}`, e.n, e));
for (const [k, list] of Object.entries(mod.VARIETY_BANK)) list.forEach((e, i) => push(`variety ${k} #${i}`, +k.split('_')[1], e));

// a random sample, always including the first Super Hard
// (a partial shuffle, not draw-until-distinct: the LCG above loses precision in
// floating point and never reaches every index, so asking for them all hung)
const pick = new Set([all.findIndex((x) => x.where === 'super #0')].filter((i) => i >= 0));
const order = [...all.keys()];
for (let i = 0; i < order.length && pick.size < Math.min(COUNT, all.length); i++) {
  const j = i + Math.floor(rand() * (order.length - i));
  [order[i], order[j]] = [order[j], order[i]];
  pick.add(order[i]);
}

let pass = 0, fail = 0, unknown = 0;
const t0 = Date.now();
for (const i of pick) {
  const { where, n, e } = all[i];
  const owner = [...e.g].map((ch) => parseInt(ch, 36));
  const locked = [...new Set([...e.a, ...e.p, e.f, e.w])];
  const route = [...e.s].sort((a, b) => a - b);
  const cell = (x) => [(x / n) | 0, x % n];
  const regions = [];
  owner.forEach((id, x) => (regions[id] ||= []).push(cell(x)));

  // 0. every patch the route touches takes a full hop: two route pads, no fewer
  let verdict = true;
  const perPatch = {};
  for (const s of route) perPatch[owner[s]] = (perPatch[owner[s]] ?? 0) + 1;
  if (Object.values(perPatch).some((k) => k !== 2)) {
    verdict = false;
    console.log(`${where}: a patch on the route does not hold a full hop`);
  }

  // 1. no legal path avoids any unlocked route cell
  for (const s of route) {
    if (!verdict) break;
    if (locked.includes(s)) continue;
    const got = pathAvoiding(n, owner, locked, e.f, e.w, s);
    if (got === null) { verdict = null; break; }
    if (got) { verdict = false; console.log(`${where}: a legal route avoids (${cell(s)})`); break; }
  }
  // 2. the builder's own search, re-run: exactly one minimal route, the stored one
  const m = minimalRoutes({ n, regions, start: cell(e.f), goal: cell(e.w) }, locked.map(cell), { limit: 2, budget: BUDGET });
  if (!m) verdict = verdict === false ? false : null;
  else if (m.routes.length !== 1 || m.routes[0].join() !== route.join()) {
    verdict = false;
    console.log(`${where}: route search finds ${m.routes.length} minimal routes`);
  }
  if (verdict === true) pass++;
  else if (verdict === false) fail++;
  else { unknown++; console.log(`${where}: budget ran out (counted as a failure)`); }
}
console.log(`${pick.size} ponds checked from ${FILE}: ${pass} one route, ${fail} FAILED, ${unknown} unproven  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
process.exit(fail || unknown ? 1 : 0);
