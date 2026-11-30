/* Domino Path — scripted tests of every way the ladder can make a pond easier,
   part of the flow check (tools/flow/flow_sim.mjs). Each test sets up an exact
   situation — fails at chosen ponds, a new day, a boss next — and checks the
   ladder does what its rules say and nothing more. The population checks at the
   end read a flow_sim run (pass its JSON) for the invariants that must hold on
   every pond any player is dealt.
   usage: node tools/flow/easing_tests.mjs [flow_sim.json]      (exit 1 on any failure) */

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const HERE = dirname(fileURLToPath(import.meta.url));
let seed = 1;
Math.random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const RealDate = Date;
let day = 0;
const BASE = RealDate.UTC(2026, 10, 12, 12);
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(BASE + day * 86400000); }
  static now() { return BASE + day * 86400000; }
};
let store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };

const L_ = await import(pathToFileURL(resolve(HERE, '../../src/ladder.js')).href);
const R_ = await import(pathToFileURL(resolve(HERE, '../../src/lateRules.js')).href);
const state = () => JSON.parse(store['dominopath.ladder.v1']);
const reset = (s = 1) => { store = {}; day = 0; seed = s; };
const find = (lv) => { const n = lv.n, k = ([r, c]) => r * n + c; return lv.solution.length - new Set([...lv.anchors, ...(lv.lilies ?? []), lv.start, lv.goal].map(k)).size; };

