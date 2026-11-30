/* Domino Path — the teaching ponds (1–10), generated and PROVEN.
   -----------------------------------------------------------------------------
   Run:  node tools/tutlevels.mjs            search for a set and print it
         node tools/tutlevels.mjs --write    search, then splice into src/levels.js
         node tools/tutlevels.mjs --verify   re-prove the ponds already shipped

   WHAT THIS EXISTS TO GUARANTEE

   The first six ponds teach the three rules, two ponds each, and a teaching pond
   is only honest if the rule it teaches is the rule it actually needs. "Pond 3
   is about connecting the route" is a claim about every board the player could
   build, not about the solution, so it cannot be eyeballed — it has to be
   refuted over the whole space.

   The space is small enough to walk exhaustively. Rule 1 says every reed patch
   holds exactly one hop, so a board is nothing more than one domino chosen per
   patch. Enumerate that product and you have every rule-1-legal board there is:

     S1   every patch holds exactly one hop            (rule 1)
     S12  ... and the route joins the frog to the flower (rule 2)
     S123 ... and no 2x2 block of pads anywhere         (rule 3)

   Each teaching pair then has to satisfy a shape, and the shapes are what make
   the lesson true:

     ponds 1-2  |S1| == 1
                Rule 1 alone pins the whole board. A player who knows only "two
                touching pads per patch" can finish it, and can never meet a
                route break or a 2x2 while doing so, because no other board
                exists to wander into.

     ponds 3-4  |S1| > 1, |S12| == 1, and NO board in S1 holds a 2x2
                Rule 1 leaves a choice and only connecting the route settles it.
                The 2x2 rule is not merely unnecessary here — it is unreachable,
                so it cannot fire and confuse the lesson.

     ponds 5-6  |S1| > 1, |S12| == |S1|, |S123| == 1
                Every rule-1 board already reaches the flower, so route-breaking
                is impossible and rule 2 stays invisible. The only thing left
                that can decide the board is the 2x2 ban.

   Ponds 7-10 carry no such claim — they are simply small and gentle (see EASY) —
   but they are still proven to have exactly one solution.

   HANDHOLDING IS ALSO MEASURED, not asserted: `place` is how many pads the
   player has to put down, and the search prefers the smallest boards with the
   fewest placements that still make the rule bite.
*/

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const LEVELS_PATH = resolve(HERE, '../src/levels.js');

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (r, c) => r + ',' + c;
const unkey = (k) => k.split(',').map(Number);

/* ------------------------------------------------------------------- random */

// A seeded PRNG, so a run that finds a good set can be reproduced exactly.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
const pick = (rand, xs) => xs[Math.floor(rand() * xs.length)];

/* ------------------------------------------------------------- the enumerator
   Every rule-1-legal board is one domino per patch. `dominoes` lists a patch's
   legal hops; `product` walks every combination. */

function dominoes(cells) {
  const set = new Set(cells.map(([r, c]) => key(r, c)));
  const out = [];
  for (const [r, c] of cells) {
    for (const [dr, dc] of [[1, 0], [0, 1]]) { // each pair once
      const k = key(r + dr, c + dc);
      if (set.has(k)) out.push([key(r, c), k]);
    }
  }
  return out;
}

/** Boards (as Sets of cell keys) where every patch holds exactly one hop. */
function enumerateS1(regions, anchorKeys, cap = 400000) {
  const perRegion = regions.map((cells) => {
    const anchorsHere = cells.map(([r, c]) => key(r, c)).filter((k) => anchorKeys.has(k));
    return dominoes(cells).filter((d) => anchorsHere.every((a) => d.includes(a)));
  });
  if (perRegion.some((d) => d.length === 0)) return null; // a patch with no legal hop
  let total = 1;
  for (const d of perRegion) { total *= d.length; if (total > cap) return null; }

  const out = [];
  const walk = (i, acc) => {
    if (i === perRegion.length) { out.push(new Set(acc)); return; }
    for (const d of perRegion[i]) walk(i + 1, acc.concat(d));
  };
  walk(0, []);
  return out;
}

