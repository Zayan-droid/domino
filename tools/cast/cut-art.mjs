// Cuts a generated sprite off its plain white background and frames it for the
// game: transparent edge, no white fringe, trimmed, centred on a square canvas
// with a margin, resized, saved as WebP.
//
//   npm i --no-save playwright-core
//   node tools/cast/cut-art.mjs <in.png|webp|jpg> <out.webp> [--size=512] [--margin=0.08]
//                               [--keep-canvas] [--dy=0]
//
// --margin is the share of the canvas left empty on each side. 0.08 gives the
// lily pad the footprint the old drawn pad had (a radius-42 disc in a 100 box),
// so it sits in every tile at the same size.
//
// --keep-canvas skips the trim: the whole source canvas is scaled to the output,
// so the frames of one animation, drawn on one canvas, stay registered (Mosskip's
// board frames). --dy moves the subject down that many source pixels, for a frame
// whose feet came out off the shared line.
//
// The background is everything reachable from the border through near-white
// pixels. Along its edge (3 px) each pixel is compared with the nearest solid
// pixel just inside it: how far it has moved toward white is how much white is
// mixed in, which gives its alpha, and the white is taken back out of its
// colour — so the cut edge stays soft without a halo, whatever the colour.
// Runs in system Chrome via playwright-core (no image libs in this repo), the
// same way tools/cast/paint-cast.mjs does.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

const [inPath, outPath, ...flags] = process.argv.slice(2);
if (!inPath || !outPath) {
  console.error('usage: node tools/cast/cut-art.mjs <in> <out.webp> [--size=512] [--margin=0.08] [--keep-canvas] [--dy=0]');
  process.exit(1);
}
const opt = Object.fromEntries(flags.map((f) => f.replace(/^--/, '').split('=')));
const SIZE = Number(opt.size ?? 512);
const MARGIN = Number(opt.margin ?? 0.08);
const KEEP = 'keep-canvas' in opt;
const DY = Number(opt.dy ?? 0);
const MIME = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const src = `data:${MIME[extname(inPath).toLowerCase()] ?? 'image/png'};base64,${readFileSync(inPath).toString('base64')}`;

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage();
const out = await page.evaluate(async ({ src, SIZE, MARGIN, KEEP, DY }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const cv = new OffscreenCanvas(W, H);
  const cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0);
  const id = cx.getImageData(0, 0, W, H);
  const p = id.data;

  // 1. the background: flood from the border through near-white pixels
  const white = (i) => {
    const r = p[i], g = p[i + 1], b = p[i + 2];
    return Math.min(r, g, b) > 222 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
  };
  const bg = new Uint8Array(W * H);
  const stack = [];
  for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
  while (stack.length) {
    const k = stack.pop();
    if (bg[k] || !white(k * 4)) continue;
    bg[k] = 1;
    const x = k % W, y = (k / W) | 0;
    if (x > 0) stack.push(k - 1);
    if (x < W - 1) stack.push(k + 1);
    if (y > 0) stack.push(k - W);
    if (y < H - 1) stack.push(k + W);
  }

  // 2. distance (in px, up to 3) from the background, for the soft edge
  const near = new Uint8Array(W * H).fill(255);
  for (let k = 0; k < W * H; k++) if (bg[k]) near[k] = 0;
  for (let pass = 1; pass <= 3; pass++) {
    for (let k = 0; k < W * H; k++) {
      if (near[k] !== 255) continue;
      const x = k % W, y = (k / W) | 0;
      if ((x > 0 && near[k - 1] === pass - 1) || (x < W - 1 && near[k + 1] === pass - 1)
        || (y > 0 && near[k - W] === pass - 1) || (y < H - 1 && near[k + W] === pass - 1)) near[k] = pass;
    }
  }

  // the nearest solid pixel (more than 3 px in) within a small window
  const solidNear = (k) => {
    const x = k % W, y = (k / W) | 0;
    let best = -1, bd = 1e9;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const kk = yy * W + xx;
      if (near[kk] !== 255) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = kk; }
    }
    return best;
  };

  for (let k = 0; k < W * H; k++) {
    const i = k * 4;
    if (bg[k]) { p[i + 3] = 0; continue; }
    if (near[k] > 3) continue;
    const s0 = solidNear(k);
    if (s0 < 0) continue;
    // P = a·C + (1 − a)·white, read off the channel where C is furthest from white
    const j = s0 * 4;
    let c = 0;
    for (let ch = 1; ch < 3; ch++) if (p[j + ch] < p[j + c]) c = ch;
    const a = Math.max(0, Math.min(1, (255 - p[i + c]) / Math.max(1, 255 - p[j + c])));
    if (a <= 0.02) { p[i + 3] = 0; continue; }
    for (let ch = 0; ch < 3; ch++) p[i + ch] = Math.max(0, Math.min(255, (p[i + ch] - 255 * (1 - a)) / a));
    p[i + 3] = Math.round(255 * a);
  }
  cx.putImageData(id, 0, 0);

  // 3. trim to the subject, centre it on a square with the margin, resize
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (p[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const outCv = new OffscreenCanvas(SIZE, SIZE);
  const ox = outCv.getContext('2d');
  ox.imageSmoothingQuality = 'high';
  if (KEEP) {
    const fit = SIZE / Math.max(W, H);
    ox.drawImage(cv, (SIZE - W * fit) / 2, (SIZE - H * fit) / 2 + DY * fit, W * fit, H * fit);
  } else {
    const fit = SIZE * (1 - 2 * MARGIN) / Math.max(bw, bh);
    ox.drawImage(cv, x0, y0, bw, bh, (SIZE - bw * fit) / 2, (SIZE - bh * fit) / 2, bw * fit, bh * fit);
  }
  const blob = await outCv.convertToBlob({ type: 'image/webp', quality: 0.92 });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return { b64: btoa(bin), box: [x0, y0, bw, bh], W, H };
}, { src, SIZE, MARGIN, KEEP, DY });
await browser.close();
writeFileSync(outPath, Buffer.from(out.b64, 'base64'));
console.log(`${inPath} ${out.W}x${out.H} -> subject ${out.box.join(',')} -> ${outPath} ${SIZE}x${SIZE}`);
