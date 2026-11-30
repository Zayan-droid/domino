/* Puts finished v4 builds into the game's bank files.
   -----------------------------------------------------------------------------
   usage: node tools/build/install_banks.mjs tools/build/.out/early4.json … [--dry]

   The reviewed step after tools/build/build.mjs (which never writes src/):
     1. copies src/bank.js and src/lateBank.js to legacy/pre-v4-banks/ (once);
     2. replaces every bank key a build produced, keeping every key no v4 build
        makes (specials, variety, the early Super Hard schedule, early 8×8 and
        Boss below 9×9, late 7×7 — DIFFICULTY_V4.md section 6 says which);
        the 'super' key of a 9×9 build becomes LATE_SUPER;
     3. writes both files with a header saying what came from where.
   Then run the verifiers, tools/test/v4_acceptance.mjs and
   tools/depth/bank_diff.mjs old new before shipping. --dry only reports. */

import { readFileSync, writeFileSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '../../src');
const KEEP = resolve(HERE, '../../legacy/pre-v4-banks');
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const files = args.filter((a) => a.endsWith('.json'));
if (!files.length) { console.error('usage: node tools/build/install_banks.mjs <build.json> … [--dry]'); process.exit(2); }

const mainMod = await import(pathToFileURL(resolve(SRC, 'bank.js')).href);
const lateMod = await import(pathToFileURL(resolve(SRC, 'lateBank.js')).href);
const BANK = { ...mainMod.BANK };
const LATE_BANK = { ...lateMod.LATE_BANK };
let LATE_SUPER = lateMod.LATE_SUPER;
const replaced = { bank: {}, lateBank: {} };

for (const f of files) {
  const j = JSON.parse(readFileSync(resolve(f), 'utf8'));
  if (!j.criteria?.startsWith('v4')) throw new Error(`${f}: not a v4 build (${j.criteria})`);
  if (j.bankFile !== 'bank' && j.bankFile !== 'lateBank') throw new Error(`${f}: goes to ${j.bankFile}, not a ladder bank (10×10: tools/build/install_ten.mjs)`);
  if (basename(f).includes('.sample.')) console.warn(`warning: ${f} is a trial (--sample) build`);
  for (const [k, list] of Object.entries(j.entries)) {
    for (const e of list) if (e.p[0] !== e.w) e.p = [e.w, ...e.p.filter((x) => x !== e.w)];
    if (j.bankFile === 'lateBank' && k === 'super') { LATE_SUPER = list; replaced.lateBank.super = list.length; continue; }
    // every bank keeps the flower first among the locked pads (build_banks --verify checks it);
    // a few climbs started from a turned old pond lost it, while it stayed locked as an anchor
    for (const e of list) if (e.p[0] !== e.w) e.p = [e.w, ...e.p.filter((x) => x !== e.w)];
    const target = j.bankFile === 'lateBank' ? LATE_BANK : BANK;
    target[k] = list;
    replaced[j.bankFile][k] = list.length;
  }
}

const count = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length])));
console.log(`replacing in bank.js: ${JSON.stringify(replaced.bank)}`);
console.log(`replacing in lateBank.js: ${JSON.stringify(replaced.lateBank)}`);
if (DRY) process.exit(0);

mkdirSync(KEEP, { recursive: true });
for (const f of ['bank.js', 'lateBank.js']) if (!existsSync(resolve(KEEP, f))) copyFileSync(resolve(SRC, f), resolve(KEEP, f));

const today = new Date().toISOString().slice(0, 10);
writeFileSync(resolve(SRC, 'bank.js'), `/* Domino Path — puzzle banks. GENERATED; do not edit.
   v4 keys (${today}, tools/build/build.mjs + install_banks.mjs, DIFFICULTY_V4.md): ${JSON.stringify(replaced.bank)}.
   Their entries carry v4 = [rank 1 See it … 4 Boss, thinking moves, score], r = the
   ladder slot, th = tier H; in cursor order (score lowest first). Every other key is
   the pre-v4 bank (tools/build_banks.mjs, 2026-11-07), kept as it was; the old banks
   are in legacy/pre-v4-banks/.
   Every pond has exactly ONE route (tools/lib/route.mjs). BANK and SPECIAL_BANK are
   keyed "<size>_<slot rank>"; VARIETY_BANK "<flavour>_<size>_<rank>"; SUPER_BANK is
   the flat early Super Hard schedule. Cells are r*n + c. Fields: g patch id per cell
   (base 36), a anchors, p locked pads, s route, f/w frog/flower, x rating or score,
   id puzzle ID, h / th tier H (old / v4), pc pre-pad, z two-cell patches on the route.
     bank ${count(BANK)} */
export const BANK = ${JSON.stringify(BANK)};
export const SPECIAL_BANK = ${JSON.stringify(mainMod.SPECIAL_BANK)};
export const SUPER_BANK = ${JSON.stringify(mainMod.SUPER_BANK)};
export const VARIETY_BANK = ${JSON.stringify(mainMod.VARIETY_BANK)};
`);
writeFileSync(resolve(SRC, 'lateBank.js'), `/* Domino Path — late banks, ponds from 51 on. GENERATED; do not edit.
   v4 keys (${today}, tools/build/build.mjs + install_banks.mjs, DIFFICULTY_V4.md): ${JSON.stringify(replaced.lateBank)}.
   v4 entries: v4 = [rank, thinking moves, score], r = the ladder slot, th = tier H, in
   cursor order. Other keys are the pre-v4 late banks (legacy/pre-v4-banks/), kept.
   Same fields as bank.js. LATE_SUPER is the Super Hard schedule (n = size).
     late ${count(LATE_BANK)}, super ${LATE_SUPER.length} */
export const LATE_BANK = ${JSON.stringify(LATE_BANK)};
export const LATE_SUPER = ${JSON.stringify(LATE_SUPER)};
`);
console.log(`wrote src/bank.js and src/lateBank.js (old copies in legacy/pre-v4-banks/)`);