let failed = 0, passed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  PASS  ${name}`); } else { failed++; console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
/** Clear ponds from..to cleanly (dealt, won, first clear). */
function clean(from, to) { for (let L = from; L <= to; L++) { L_.levelAt(L); L_.noteWin(L); } }
/** Deal pond L, lose it once (hearts ran out), then win it. */
function failOnce(L) { L_.levelAt(L); L_.noteFail(L); L_.noteWin(L); }

console.log('DIFFICULTY ADJUSTMENT');
reset(); clean(1, 60);
check('clean play reaches the ceiling by pond 60', state().strategy === L_.maxStrategyAt(60), `strategy ${state().strategy}, ceiling ${L_.maxStrategyAt(60)}`);

reset(); clean(1, 70);
{ const s0 = state().strategy; failOnce(71); check('one failed pond from 21 does not step down', state().strategy === s0, `${s0} → ${state().strategy}`); }

reset(); clean(1, 70);
{ const s0 = state().strategy; failOnce(71); failOnce(72); check('two failed ponds in a row step down once', state().strategy === s0 - 1, `${s0} → ${state().strategy}`); }

reset(); clean(1, 77);
{ // 80 is HARD: a demotion earned on 79 must wait until after it
  const s0 = state().strategy; failOnce(78); failOnce(79);
  const atBoss = state().strategy; L_.levelAt(80); L_.noteWin(80);
  check('a step down before a boss waits until after it', atBoss === s0 && state().strategy === s0 - 1, `before boss ${atBoss}, after ${state().strategy} (start ${s0})`);
}

reset(); clean(1, 70);
{ const s0 = state().strategy; L_.levelAt(30); L_.noteWin(30, { first: false }); check('a replay does not move the difficulty', state().strategy === s0); }

reset(); clean(1, 70);
{ const s0 = state().strategy; L_.levelAt(71); L_.noteFail(71); L_.noteRevive(71); L_.noteWin(71); L_.levelAt(72); L_.noteFail(72); L_.noteRevive(72); L_.noteWin(72);
  check('two revived ponds in a row step down once', state().strategy === s0 - 1, `${s0} → ${state().strategy}`); }

console.log('\nTHE EASIER FIRST POND OF THE DAY');
reset(); clean(1, 70);
{ day = 1; L_.levelAt(71); const f1 = state().cur?.dfe; L_.noteWin(71); L_.levelAt(72); const f2 = state().cur?.dfe;
  check('fires on the first pond of a new day, and only that one', f1 === true && !f2, `first ${f1}, second ${f2}`); }
reset(); clean(1, 89);
{ day = 1; L_.levelAt(90); const onBoss = state().cur?.dfe; L_.noteWin(90); L_.levelAt(91); const next = state().cur?.dfe;
  check('never eases a boss; the next ordinary pond gets it instead', !onBoss && next === true, `boss ${onBoss}, next ${next}`); }

console.log('\nPRE-PAD');
const prePadAfter = (setup, L) => { setup(); return L_.levelAt(L).prePadReason; };
{
  let hits = 0, ok = 0;
  for (let s = 1; s <= 30; s++) { reset(s); clean(1, 89); L_.levelAt(90); L_.noteWin(90); const r = L_.levelAt(91).prePadReason; if (r) hits++; if (r === null || r === 'after-hard') ok++; }
  check('after a HARD pond the next pond may get one, and only for that reason', ok === 30, `${hits}/30 got one`);
}
reset(); clean(1, 70); failOnce(71);
check('after a failed pond the next gets one (fail-streak) when its board has one', [null, 'fail-streak'].includes(L_.levelAt(72).prePadReason));
{
  let stray = 0;
  for (let s = 1; s <= 20; s++) { reset(s); for (let L = 1; L <= 200; L++) { const lv = L_.levelAt(L); const st = state(); const prev = L - 1;
    const why = (prev >= 1 && (L_.isHard(prev) || L_.isSuperHard(prev))) || st.fails >= 1 || (st.lastDemote && st.lastDemote >= L - 1);
    if (lv.prePad && !why) stray++; L_.noteWin(L); } }
  check('never handed over without one of its three reasons', stray === 0, `${stray} stray`);
}

console.log('\nBOSSES AND BOARD SIZES');
reset(); clean(1, 29);
{ const h = [30, 40, 50].map((L) => { const lv = L_.levelAt(L); L_.noteWin(L); return `${lv.n}:${lv.rank}`; });
  check('HARD 30 / 40 / 50 are 7×7 R4', h.every((x) => x === '7:4'), h.join(' ')); }
reset(); clean(1, 300);
{ const bad = [];
  for (let L = 51; L <= 300; L++) { const lv = L_.levelAt(L);
    if ((lv.hard || lv.superHard) && (lv.n !== 9 || lv.rank !== 5)) bad.push(`${L}:${lv.n}×${lv.n} R${lv.rank}`);
    if (!lv.hard && !lv.superHard && (lv.rank === 5 || (lv.rank === 4 && lv.tier2 === 'H')) && lv.n !== 9) bad.push(`${L}: R5/R4-H on ${lv.n}×${lv.n}`); }
  check('from 51 every boss, R5 and R4-H pond is 9×9 (and bosses R5)', !bad.length, bad.slice(0, 5).join(', ')); }
check('Super Hard never before HARD; first HARD 30, first Super Hard 125',
  [...Array(130).keys()].findIndex((i) => L_.isHard(i)) === 30 && [...Array(130).keys()].findIndex((i) => L_.isSuperHard(i)) === 125);

console.log('\nSPECIALS, DAILY, GOLDEN FISH');
reset(); clean(1, 460);
{ const sp = [55, 62, 75, 123, 250, 314, 456].map((L) => { const lv = L_.levelAt(L); return { L, f: find(lv), n: lv.n, kind: lv.kind }; });
  const under = sp.filter((x) => x.f < R_.floorPads(x.n, x.L));
  check('specials from 51 are never under the floor', !under.length, under.map((x) => `${x.L}: ${x.f}`).join(', ')); }
{ const bad = []; for (const F of [60, 120, 250, 600]) { const d = L_.dailyLevel(F); if (find(d) < R_.floorPads(d.n, F)) bad.push(`${F}: ${find(d)}`); }
  check('the Daily from 51 is never under the floor', !bad.length, bad.join(', ')); }
{ reset(); clean(1, 200); const st = state(); st.fishDue = true; store['dominopath.ladder.v1'] = JSON.stringify(st);
  const f = L_.goldenFishLevel(); check('a golden fish meets the floor of where the player is', f && find(f) >= R_.floorPads(f.n, 200), f ? `${f.n}×${f.n} ${find(f)}` : 'none'); }

const file = process.argv[2];
if (file) {
  console.log('\nEVERY POND EVERY SIMULATED PLAYER WAS DEALT (' + file.split(/[\\/]/).pop() + ')');
  const { players } = JSON.parse(readFileSync(file, 'utf8'));
  let ponds = 0, none = 0, under = 0, fallback = 0, bigClass = 0, revisit = 0;
  for (const p of players) for (const r of p.rows) {
    ponds++;
    if (r.none) { none++; continue; }
    if (r.L >= 51 && (r.d < R_.floorPads(r.n, r.L))) under++;
    if (r.drawn && r.drawn !== r.cls) fallback++;
    if (r.L >= 51 && (r.cls === 'R5' || r.cls === 'R4H') && r.n !== 9) bigClass++;
  }
  check(`no pond came back without a board (${ponds} ponds)`, none === 0, `${none}`);
  check('no pond from 51 under the floor', under === 0, `${under}`);
  check('R5 / R4-H always on 9×9', bigClass === 0, `${bigClass}`);
  // NO CLIFFS (ladder.js): a normal pond never more than one class below the last; no 7×7 from 101
  const ORD = ['R3', 'R4', 'R4H', 'R5'];
  let cliffs = 0, small = 0;
  for (const p of players) {
    let last = null;
    for (const r of p.rows) {
      if (r.none || r.L < 51) continue;
      if ((r.kind === 'normal' || r.kind === 'variety') && last && ORD.indexOf(r.cls) < ORD.indexOf(last) - 1) cliffs++;
      // a curated special does not move the reference; a special under the floor is a late draw and does
      if (r.kind !== 'special' || r.drawn) last = r.cls;
      if (r.L >= 51 && r.n === 7 && r.kind !== 'special') small++;
    }
  }
  check('no normal pond is more than one class below the last pond', cliffs === 0, `${cliffs}`);
  check('no 7×7 pond from 51 (bar specials)', small === 0, `${small}`);
  console.log(`  INFO  the bank fell back to another class on ${fallback} of ${ponds} ponds (${((100 * fallback) / ponds).toFixed(2)}%)`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
