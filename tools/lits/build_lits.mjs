/* Domino Path — the LITS lab bank: 30 levels, six at each rank R1–R5.
   -----------------------------------------------------------------------------
   Run:  node tools/lits/build_lits.mjs            writes src/litsBank.js
         node tools/lits/build_lits.mjs --dry-run  prints the tally, writes nothing
         node tools/lits/build_lits.mjs --seed 7   another deterministic run

   The hard ranks take a while, so they can be built in parallel and merged:
         node tools/lits/build_lits.mjs --ranks 5 --seed 11 --pool r5a.json
         node tools/lits/build_lits.mjs --merge r5a.json r4a.json ...

   How a level is made (see "hill climbing" below):
     1  Random regions of four to seven cells (six to nine for R4–R5).
     2  Border cells move to the region next door while the number of answers
        falls, until there is exactly one.
     3  Graded with the R1–R5 scale in src/litsEngine.js. Below the rank wanted,
        it is hardened: more moves that keep one answer and raise the grade.
        Random boards are almost all R1–R2, so R3–R5 come from this step.
   Then node tools/lits/verify_lits.mjs re-checks the bank as written.

   --answer-first keeps the first method tried: plant the answer's pieces, then
   grow regions around them. It is a dead end (about 0.2 % of answers can be
   made unique, since a cell added to a region only ever adds options) and is
   kept only so the comparison can be rerun.

   Within a rank the six are an even spread by rating, ordered by size. */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ORIENTS, neighbours, prepare, solutions, countSolutions, grade, check,
} from '../../src/litsEngine.js';

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const SEED = Number(args[args.indexOf('--seed') + 1]) || 2026;
const PER_RANK = 6;
const DENSITY = Number(args[args.indexOf('--density') + 1]) || 0.55;
const STATS = args.includes('--stats');

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ the answer */

function makeAnswer(n, rng, density) {
  const N = n * n;
  const owner = new Int16Array(N).fill(-1);
  const pieces = [];
  const target = Math.round((N * density) / 4);

  const fits = (cells, shape, first) => {
    if (cells.some((i) => owner[i] >= 0)) return false;
    const mine = new Set(cells);
    let touches = first;
    for (const i of cells) for (const j of neighbours(i, n)) {
      if (mine.has(j) || owner[j] < 0) continue;
      touches = true;
      if (pieces[owner[j]].shape === shape) return false;
    }
    if (!touches) return false;
    // no 2×2 with the shading so far
    for (const i of cells) {
      const r = (i / n) | 0, c = i % n;
      for (const [dr, dc] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
        const r0 = r + dr, c0 = c + dc;
        if (r0 < 0 || c0 < 0 || r0 >= n - 1 || c0 >= n - 1) continue;
        const w = [r0 * n + c0, r0 * n + c0 + 1, (r0 + 1) * n + c0, (r0 + 1) * n + c0 + 1];
        if (w.every((k) => mine.has(k) || owner[k] >= 0)) return false;
      }
    }
    return true;
  };

  const all = [];
  for (const o of ORIENTS) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const cells = o.cells.map(([dr, dc]) => [r + dr, c + dc]);
    if (cells.some(([a, b]) => a >= n || b >= n)) continue;
    all.push({ shape: o.shape, cells: cells.map(([a, b]) => a * n + b) });
  }

  while (pieces.length < target) {
    const ok = all.filter((p) => fits(p.cells, p.shape, pieces.length === 0));
    if (!ok.length) break;
    const p = ok[(rng() * ok.length) | 0];
    p.cells.forEach((i) => { owner[i] = pieces.length; });
    pieces.push(p);
  }
  return { owner, pieces };
}

/* ---------------------------------------------------------------- the regions

   Each piece starts as its own region, so the answer is trivially the only one.
   Blank cells are handed out one at a time, the most constrained first (the one
   with the fewest touching regions that keep the answer unique), to one of
   those regions. Handing out a cell only ADDS options, so a cell that no region
   can take now never can later: the answer is dropped. */

