/* Reflow the opening ponds so the first session ramps instead of spiking.
 *
 * WHY. Every arc ends on a crest — that is the ladder's shape and it is a good
 * one. But the FIRST crest sat at pond 12, and it was the hardest board in the
 * opening twenty-five: three anchors on a 5x5 with eight patches, thirteen pads
 * for the player to find, right after a pond that asked for six. A player meets
 * that inside their first sitting, which is the sitting that decides whether
 * there is a second one.
 *
 * WHAT. The levels in arcs 0 and 1 are re-ordered by ascending difficulty and
 * the two arcs are re-cut across the same 25 ponds. Nothing about any board
 * changes — every one is still the machine-proven board it was, carrying its
 * own anchors, solution and lilies — so the export's guarantees hold. Only the
 * ORDER changes, and with it which stretch a pond belongs to.
 *
 * The arc-0 crest tag comes off: after the reflow that slot is a middling board,
 * and "Still shallows — learn the ropes" should not advertise a wall it does not
 * have. The arc-1 crest keeps its tag and inherits the hardest of the twenty-
 * five, which is now pond 25 rather than pond 12.
 *
 * NOTE. Pond numbers below 26 move, so a saved `progress.done` from before this
 * ran points at different ponds. That is a one-time cost paid before launch.
 *
 * Run:  node tools/reflow_opening.mjs [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../src/levels.js', import.meta.url);
const BLOCK = 25;          // arcs 0 (12 ponds) + 1 (13 ponds)
const ARC0 = 12;           // where the cut between them falls

const src = readFileSync(FILE, 'utf8');
const head = src.slice(0, src.indexOf('const L = ['));
const rest = src.slice(src.indexOf('const L = ['));
const endAt = rest.indexOf('\n];') + 3;
const arrTxt = rest.slice(0, endAt).replace('const L = ', '');
const tail = rest.slice(endAt);

// eslint-disable-next-line no-eval
const L = eval(arrTxt.replace(/;\s*$/, ''));

/* How much a pond asks of the player. Chiefly the number of pads they have to
   find for themselves — the anchors are given — then board size, then how many
   patches have to be reasoned about at once. */
const score = (l) =>
  (l.solution.length - l.anchors.length) * 1000 + l.n * 10 + l.regions.length;

const opening = L.slice(0, BLOCK);
const before = opening.map(score);
// captured up front: `sorted` shares these objects and is about to retag them
const crestsBefore = opening.map((l, i) => (l.tier ? i + 1 : null)).filter(Boolean);

const sorted = [...opening].sort((a, b) => score(a) - score(b));

sorted.forEach((l, i) => {
  l.arc = i < ARC0 ? 0 : 1;
  const crest = i === BLOCK - 1;          // only arc 1 keeps a crest
  l.tier = crest ? 'HARD' : null;
  l.tierClass = crest ? 'hard' : '';
});

const next = [...sorted, ...L.slice(BLOCK)];

const pads = (l) => l.solution.length - l.anchors.length;
console.log('opening ramp — pads the player must find');
console.log('  before:', before.map((s) => Math.floor(s / 1000)).join(','));
console.log('  after: ', sorted.map(pads).join(','));
console.log('  crests before: pond', crestsBefore.join(', pond '));
console.log('  crest after:   pond', BLOCK);

/* The reorder must be a PERMUTATION and nothing else — same boards, same count,
   each one still internally sound. Generated data has a proof behind it; a
   reflow that quietly dropped or mangled a pond would throw that away. */
function check(l, i) {
  const at = `pond ${i + 1}`;
  const cells = new Set();
  for (const rg of l.regions) {
    for (const [r, c] of rg) {
      const k = `${r},${c}`;
      if (cells.has(k)) throw new Error(`${at}: cell ${k} is in two patches`);
      if (r < 0 || c < 0 || r >= l.n || c >= l.n) throw new Error(`${at}: cell ${k} is off the board`);
      cells.add(k);
    }
  }
  if (cells.size !== l.n * l.n) throw new Error(`${at}: patches cover ${cells.size} of ${l.n * l.n} cells`);

  const sol = new Set(l.solution.map(([r, c]) => `${r},${c}`));
  for (const [r, c] of l.anchors) {
    if (!sol.has(`${r},${c}`)) throw new Error(`${at}: anchor ${r},${c} is not on the solution`);
  }
  for (const rg of l.regions) {
    const inside = rg.filter(([r, c]) => sol.has(`${r},${c}`));
    if (inside.length !== 2) throw new Error(`${at}: a patch holds ${inside.length} pads, not 2`);
    const [a, b] = inside;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) {
      throw new Error(`${at}: a patch's two pads don't touch`);
    }
  }
  for (let r = 0; r < l.n - 1; r++) {
    for (let c = 0; c < l.n - 1; c++) {
      if ([[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].every(([y, x]) => sol.has(`${y},${x}`))) {
        throw new Error(`${at}: the solution contains a 2x2 block`);
      }
    }
  }
  // the solution is one connected run, and it joins frog to flower
  const seen = new Set([`${l.solution[0][0]},${l.solution[0][1]}`]);
  const q = [l.solution[0]];
  while (q.length) {
    const [r, c] = q.pop();
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${r + dr},${c + dc}`;
      if (sol.has(k) && !seen.has(k)) { seen.add(k); q.push([r + dr, c + dc]); }
    }
  }
  if (seen.size !== sol.size) throw new Error(`${at}: the solution is not one connected route`);
  for (const p of [l.start, l.goal]) {
    if (!sol.has(`${p[0]},${p[1]}`)) throw new Error(`${at}: frog or flower is off the route`);
  }
  for (const [r, c] of l.lilies) {
    if (!sol.has(`${r},${c}`)) throw new Error(`${at}: a lily sits off the route`);
  }
}

if (next.length !== L.length) throw new Error('pond count changed');
const sig = (l) => JSON.stringify([l.n, l.start, l.goal, l.anchors, l.regions, l.solution, l.lilies]);
const bag = new Map();
for (const l of L) bag.set(sig(l), (bag.get(sig(l)) || 0) + 1);
for (const l of next) {
  const n = bag.get(sig(l));
  if (!n) throw new Error('a pond in the output was not in the input');
  bag.set(sig(l), n - 1);
}
for (const [, n] of bag) if (n !== 0) throw new Error('a pond from the input is missing from the output');
next.forEach(check);
console.log(`\nverified: ${next.length} ponds, same set, each one sound`);

if (process.argv.includes('--check')) process.exit(0);

const pt = (p) => `[${p[0]},${p[1]}]`;
const list = (a) => `[${a.map(pt).join(',')}]`;
const regions = (rs) => `[${rs.map(list).join(',')}]`;

const body = next.map((l) => [
  '  {',
  `    arc: ${l.arc}, n: ${l.n}, tier: ${l.tier === null ? 'null' : `"${l.tier}"`}, tierClass: "${l.tierClass}",`,
  `    start: ${pt(l.start)}, goal: ${pt(l.goal)},`,
  `    anchors: ${list(l.anchors)},`,
  `    regions: ${regions(l.regions)},`,
  `    solution: ${list(l.solution)},`,
  `    lilies: ${list(l.lilies)},`,
  '  },',
].join('\n')).join('\n');

writeFileSync(FILE, `${head}const L = [\n${body}\n];${tail.slice(3)}`, 'utf8');
console.log(`\nrewrote src/levels.js — ${next.length} ponds`);
