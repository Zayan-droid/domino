/* Domino Path — the LAB bank: 24 ponds for the "no free guesses" prototype.
   -----------------------------------------------------------------------------
   Run:  node tools/lab/build_lab.mjs            writes src/labBank.js
         node tools/lab/build_lab.mjs --dry-run  prints the tally, writes nothing

   The prototype changes two things and this tool prepares the ponds for both:

     1  Every patch is on the route. A patch the stored route does not cross is
        "idle" today: it may stay empty, so the player cannot tell it from a
        patch that matters. Here every idle patch is BLANKED — its cells become
        dry ground no pad can sit on — so "every patch holds exactly one hop" is
        true of the answer, and reaching the flower is the same thing as filling
        every patch.
     2  A retreat costs a heart (src/LabGame.jsx). Nothing to prepare here.

   The 24 are not hand-picked: they are the middle of each bank (banks are sorted
   by rating, so the middle is the typical pond of that size and rank).

   Four more follow them, and these ARE picked: the only four ponds in the main
   and Super Hard banks that still grade rank 4 or 5 under the new rule
   (tools/lab/regrade_all.mjs). The middle of every bank turned out rank 1–2
   under the new rule, so without these the lab could not show what a hard pond
   feels like when a retreat costs a heart.

   What is checked for every pond, and the build stops if any check fails:
     - the lab copy of the grader, with no dry cells and the new rule off, gives
       the bank's own rank and steps (the copy is faithful);
     - no locked pad sits in an idle patch, and every live patch holds exactly
       two touching route pads;
     - the blanked pond still has ONE route under the cap rule (lab copy of the
       proof, dry cells barred), with the pond's own locked pads.

   It then regrades each pond under the new rule (dry cells are water from the
   start; "every patch holds a hop" is a Basics deduction), and reports which
   locked pads the blanked pond no longer needs for its proof — reported only;
   the lab ponds keep every locked pad unless --trim is passed. */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { BANK, SUPER_BANK } from '../../src/bank.js';
import { grade as gradeLab } from './grade_lab.mjs';
import { provesOneRoute } from './route_dry.mjs';
import { nbrIdx } from '../lib/board.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../../src/labBank.js');
const DRY_RUN = process.argv.includes('--dry-run');
const TRIM = process.argv.includes('--trim');
const BUDGET = 20_000_000;

/* Which ponds: [bank key, how many, section]. The four 5×5 are the warm-up,
   where the new rule is learned and a retreat is still free. */
const PLAN = [
  ['5_1', 2, 'warm'], ['5_2', 2, 'warm'],
  ['6_2', 2, 'six'], ['6_3', 2, 'six'], ['6_4', 2, 'six'], ['6_5', 2, 'six'],
  ['7_2', 2, 'seven'], ['7_3', 2, 'seven'], ['7_4', 2, 'seven'], ['7_5', 2, 'seven'],
  ['8_5', 2, 'eight'],
  ['super', 2, 'super'],
  // the four that stay rank 4–5 under the new rule: [bank key, [indices], section]
  ['7_4', [254], 'hard'], ['8_4', [51], 'hard'], ['super', [239], 'hard'], ['7_5', [189], 'hard'],
];

/** The `count` entries around the middle of a list, or the ones at the indices given. */
function middle(list, count) {
  if (Array.isArray(count)) return count.map((index) => ({ e: list[index], index }));
  const from = Math.floor((list.length - count) / 2);
  return list.slice(from, from + count).map((e, k) => ({ e, index: from + k }));
}

function fail(id, why) {
  console.error(`✗ ${id}: ${why}`);
  process.exit(1);
}

