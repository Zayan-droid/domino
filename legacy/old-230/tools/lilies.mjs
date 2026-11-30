/* Domino Path — lily placement, chosen and PROVEN.
   -----------------------------------------------------------------------------
   Run:  node tools/lilies.mjs          rewrite src/levels.js `lilies:` fields
         node tools/lilies.mjs --verify prove the shipped placement, touch nothing
         node tools/lilies.mjs --audit  report what an unproven placement allows

   THE RULE THIS EXISTS TO PROTECT
   A bud opens when the route reaches the pad it rides. That is all of it, and it
   is the rule a player reads straight off the board: a flower the frog can hop to
   is open, a flower it cannot is shut. Nothing about patches, nothing to explain.

   The pond still wins on coverage — every reed patch holds exactly one hop — so
   the simple rule is only honest if the two agree. What must never exist is a
   board with every bud open and a patch still owing its hop: the player would
   have done everything the pond showed them and be told no anyway. That is the
   bug, and it has been fixed in the wrong place twice — first by counting
   patches instead of blooms, then by hanging a set of patches off each bud and
   ringing the ones it was waiting on. Both were true and neither was visible.
   The fix belongs in the placement.

   THE PROPERTY THIS ENFORCES
   For every pond, in EVERY legal board where every lily is joined to the frog,
   every patch holds its hop.

   Two things follow, which is the whole point:
     • the pond can be won on the blooms alone — "every bloom open" and "every
       patch fed" are one statement, so the tally cannot outrun the picture; and
     • a pond that is short somewhere always has a bud out of reach to say so,
       in its own cell, where the player is already looking. Nothing has to glow.

   WHY IT IS CHEAP
   It sounds like it should cost a bud per patch, or two. It costs neither,
   because connectivity does the work: a patch left short usually cannot be
   routed around, so some bud goes unreached and the board refutes itself. A mean
   of 4.4 lilies against 9.75 patches, showing 8.5 of 19.5 solution cells as
   anchors — slightly FEWER buds than the weaker property this replaced, for a
   rule the player can actually see.

   WHY THE SEARCH IS EXHAUSTIVE
   "The player cannot get into that state" is a claim about every board, not
   about the solution, so it cannot be spot-checked. Each patch becomes a
   variable whose domain is its legal pad shapes — nothing, a lone pad, or a
   touching pair, always containing whatever anchors and buds it holds — and the
   search below refutes every combination that would leave a patch short. A pond
   only ships when the refutation is complete.
*/

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const LEVELS_PATH = resolve(HERE, '../src/levels.js');
const LEVELS = (await import(pathToFileURL(LEVELS_PATH).href)).default;

import { key, seedLilies, starve, chooseLilies, shapeErrors } from './lib/pins.mjs';

// ------------------------------------------------------------------ the modes

const fmt = (cells) => '[' + cells.map(([r, c]) => `[${r},${c}]`).join(',') + ']';
const mean = (xs) => (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2);

function writeLilies(all) {
  const src = readFileSync(LEVELS_PATH, 'utf8');
  const nl = src.includes('\r\n') ? '\r\n' : '\n';
  let i = -1;
  let missing = 0;
  const out = src.replace(/^([ \t]*)lilies: \[.*\],\r?\n|^([ \t]*)solution: (\[.*\]),\r?\n/gm, (m, indA, indB, sol) => {
    if (indA !== undefined) return ''; // drop any previous run's field
    i += 1;
    const cells = all[i];
    if (!cells) { missing += 1; return m; }
    return `${indB}solution: ${sol},${nl}${indB}lilies: ${fmt(cells)},${nl}`;
  });
  if (i + 1 !== all.length || missing) {
    throw new Error(`matched ${i + 1} ponds, expected ${all.length} (${missing} unmatched)`);
  }
  writeFileSync(LEVELS_PATH, out);
  return i + 1;
}

const mode = process.argv[2] ?? '';
const t0 = Date.now();

