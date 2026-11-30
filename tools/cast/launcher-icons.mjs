// Paints the Android launcher icons: Mosskip standing on a lily pad, on the
// Pip blue of the welcome screen. Writes every density of the adaptive icon
// (foreground + background layers, Android 8+) and of the legacy square and
// round icons (Android 6-7) into android/app/src/main/res/mipmap-*.
//
//   node tools/cast/launcher-icons.mjs [--preview=<out.png>]
//
// Needs ImageMagick 7 (`magick`) on the PATH. The art is the fuzzy master
// (tools/cast/mosskip-fuzzy/happy.png) and the board's pad (src/assets/lily).
// Everything is laid out on a 1080 px master (10 px per dp of the 108 dp
// adaptive canvas) and scaled down once per density.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RES = join(ROOT, 'android/app/src/main/res');
const FROG = join(ROOT, 'tools/cast/mosskip-fuzzy/happy.png');
const PAD = join(ROOT, 'src/assets/lily/pad.webp');
const preview = process.argv.slice(2).find((a) => a.startsWith('--preview='))?.slice(10);

const M = 1080;                 // master size: the 108 dp adaptive canvas
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const magick = (...args) => execFileSync('magick', args.flat(), { stdio: ['ignore', 'ignore', 'inherit'] });
const bbox = (file) => {
  const out = execFileSync('magick', [file, '-alpha', 'extract', '-threshold', '20%', '-format', '%@', 'info:']).toString();
  const [, w, h, x, y] = out.match(/(\d+)x(\d+)\+(\d+)\+(\d+)/).map(Number);
  return { w, h, x, y };
};

const tmp = mkdtempSync(join(tmpdir(), 'launcher-'));
const t = (name) => join(tmp, name);

try {
  // Background: the welcome screen's #74D2FB, lit a little from above the frog.
  magick('-size', `${M}x${M}`, '-define', `gradient:center=${M / 2},${M * 0.44}`,
    '-define', `gradient:radii=${M * 0.62},${M * 0.62}`, 'radial-gradient:#C9F0FF-#5CC5F4', t('bg.png'));

  // The pad, seen from the bank: the board's top-down pad squashed into an ellipse.
  const pb = bbox(PAD);
  const padW = 660, padH = 230, padCy = 812;
  magick(PAD, '-crop', `${pb.w}x${pb.h}+${pb.x}+${pb.y}`, '+repage', '-resize', `${padW}x${padH}!`, t('pad.png'));

  // Mosskip, feet on the middle of the pad. 58 dp tall keeps his leaf and feet
  // inside the 66 dp circle every launcher mask leaves whole.
  const fb = bbox(FROG);
  const frogH = 560;
  const frogW = Math.round((fb.w * frogH) / fb.h);
  const feetY = padCy + 22;
  magick(FROG, '-crop', `${fb.w}x${fb.h}+${fb.x}+${fb.y}`, '+repage', '-resize', `${frogW}x${frogH}`, t('frog.png'));

  // Foreground: the pad's shadow on the water, the pad, the frog.
  magick('-size', `${M}x${M}`, 'xc:none',
    '(', '-size', `${M}x${M}`, 'xc:none', '-fill', 'rgba(16,86,140,0.30)',
    '-draw', `ellipse ${M / 2},${padCy + 26} ${padW / 2 + 6},${padH / 2 + 4} 0,360`, '-blur', '0x14', ')', '-composite',
    t('pad.png'), '-geometry', `+${(M - padW) / 2}+${padCy - padH / 2}`, '-composite',
    t('frog.png'), '-geometry', `+${Math.round((M - frogW) / 2)}+${feetY - frogH}`, '-composite',
    t('fg.png'));

  magick(t('bg.png'), t('fg.png'), '-composite', t('full.png'));

  // Legacy icons show the 72 dp the adaptive mask would, with a 2 dp margin.
  const inner = M * (72 / 108);
  const cut = (M - inner) / 2;
  magick(t('full.png'), '-crop', `${inner}x${inner}+${cut}+${cut}`, '+repage', t('face.png'));
  const mask = (draw, out) => magick(t('face.png'),
    '(', '-size', `${inner}x${inner}`, 'xc:black', '-fill', 'white', '-draw', draw, ')',
    '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', out);
  mask(`roundrectangle 0,0 ${inner - 1},${inner - 1} ${inner * 0.2},${inner * 0.2}`, t('square.png'));
  mask(`circle ${inner / 2},${inner / 2} ${inner / 2},0`, t('round.png'));

  for (const [dir, k] of Object.entries(DENSITY)) {
    const out = join(RES, `mipmap-${dir}`);
    const layer = Math.round(108 * k);
    const legacy = Math.round(48 * k);
    const art = Math.round(44 * k);
    magick(t('fg.png'), '-filter', 'Lanczos', '-resize', `${layer}x${layer}`, '-strip', '-depth', '8', join(out, 'ic_launcher_foreground.png'));
    magick(t('bg.png'), '-filter', 'Lanczos', '-resize', `${layer}x${layer}`, '-strip', '-depth', '8', join(out, 'ic_launcher_background.png'));
    for (const [src, name] of [['square.png', 'ic_launcher.png'], ['round.png', 'ic_launcher_round.png']]) {
      magick(t(src), '-filter', 'Lanczos', '-resize', `${art}x${art}`, '-background', 'none',
        '-gravity', 'center', '-extent', `${legacy}x${legacy}`, '-strip', '-depth', '8', join(out, name));
    }
  }

  if (preview) {
    // The adaptive icon under a circle and a squircle mask, and the legacy pair.
    magick(t('full.png'), '-crop', `${inner}x${inner}+${cut}+${cut}`, '+repage',
      '(', '-size', `${inner}x${inner}`, 'xc:black', '-fill', 'white', '-draw', `circle ${inner / 2},${inner / 2} ${inner / 2},0`, ')',
      '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', t('p-circle.png'));
    magick(t('full.png'), '-resize', '360x360', '(', t('p-circle.png'), '-resize', '240x240', ')',
      '(', t('square.png'), '-resize', '240x240', ')', '(', t('round.png'), '-resize', '96x96', ')',
      '-background', '#F4F7FA', '-gravity', 'center', '-splice', '0x0', '+append', preview);
  }
  console.log(`launcher icons written to ${RES}/mipmap-*`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
