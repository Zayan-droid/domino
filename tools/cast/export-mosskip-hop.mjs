// Package the generated 4x2 atlas without replacing its transparency.
// One scale for every pose preserves squash/stretch; feet share a baseline.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const source = 'tools/cast/mosskip-hop/source.png';
const out = 'src/assets/mosskip-hop';
mkdirSync(out, { recursive: true });
const run = (...args) => execFileSync('magick', args, { encoding: 'utf8' }).trim();
const [width, height] = run('identify', '-format', '%w %h', source).split(' ').map(Number);
for (let i = 0; i < 8; i++) {
  const x = Math.round(i % 4 * width / 4), y = Math.round(Math.floor(i / 4) * height / 2);
  const w = Math.round((i % 4 + 1) * width / 4) - x;
  const h = Math.round((Math.floor(i / 4) + 1) * height / 2) - y;
  const cell = `${w}x${h}+${x}+${y}`;
  // Read solid-alpha bounds only for registration, preserving soft edges.
  const bounds = run(source, '-crop', cell, '+repage', '-alpha', 'extract', '-threshold', '20%', '-format', '%@', 'info:');
  run(source, '-crop', cell, '+repage', '-crop', bounds, '+repage', '-resize', '105%',
    '-gravity', 'south', '-background', 'none', '-extent', '512x442',
    '-gravity', 'north', '-extent', '512x512', '-quality', '92', `${out}/hop-${i}.webp`);
}
console.log('Exported eight registered Mosskip hop poses.');
