// Bakes a CSS drop-shadow into a sprite, so the board can draw it without a
// filter. A `filter: drop-shadow()` on every pad is repainted by the GPU each
// time its tile changes, and a cheap Android phone feels that on a 9x9; the same
// shadow painted into the picture costs nothing.
//
//   node tools/cast/bake-shadow.mjs <in.webp> <out.webp> [--ref=44] [--dy=2] [--blur=2] [--color=rgba(20,40,30,0.3)]
//
// --dy, --blur and --color are the CSS drop-shadow being replaced, in CSS px.
// CSS keeps them a fixed number of px whatever the pad's size; baked in, they
// scale with it, so --ref is the on-screen width (CSS px) the shadow is matched
// at: a pad on a mid-sized board. The canvas and the framing stay exactly as
// they were, so the art sits in its tile at the same place and size.
// Runs in system Chrome via playwright-core, like cut-art.mjs.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const [inPath, outPath, ...flags] = process.argv.slice(2);
if (!inPath || !outPath) {
  console.error('usage: node tools/cast/bake-shadow.mjs <in.webp> <out.webp> [--ref=44] [--dy=2] [--blur=2] [--color=...]');
  process.exit(1);
}
const opt = Object.fromEntries(flags.map((f) => f.replace(/^--/, '').split('=')));
const REF = Number(opt.ref ?? 44);
const DY = Number(opt.dy ?? 2);
const BLUR = Number(opt.blur ?? 2);
const COLOR = opt.color ?? 'rgba(20, 40, 30, 0.3)';
const src = `data:image/webp;base64,${readFileSync(inPath).toString('base64')}`;

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage();
const out = await page.evaluate(async ({ src, REF, DY, BLUR, COLOR }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const s = W / REF;                       // image px per CSS px at the reference size
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const cx = cv.getContext('2d');
  // canvas shadowBlur and CSS drop-shadow's blur both mean a Gaussian of sigma = blur / 2
  cx.shadowColor = COLOR;
  cx.shadowOffsetX = 0;
  cx.shadowOffsetY = DY * s;
  cx.shadowBlur = BLUR * s;
  cx.drawImage(img, 0, 0);

  // how much of the shadow the frame cuts off at the bottom: the lowest row
  // the art reaches, against the room left below it
  const probe = document.createElement('canvas');
  probe.width = W; probe.height = H;
  const pc = probe.getContext('2d');
  pc.drawImage(img, 0, 0);
  const a = pc.getImageData(0, 0, W, H).data;
  let bottom = 0;
  for (let y = H - 1; y >= 0 && !bottom; y--) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 8) { bottom = y; break; }
  const reach = DY * s + 1.5 * BLUR * s;   // ~3 sigma of tail below the offset art
  return { url: cv.toDataURL('image/webp', 0.92), W, H, room: H - 1 - bottom, reach: Math.round(reach) };
}, { src, REF, DY, BLUR, COLOR });
await browser.close();

writeFileSync(outPath, Buffer.from(out.url.split(',')[1], 'base64'));
console.log(`${outPath}: ${out.W}x${out.H}, shadow reaches ${out.reach}px below the art, ${out.room}px of room`);
