/* Domino Path — check the LITS lab bank as shipped (src/litsBank.js).
   Run:  node tools/lits/verify_lits.mjs

   For every level: the regions are whole (each region one joined group of at
   least four cells), the answer has exactly one solution and it is the stored
   one, the stored answer obeys all four rules, and a fresh grade gives the
   stored rank and rating. Exits 1 on any failure. */

import { LITS_BANK } from '../../src/litsBank.js';
import { parseLevel, prepare, solutions, check, grade, neighbours } from '../../src/litsEngine.js';

let bad = 0;
const fail = (e, why) => { bad++; console.log(`FAIL ${e.id}: ${why}`); };
const perRank = {};

for (const e of LITS_BANK) {
  const level = parseLevel(e);
  const { n, region, regions } = level;
  regions.forEach((cells, r) => {
    if (cells.length < 4) fail(e, `region ${r} has ${cells.length} cells`);
    const seen = new Set([cells[0]]);
    const q = [cells[0]];
    while (q.length) {
      const i = q.pop();
      for (const j of neighbours(i, n)) if (region[j] === r && !seen.has(j)) { seen.add(j); q.push(j); }
    }
    if (seen.size !== cells.length) fail(e, `region ${r} is in pieces`);
  });
  const sols = solutions(prepare(level), 3);
  if (sols.length !== 1) fail(e, `${sols.length} solutions`);
  else if (sols[0].join() !== [...e.sol].sort((a, b) => a - b).join()) fail(e, 'solver answer differs from the stored one');
  if (!check(level, e.sol).solved) fail(e, 'stored answer breaks a rule');
  const g = grade(level);
  if (g.rank !== e.rank || g.rating !== e.rating) fail(e, `grades R${g.rank}/${g.rating}, stored R${e.rank}/${e.rating}`);
  perRank[e.rank] = (perRank[e.rank] || 0) + 1;
}

console.log(`${LITS_BANK.length} levels, per rank`, perRank, bad ? `${bad} FAILURES` : 'all good');
process.exit(bad ? 1 : 0);
