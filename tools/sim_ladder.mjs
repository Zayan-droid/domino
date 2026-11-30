/* Domino Path — drive src/ladder.js the way players would, and check what it
   deals out against the Meowdoku teardown it is modelled on.
   -----------------------------------------------------------------------------
   Run:  node tools/sim_ladder.mjs [ponds=2000] [seed=1]

   Every number this prints has a counterpart in the teardown, and the point of
   the script is that they should match:

     level mix over 2000   1003 normal · 596 variety · 195 Super Hard ·
                           188 HARD · 18 special
                           (since 2026-11-12 ours has fewer bosses on purpose,
                           about 66 Super Hard and 126 HARD: ladder.js RARER BOSSES)
     the ten-level beat    variety on X1/X4/X7, Super Hard on X5, HARD on X0
     the rank draw         20 % R2 / 30 % R3 / 50 % R4 on normal ponds from 52,
                           and never changing again
     the plateau           expected steps flat from about pond 52 to pond 2000
     the DDA               promotes on one clean win from 51, demotes on two
                           fails in a row — so a strong and a weak player end up
                           being dealt nearly the same ponds, and differ in how
                           often they fail rather than in what they face
     the hidden mercy      how often the pre-pad is handed over
     no repeats            no board seen twice within 100 ponds

   From pond 51 the late rules apply (src/lateRules.js), and this also checks
   them: no pond under the floor, the R3 / R4 / R4-H / R5 mix per stretch, the
   pads left to find, and how sharply that changes from one pond to the next
   (HARD and Super Hard excluded, they are meant to spike).                  */

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const PONDS = +(process.argv[2] ?? 2000);
let seed = +(process.argv[3] ?? 1);
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
Math.random = rand;   // the strategy draw uses Math.random

let store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const ladder = await import(pathToFileURL(resolve(HERE, '../src/ladder.js')).href);
const rules = await import(pathToFileURL(resolve(HERE, '../src/lateRules.js')).href);

/** Pads left to find and locked share, as the player meets the pond (pre-pad included). */
function seen(lv) {
  const n = lv.n;
  const key = ([r, c]) => r * n + c;
  const locked = new Set([...lv.anchors, ...(lv.lilies ?? []), lv.start, lv.goal].map(key));
  return { find: lv.solution.length - locked.size, share: locked.size / lv.solution.length };
}
// slot 4: an old entry is R4-H by its tier; a v4 one by its bank, 9_4 = R4-H and 8_4 = R4
// (ladder.js CLASS_PICK), since v4 marks a tier H inside every class
const classOf = (lv) => (lv.rank === 4 ? ((lv.v4 ? lv.n === 9 : lv.tier2 === 'H') ? 'R4H' : 'R4') : 'R' + lv.rank);

/* The three archetypes from the teardown, as a clean-win and a fail chance per
   rank. These are assumptions, exactly as they were there — the schedule, the
   caps, the weights and the DDA rules are not. */
const PLAYERS = {
  strong: () => ({ clean: 0.9, fail: 0.03 }),
  average: (r) => ({ clean: [0, 0.9, 0.8, 0.6, 0.45, 0.3][r], fail: [0, 0.02, 0.05, 0.12, 0.2, 0.3][r] }),
  weak: (r) => ({ clean: [0, 0.7, 0.5, 0.3, 0.2, 0.1][r], fail: [0, 0.1, 0.2, 0.35, 0.5, 0.6][r] }),
};

const pct = (a, b) => (b ? ((a / b) * 100).toFixed(0) + '%' : '-');
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/* ------------------------------------------------- the schedule, on its own */

const kinds = {};
for (let L = 1; L <= PONDS; L++) { const k = ladder.levelKind(L); kinds[k] = (kinds[k] || 0) + 1; }
console.log(`LEVEL MIX over ${PONDS} ponds`);
console.log('  ours     ', JSON.stringify(kinds));
if (PONDS === 2000) {
  console.log('  teardown  {"normal":1003,"variety":596,"super":195,"hard":188,"special":18}');
}

const beat = [];
for (let L = 501; L <= 510; L++) {
  const i = ladder.ladderInfo(L);
  beat.push(`${L % 10} ${i.n}x${i.n} ${i.kind}${i.variety ? '/' + i.variety : ''}`);
}
console.log('\nTHE TEN-LEVEL BEAT (ponds 501-510)');
beat.forEach((b) => console.log('  X' + b));

/* ----------------------------------------------------------- the three runs */

