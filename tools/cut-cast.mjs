// Cuts the home-hub cast out of a single render (art source:
// tools/cast-source.webp) into three transparent webps in src/assets/cast/,
// named left to right: speckle, pip, dash.
// Runs in system Chrome via playwright-core (no image libs in this repo):
//   npm i --no-save playwright-core && node tools/cut-cast.mjs
//
// The render may be transparent already, or sit on black or on white — the
// corner pixels decide. The three
// frogs must stand apart (water between them); they are the three largest
// separate shapes, so loose specks are dropped. (The first render, now in
// legacy/old-cast/, had one fist tucked behind Pip's arm and needed hand-placed
// seeds and a wall; see that folder if a touching render ever comes back.)
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = new URL('./cast-source.webp', import.meta.url);
const OUT = new URL('../src/assets/cast/', import.meta.url);
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage();
const dataUrl = 'data:image/webp;base64,' + readFileSync(SRC).toString('base64');

const parts = await page.evaluate(async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const cv = new OffscreenCanvas(W, H);
  const cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0);
  const { data } = cx.getImageData(0, 0, W, H);
  const px = (p, k) => data[p * 4 + k];

  // a render that already has transparency is cut already: its own alpha is
  // the matte, and all that is left is to split it into the three frogs
  const corners = [0, W - 1, (H - 1) * W, H * W - 1];
  const clear = corners.every((p) => px(p, 3) < 10);
  // otherwise a black or white backdrop, from the four corners
  const light = corners.reduce((s, p) => s + px(p, 0) + px(p, 1) + px(p, 2), 0) / 12 > 128;
  const bgc = light ? 255 : 0;
  // how far a pixel is from the backdrop, on its nearest channel
  const off = (p) => (light
    ? 255 - Math.min(px(p, 0), px(p, 1), px(p, 2))
    : Math.max(px(p, 0), px(p, 1), px(p, 2)));
  const TOL = light ? 18 : 34;

  // backdrop = flood fill from the border, so backdrop-coloured details INSIDE a
  // frog (eye whites on a white render, pupils on a black one) stay
  const bg = new Uint8Array(W * H);
  const stack = [];
  for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
  if (clear) for (let p = 0; p < W * H; p++) bg[p] = px(p, 3) < 8 ? 1 : 0;
  else while (stack.length) {
    const p = stack.pop();
    if (bg[p] || off(p) > TOL) continue;
    bg[p] = 1;
    const x = p % W, y = (p / W) | 0;
    if (x > 0) stack.push(p - 1);
    if (x < W - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - W);
    if (y < H - 1) stack.push(p + W);
  }

  // separate shapes; the three biggest are the frogs, ordered left to right
  const lab = new Int32Array(W * H);
  const blobs = [];
  for (let s = 0; s < W * H; s++) {
    if (bg[s] || lab[s]) continue;
    const b = { id: blobs.length + 1, n: 0, x0: W, y0: H, x1: 0, y1: 0, sx: 0 };
    blobs.push(b);
    const st = [s];
    lab[s] = b.id;
    while (st.length) {
      const p = st.pop();
      const x = p % W, y = (p / W) | 0;
      b.n++; b.sx += x;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (const q of [x > 0 && p - 1, x < W - 1 && p + 1, y > 0 && p - W, y < H - 1 && p + W]) {
        if (q !== false && !bg[q] && !lab[q]) { lab[q] = b.id; st.push(q); }
      }
    }
  }
  const frogs = blobs.sort((a, b) => b.n - a.n).slice(0, 3).sort((a, b) => a.sx / a.n - b.sx / b.n);

  // distance (in steps, up to 3) from the backdrop — the edge rings that carry
  // the anti-aliasing blend with it
  const RING = 3;
  const dist = new Uint8Array(W * H).fill(255);
  let ring = [];
  for (let p = 0; p < W * H; p++) {
    if (bg[p]) continue;
    const x = p % W, y = (p / W) | 0;
    if ((x > 0 && bg[p - 1]) || (x < W - 1 && bg[p + 1]) || (y > 0 && bg[p - W]) || (y < H - 1 && bg[p + W])) { dist[p] = 1; ring.push(p); }
  }
  for (let d = 2; d <= RING; d++) {
    const next = [];
    for (const p of ring) {
      const x = p % W, y = (p / W) | 0;
      for (const q of [x > 0 && p - 1, x < W - 1 && p + 1, y > 0 && p - W, y < H - 1 && p + W]) {
        if (q !== false && !bg[q] && dist[q] === 255) { dist[q] = d; next.push(q); }
      }
    }
    ring = next;
  }

  /* Un-blend an edge pixel from the backdrop. Its true colour is taken from the
     nearest solid pixel just inside (beyond the rings); alpha is how far the
     pixel sits from the backdrop relative to that colour, on the channel where
     the two differ most. Without this a white render leaves a pale halo on the
     blue pond, and a black one a dark rim. */
  function edge(p, x, y) {
    let best = -1, bd = 1e9;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const qx = x + dx, qy = y + dy;
      if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
      const q = qy * W + qx;
      if (bg[q] || dist[q] <= RING) continue;
      const dd = dx * dx + dy * dy;
      if (dd < bd) { bd = dd; best = q; }
    }
    if (best < 0) return null;
    let k = 0, span = 0;
    for (let c = 0; c < 3; c++) { const s = Math.abs(px(best, c) - bgc); if (s > span) { span = s; k = c; } }
    if (span < 24) return null;   // solid colour too close to the backdrop to tell
    const a = Math.max(0, Math.min(1, Math.abs(px(p, k) - bgc) / span));
    if (a >= 0.98) return null;
    const rgb = [0, 1, 2].map((c) => (a < 0.04 ? px(best, c)
      : Math.max(0, Math.min(255, Math.round((px(p, c) - (1 - a) * bgc) / a)))));
    return { a: Math.round(a * 255), rgb };
  }

  const out = [];
  for (const f of frogs) {
    const pad = 2;
    const x0 = Math.max(0, f.x0 - pad), y0 = Math.max(0, f.y0 - pad);
    const w = Math.min(W, f.x1 + pad + 1) - x0, h = Math.min(H, f.y1 + pad + 1) - y0;
    const oc = new OffscreenCanvas(w, h);
    const ox = oc.getContext('2d');
    const id = ox.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y0 + y) * W + (x0 + x), o = (y * w + x) * 4;
      if (lab[p] !== f.id) continue;
      const e = !clear && dist[p] <= RING ? edge(p, x0 + x, y0 + y) : null;
      if (clear) {
        id.data[o] = px(p, 0); id.data[o + 1] = px(p, 1); id.data[o + 2] = px(p, 2);
        id.data[o + 3] = px(p, 3);
      } else if (e) {
        [id.data[o], id.data[o + 1], id.data[o + 2]] = e.rgb;
        id.data[o + 3] = e.a;
      } else {
        id.data[o] = px(p, 0); id.data[o + 1] = px(p, 1); id.data[o + 2] = px(p, 2);
        id.data[o + 3] = 255;
      }
    }
    ox.putImageData(id, 0, 0);
    const blob = await oc.convertToBlob({ type: 'image/webp', quality: 0.9 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    out.push({ w, h, n: f.n, b64: btoa(bin) });
  }
  return { W, H, light, clear, shapes: blobs.length, out };
}, dataUrl);

const names = ['speckle', 'pip', 'dash'];
parts.out.forEach((p, i) => {
  writeFileSync(new URL(`${names[i]}.webp`, OUT), Buffer.from(p.b64, 'base64'));
  console.log(names[i], `${p.w}x${p.h}`, 'px', p.n, 'bytes', Buffer.from(p.b64, 'base64').length);
});
console.log('source', parts.W, 'x', parts.H, parts.clear ? 'transparent' : parts.light ? 'on white' : 'on black', `(${parts.shapes} shapes)`);
await browser.close();
