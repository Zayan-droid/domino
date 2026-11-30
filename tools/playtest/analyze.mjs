/* The v4 play-test report, from replayed tester plays.
   -----------------------------------------------------------------------------
   usage: node tools/playtest/fetch_logs.mjs          (or --inbox / --files …)
          node tools/playtest/replay.mjs
          node tools/playtest/analyze.mjs [--mode free|strict] [--all]   (reads .data/replayed_<mode>.json)
          node tools/playtest/analyze.mjs replayed.json                  (any one file, split by mode)

   DIFFICULTY_V4.md "The play test" and tools/playtest/TELEMETRY.md. Free and strict
   plays get separate, complete reports (strict: a pad off the route costs a heart);
   a play that switched mode mid-pond is in neither. Plays of the
   v4 set (set 'v4') are the test; --all adds ladder plays to the sections that
   do not need the set's fixed ponds. Timing excludes time away and uses won
   plays; a "stuck moment" is the replay's (thinking time over 3 × the player's
   median pause).

   The four checks:
     1 rank order   median time per pad of each rank ≥ 1.2 × the rank below
     2 density      inside rank 2 (10 ponds): Spearman(D, median time per pad) ≥ 0.5
     3 thinking     all ponds: Spearman(D, stuck moments per pad) ≥ 0.5 (per pad: fix 5)
     4 fun zone     ratings on rank 2 and 3: at least 60 % "Medium"
   Then what the replay adds, for tuning the grader and the parameters:
     5 techniques players used, per rank          9 guesses, trials, wrong ✕, per rank and mode
     6 thinking time per trick (Score points)     10 the testers' own answers against the replay
     7 thinking time by deduction depth           11 the locked-pad assumption
     8 thinking time by Basics rule               12 patches: size, two-cell, time to finish
     8b stall match and kinds of stuck moment     13 players: direction, marking, learning, fatigue
                                                  14 study numbers W, N, B */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const FILE = args.find((a) => a.endsWith('.json'));
const ALL = args.includes('--all');
const { PLAYTEST_V4 } = await import(pathToFileURL(resolve(HERE, '../../src/playtestV4Bank.js')).href);
const ponds = new Map(PLAYTEST_V4.map((e) => [e.id, e.t]));

const MODE = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : null;
const banner = (mode) => console.log(`
${'='.repeat(70)}
${mode.toUpperCase()} MODE${mode === 'strict' ? ' — a pad off the route costs a heart' : ''}
${'='.repeat(70)}
`);
if (FILE) {
  // one file given: split it by mode, mixed plays left out
  const data = JSON.parse(readFileSync(resolve(FILE), 'utf8'));
  const mixed = data.records.filter((r) => r.mixed).length;
  if (mixed) console.log(`${mixed} plays switched mode mid-pond: left out of both reports
`);
  for (const mode of MODE ? [MODE] : ['free', 'strict']) { banner(mode); report(data.records.filter((r) => !r.mixed && r.mode === mode)); }
} else {
  // the usual way: each mode from its own file (replay.mjs writes replayed_<mode>.json)
  for (const mode of MODE ? [MODE] : ['free', 'strict']) {
    const file = resolve(HERE, `.data/replayed_${mode}.json`);
    banner(mode);
    if (!existsSync(file)) { console.log(`no ${file} yet`); continue; }
    report(JSON.parse(readFileSync(file, 'utf8')).records);
  }
}