const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';

function grow(n, owner, pieces, rng) {
  const N = n * n;
  const region = Array.from(owner);
  const levelOf = () => {
    const regions = pieces.map(() => []);
    region.forEach((r, i) => { if (r >= 0) regions[r].push(i); });
    return { n, region: [...region], regions };
  };
  const unique = () => solutions(prepare(levelOf()), 2).length === 1;
  const optsOf = (i) => {
    const out = [];
    for (const r of new Set(neighbours(i, n).map((j) => region[j]).filter((r) => r >= 0))) {
      region[i] = r;
      if (unique()) out.push(r);
      region[i] = -1;
    }
    return out;
  };
  for (;;) {
    let best = null;
    for (let i = 0; i < N; i++) {
      if (region[i] >= 0 || !neighbours(i, n).some((j) => region[j] >= 0)) continue;
      const o = optsOf(i);
      if (!o.length) return null;
      if (!best || o.length < best[1].length || (o.length === best[1].length && rng() < 0.5)) best = [i, o];
      if (o.length === 1) break;
    }
    if (!best) return levelOf();
    const [i, o] = best;
    region[i] = o[(rng() * o.length) | 0];
  }
}

/* ------------------------------------------------------------- hill climbing

   The other way in, and the one that works: no answer first. Cut the board into
   random regions of four to seven cells, then move one border cell at a time to
   the region next door, keeping a move when the number of answers (counted up
   to CAP) does not go up and never letting it reach zero. Stops at exactly one. */

const CAP = 40;

function partition(n, rng, big) {
  const N = n * n;
  // bigger regions leave more room to hide the answer: the hard ranks get them
  const k = Math.round(N / (big ? 6 + rng() * 2 : 4.8 + rng() * 1.4));
  const region = new Array(N).fill(-1);
  const size = new Array(k).fill(0);
  const cells = [...Array(N).keys()].sort(() => rng() - 0.5);
  for (let r = 0; r < k; r++) { region[cells[r]] = r; size[r] = 1; }
  for (;;) {
    const front = [];
    for (let i = 0; i < N; i++) {
      if (region[i] < 0 && neighbours(i, n).some((j) => region[j] >= 0)) front.push(i);
    }
    if (!front.length) break;
    const i = front[(rng() * front.length) | 0];
    // the smallest touching region takes it, so sizes stay close
    const opts = [...new Set(neighbours(i, n).map((j) => region[j]).filter((r) => r >= 0))];
    opts.sort((a, b) => size[a] - size[b] || rng() - 0.5);
    region[i] = opts[0];
    size[opts[0]]++;
  }
  return size.every((z) => z >= 4) ? region : null;
}

const levelFrom = (n, region) => {
  const regions = [];
  region.forEach((r, i) => { (regions[r] ||= []).push(i); });
  return { n, region: [...region], regions };
};

function joinedWithout(n, region, reg, skip) {
  const cells = [];
  region.forEach((r, i) => { if (r === reg && i !== skip) cells.push(i); });
  const seen = new Set([cells[0]]);
  const q = [cells[0]];
  while (q.length) {
    const i = q.pop();
    for (const j of neighbours(i, n)) if (j !== skip && region[j] === reg && !seen.has(j)) { seen.add(j); q.push(j); }
  }
  return seen.size === cells.length;
}