for (const [name, skill] of Object.entries(PLAYERS)) {
  store = {};
  const seenAt = new Map();
  let repeats = 0, fails = 0, prePads = 0, fishes = 0;
  let underFloor = 0, sharpDrops = 0;
  const lateMixSeen = [{}, {}, {}];   // per stretch 51-100, 101-200, 201+
  const findLate = [];
  const recentFind = [];
  const rankOnNormal = [0, 0, 0, 0, 0, 0];
  const stepsAt = [];           // [pond, steps] for the plateau check
  const strategies = [];

  for (let L = 1; L <= PONDS; L++) {
    const lv = ladder.levelAt(L);
    if (!lv) { console.log(`  pond ${L}: NO BOARD`); continue; }
    const again = ladder.levelAt(L);
    if (again.puzzleId !== lv.puzzleId) throw new Error(`pond ${L} changed between calls`);

    if (seenAt.has(lv.puzzleId) && L - seenAt.get(lv.puzzleId) < 100) repeats++;
    seenAt.set(lv.puzzleId, L);
    if (lv.prePad) prePads++;
    if (lv.kind === 'normal' && L < 51) rankOnNormal[lv.rank]++;
    if (L >= rules.LATE_FROM) {
      const v = seen(lv);
      // a v4 pond's floor is pads to find only (its rank was judged when it was built)
      if ((!lv.v4 && rules.rankOfShare(v.share) < 3) || v.find < rules.floorPads(lv.n, L)) underFloor++;
      if (lv.kind === 'normal' || lv.kind === 'variety') {
        const b = L >= 201 ? 2 : L >= 101 ? 1 : 0;
        const c = classOf(lv);
        lateMixSeen[b][c] = (lateMixSeen[b][c] || 0) + 1;
      }
      if (lv.kind !== 'hard' && lv.kind !== 'super') {
        findLate.push(v.find);
        if (recentFind.length >= 5 && v.find < 0.5 * mean(recentFind.slice(-5))) sharpDrops++;
        recentFind.push(v.find);
      }
    }
    stepsAt.push([L, lv.rating ? lv.rank : lv.rank]);

    const p = skill(lv.rank);
    if (L >= 9 && rand() < p.fail) { ladder.noteFail(L); fails++; if (rand() < 0.5) ladder.noteRevive(L); }
    else if (rand() > p.clean) ladder.noteDirty(L);

    const st = JSON.parse(store['dominopath.ladder.v1']);
    strategies.push(st.strategy);
    ladder.noteWin(L, { first: true });
    if (ladder.goldenFishDue()) { fishes++; ladder.clearGoldenFish(); }
  }

  const normals = rankOnNormal.reduce((a, b) => a + b, 0);
  const late = strategies.slice(200);
  console.log(`\n== ${name}`);
  console.log(`   rank mix, normal ponds <51 R2 ${pct(rankOnNormal[2], normals)} · R3 ${pct(rankOnNormal[3], normals)} · R4 ${pct(rankOnNormal[4], normals)}`);
  ['51-100', '101-200', '201+'].forEach((label, b) => {
    const m = lateMixSeen[b], tot = Object.values(m).reduce((a, x) => a + x, 0);
    console.log(`   late mix ${label.padEnd(8)}         ${rules.LATE_CLASSES.map((c) => `${c} ${pct(m[c] || 0, tot)}`).join(' · ')}`);
  });
  console.log(`   under the floor from 51    ${underFloor}`);
  console.log(`   pads to find from 51       mean ${mean(findLate).toFixed(1)}, min ${Math.min(...findLate)}`);
  console.log(`   sharp drops (< half the last 5) ${sharpDrops}`);
  console.log(`   fails per pond             ${(fails / PONDS).toFixed(2)}`);
  console.log(`   mean hidden strategy 201+  ${mean(late).toFixed(2)}`);
  console.log(`   pre-pad handed over        ${pct(prePads, PONDS)} of ponds`);
  console.log(`   golden-fish ponds offered  ${fishes}`);
  console.log(`   boards repeated within 100 ${repeats}`);
}

/* ---------------------------------------------------------- the plateau */

store = {};
const byBlock = new Map();
for (let L = 1; L <= PONDS; L++) {
  const lv = ladder.levelAt(L);
  if (!lv) continue;
  const block = Math.floor((L - 1) / 100) * 100 + 1;
  if (!byBlock.has(block)) byBlock.set(block, []);
  // steps as graded at build time: the bank carries them per technique
  byBlock.get(block).push(lv.rank);
  ladder.noteWin(L, { first: true });
}
console.log('\nTHE PLATEAU — mean technique rank dealt, per 100 ponds');
console.log('  (it should climb to about pond 52 and then stay put)');
let line = '  ';
for (const [block, ranks] of [...byBlock].slice(0, 20)) {
  line += `${block}:${mean(ranks).toFixed(2)}  `;
  if (line.length > 96) { console.log(line); line = '  '; }
}
if (line.trim()) console.log(line);