function report(every) {
const test = every.filter((r) => r.set === 'v4' && ponds.has(r.puzzleId)).map((r) => ({ ...r, t: ponds.get(r.puzzleId) }));
const pool = ALL ? every.map((r) => ({ ...r, t: ponds.get(r.puzzleId) ?? { rank: r.solver?.R, D: r.solver?.D, L: r.solver?.L, P: r.P } })) : test;
console.log(`${every.length} replayed plays; ${test.length} of the v4 set from ${new Set(test.map((r) => r.player)).size} testers${ALL ? ' (--all: ladder plays included where they fit)' : ''}\n`);
if (!test.length && !ALL) return;

/* ------------------------------------------------------------------ maths */
const median = (xs) => { const v = xs.filter((x) => x != null && Number.isFinite(x)); if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (xs) => { const v = xs.filter((x) => x != null && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
function spearman(a, b) {
  const pairs = a.map((x, i) => [x, b[i]]).filter(([x, y]) => x != null && y != null && Number.isFinite(x) && Number.isFinite(y));
  const n = pairs.length;
  if (n < 3) return null;
  const pos = (xs) => { const idx = xs.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = new Array(n); for (let i = 0; i < n;) { let j = i; while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r; };
  const ra = pos(pairs.map((p) => p[0])), rb = pos(pairs.map((p) => p[1])), m = (n + 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (ra[i] - m) * (rb[i] - m); da += (ra[i] - m) ** 2; db += (rb[i] - m) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : null;
}
const f2 = (x) => (x == null ? '-' : x.toFixed(2));
const s1 = (ms) => (ms == null ? '-' : (ms / 1000).toFixed(1) + ' s');
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
const verdict = (ok) => (ok == null ? 'n/a ' : ok ? 'PASS' : 'FAIL');
const RANKS = [1, 2, 3, 4];
const TECHS = ['basics', 'pairs', 'short', 'try', 'twice', 'unprovable'];
const TECH_N = { 1: 'basics', 2: 'pairs', 3: 'short', 4: 'try', 5: 'twice', 9: 'unprovable' };
const stuckCount = (r) => r.stalls.filter((s) => s.kind !== 'end').length;
/** Labelled marks: pads and ✕ that were not slips. */
const marksOf = (r) => r.moves.filter((m) => (m.kind === 'pad' || m.kind === 'x') && !m.slip);

const won = test.filter((r) => r.result === 'win');
const byPond = [...ponds.entries()].map(([id, t]) => {
  const ps = won.filter((r) => r.puzzleId === id);
  return { id, t, n: ps.length, perPad: median(ps.map((r) => r.perPad)), stuckPerPad: mean(ps.map((r) => stuckCount(r) / r.P)),
    stuck: mean(ps.map(stuckCount)), missed: mean(ps.map((r) => r.totals.stalls.missed + r.totals.stalls.lost)) };
}).filter((x) => x.n);

/* ------------------------------------------------------------------ 1–4 */
console.log(`plays: won ${won.length}, failed ${test.filter((r) => r.result === 'fail').length}, quit ${test.filter((r) => r.result === 'quit').length}`);
console.log(`modes: free ${test.filter((r) => r.mode === 'free').length}, strict ${test.filter((r) => r.mode === 'strict').length}\n`);

console.log('1  RANK ORDER — median seconds per pad (time away removed)');
const rankMed = RANKS.map((k) => median(won.filter((r) => r.t.rank === k).map((r) => r.perPad)));
let ok1 = true;
rankMed.forEach((m, i) => {
  const ratio = i && m != null && rankMed[i - 1] ? m / rankMed[i - 1] : null;
  if (ratio != null && ratio < 1.2) ok1 = false;
  console.log(`   rank ${i + 1}: ${f2(m)} s${ratio != null ? `   × ${ratio.toFixed(2)} the rank below${ratio < 1.2 ? '  ← under 1.2' : ''}` : ''}`);
});
console.log(`   ${verdict(rankMed.every((m) => m != null) ? ok1 : null)}\n`);

console.log('2  DENSITY — inside each rank, D against median seconds per pad (Spearman)');
let ok2 = null;
for (const k of [2, 3, 4]) {
  const xs = byPond.filter((x) => x.t.rank === k);
  const rho = spearman(xs.map((x) => x.t.D), xs.map((x) => x.perPad));
  if (k === 2) ok2 = rho == null ? null : rho >= 0.5;
  console.log(`   rank ${k} (${xs.length} ponds): ${f2(rho)}${k === 2 ? '' : '   (lead only)'}`);
}
console.log(`   ${verdict(ok2)}  (rank 2 decides)\n`);

console.log('3  THINKING — all ponds');
const rho3 = spearman(byPond.map((x) => x.t.D), byPond.map((x) => x.stuckPerPad));
console.log(`   D against stuck moments per pad: ${f2(rho3)}   ${verdict(rho3 == null ? null : rho3 >= 0.5)}`);
console.log(`   for comparison: L against stuck moments ${f2(spearman(byPond.map((x) => x.t.L), byPond.map((x) => x.stuck)))}; P alone ${f2(spearman(byPond.map((x) => x.t.P), byPond.map((x) => x.stuck)))}\n`);

const rated = test.filter((r) => (r.t.rank === 2 || r.t.rank === 3) && r.rating);
// Medium is the fun zone (older records said 'good')
const good = rated.filter((r) => r.rating === 'medium' || r.rating === 'good').length;
console.log(`4  FUN ZONE — rank 2 and 3 rated Medium: ${good}/${rated.length} (${pct(good, rated.length)})   ${verdict(rated.length ? good / rated.length >= 0.6 : null)}`);
for (const k of RANKS) {
  const rs = test.filter((r) => r.t.rank === k && r.rating);
  const c = (v) => rs.filter((r) => r.rating === v).length;
  console.log(`   rank ${k}: easy ${c('easy')} · medium ${c('medium') + c('good')} · hard ${c('hard')}`);
}
const changed = test.filter((r) => new Set((r.ratings ?? []).map((x) => x.v)).size > 1);
console.log(`   rating changed during the pond: ${changed.length} of ${test.filter((r) => r.rating).length} rated plays${changed.length ? ` (${changed.map((r) => r.ratings.map((x) => x.v[0]).join('→')).slice(0, 8).join(', ')})` : ''}`);
const pairs = median(won.filter((r) => r.t.group === 'pairs').map((r) => r.perPad));
const short = median(won.filter((r) => r.t.group === 'short').map((r) => r.perPad));
console.log(`   rank 2 split? Pairs ${f2(pairs)} s per pad, Short check ${f2(short)}${pairs && short ? ` (× ${(short / pairs).toFixed(2)})` : ''}\n`);

/* ------------------------------------------------------------------ 5–8 */
console.log('5  TECHNIQUES PLAYERS USED — share of correct marks, by the pond\'s rank');
console.log('   rank   ' + TECHS.map((t) => t.padStart(10)).join(''));
for (const k of RANKS) {
  const ms = pool.filter((r) => r.t.rank === k).flatMap((r) => marksOf(r).filter((m) => m.right && m.tech));
  if (!ms.length) continue;
  console.log(`   ${k}      ` + TECHS.map((t) => pct(ms.filter((m) => TECH_N[m.tech] === t).length, ms.length).padStart(10)).join('') + `   (${ms.length} marks)`);
}
console.log('   "unprovable" = correct but not provable from the board: held in the head, or a guess (see 10)\n');

const allMarks = pool.flatMap((r) => marksOf(r).map((m) => ({ ...m, rec: r })));
console.log('6  THINKING TIME PER TRICK — median thinking time before a correct mark (Score points today 1 / 2 / 3 / 4)');
const tMed = {};
for (const [k, name] of Object.entries(TECH_N)) {
  const xs = allMarks.filter((m) => m.right && m.tech === +k).map((m) => m.think);
  tMed[name] = median(xs);
  console.log(`   ${name.padEnd(11)} ${s1(tMed[name]).padStart(8)}   (${xs.length} marks)`);
}
if (tMed.pairs) console.log(`   measured points (Pairs = 1): Short ${f2(tMed.short / tMed.pairs)} · Try it ${f2(tMed.try / tMed.pairs)} · Try twice ${f2(tMed.twice / tMed.pairs)}`);
console.log('');

console.log('7  THINKING TIME BY DEPTH — easy steps from the supposition to the clash (Pairs = 1 step, Short check ≤ 3 today)');
const bands = [[0, 0], [1, 1], [2, 2], [3, 3], [4, 5], [6, 9], [10, 99]];
for (const [lo, hi] of bands) {
  const xs = allMarks.filter((m) => m.right && m.tech >= 2 && m.tech <= 4 && m.depth != null && m.depth >= lo && m.depth <= hi);
  if (xs.length) console.log(`   ${lo === hi ? lo : `${lo}–${hi === 99 ? '…' : hi}`}`.padEnd(10) + `${s1(median(xs.map((m) => m.think))).padStart(8)}   (${xs.length} marks)  spread ${f2(median(xs.map((m) => m.spread?.cells)))} cells, ${f2(median(xs.map((m) => m.spread?.reach)))} rows/cols away`);
}
console.log('   a jump in time between two depths is where a trick boundary belongs\n');

console.log('8  BASICS RULES — median thinking time before a correct Basics mark');
for (const rule of ['cap', 'square', 'reach', 'done']) {
  const xs = allMarks.filter((m) => m.right && m.tech === 1 && m.rule === rule);
  if (xs.length) console.log(`   ${rule.padEnd(8)} ${s1(median(xs.map((m) => m.think))).padStart(8)}   (${xs.length} marks; median ${f2(median(xs.map((m) => m.depth)))} easy steps into the cascade)`);
}
console.log('   a Basics rule much slower than the others is not "basic" for players\n');

console.log('8b STUCK MOMENTS — kinds, per rank, and the stall match');
console.log('   rank   real  missed   lost  mistake   (per play)   trick marks after a stuck moment');
for (const k of RANKS) {
  const rs = pool.filter((r) => r.t.rank === k);
  if (!rs.length) continue;
  const per = (kind) => f2(mean(rs.map((r) => r.totals.stalls[kind]))).padStart(6);
  const tm = rs.reduce((a, r) => a + r.totals.trickMoves, 0), ta = rs.reduce((a, r) => a + r.totals.trickMovesAfterStall, 0);
  console.log(`   ${k}    ${per('real')}  ${per('missed')} ${per('lost')}  ${per('mistake')}                ${pct(ta, tm)} of ${tm}`);
}
const ends = pool.flatMap((r) => r.stalls.filter((s) => s.kind === 'real').map((s) => s.endedBy));
const endTally = Object.entries(ends.reduce((o, e) => ((o[e] = (o[e] ?? 0) + 1), o), {})).sort((a, b) => b[1] - a[1]);
console.log(`   real stalls ended by: ${endTally.map(([k, v]) => `${k} ${pct(v, ends.length)}`).join(', ') || '-'}`);
console.log(`   ponds where players missed easy moves most (readability, not depth): ${byPond.sort((a, b) => (b.missed ?? 0) - (a.missed ?? 0)).slice(0, 5).map((x) => `${x.t.group} D${f2(x.t.D)}: ${f2(x.missed)}`).join(' · ')}\n`);

/* ------------------------------------------------------------------ 9–14 */
console.log('9  GUESSES, TRIALS, WRONG ✕ — per play, by rank and mode');
for (const mode of ['free', 'strict']) {
  const rs = pool.filter((r) => r.mode === mode);
  if (!rs.length) continue;
  for (const k of RANKS) {
    const x = rs.filter((r) => r.t.rank === k);
    if (!x.length) continue;
    console.log(`   ${mode.padEnd(6)} rank ${k}: unprovable ${f2(mean(x.map((r) => r.totals.unprovable)))} · trials ${f2(mean(x.map((r) => r.totals.trials)))} · wrong pads ${f2(mean(x.map((r) => r.totals.wrongPads)))} · wrong ✕ ${f2(mean(x.map((r) => r.totals.wrongX)))} · hints ${f2(mean(x.map((r) => r.totals.hints)))}  (${x.length} plays)`);
  }
}
console.log('   many trials and few stuck moments on ranks 3–4 means players test on the board: rerun in strict mode\n');

console.log('10 THE TESTERS\' OWN ANSWERS against the replay');
const g = (v) => test.filter((r) => r.guessed === v);
console.log(`   "Did you guess?"  yes: ${f2(mean(g('yes').map((r) => r.totals.unprovable)))} unprovable marks per play (${g('yes').length})   no: ${f2(mean(g('no').map((r) => r.totals.unprovable)))} (${g('no').length})   not sure: ${f2(mean(g('unsure').map((r) => r.totals.unprovable)))} (${g('unsure').length})`);
console.log('   (if "no" plays still have many unprovable marks, players reason in their heads without marking)');
const sm = test.filter((r) => r.stuckMatch);
console.log(`   "Where were you most stuck?" vs the replay's longest real stall: same patch ${pct(sm.filter((r) => r.stuckMatch.samePatch).length, sm.length)}, median ${f2(median(sm.map((r) => r.stuckMatch.cellDist)))} cells apart (${sm.length} answers; ${test.filter((r) => r.stuckCell === 'skip').length} skipped)\n`);

const lockedOnly = pool.reduce((a, r) => a + r.totals.lockedOnly, 0);
const trickAll = pool.reduce((a, r) => a + r.totals.trickMoves + r.totals.unprovable, 0);
console.log(`11 LOCKED-PAD ASSUMPTION — marks only easier if locked pads must be on the route: ${lockedOnly} of ${trickAll} trick or unprovable marks (${pct(lockedOnly, trickAll)})`);
console.log(`   solver L on these boards: ${f2(mean(pool.map((r) => r.solver?.L)))} as graded, ${f2(mean(pool.map((r) => r.solver?.Llocked)))} with the assumption`);
console.log('   a high share means players assume it anyway: the declined fix would match them\n');

console.log('12 PATCHES — seconds from first touch to finished, route patches only');
const patches = pool.flatMap((r) => r.patches.filter((p) => p.onRoute && p.firstTouch != null && p.done != null).map((p) => ({ ...p, s: (p.done - p.firstTouch) / 1000 })));
for (const sz of [...new Set(patches.map((p) => p.size))].sort((a, b) => a - b)) {
  const xs = patches.filter((p) => p.size === sz);
  console.log(`   size ${String(sz).padStart(2)}${xs[0].twoCell ? ' (two-cell)' : ''}: ${f2(median(xs.map((p) => p.s)))} s  (${xs.length})`);
}
console.log('');

console.log('13 PLAYERS');
for (const who of [...new Set(pool.map((r) => r.player))]) {
  const rs = pool.filter((r) => r.player === who);
  const dir = rs.map((r) => r.direction).filter(Boolean);
  const top = Object.entries(dir.reduce((o, d) => ((o[d] = (o[d] ?? 0) + 1), o), {})).sort((a, b) => b[1] - a[1])[0];
  const learn = spearman(rs.map((r) => r.order?.pos ?? null), rs.map((r) => r.perPad));
  const tire = spearman(rs.map((r) => r.session?.sinceStartMs ?? null), rs.map((r) => r.perPad));
  const ex = rs.find((r) => r.experience)?.experience;
  console.log(`   ${String(who).padEnd(12)} ${rs.length} plays · ✕ per pad ${f2(mean(rs.map((r) => r.xPerPad)))} · mostly ${top?.[0] ?? '-'} · faster through the set ${f2(learn)} · slower with session time ${f2(tire)}`
    + `${ex ? ` · reached pond ${ex.frontier ?? '-'}` : ''} · ${rs[0].deviceInfo?.kind ?? '-'}/${rs[0].deviceInfo?.pointer ?? '-'}`);
}
console.log('   (learning or fatigue correlations near ±1 mean order effects; the shuffled order is there to average them out)\n');

console.log('14 STUDY NUMBERS (fix 9) — against stuck moments per pad, all ponds (Spearman)');
for (const k of ['D', 'W', 'N', 'B']) {
  const xs = byPond.filter((x) => x.t[k] != null);
  console.log(`   ${k}: ${f2(spearman(xs.map((x) => x.t[k]), xs.map((x) => x.stuckPerPad)))}  (${xs.length} ponds)`);
}
}