function climb(n, rng, big) {
  const N = n * n;
  const region = partition(n, rng, big);
  if (!region) return null;
  const size = [];
  region.forEach((r) => { size[r] = (size[r] || 0) + 1; });
  const score = () => {
    const c = countSolutions(prepare(levelFrom(n, region)), CAP);
    return c === 0 ? Infinity : c;
  };
  let cur = score();
  for (let it = 0; it < 30 * N && cur > 1; it++) {
    const i = (rng() * N) | 0;
    const a = region[i];
    if (size[a] <= 4) continue;
    const outs = neighbours(i, n).map((j) => region[j]).filter((r) => r !== a);
    if (!outs.length || !joinedWithout(n, region, a, i)) continue;
    const b = outs[(rng() * outs.length) | 0];
    region[i] = b;
    const s = cur === Infinity ? score() : score();
    if (s <= cur || (s < Infinity && rng() < 0.03)) {
      cur = s; size[a]--; size[b]++;
    } else {
      region[i] = a;
    }
  }
  return cur === 1 ? levelFrom(n, region) : null;
}

/* ------------------------------------------------------------------- the build */

// the board sizes each rank is drawn from
const PLAN = {
  1: [6],
  2: [6, 7],
  3: [7, 8],
  4: [8, 9],
  5: [9, 10],
};

const rng = mulberry(SEED);
const found = { 1: [], 2: [], 3: [], 4: [], 5: [] };
const seenG = new Set();
const tally = {};
const diag = { answers: 0, dropped: 0, gradeMs: 0 };
const t0 = Date.now();

const CLIMB = !args.includes('--answer-first');

/* Grading toward a target. R5 checks are slow (a supposition inside a
   supposition), so grade to R4 first and only grade in full a board that R4
   cannot finish — that one is R5 or beyond. */
function gradeFor(level, target) {
  const cap = Math.min(target, 4);
  const g = grade(level, { maxRank: cap });
  return g.rank > cap && target === 5 ? grade(level) : g;
}

/* Hardening: from a unique board, keep moving border cells while the answer
   stays the only one, the rank does not pass the target and the rating does
   not fall. Random boards almost all grade R1–R2; this is where R3–R5 come from. */
function harden(n, level, gr, target) {
  const N = n * n;
  const region = [...level.region];
  const size = [];
  region.forEach((r) => { size[r] = (size[r] || 0) + 1; });
  let cur = gr;
  for (let it = 0; it < 12 * N && cur.rank < target; it++) {
    const i = (rng() * N) | 0;
    const a = region[i];
    if (size[a] <= 4) continue;
    const outs = neighbours(i, n).map((j) => region[j]).filter((r) => r !== a);
    if (!outs.length || !joinedWithout(n, region, a, i)) continue;
    const b = outs[(rng() * outs.length) | 0];
    region[i] = b;
    const lv = levelFrom(n, region);
    let keep = false;
    if (countSolutions(prepare(lv), 2) === 1) {
      const g = gradeFor(lv, target);
      if (g.rank <= target && g.rating >= cur.rating) { cur = g; keep = true; }
    }
    if (keep) { size[a]--; size[b]++; } else region[i] = a;
  }
  return { level: levelFrom(n, region), gr: cur };
}

function attempt(n, target) {
  diag.answers++;
  let level;
  if (CLIMB) {
    level = climb(n, rng, target >= 4);
  } else {
    const { owner, pieces } = makeAnswer(n, rng, DENSITY);
    if (pieces.length < 4) return null;
    level = grow(n, owner, pieces, rng);
  }
  if (!level) { diag.dropped++; return null; }
  const tg = Date.now();
  let gr = gradeFor(level, target);
  if (gr.rank < target) ({ level, gr } = harden(n, level, gr, target));
  // a capped grade only says "beyond the target": grade it in full
  if (gr.rank > target) gr = grade(level);
  diag.gradeMs = Math.max(diag.gradeMs, Date.now() - tg);
  const sols = solutions(prepare(level), 2);
  if (sols.length !== 1) throw new Error('not unique after the build');
  if (!check(level, sols[0]).solved) throw new Error('the answer breaks the rules');
  const g36 = level.region.map((r) => B36[r]).join('');
  if (seenG.has(g36)) return null;
  seenG.add(g36);
  return { n, g: g36, sol: sols[0], ...gr };
}

