// Crop generated atlases and package their original alpha; no recolouring.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { MOSSKIP_IDS, MOSSKIP_FRAMES } from '../../src/mosskipCast.js';
const run = (...args) => execFileSync('magick', args, { encoding: 'utf8' }).trim();
const root = process.argv[2] || 'tools/cast/mosskip-cast-v2';
const manifest = { columns: 5, rows: 6, characters: [] };
for (const id of MOSSKIP_IDS) {
  const source = `${root}/${id}-atlas.png`;
  const out = `src/assets/mosskip-cast/${id}`;
  mkdirSync(out, { recursive: true });
  const [width, height] = run('identify', '-format', '%w %h', source).split(' ').map(Number);
  const cells = MOSSKIP_FRAMES.map((name, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    const x = Math.round(col * width / 5), y = Math.round(row * height / 6);
    const w = Math.round((col + 1) * width / 5) - x, h = Math.round((row + 1) * height / 6) - y;
    const cell = `${w}x${h}+${x}+${y}`;
    // Adjacent rows can leave tiny fragments at a cell boundary. Register to
    // the main connected character, not those fragments; retain original alpha.
    const components = run(source, '-crop', cell, '+repage', '-alpha', 'extract', '-threshold', '8%',
      '-define', 'connected-components:verbose=true', '-connected-components', '8', 'null:');
    const main = components.split('\n').find(line => /srgb\(255,255,255\)|gray\(255\)/.test(line));
    const bounds = main?.trim().split(/\s+/)[1] || '';
    const match = bounds.match(/^(\d+)x(\d+)\+(\d+)\+(\d+)$/);
    if (!match) throw new Error(`Empty cell: ${id}/${name}`);
    const [, bw, bh, bx, by] = match.map(Number);
    // Add a little room around the detected silhouette to preserve fuzzy alpha edges.
    const left = Math.max(0, bx - 3), top = Math.max(0, by - 3);
    const right = Math.min(w, bx + bw + 3), bottom = Math.min(h, by + bh + 3);
    return { name, cell, crop: `${right-left}x${bottom-top}+${left}+${top}`, w: right-left, h: bottom-top };
  });
  const scale = 392 / cells[0].h;
  for (const frame of cells) {
    const large = frame.name === 'hero' || frame.name.startsWith('pose-');
    const size = large ? 768 : 512;
    const factor = large ? Math.min(688/frame.h, 680/frame.w) : scale;
    const w = Math.round(frame.w * factor), h = Math.round(frame.h * factor);
    const x = Math.round((size - w) / 2), y = (large ? 730 : 422) - h;
    if (x < 0 || y < 0) throw new Error(`Frame would clip: ${id}/${frame.name}`);
    run('-size', `${size}x${size}`, 'xc:none', '(', source, '-crop', frame.cell, '+repage',
      '-crop', frame.crop, '+repage', '-resize', `${w}x${h}!`, ')',
      '-geometry', `+${x}+${y}`, '-compose', 'Over', '-composite', '-quality', '90', `${out}/${frame.name}.webp`);
  }
  manifest.characters.push({ id, source, frames: cells });
  console.log(`${id}: ${cells.length} frames exported`);
}
writeFileSync(`${root}/export-manifest.json`, JSON.stringify(manifest, null, 2));