function prepare(e, n, src, index, section) {
  const cell = (i) => [(i / n) | 0, i % n];
  const nb = nbrIdx(n);
  const owner = [...e.g].map((ch) => parseInt(ch, 36));
  const patchCount = Math.max(...owner) + 1;
  const patches = Array.from({ length: patchCount }, () => []);
  owner.forEach((p, i) => patches[p].push(i));
  const route = new Set(e.s);
  const locked = [...new Set([...e.a, ...e.p, e.f, e.w])];

  const live = patches.map((cells) => cells.some((c) => route.has(c)));
  const dry = [];
  owner.forEach((p, i) => { if (!live[p]) dry.push(i); });

  // the answer under the new rule: two touching route pads in every live patch
  patches.forEach((cells, p) => {
    if (!live[p]) return;
    const on = cells.filter((c) => route.has(c));
    if (on.length !== 2 || !nb[on[0]].includes(on[1])) fail(e.id, `patch ${p} holds ${on.length} route pads`);
  });
  for (const c of locked) if (!live[owner[c]]) fail(e.id, `locked pad ${c} sits in an idle patch`);

  const full = {
    n,
    regions: patches.map((cells) => cells.map(cell)),
    anchors: e.a.map(cell),
    lilies: e.p.map(cell),
    solution: e.s.map(cell),
    start: cell(e.f),
    goal: cell(e.w),
  };
  const blank = (pins) => ({
    ...full,
    regions: patches.filter((_, p) => live[p]).map((cells) => cells.map(cell)),
    lilies: pins.map(cell),
    dry: dry.map(cell),
  });

  // 1. the copy of the grader is faithful
  const base = gradeLab(full);
  if (!base || base.r !== e.r || base.steps.join() !== e.k.join()) {
    fail(e.id, `lab grader gives ${base ? `r${base.r} [${base.steps}]` : 'null'}, bank says r${e.r} [${e.k}]`);
  }

  // 2. the blanked pond still has one route (cap rule, dry cells barred)
  const proves = (pins) => provesOneRoute(
    blank(pins), [...e.a, ...pins].map(cell), e.s, { budget: BUDGET, dry: dry.map(cell) },
  );
  if (proves(e.p) !== true) fail(e.id, 'the blanked pond does not prove one route');

  // 3. regrade under the new rule, same locked pads
  const regrade = gradeLab(blank(e.p), { hop: true });
  if (!regrade) fail(e.id, 'the new-rule grader does not land on the route');

  // 4. which locked pads does the blanked pond no longer need? newest first,
  //    the flower and the frog always stay; a pad is only spare if the pond
  //    still proves AND still grades without it.
  const pins = [...e.p];
  for (let i = pins.length - 1; i >= 0; i--) {
    if (pins[i] === e.w || pins[i] === e.f) continue;
    const keep = pins.splice(i, 1)[0];
    if (proves(pins) !== true || !gradeLab(blank(pins), { hop: true })) pins.splice(i, 0, keep);
  }
  const trimmed = gradeLab(blank(pins), { hop: true });

  const lockedLab = TRIM ? [...new Set([...e.a, ...pins, e.f, e.w])] : locked;
  return {
    entry: {
      id: e.id,
      n,
      section,
      src: `${src}#${index}`,
      g: e.g,
      a: e.a,
      p: e.p,
      pl: TRIM ? pins : e.p,          // locked pads in the lab pond
      s: e.s,
      f: e.f,
      w: e.w,
      dry,
      oldRank: e.r,
      oldRating: e.x,
      newRank: (TRIM ? trimmed : regrade).r,
      newRating: (TRIM ? trimmed : regrade).rating,
      newSteps: (TRIM ? trimmed : regrade).steps,
    },
    row: {
      id: e.id.slice(0, 10),
      src: `${src}#${index}`,
      n,
      patches: `${patchCount}→${live.filter(Boolean).length}`,
      dry: dry.length,
      cells: `${n * n}→${n * n - dry.length}`,
      route: e.s.length,
      locked: `${locked.length}→${lockedLab.length}`,
      toPlace: `${e.s.length - locked.length}→${e.s.length - lockedLab.length}`,
      old: `r${e.r} ${e.x} [${e.k}]`,
      new: `r${regrade.r} ${regrade.rating} [${regrade.steps}]`,
      spare: e.p.length - pins.length,
      trimmed: `r${trimmed.r} ${trimmed.rating} [${trimmed.steps}]`,
    },
  };
}

const entries = [], rows = [];
for (const [key, count, section] of PLAN) {
  if (key === 'super') {
    for (const { e, index } of middle(SUPER_BANK, count)) {
      const got = prepare(e, e.n ?? 9, 'super', index, section);
      entries.push(got.entry); rows.push(got.row);
    }
    continue;
  }
  const n = Number(key.split('_')[0]);
  for (const { e, index } of middle(BANK[key], count)) {
    const got = prepare(e, n, key, index, section);
    entries.push(got.entry); rows.push(got.row);
  }
}

console.table(rows);
const down = rows.filter((r, i) => entries[i].newRank < entries[i].oldRank).length;
console.log(`${rows.length} ponds. Rank drops under the new rule on ${down}; locked pads the blanked pond no longer needs: ${rows.reduce((a, r) => a + r.spare, 0)} in total.`);
console.log(TRIM ? 'Lab ponds use the TRIMMED locked pads.' : 'Lab ponds keep every locked pad.');

if (!DRY_RUN) {
  const head = `/* Domino Path — the LAB bank. GENERATED by tools/lab/build_lab.mjs; do not edit.
   24 ponds from the middle of each bank, then the four that stay rank 4–5 under
   the new rule, for the "no free guesses" prototype (src/LabGame.jsx, opened
   with ?lab=1). Not part of the ladder.
   Each entry: g = patch id per cell (base 36), a = anchors, p = the bank's
   locked pads, pl = the locked pads in the lab pond, s = the route, f/w = frog/
   flower, dry = the cells of the patches the route does not cross (blanked
   under the new rule), oldRank/oldRating = the bank's grade, newRank/newRating/
   newSteps = the grade under the new rule, src = bank key and index.
   Cells are r*n + c. Built ${new Date().toISOString().slice(0, 10)}${TRIM ? ' with --trim' : ''}. */
`;
  writeFileSync(OUT, `${head}export const LAB_BANK = ${JSON.stringify(entries)};\n`);
  console.log('wrote', OUT);
}