const joins = (filled, start) => {
  const s = key(start[0], start[1]);
  if (!filled.has(s)) return false;
  const seen = new Set([s]);
  const stack = [start];
  while (stack.length) {
    const [r, c] = stack.pop();
    for (const [dr, dc] of DIRS) {
      const k = key(r + dr, c + dc);
      if (filled.has(k) && !seen.has(k)) { seen.add(k); stack.push([r + dr, c + dc]); }
    }
  }
  return seen.size === filled.size; // every pad, not just the flower
};

const hasSquare = (filled, n) => {
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      if (filled.has(key(r, c)) && filled.has(key(r, c + 1))
        && filled.has(key(r + 1, c)) && filled.has(key(r + 1, c + 1))) return true;
    }
  }
  return false;
};

/** The three nested sets, for one candidate pond. */
function classify(level) {
  const anchorKeys = new Set(level.anchors.map(([r, c]) => key(r, c)));
  const S1 = enumerateS1(level.regions, anchorKeys);
  if (!S1) return null;
  const S12 = S1.filter((f) => joins(f, level.start));
  const S123 = S12.filter((f) => !hasSquare(f, level.n));
  return { S1, S12, S123, n1: S1.length, n12: S12.length, n123: S123.length,
           squareReachable: S1.some((f) => hasSquare(f, level.n)) };
}

/* ------------------------------------------------------------- board shaping */

/** A random partition of the n x n grid into `k` orthogonally-connected patches. */
function partition(rand, n, k) {
  const all = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) all.push([r, c]);
  const owner = new Map();
  const seeds = [];
  const pool = all.slice();
  for (let i = 0; i < k; i++) {
    const j = Math.floor(rand() * pool.length);
    const cell = pool.splice(j, 1)[0];
    seeds.push([cell]);
    owner.set(key(cell[0], cell[1]), i);
  }
  // grow the patches a cell at a time until the grid is covered
  let progress = true;
  while (owner.size < all.length && progress) {
    progress = false;
    const order = [...seeds.keys()].sort(() => rand() - 0.5);
    for (const i of order) {
      const frontier = [];
      for (const [r, c] of seeds[i]) {
        for (const [dr, dc] of DIRS) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          if (!owner.has(key(rr, cc))) frontier.push([rr, cc]);
        }
      }
      if (!frontier.length) continue;
      const cell = pick(rand, frontier);
      owner.set(key(cell[0], cell[1]), i);
      seeds[i].push(cell);
      progress = true;
    }
  }
  if (owner.size < all.length) return null;      // a cell got walled off
  if (seeds.some((s) => s.length < 2)) return null; // a patch too small to hold a hop
  return seeds;
}

/* ---------------------------------------------------------------- the search */

// How gentle the first ten ponds have to be. `place` is pads the player puts
// down by hand — the honest measure of how much work a pond is.
const MAX_PATCH = 7; // bigger than this and a patch stops reading as a patch

const EASY = {
  1:  { n: 4, k: [4, 5], place: [2, 3] },
  2:  { n: 4, k: [4, 6], place: [2, 4] },
  3:  { n: 4, k: [4, 6], place: [3, 4] },
  4:  { n: 5, k: [5, 7], place: [3, 5] },
  5:  { n: 4, k: [4, 6], place: [3, 5] },
  6:  { n: 5, k: [5, 7], place: [4, 6] },
  7:  { n: 5, k: [5, 7], place: [4, 6] },
  8:  { n: 5, k: [5, 8], place: [5, 7] },
  9:  { n: 5, k: [5, 8], place: [5, 7] },
  10: { n: 5, k: [6, 8], place: [6, 8] },
};

const RULE_OF = { 1: 'one-hop', 2: 'one-hop', 3: 'one-route', 4: 'one-route', 5: 'no-square', 6: 'no-square' };

/** Does this candidate satisfy the teaching shape claimed for its pond? */
function teaches(pond, cls) {
  if (pond <= 2) return cls.n1 === 1;
  if (pond <= 4) return cls.n1 > 1 && cls.n12 === 1 && !cls.squareReachable;
  if (pond <= 6) return cls.n1 > 1 && cls.n12 === cls.n1 && cls.n123 === 1;
  return cls.n123 === 1;
}