if (mode === '--audit') {
  // What placements that were NOT proven against this property allow: the buds
  // the game used to derive at runtime (one per limb), and the set shipped now.
  let seedBad = 0, seedEmpty = 0, shippedBad = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const L = LEVELS[i];
    const seed = [...seedLilies(L)];
    if (starve(L, seed).bad !== false) seedBad += 1;
    if (starve(L, seed, { emptyOnly: true }).bad === true) seedEmpty += 1;
    if (L.lilies?.length && starve(L, L.lilies.map(([r, c]) => key(r, c))).bad !== false) {
      shippedBad += 1;
    }
    if ((i + 1) % 50 === 0) console.log(`  ... ${i + 1}/${LEVELS.length}`);
  }
  console.log(`one-bud-per-limb placement: ${seedBad}/${LEVELS.length} ponds can look finished with a patch short`);
  console.log(`  with that patch left EMPTY: ${seedEmpty}/${LEVELS.length}`);
  console.log(`shipped placement: ${shippedBad}/${LEVELS.length} — expected 0`);
} else if (mode === '--verify') {
  let bad = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const L = LEVELS[i];
    const lil = (L.lilies ?? []).map(([r, c]) => key(r, c));
    const wrong = shapeErrors(L, lil);
    if (wrong.length) { console.log(`pond ${i + 1}: ${wrong.join('; ')}`); bad += 1; continue; }
    const res = starve(L, lil);
    if (res.bad !== false) {
      console.log(`pond ${i + 1}: FAILS — patch ${res.starved ?? '?'} can be left short behind a finished-looking route (${res.reason ?? ''})`);
      bad += 1;
    }
    if ((i + 1) % 50 === 0) console.log(`  ... ${i + 1}/${LEVELS.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  console.log(bad === 0
    ? `all ${LEVELS.length} ponds proven: reaching every bud forces every patch to hold its hop  (${((Date.now() - t0) / 1000).toFixed(0)}s)`
    : `${bad} pond(s) FAILED`);
  process.exit(bad === 0 ? 0 : 1);
} else {
  const all = [];
  let unproven = 0;
  const seedSizes = [], newAnchors = [], oldAnchors = [], oldSizes = [];
  for (let i = 0; i < LEVELS.length; i++) {
    const L = LEVELS[i];
    const anchors = new Set(L.anchors.map(([r, c]) => key(r, c)));
    const fresh = (ks) => L.anchors.length + ks.filter((k) => !anchors.has(k)).length;
    seedSizes.push(seedLilies(L).size);
    oldSizes.push(L.lilies?.length ?? 0);
    oldAnchors.push(fresh((L.lilies ?? []).map(([r, c]) => key(r, c))));
    const { lilies, proven } = chooseLilies(L, (m) => console.log(`pond ${i + 1}:${m}`));
    const wrong = proven ? shapeErrors(L, lilies) : [];
    if (!proven || wrong.length) {
      console.log(`pond ${i + 1}: UNPROVEN ${wrong.join('; ')}`);
      unproven += 1;
    }
    all.push(lilies.map((k) => k.split(',').map(Number)));
    newAnchors.push(fresh(lilies));
    if ((i + 1) % 50 === 0) console.log(`  ... ${i + 1}/${LEVELS.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  if (unproven) {
    console.log(`${unproven} pond(s) unproven — refusing to write`);
    process.exit(1);
  }
  const wrote = writeLilies(all);
  console.log(`\nwrote lilies for ${wrote} ponds in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log(`lilies per pond: ${mean(oldSizes)} (shipped) / ${mean(seedSizes)} (one per limb) -> ${mean(all.map((l) => l.length))}  (patches ${mean(LEVELS.map((L) => L.regions.length))})`);
  console.log(`pads shown from the start: ${mean(oldAnchors)} -> ${mean(newAnchors)} of ${mean(LEVELS.map((L) => L.solution.length))} solution cells`);
}
