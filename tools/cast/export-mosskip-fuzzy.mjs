// Convert generated transparent masters to the existing game canvases.
// Requires ImageMagick on PATH. Never removes or regenerates alpha.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const manifest = JSON.parse(readFileSync(new URL('./mosskip-fuzzy/prompts.json', import.meta.url)));
for (const name of ['idle', ...manifest.frames.map(([name]) => name)]) {
  const large = name === 'hero' || name.startsWith('pose-');
  const size = large ? 768 : 512;
  const imageSize = large ? 768 : 438;
  // Shared transform keeps gaze/blink frames registered, with feet at y=422.
  const offset = large ? '+0+0' : '+53+19';
  execFileSync('magick', [
    '-size', `${size}x${size}`, 'xc:none',
    '(', `tools/cast/mosskip-fuzzy/${name}.png`, '-resize', `${imageSize}x${imageSize}`, ')',
    '-geometry', offset, '-compose', 'Over', '-composite',
    '-quality', '90', `src/assets/mosskip/mosskip-${name}.webp`,
  ]);
}
console.log('Exported 22 fuzzy Mosskip sprites; original pad preserved.');
