/* Pond Tracer Player — assemble the single-file page.
   Run:  node tools/tracer-player/build.mjs    writes dist/pond-tracer-player.html

   page/page.html holds the markup, styles and player script, with two
   placeholders that are replaced by the engine and the pond data inline, so the
   page is one self-contained file (it is published as a claude.ai artifact, which
   only loads scripts from a few CDNs). */

import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(resolve(HERE, p), 'utf8');

const page = read('page/page.html');
const engine = read('engine/dryrun.js');
const ponds = read('data/ponds.js');
for (const mark of ['<script>/*ENGINE*/</script>', '<script>/*PONDS*/</script>']) {
  if (!page.includes(mark)) throw new Error(`page/page.html lost its ${mark} placeholder`);
}
// functions as replacements, so a "$" in the inlined code is never read as a pattern
const out = page
  .replace('<script>/*ENGINE*/</script>', () => `<script>${engine}</script>`)
  .replace('<script>/*PONDS*/</script>', () => `<script>${ponds}</script>`);

mkdirSync(resolve(HERE, 'dist'), { recursive: true });
const file = resolve(HERE, 'dist/pond-tracer-player.html');
writeFileSync(file, out);
console.log(`wrote ${file} (${(out.length / 1024).toFixed(0)} KB)`);