const SPARE = 2;  // keep a few per rank, then take an even spread by rating
const ONLY = args.includes('--ranks') ? args[args.indexOf('--ranks') + 1].split(',').map(Number) : [1, 2, 3, 4, 5];
const MERGE = args.includes('--merge') ? args.slice(args.indexOf('--merge') + 1).filter((a) => !a.startsWith('--')) : null;
const POOL = args.includes('--pool') ? args[args.indexOf('--pool') + 1] : null;
const room = (r) => !MERGE && found[r].length < PER_RANK * SPARE;
const want = (r) => ONLY.includes(r) && room(r);
const MINUTES = Number(args[args.indexOf('--minutes') + 1]) || 30;
const deadline = t0 + MINUTES * 60 * 1000;
let tries = 0;
for (const file of MERGE || []) {
  const pool = JSON.parse(readFileSync(file, 'utf8'));
  for (const r of Object.keys(found)) {
    for (const e of pool[r] || []) if (!seenG.has(e.g)) { seenG.add(e.g); found[r].push(e); }
  }
}
while (!MERGE && Date.now() < deadline) {
  const ranks = Object.keys(PLAN).map(Number).filter(want);
  if (!ranks.length) break;
  const target = ranks[tries++ % ranks.length];
  const n = PLAN[target][(rng() * PLAN[target].length) | 0];
  const got = attempt(n, target);
  if (!got) continue;
  const key = `${n}:R${got.rank}`;
  tally[key] = (tally[key] || 0) + 1;
  if (got.rank >= 1 && got.rank <= 5 && room(got.rank) && PLAN[got.rank].includes(n)) {
    found[got.rank].push(got);
    if (POOL) writeFileSync(POOL, JSON.stringify(found));  // so a stopped run keeps what it found
  }
  if (STATS) console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s  ${n}×${n} R${got.rank} (wanted R${target})  ${Object.entries(found).map(([r, l]) => `R${r}:${l.length}`).join(' ')}`);
}
console.log('\nunique levels by size:rank', tally, diag, `${tries} answers tried in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

if (POOL) {
  writeFileSync(POOL, JSON.stringify(found));
  console.log(`wrote the pool to ${POOL}`);
  process.exit(0);
}

const bank = [];
for (let r = 1; r <= 5; r++) {
  const pool = found[r].sort((a, b) => a.rating - b.rating);
  if (pool.length < PER_RANK) console.warn(`only ${pool.length} at R${r}`);
  // an even spread across the pool, easiest to hardest
  const pick = pool.length <= PER_RANK ? pool
    : Array.from({ length: PER_RANK }, (_, k) => pool[Math.round((k * (pool.length - 1)) / (PER_RANK - 1))]);
  pick.sort((a, b) => a.n - b.n || a.rating - b.rating);
  pick.forEach((e) => bank.push({
    id: `lits_${r}_${bank.length + 1}`,
    n: e.n, rank: r, rating: e.rating, steps: e.steps, g: e.g, sol: e.sol,
  }));
}

for (const e of bank) console.log(`R${e.rank}  ${e.n}×${e.n}  rating ${e.rating}  steps ${e.steps.join('/')}`);

if (!DRY) {
  const out = join(dirname(fileURLToPath(import.meta.url)), '../../src/litsBank.js');
  const head = `/* Domino Path — the LITS lab bank. GENERATED by tools/lits/build_lits.mjs; do not edit.
   ${bank.length} levels, six per rank R1–R5 (src/litsEngine.js grades them), every one
   with exactly one answer. g = region id per cell (base 36), sol = the shaded
   cells of the answer, steps = deductions per technique. Cells are r*n + c.
   Seed ${SEED}. Built ${new Date().toISOString().slice(0, 10)}. */
export const LITS_BANK = ${JSON.stringify(bank)};\n`;
  writeFileSync(out, head);
  console.log(`wrote ${out}`);
}