/**
 * Anchors: start with every solution cell pinned, then lift as many as the
 * teaching shape survives. Fewer anchors means more for the player to do, so
 * this walks from "nothing to do" toward "as much as the proof allows".
 */
function thinAnchors(level, pond, wantPlace) {
  const sol = level.solution.map(([r, c]) => key(r, c));
  const startK = key(level.start[0], level.start[1]);
  let anchors = new Set(sol);
  const order = sol.filter((k) => k !== startK).sort(() => Math.random() - 0.5);
  for (const k of order) {
    if (sol.length - anchors.size >= wantPlace[1]) break;
    const trial = new Set(anchors); trial.delete(k);
    const cls = classify({ ...level, anchors: [...trial].map(unkey) });
    if (cls && teaches(pond, cls)) anchors = trial;
  }
  return [...anchors].map(unkey);
}

function candidate(rand, pond) {
  const spec = EASY[pond];
  const n = spec.n;
  const k = spec.k[0] + Math.floor(rand() * (spec.k[1] - spec.k[0] + 1));
  const regions = partition(rand, n, k);
  if (!regions) return null;
  if (regions.length !== k) return null;
  if (regions.some((cells) => cells.length > MAX_PATCH)) return null;

  // the solution is one domino per patch; take any rule-1 board that also joins
  // the frog to a flower and holds no 2x2, then let the anchors do the rest
  const probe = enumerateS1(regions, new Set());
  if (!probe) return null;
  const clean = probe.filter((f) => !hasSquare(f, n));
  if (!clean.length) return null;
  const filled = pick(rand, clean);
  const cells = [...filled].map(unkey);

  // frog and flower: two ends of ONE unbroken run of pads, as far apart as the
  // board allows. The solution itself has to be a single island or the pond
  // cannot be won — a bud on a stranded pad never opens.
  if (!joins(filled, cells[0])) return null;
  let best = null;
  for (const a of cells) {
    for (const b of cells) {
      if (a === b) continue;
      const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
      if (!best || d > best.d) best = { start: a, goal: b, d };
    }
  }
  if (!best || best.d < 2) return null;

  const level = {
    n, regions, start: best.start, goal: best.goal,
    solution: cells.sort((p, q) => p[0] - q[0] || p[1] - q[1]),
    anchors: [],
  };
  level.anchors = thinAnchors(level, pond, spec.place);

  const cls = classify(level);
  if (!cls || !teaches(pond, cls)) return null;
  const place = level.solution.length - level.anchors.length;
  if (place < spec.place[0] || place > spec.place[1]) return null;
  // the frog's pad is always down to begin with
  if (!level.anchors.some(([r, c]) => r === level.start[0] && c === level.start[1])) return null;
  return { level, cls, place };
}

function search(pond, tries = 900000) {
  const rand = rng(0x9e3779b9 ^ (pond * 2654435761));
  let found = null;
  for (let i = 0; i < tries; i++) {
    const c = candidate(rand, pond);
    if (!c) continue;
    // prefer the gentlest board that still makes the rule bite
    if (!found || c.place < found.place) found = c;
    if (found.place <= EASY[pond].place[0]) break;
  }
  return found;
}

/* ---------------------------------------------------------------- formatting */

const fmtCells = (cells) => '[' + cells.map(([r, c]) => `[${r},${c}]`).join(',') + ']';
const fmtRegions = (rs) => '[' + rs.map(fmtCells).join(',') + ']';

function ascii(level) {
  const owner = new Map();
  level.regions.forEach((cells, i) => cells.forEach(([r, c]) => owner.set(key(r, c), i)));
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  const anc = new Set(level.anchors.map(([r, c]) => key(r, c)));
  const letters = 'ABCDEFGH';
  const out = [];
  for (let r = 0; r < level.n; r++) {
    let line = '        ';
    for (let c = 0; c < level.n; c++) {
      const k = key(r, c);
      const L = letters[owner.get(k)] || '?';
      let mark = '.';
      if (r === level.start[0] && c === level.start[1]) mark = 'F';
      else if (r === level.goal[0] && c === level.goal[1]) mark = '*';
      else if (anc.has(k)) mark = 'o';
      else if (sol.has(k)) mark = '+';
      line += L + mark + ' ';
    }
    out.push(line);
  }
  return out.join('\n');
}

