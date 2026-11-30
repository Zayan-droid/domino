// Cuts a generated sprite SHEET into one file per item. Items are found as blobs
// of non-white ink (dilated a few px so sparkles stay with their icon), read row
// by row, left to right, and named from the list in order. Each item is masked
// off its neighbours, then cut off white the same way cut-art.mjs does it.
//
//   npm i --no-save playwright-core
//   node tools/cast/cut-sheet.mjs <sheet> <outDir> <rows> <name,name,...> [--size=256] [--margin=0.04] [--tight]
//
// Icons come out square (--size, --margin). --tight keeps each item at its own
// trimmed size, unscaled: for buttons and panels that are 9-sliced in CSS.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const [inPath, outDir, rowsArg, namesArg, ...flags] = process.argv.slice(2);
if (!namesArg) {
  console.error('usage: node tools/cast/cut-sheet.mjs <sheet> <outDir> <rows> <names,...> [--size=256] [--margin=0.04] [--tight]');
  process.exit(1);
}
const opt = Object.fromEntries(flags.map((f) => f.replace(/^--/, '').split('=')));
const SIZE = Number(opt.size ?? 256);
const MARGIN = Number(opt.margin ?? 0.04);
const TIGHT = 'tight' in opt;
const ROWS = Number(rowsArg);
const NAMES = namesArg.split(',');
const MIME = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const src = `data:${MIME[extname(inPath).toLowerCase()] ?? 'image/png'};base64,${readFileSync(inPath).toString('base64')}`;

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage();
const items = await page.evaluate(async ({ src, SIZE, MARGIN, TIGHT, ROWS }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const sheet = new OffscreenCanvas(W, H);
  const sx = sheet.getContext('2d');
  sx.drawImage(img, 0, 0);
  const sp = sx.getImageData(0, 0, W, H).data;

  // 1. the items: blobs of ink, dilated so a sparkle joins its icon
  const R = 6;
  const ink = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) ink[k] = Math.min(sp[k * 4], sp[k * 4 + 1], sp[k * 4 + 2]) < 236 ? 1 : 0;
  const dil = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x])
    for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < H && xx >= 0 && xx < W) dil[yy * W + xx] = 1;
    }
  const lab = new Int32Array(W * H);
  const blobs = [];
  let n = 0;
  for (let k0 = 0; k0 < W * H; k0++) {
    if (!dil[k0] || lab[k0]) continue;
    n++;
    const st = [k0];
    lab[k0] = n;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, a = 0;
    while (st.length) {
      const k = st.pop(), x = k % W, y = (k / W) | 0;
      a++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && dil[k - 1] && !lab[k - 1]) { lab[k - 1] = n; st.push(k - 1); }
      if (x < W - 1 && dil[k + 1] && !lab[k + 1]) { lab[k + 1] = n; st.push(k + 1); }
      if (y > 0 && dil[k - W] && !lab[k - W]) { lab[k - W] = n; st.push(k - W); }
      if (y < H - 1 && dil[k + W] && !lab[k + W]) { lab[k + W] = n; st.push(k + W); }
    }
    if (a > 400) blobs.push({ id: n, x0, y0, x1, y1 });
  }
  const rowH = H / ROWS;
  blobs.sort((p, q) => (Math.floor((p.y0 + p.y1) / 2 / rowH) - Math.floor((q.y0 + q.y1) / 2 / rowH)) || (p.x0 - q.x0));

  const out = [];
  for (const b of blobs) {
    // 2. the item alone: its blob's pixels, everything else white
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1, PAD = 4;
    const Wc = w + 2 * PAD, Hc = h + 2 * PAD;
    const cv = new OffscreenCanvas(Wc, Hc);
    const cx = cv.getContext('2d');
    const id = cx.createImageData(Wc, Hc);
    const p = id.data;
    p.fill(255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (b.y0 + y) * W + b.x0 + x;
      if (lab[k] !== b.id) continue;
      const i = ((y + PAD) * Wc + x + PAD) * 4;
      p[i] = sp[k * 4]; p[i + 1] = sp[k * 4 + 1]; p[i + 2] = sp[k * 4 + 2];
    }

    // 3. cut off white (cut-art.mjs): flood the background in from the border
    const white = (i) => {
      const r = p[i], g = p[i + 1], bl = p[i + 2];
      return Math.min(r, g, bl) > 222 && Math.max(r, g, bl) - Math.min(r, g, bl) < 28;
    };
    const bg = new Uint8Array(Wc * Hc);
    const stack = [];
    for (let x = 0; x < Wc; x++) stack.push(x, (Hc - 1) * Wc + x);
    for (let y = 0; y < Hc; y++) stack.push(y * Wc, y * Wc + Wc - 1);
    while (stack.length) {
      const k = stack.pop();
      if (bg[k] || !white(k * 4)) continue;
      bg[k] = 1;
      const x = k % Wc, y = (k / Wc) | 0;
      if (x > 0) stack.push(k - 1);
      if (x < Wc - 1) stack.push(k + 1);
      if (y > 0) stack.push(k - Wc);
      if (y < Hc - 1) stack.push(k + Wc);
    }
    const near = new Uint8Array(Wc * Hc).fill(255);
    for (let k = 0; k < Wc * Hc; k++) if (bg[k]) near[k] = 0;
    for (let pass = 1; pass <= 3; pass++) for (let k = 0; k < Wc * Hc; k++) {
      if (near[k] !== 255) continue;
      const x = k % Wc, y = (k / Wc) | 0;
      if ((x > 0 && near[k - 1] === pass - 1) || (x < Wc - 1 && near[k + 1] === pass - 1)
        || (y > 0 && near[k - Wc] === pass - 1) || (y < Hc - 1 && near[k + Wc] === pass - 1)) near[k] = pass;
    }
    const solidNear = (k) => {
      const x = k % Wc, y = (k / Wc) | 0;
      let best = -1, bd = 1e9;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= Wc || yy >= Hc) continue;
        const kk = yy * Wc + xx;
        if (near[kk] !== 255) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = kk; }
      }
      return best;
    };
    for (let k = 0; k < Wc * Hc; k++) {
      const i = k * 4;
      if (bg[k]) { p[i + 3] = 0; continue; }
      if (near[k] > 3) continue;
      const s0 = solidNear(k);
      if (s0 < 0) continue;
      const j = s0 * 4;
      let c = 0;
      for (let ch = 1; ch < 3; ch++) if (p[j + ch] < p[j + c]) c = ch;
      const a = Math.max(0, Math.min(1, (255 - p[i + c]) / Math.max(1, 255 - p[j + c])));
      if (a <= 0.02) { p[i + 3] = 0; continue; }
      for (let ch = 0; ch < 3; ch++) p[i + ch] = Math.max(0, Math.min(255, (p[i + ch] - 255 * (1 - a)) / a));
      p[i + 3] = Math.round(255 * a);
    }
    cx.putImageData(id, 0, 0);

    // 4. trim; square and resize unless --tight
    let x0 = Wc, y0 = Hc, x1 = 0, y1 = 0;
    for (let y = 0; y < Hc; y++) for (let x = 0; x < Wc; x++) {
      if (p[(y * Wc + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    let fin;
    if (TIGHT) {
      fin = new OffscreenCanvas(bw, bh);
      fin.getContext('2d').drawImage(cv, x0, y0, bw, bh, 0, 0, bw, bh);
    } else {
      const fit = SIZE * (1 - 2 * MARGIN) / Math.max(bw, bh);
      fin = new OffscreenCanvas(SIZE, SIZE);
      const fx = fin.getContext('2d');
      fx.imageSmoothingQuality = 'high';
      fx.drawImage(cv, x0, y0, bw, bh, (SIZE - bw * fit) / 2, (SIZE - bh * fit) / 2, bw * fit, bh * fit);
    }
    const blob = await fin.convertToBlob({ type: 'image/webp', quality: 0.92 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
    out.push({ b64: btoa(bin), w: fin.width, h: fin.height, src: [b.x0, b.y0, w, h] });
  }
  return out;
}, { src, SIZE, MARGIN, TIGHT, ROWS });
await browser.close();

if (items.length !== NAMES.length) {
  console.error(`${inPath}: found ${items.length} items but ${NAMES.length} names; nothing written`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
items.forEach((it, i) => {
  const out = join(outDir, `${NAMES[i]}.webp`);
  writeFileSync(out, Buffer.from(it.b64, 'base64'));
  console.log(`${NAMES[i].padEnd(18)} sheet ${it.src.join(',')} -> ${it.w}x${it.h}`);
});
