/* How many ponds each bank must hold so a player meets no board twice in ponds 1…N.
   -----------------------------------------------------------------------------
   usage: node tools/build/bank_needs.mjs [ponds=500] [runs=8]

   Plays src/ladder.js the way tools/sim_ladder.mjs does — strong, average and
   weak players, several seeds each — and counts the draws from every bank key
   and tier (golden fish included; the Daily is one board a day and not counted).
   The need of a key is the most draws any one run took from it: a bank that big
   deals every pond of 1…N fresh, without leaning on the 8 board symmetries. */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const PONDS = +(process.argv[2] ?? 500);
const RUNS = +(process.argv[3] ?? 8);
let seed = 1;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
Math.random = rand;
let store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const ladder = await import(pathToFileURL(resolve(HERE, '../../src/ladder.js')).href);

const PLAYERS = {
  strong: () => ({ clean: 0.9, fail: 0.03 }),
  average: (r) => ({ clean: [0, 0.9, 0.8, 0.6, 0.45, 0.3][r], fail: [0, 0.02, 0.05, 0.12, 0.2, 0.3][r] }),
  weak: (r) => ({ clean: [0, 0.7, 0.5, 0.3, 0.2, 0.1][r], fail: [0, 0.1, 0.2, 0.35, 0.5, 0.6][r] }),
};

const need = new Map();   // "bank key tier" -> max draws in one run
for (const [name, skill] of Object.entries(PLAYERS)) {
  for (let run = 0; run < RUNS; run++) {
    store = {};
    seed = 1000 * run + name.length;
    const got = new Map();
    for (let L = 1; L <= PONDS; L++) {
      const lv = ladder.levelAt(L);
      if (!lv) continue;
      const d = lv.deal ?? {};
      const key = `${d.b ?? '?'} ${d.k ?? '?'} ${lv.tier2 ?? ''}`.trim();
      got.set(key, (got.get(key) ?? 0) + 1);
      const p = skill(lv.rank);
      if (L >= 9 && rand() < p.fail) { ladder.noteFail(L); if (rand() < 0.5) ladder.noteRevive(L); }
      else if (rand() > p.clean) ladder.noteDirty(L);
      ladder.noteWin(L, { first: true });
      if (ladder.goldenFishDue()) {
        const f = ladder.goldenFishLevel?.(L);
        if (f?.deal) { const k = `${f.deal.b} ${f.deal.k} ${f.tier2 ?? ''} (fish)`.trim(); got.set(k, (got.get(k) ?? 0) + 1); }
        ladder.clearGoldenFish();
      }
    }
    for (const [k, v] of got) need.set(k, Math.max(need.get(k) ?? 0, v));
  }
}
console.log(`draws per bank key and tier, the most any one run took, ponds 1–${PONDS} (${RUNS} runs × 3 players)\n`);
for (const [k, v] of [...need].sort()) console.log(`  ${k.padEnd(28)} ${v}`);