function report(pond, c) {
  const { cls, place, level } = c;
  const shape = pond <= 2 ? `|S1|=${cls.n1}`
    : pond <= 4 ? `|S1|=${cls.n1} |S12|=${cls.n12} 2x2-reachable=${cls.squareReachable}`
    : pond <= 6 ? `|S1|=${cls.n1} |S12|=${cls.n12} |S123|=${cls.n123}`
    : `|S123|=${cls.n123}`;
  console.log(
    `pond ${String(pond).padStart(2)}  ${String(RULE_OF[pond] || 'mixed').padEnd(10)}`,
    `${level.n}x${level.n}  patches ${String(level.regions.length).padStart(2)}`,
    `  place ${String(place).padStart(2)}`,
    `  ${shape}`,
  );
  console.log(ascii(level));
}

/* --------------------------------------------------------------------- main */

const argv = process.argv.slice(2);

const asPlayed = (level) => {
  const have = new Set(level.anchors.map(([r, c]) => key(r, c)));
  const extra = (level.lilies || []).filter(([r, c]) => !have.has(key(r, c)));
  return extra.length ? { ...level, anchors: [...level.anchors, ...extra] } : level;
};

if (argv.includes('--verify')) {
  const LEVELS = (await import(pathToFileURL(LEVELS_PATH).href)).default;
  let bad = 0;
  for (let pond = 1; pond <= 10; pond++) {
    const level = asPlayed(LEVELS[pond - 1]);
    const cls = classify(level);
    if (!cls) { console.log(`pond ${pond}  UNPROVABLE (search too wide)`); bad++; continue; }
    const ok = teaches(pond, cls);
    const place = level.solution.length - level.anchors.length;
    if (!ok) bad++;
    report(pond, { cls, place, level });
    if (!ok) console.log('        ^ does NOT satisfy its teaching shape');
  }
  console.log(bad ? `\n${bad} pond(s) failed` : '\nall 10 teaching ponds proven');
  process.exit(bad ? 1 : 0);
}

const found = [];
for (let pond = 1; pond <= 10; pond++) {
  const c = search(pond);
  if (!c) { console.error(`pond ${pond}: no candidate found`); process.exit(1); }
  found.push(c);
  report(pond, c);
}

if (argv.includes('--write')) {
  let src = readFileSync(LEVELS_PATH, 'utf8');
  // each shipped level is one `{ arc: ... },` block inside `const L = [`
  const startIdx = src.indexOf('const L = [');
  if (startIdx < 0) { console.error('could not find `const L = [`'); process.exit(1); }
  const blocks = [];
  let i = src.indexOf('{', startIdx);
  for (let b = 0; b < 10; b++) {
    let depth = 0, j = i;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') { depth--; if (depth === 0) break; }
    }
    blocks.push([i, j + 1]);
    i = src.indexOf('{', j + 1);
  }
  // rewrite back-to-front so earlier offsets stay valid
  for (let b = 9; b >= 0; b--) {
    const { level } = found[b];
    const old = src.slice(blocks[b][0], blocks[b][1]);
    const arc = (old.match(/arc:\s*(\d+)/) || [, '0'])[1];
    const tier = (old.match(/tier:\s*([^,]+),/) || [, 'null'])[1];
    const tierClass = (old.match(/tierClass:\s*("[^"]*")/) || [, '""'])[1];
    const next = `{
    arc: ${arc}, n: ${level.n}, tier: ${tier}, tierClass: ${tierClass},
    start: [${level.start}], goal: [${level.goal}],
    anchors: ${fmtCells(level.anchors.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]))},
    regions: ${fmtRegions(level.regions)},
    solution: ${fmtCells(level.solution)},
    lilies: [],
  }`;
    src = src.slice(0, blocks[b][0]) + next + src.slice(blocks[b][1]);
  }
  writeFileSync(LEVELS_PATH, src);
  console.log('\nwrote ponds 1-10 into src/levels.js — now run `node tools/lilies.mjs`');
}
