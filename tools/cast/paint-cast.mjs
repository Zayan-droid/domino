// Paints the whole frog cast from two renders of ONE frog (Pip), so every
// species shares the same painted body and face:
//
//   tools/cast/hero-source.webp   the full-body frog, transparent
//     → src/assets/cast/hero-<species id>.webp     Home, win screen, tutorial
//   tools/cast/faces-source.webp  a 3 × 2 sheet of heads on white, in MOODS order
//     → src/assets/faces/<species id>-<mood>.webp  the board and every small face
//   tools/cast/{leap,cheer,drum-a,drum-b}-source.webp  full-body poses on flat blue
//     → src/assets/poses/<species id>-<pose>.webp  win screen, tutorial, board drum
//
// Runs in system Chrome via playwright-core (no image libs in this repo):
//   npm i --no-save playwright-core && node tools/cast/paint-cast.mjs [--sheet=dir]
// --sheet also writes hero.png and faces.png into dir: every output side by
// side, to look at.
//
// What changes per species (LOOKS below):
//   skin    every green pixel is re-shaded on the species' 5-step skin ramp by
//           its brightness, so the render's shading and pebbly texture survive
//   marks   spots / blotches / freckles / dots, painted INTO the skin the same
//           way (a second ramp), never stuck on top
//   shirt   the red stripes take a new hue; the white stripes stay (body only)
//   bow     the bow tie, optionally recoloured (body only)
//   extras  the odd ornament: Spike's horns (behind the eye domes), Rosa's
//           flower, Indi's hair bow
//
// A species with renders of its own (tools/cast/<species id>/, the same six
// file names) is not repainted: --src=<dir> --only=<id,...> takes the sources
// from that folder and only cuts, sizes and places them for those species,
// leaving every other species' files alone. A hero on white is cut off it.
// Since 2026-11-19 every species has its own renders, run one at a time:
//   for id in classic lagoon gold coral violet midnight prism; do
//     node tools/cast/paint-cast.mjs --src=tools/cast/$id --only=$id; done
// Own renders wear hats, horns and antennae, so they are not placed by the eye
// domes: the win pair is set head on head by the top of the head in a central
// band of columns, at one scale, and every drummer goes on ONE shared canvas
// (DRUM_W x DRUM_H) with its drum's rim at the same width and place, so the
// drum sits on the board tile the same for every frog. --out=<dir> writes
// cast/, faces/ and poses/ under dir instead of src/assets (to look first).
//
// The faces are cut off the sheet and all set at one size and place (head
// width and chin line), and each species' marks, skin shading and ornaments are
// worked out ONCE on the idle face and laid on all six, so nothing jumps when
// the board swaps moods. Every hero has the same canvas (PAD px of headroom for
// the horns and the flower), so swapping frogs never moves the one on Home.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SPECIES } from '../../src/species.js';

const srcArg = process.argv.find((a) => a.startsWith('--src='));
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const SRC = srcArg ? pathToFileURL(srcArg.slice(6).replace(/[\\/]?$/, '/')) : new URL('./', import.meta.url);
const ONLY = onlyArg ? onlyArg.slice(7).split(',') : null;
const outArg = process.argv.find((a) => a.startsWith('--out='));
const HERO_SRC = new URL('./hero-source.webp', SRC);
const FACES_SRC = new URL('./faces-source.webp', SRC);
const OUT = outArg ? pathToFileURL(outArg.slice(6).replace(/[\\/]?$/, '/')) : new URL('../../src/assets/', import.meta.url);
const OUT_HERO = new URL('cast/', OUT);
const OUT_FACES = new URL('faces/', OUT);
const OUT_POSES = new URL('poses/', OUT);
// full-body poses on flat blue: the win screen's leap and landing cheer, and
// the two beats of the drum the frog plays on the board after a solve
const POSES_SRC = {
  leap: new URL('./leap-source.webp', SRC),
  cheer: new URL('./cheer-source.webp', SRC),
  'drum-a': new URL('./drum-a-source.webp', SRC),
  'drum-b': new URL('./drum-b-source.webp', SRC),
};
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PAD = 120;
// the sheet, left to right, top row first
const MOODS = ['idle', 'blink', 'look', 'happy', 'cheer', 'worried'];
// faces are worked on at WORK px square and written at FACE px
const WORK = 512, FACE = 320;
// the hero is written HERO_W px wide (Customize shows it a few hundred px tall)
const HERO_W = 760;
// own renders: the drummer canvas, and where the drum's rim lies on it (width,
// centre and row, px). Matched to Pip's drum as the eye-dome placement left it
// (307 x 360), grown upward for the tallest hat and sideways for a raised paw;
// .cell__art--drummer is sized for this canvas.
const DRUM = { W: 360, H: 400, rimW: 280, rimY: 292 };

const LOOKS = {
  classic: {},
  lagoon: { shirt: '#7A4BD8', marks: 'blotches' },
  gold: { marks: 'spots', extras: ['hairbow'] },
  coral: { shirt: '#22B3A0', marks: 'freckles', extras: ['flower'] },
  violet: { shirt: '#1F8BF0' },
  midnight: { shirt: '#FF8A1F', marks: 'blotches', extras: ['horns'] },
  prism: { shirt: '#3B2FA8', bow: '#FFD84A', marks: 'dots' },
};

const sheetArg = process.argv.find((a) => a.startsWith('--sheet='));
// with --src the renders are the species' own: nothing is repainted or added
const looks = SPECIES.filter((sp) => !ONLY || ONLY.includes(sp.id)).map((sp) => (srcArg
  ? { id: sp.id, raw: true, skin: sp.skin, acc: sp.acc }
  : { id: sp.id, skin: sp.skin, markColor: sp.marks.color, acc: sp.acc, ...LOOKS[sp.id] }));
const dataUrl = (u) => 'data:image/webp;base64,' + readFileSync(u).toString('base64');

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage();

const res = await page.evaluate(async ({ heroSrc, facesSrc, posesSrc, looks, PAD, MOODS, WORK, FACE, HERO_W, DRUM, RAW, sheet }) => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const step = (x, a, b) => clamp((x - a) / (b - a));
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const rgbToHsv = (r, g, b) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d + 6) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
    }
    return [h * 60, mx ? d / mx : 0, mx];
  };
  const hsvToRgb = (h, s, v) => {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)];
  };
  // a 5-step ramp: [t, rgb] stops, rim → hi
  const rampOf = (sk) => [[0, hex(sk.rim)], [0.28, hex(sk.shadow)], [0.55, hex(sk.mid)], [0.8, hex(sk.top)], [1, hex(sk.hi)]];
  const rampFrom = (c) => {
    const k = hex(c), blk = [0, 0, 0], wht = [255, 255, 255];
    return [[0, mix(k, blk, 0.55)], [0.28, mix(k, blk, 0.3)], [0.55, k], [0.8, mix(k, wht, 0.18)], [1, mix(k, wht, 0.36)]];
  };
  const rampAt = (rp, t) => {
    for (let i = 1; i < rp.length; i++) {
      if (t <= rp[i][0]) return mix(rp[i - 1][1], rp[i][1], (t - rp[i - 1][0]) / (rp[i][0] - rp[i - 1][0]));
    }
    return rp[rp.length - 1][1];
  };
  const pct = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(q * arr.length))];
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const c = new OffscreenCanvas(W, H), x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    return { W, H, data: x.getImageData(0, 0, W, H).data };
  };
  const boxOf = (d, W, H, test) => {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let p = 0; p < W * H; p++) {
      if (!test(p)) continue;
      const x = p % W, y = (p / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  };
  const b64 = async (cv, type, quality) => {
    const blob = await cv.convertToBlob({ type, quality });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let k = 0; k < buf.length; k += 0x8000) bin += String.fromCharCode(...buf.subarray(k, k + 0x8000));
    return btoa(bin);
  };

  /* ---- what each pixel is: skin, red stripe, bow tie. `clothes` is off for
     the faces (no shirt; the tongue is as red as a stripe). `ref` reuses
     another image's brightness anchors, so a face's six moods shade alike.
     `protect` marks pixels that are none of these (the drum: its gold rim
     and wood sit on the skin's orange-to-yellow edge blend). */
  function analyse(orig, W, H, { clothes, ref, protect }) {
    const N = W * H;
    const lum = new Float32Array(N), skinW = new Float32Array(N), shirtW = new Float32Array(N), bowW = new Float32Array(N);
    const S = new Float32Array(N), V = new Float32Array(N), HR = new Float32Array(N), dark = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      if (orig[p * 4 + 3] < 8 || (protect && protect[p])) continue;
      const r = orig[p * 4] / 255, g = orig[p * 4 + 1] / 255, b = orig[p * 4 + 2] / 255;
      const [h, s, v] = rgbToHsv(r, g, b);
      S[p] = s; V[p] = v;
      lum[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // hue on a red-to-green scale (red 350 → -10); the edge where skin meets a
      // pink cheek, a red stripe or an eye white is a blend that runs through
      // orange and yellow, so bright pixels count as skin by how far along it
      // they are (else a blue frog keeps a yellow ring there). Dark ones (the
      // mouth's brown) only from true green.
      const hr = h > 300 ? h - 360 : h;
      HR[p] = hr;
      const hueW = v > 0.4 ? step(hr, 5, 55) : step(h, 38, 52);
      skinW[p] = hueW * (1 - step(h, 160, 180)) * step(s, 0.14, 0.28) * step(v, 0.06, 0.14);
      dark[p] = v < 0.3 ? 1 : 0;
    }
    let bow = null, shirtTop = H;
    if (clothes) {
      // the shirt starts at the top of its stripes: the deep-red shapes that run
      // tall (a tongue can be as red, but it is short), and sits around the
      // stripes' middle
      let sx = 0, sn = 0;
      const deep = (p) => HR[p] > -15 && HR[p] < 8 && S[p] > 0.75 && V[p] > 0.45;
      const seen = new Uint8Array(N);
      for (let s0 = 0; s0 < N; s0++) {
        if (seen[s0] || !deep(s0)) continue;
        const st = [s0], members = [];
        seen[s0] = 1;
        let y0 = H, y1 = 0;
        while (st.length) {
          const p = st.pop();
          members.push(p);
          const x = p % W, y = (p / W) | 0;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (const q of [x > 0 && p - 1, x < W - 1 && p + 1, y > 0 && p - W, y < H - 1 && p + W]) {
            if (q !== false && !seen[q] && deep(q)) { seen[q] = 1; st.push(q); }
          }
        }
        if (y1 - y0 < 0.1 * H) continue;
        if (y0 < shirtTop) shirtTop = y0;
        for (const p of members) { sx += p % W; sn++; }
      }
      const cx = sn ? sx / sn : W / 2;
      shirtTop = Math.max(0, shirtTop - Math.round(0.008 * H));
      // the red stripes take the rest of that blend, so the collar edge is all
      // shirt or all skin
      for (let p = shirtTop * W; p < N; p++) {
        if (orig[p * 4 + 3] < 8 || (protect && protect[p])) continue;
        const hr = HR[p];
        shirtW[p] = (1 - step(hr, 5, 55)) * (hr > -40 ? 1 : 0) * step(S[p], 0.38, 0.55);
      }
      // the bow tie: the dark pixels just under the collar, by their trimmed extent
      const bxs = [], bys = [];
      for (let y = shirtTop; y < Math.min(H, shirtTop + 0.2 * H); y++) {
        for (let x = Math.max(0, Math.floor(cx - 0.12 * W)); x < Math.min(W, cx + 0.12 * W); x++) if (dark[y * W + x]) { bxs.push(x); bys.push(y); }
      }
      bxs.sort((a, b) => a - b); bys.sort((a, b) => a - b);
      bow = { x0: pct(bxs, 0.01) - 8, x1: pct(bxs, 0.99) + 8, y0: pct(bys, 0.01) - 8, y1: pct(bys, 0.99) + 8 };
      for (let y = Math.max(0, bow.y0); y <= Math.min(H - 1, bow.y1); y++) {
        for (let x = Math.max(0, bow.x0); x <= Math.min(W - 1, bow.x1); x++) {
          const p = y * W + x;
          if (orig[p * 4 + 3] < 8 || (protect && protect[p])) continue;
          bowW[p] = (1 - step(V[p], 0.42, 0.6)) * (1 - shirtW[p]) * (1 - skinW[p]);
        }
      }
    }
    // brightness → ramp position, anchored on the skin's own spread
    const skinL = [], bowL = [], shS = [], shV = [];
    for (let p = 0; p < N; p++) {
      if (orig[p * 4 + 3] < 200) continue;
      if (skinW[p] > 0.9) skinL.push(lum[p]);
      if (bowW[p] > 0.9) bowL.push(lum[p]);
      if (shirtW[p] > 0.9) { shS.push(S[p]); shV.push(V[p]); }
    }
    for (const a of [skinL, bowL, shS, shV]) a.sort((x, y) => x - y);
    const anchors = ref || { l2: pct(skinL, 0.02), l50: pct(skinL, 0.5), l98: pct(skinL, 0.98) };
    const { l2, l50, l98 } = anchors;
    const tSkin = (L) => clamp(L <= l50 ? 0.08 + 0.52 * (L - l2) / (l50 - l2) : 0.6 + 0.37 * (L - l50) / (l98 - l50));
    const [b2, b98] = [pct(bowL, 0.02), pct(bowL, 0.98)];
    const tBow = (L) => clamp(0.15 + 0.8 * (L - b2) / (b98 - b2));
    return { W, H, orig, lum, skinW, shirtW, bowW, S, V, tSkin, tBow, anchors, bow, shirtTop, sRef: pct(shS, 0.5), vRef: pct(shV, 0.5) };
  }

  /* ---- landmarks from the silhouette: the two eye-dome tops and the notch
     between them; a dome's radius is about half the distance between the tops.
     k scales every ornament and mark to the frog's size (1 = the hero render). */
  function landmarks(orig, W, H) {
    const top = new Int32Array(W).fill(H);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (orig[(y * W + x) * 4 + 3] > 128) { top[x] = y; break; }
    const argmin = (a, b) => { let m = a; for (let x = a; x < b; x++) if (top[x] < top[m]) m = x; return m; };
    const eL = argmin(0, W >> 1), eR = argmin(W >> 1, W);
    let notch = eL;
    for (let x = eL; x < eR; x++) if (top[x] > top[notch]) notch = x;
    const r = (eR - eL) / 2;
    return { L: { x: eL, y: top[eL], r }, R: { x: eR, y: top[eR], r }, notch: { x: notch, y: top[notch] }, k: r / 202 };
  }

  /* ---- marks: blobs placed only where the skin is (seeded, so re-runs match).
     `front` [x0, x1, y0, y1] px is the face's front, where a blob beside the
     mouth reads as dirt; `band` [y0, y1] px is where freckles go; `within`
     [x0, x1, y0, y1] px keeps marks inside a box; `shift` draws them displaced, so a second frame can
     carry the first frame's marks exactly. */
  const MARKS = {
    spots: { n: 16, r: [16, 30], parts: 1, blur: 2 },
    blotches: { n: 10, r: [26, 44], parts: 3, blur: 4 },
    freckles: { n: 26, r: [5, 9], parts: 1, blur: 1.2, face: true },
    dots: { n: 24, r: [12, 19], parts: 1, blur: 1.5 },
  };
  function markMap(an, kind, seed, { k, front, band, n, within = [-Infinity, Infinity, -Infinity, Infinity], shift = [0, 0] }) {
    const { W, H, skinW } = an;
    const m = MARKS[kind];
    const skinAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : skinW[(y | 0) * W + (x | 0)]);
    const fits = (x, y, r) => {
      if (skinAt(x, y) < 0.8) return false;
      for (let j = 0; j < 10; j++) {
        const a = (j / 10) * Math.PI * 2;
        if (skinAt(x + Math.cos(a) * r, y + Math.sin(a) * r) < 0.6) return false;
      }
      return true;
    };
    const cv = new OffscreenCanvas(W, H), c = cv.getContext('2d');
    c.filter = `blur(${m.blur * k}px)`;
    c.fillStyle = '#fff';
    const rand = rng(seed);
    const placed = [];
    const want = Math.round(m.n * (n || 1));
    for (let tries = 0; placed.length < want && tries < 20000; tries++) {
      const x = rand() * W, y = rand() * H, r = (m.r[0] + rand() * (m.r[1] - m.r[0])) * k;
      const inFront = x > front[0] && x < front[1] && y > front[2] && y < front[3];
      if (m.face ? y < band[0] || y > band[1] : inFront) continue;
      if (x - r < within[0] || x + r > within[1] || y - r < within[2] || y + r > within[3]) continue;
      if (!fits(x, y, r * 1.6)) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - y) < (q.r + r) * 1.8)) continue;
      placed.push({ x, y, r });
      for (let j = 0; j < m.parts; j++) {
        const ox = j ? (rand() - 0.5) * r * 1.4 : 0, oy = j ? (rand() - 0.5) * r * 1.4 : 0;
        const rr = j ? r * (0.55 + rand() * 0.35) : r;
        c.beginPath();
        c.ellipse(x + ox + shift[0], y + oy + shift[1], rr, rr * (0.75 + rand() * 0.3), rand() * Math.PI, 0, Math.PI * 2);
        c.fill();
      }
    }
    const a = c.getImageData(0, 0, W, H).data;
    const out = new Float32Array(W * H);
    for (let p = 0; p < W * H; p++) out[p] = a[p * 4 + 3] / 255;
    return out;
  }

  /* ---- recolour one image for one species */
  function paint(an, lk, mk) {
    const { W, H, orig, lum, skinW, shirtW, bowW, S, V, tSkin, tBow, sRef, vRef } = an;
    const cv = new OffscreenCanvas(W, H), c2 = cv.getContext('2d');
    const im = c2.createImageData(W, H), d = im.data;
    d.set(orig);
    if (lk.id !== 'classic' && !lk.raw) {
      const sk = rampOf(lk.skin);
      const mr = mk ? rampFrom(lk.markColor) : null;
      const sh = lk.shirt ? rgbToHsv(...hex(lk.shirt).map((v) => v / 255)) : null;
      const bw = lk.bow ? rampFrom(lk.bow) : null;
      for (let p = 0; p < W * H; p++) {
        if (orig[p * 4 + 3] < 8) continue;
        let c = [orig[p * 4], orig[p * 4 + 1], orig[p * 4 + 2]];
        if (skinW[p] > 0) {
          const t = tSkin(lum[p]);
          let k = rampAt(sk, t);
          if (mk && mk[p] > 0) k = mix(k, rampAt(mr, t), mk[p]);
          c = mix(c, k, skinW[p]);
        }
        if (sh && shirtW[p] > 0) {
          const k = hsvToRgb(sh[0], clamp(S[p] * sh[1] / sRef), clamp(V[p] * sh[2] / vRef)).map((v) => v * 255);
          c = mix(c, k, shirtW[p]);
        }
        if (bw && bowW[p] > 0) c = mix(c, rampAt(bw, tBow(lum[p])), bowW[p]);
        d[p * 4] = c[0]; d[p * 4 + 1] = c[1]; d[p * 4 + 2] = c[2];
      }
    }
    c2.putImageData(im, 0, 0);
    return cv;
  }

  /* ---- ornaments, drawn at landmark `land`, scaled by land.k, shifted by dy */
  const shade = (c, x0, y0, x1, y1, stops) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([t, col]) => g.addColorStop(t, col));
    return g;
  };
  const horns = (c, lk, land, dy) => {
    const k = land.k;
    for (const e of [land.L, land.R]) {
      const dir = e === land.L ? -1 : 1;
      const bx = e.x + dir * e.r * 0.12, by = e.y + dy + 40 * k;
      const tx = bx + dir * 44 * k, ty = e.y + dy - 104 * k;
      const w = 54 * k;
      c.save();
      c.beginPath();
      c.moveTo(bx - w, by + 30 * k);
      c.quadraticCurveTo(bx - w * 0.55 + dir * 18 * k, by - 60 * k, tx, ty);
      c.quadraticCurveTo(bx + w * 0.55 + dir * 30 * k, by - 50 * k, bx + w, by + 30 * k);
      c.closePath();
      c.fillStyle = shade(c, bx - w, 0, bx + w, 0, [[0, lk.skin.shadow], [0.38, lk.skin.top], [0.62, lk.skin.mid], [1, lk.skin.rim]]);
      c.fill();
      // a soft highlight down the light side
      c.globalAlpha = 0.55;
      c.beginPath();
      c.moveTo(bx - w * 0.35, by + 10 * k);
      c.quadraticCurveTo(bx - w * 0.2 + dir * 14 * k, by - 50 * k, tx - dir * 4 * k, ty + 22 * k);
      c.lineWidth = 9 * k; c.lineCap = 'round';
      c.strokeStyle = lk.skin.hi;
      c.stroke();
      c.restore();
    }
  };
  const flower = (c, lk, land, dy) => {
    const k = land.k, e = land.R;
    const cx = e.x + e.r * 0.72, cy = e.y + dy + e.r * 0.3, R = 112 * k;
    c.save();
    c.shadowColor = 'rgba(60,20,0,0.35)'; c.shadowBlur = 14 * k; c.shadowOffsetY = 6 * k;
    for (let j = 0; j < 5; j++) {
      const a = -Math.PI / 2 + (j * 2 * Math.PI) / 5 + 0.3;
      const px = cx + Math.cos(a) * R * 0.55, py = cy + Math.sin(a) * R * 0.55;
      c.save();
      c.translate(px, py); c.rotate(a);
      const g = c.createRadialGradient(-R * 0.15, -R * 0.12, 4 * k, 0, 0, R * 0.62);
      g.addColorStop(0, '#FFF6B0'); g.addColorStop(0.55, lk.acc.color); g.addColorStop(1, '#E59A00');
      c.fillStyle = g;
      c.beginPath(); c.ellipse(0, 0, R * 0.58, R * 0.42, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.shadowColor = 'transparent';
    const g = c.createRadialGradient(cx - 8 * k, cy - 9 * k, 3 * k, cx, cy, R * 0.32);
    g.addColorStop(0, '#FFD08A'); g.addColorStop(0.6, lk.acc.color2); g.addColorStop(1, '#C25E00');
    c.fillStyle = g;
    c.beginPath(); c.arc(cx, cy, R * 0.3, 0, Math.PI * 2); c.fill();
    c.restore();
  };
  const hairbow = (c, lk, land, dy) => {
    const k = land.k;
    const cx = land.notch.x, cy = land.notch.y + dy - 52 * k, R = 92 * k;
    const red = lk.acc.color;
    c.save();
    c.shadowColor = 'rgba(70,0,10,0.35)'; c.shadowBlur = 14 * k; c.shadowOffsetY = 6 * k;
    for (const d of [-1, 1]) {
      c.beginPath();
      c.moveTo(cx, cy);
      c.bezierCurveTo(cx + d * R * 0.7, cy - R * 1.05, cx + d * R * 1.55, cy - R * 0.75, cx + d * R * 1.45, cy - R * 0.05);
      c.bezierCurveTo(cx + d * R * 1.4, cy + R * 0.6, cx + d * R * 0.7, cy + R * 0.65, cx, cy);
      c.fillStyle = shade(c, cx, cy - R, cx, cy + R * 0.7, [[0, '#FF7A85'], [0.45, red], [1, '#9E0F1E']]);
      c.fill();
    }
    c.shadowColor = 'transparent';
    // polka dots on the loops
    c.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [dx, ddy, r] of [[-0.95, -0.35, 11], [-0.6, 0.15, 9], [-1.15, 0.2, 8], [0.95, -0.35, 11], [0.6, 0.15, 9], [1.15, 0.2, 8]]) {
      c.beginPath(); c.arc(cx + dx * R, cy + ddy * R, r * k, 0, Math.PI * 2); c.fill();
    }
    const g = c.createRadialGradient(cx - 6 * k, cy - 8 * k, 2 * k, cx, cy, 26 * k);
    g.addColorStop(0, '#FF8A94'); g.addColorStop(1, '#B0102A');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(cx, cy, 30 * k, 35 * k, 0, 0, Math.PI * 2); c.fill();
    c.restore();
  };
  const EXTRAS = { horns, flower, hairbow };
  const BEHIND = new Set(['horns']);
  // the painted body onto a canvas of its own, ornaments behind and in front
  function dress(body, lk, land, W, H, dy) {
    const fin = new OffscreenCanvas(W, H), fc = fin.getContext('2d');
    const extras = lk.extras || [];
    for (const x of extras) if (BEHIND.has(x)) EXTRAS[x](fc, lk, land, dy);
    fc.drawImage(body, 0, dy);
    for (const x of extras) if (!BEHIND.has(x)) EXTRAS[x](fc, lk, land, dy);
    return fin;
  }

  /* =========================== the full-body hero */
  const hero = await load(heroSrc);
  // a hero rendered on white (top-left pixel opaque) is cut off it first
  if (hero.data[3] > 200) {
    const { cv } = cutOut(hero, 0, 0, hero.W, hero.H, 18);
    hero.data = cv.getContext('2d').getImageData(0, 0, hero.W, hero.H).data;
  }
  const heroAn = analyse(hero.data, hero.W, hero.H, { clothes: true });
  const heroLand = landmarks(hero.data, hero.W, hero.H);
  const heroOpts = { k: 1, front: [0.2 * hero.W, 0.8 * hero.W, 0.4 * hero.H, 0.62 * hero.H], band: [0.3 * hero.H, 0.58 * hero.H] };
  const heroOut = [], heroCards = [];
  for (const [i, lk] of looks.entries()) {
    const mk = lk.marks && lk.id !== 'classic' ? markMap(heroAn, lk.marks, 7 + i * 101, heroOpts) : null;
    const fin = dress(paint(heroAn, lk, mk), lk, heroLand, hero.W, hero.H + PAD, PAD);
    const out = new OffscreenCanvas(HERO_W, Math.round(((hero.H + PAD) * HERO_W) / hero.W)), ox = out.getContext('2d');
    ox.imageSmoothingQuality = 'high';
    ox.drawImage(fin, 0, 0, out.width, out.height);
    heroOut.push({ id: lk.id, b64: await b64(out, 'image/webp', 0.86) });
    heroCards.push(fin);
  }

  /* =========================== the faces */
  const sheetImg = await load(facesSrc);
  const cw = Math.floor(sheetImg.W / 3), ch = Math.floor(sheetImg.H / 2);
  const cutCell = (ci) => cutOut(sheetImg, (ci % 3) * cw, Math.floor(ci / 3) * ch, cw, ch, 18);
  /* Cut a W x H window at (ox, oy) of img off its flat backdrop (white sheet,
     blue renders; its colour is the median of the window's border): flood the
     backdrop in from the border (the eye whites are walled in by green, so
     they stay), keep every shape bigger than a speck (the worried brows float
     free of the head), and un-blend the anti-aliased edge from the backdrop —
     as tools/cut-cast.mjs does. Returns the cut-out and the biggest shape's box. */
  function cutOut(img, ox, oy, W, H, tol) {
    const N = W * H;
    const px = (p, c) => img.data[((oy + ((p / W) | 0)) * img.W + ox + (p % W)) * 4 + c];
    const edgePx = [];
    for (let x = 0; x < W; x += 3) edgePx.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y += 3) edgePx.push(y * W, y * W + W - 1);
    const bgc = [0, 1, 2].map((c) => edgePx.map((p) => px(p, c)).sort((a, b) => a - b)[edgePx.length >> 1]);
    const off = (p) => Math.max(Math.abs(px(p, 0) - bgc[0]), Math.abs(px(p, 1) - bgc[1]), Math.abs(px(p, 2) - bgc[2]));
    const bg = new Uint8Array(N);
    const stack = [];
    for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
    while (stack.length) {
      const p = stack.pop();
      if (bg[p] || off(p) > tol) continue;
      bg[p] = 1;
      const x = p % W, y = (p / W) | 0;
      if (x > 0) stack.push(p - 1);
      if (x < W - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - W);
      if (y < H - 1) stack.push(p + W);
    }
    const lab = new Int32Array(N), sizes = [0];
    for (let s = 0; s < N; s++) {
      if (bg[s] || lab[s]) continue;
      const id = sizes.length;
      let n = 0;
      const st = [s];
      lab[s] = id;
      while (st.length) {
        const p = st.pop();
        n++;
        const x = p % W, y = (p / W) | 0;
        for (const q of [x > 0 && p - 1, x < W - 1 && p + 1, y > 0 && p - W, y < H - 1 && p + W]) {
          if (q !== false && !bg[q] && !lab[q]) { lab[q] = id; st.push(q); }
        }
      }
      sizes.push(n);
    }
    const biggest = Math.max(...sizes);
    const keep = (p) => lab[p] && sizes[lab[p]] > biggest * 0.004;
    const RING = 3;
    const dist = new Uint8Array(N).fill(255);
    let ring = [];
    for (let p = 0; p < N; p++) {
      if (!keep(p)) continue;
      const x = p % W, y = (p / W) | 0;
      if ((x > 0 && !keep(p - 1)) || (x < W - 1 && !keep(p + 1)) || (y > 0 && !keep(p - W)) || (y < H - 1 && !keep(p + W))) { dist[p] = 1; ring.push(p); }
    }
    for (let d = 2; d <= RING; d++) {
      const next = [];
      for (const p of ring) {
        const x = p % W, y = (p / W) | 0;
        for (const q of [x > 0 && p - 1, x < W - 1 && p + 1, y > 0 && p - W, y < H - 1 && p + W]) {
          if (q !== false && keep(q) && dist[q] === 255) { dist[q] = d; next.push(q); }
        }
      }
      ring = next;
    }
    const cv = new OffscreenCanvas(W, H), c = cv.getContext('2d');
    const im = c.createImageData(W, H), o = im.data;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let p = 0; p < N; p++) {
      if (!keep(p)) continue;
      const x = p % W, y = (p / W) | 0;
      let rgb = [px(p, 0), px(p, 1), px(p, 2)], a = 255;
      if (dist[p] <= RING) {
        let best = -1, bd = 1e9;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
          const qx = x + dx, qy = y + dy;
          if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
          const q = qy * W + qx;
          if (!keep(q) || dist[q] <= RING) continue;
          const dd = dx * dx + dy * dy;
          if (dd < bd) { bd = dd; best = q; }
        }
        if (best >= 0) {
          let kc = 0, span = 0;
          for (let cc = 0; cc < 3; cc++) { const s = Math.abs(px(best, cc) - bgc[cc]); if (s > span) { span = s; kc = cc; } }
          if (span >= 24) {
            const al = clamp((px(p, kc) - bgc[kc]) / (px(best, kc) - bgc[kc]));
            if (al < 0.98) {
              a = Math.round(al * 255);
              rgb = [0, 1, 2].map((cc) => (al < 0.04 ? px(best, cc)
                : clamp(Math.round((px(p, cc) - (1 - al) * bgc[cc]) / al), 0, 255)));
            }
          }
        }
      }
      o[p * 4] = rgb[0]; o[p * 4 + 1] = rgb[1]; o[p * 4 + 2] = rgb[2]; o[p * 4 + 3] = a;
      if (sizes[lab[p]] === biggest) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    c.putImageData(im, 0, 0);
    // the biggest shape's own box (a face's floating brows left out)
    return { cv, box: { x0, y0, x1, y1 } };
  }
  // every head the same width, centred, chin on the same line — all six shrunk
  // alike (about the chin) when a hat, horns or a loose brow would leave the frame
  const HEAD_W = 0.84 * WORK, CHIN = 0.92 * WORK, EDGE = 0.02 * WORK;
  const cells = MOODS.map((mood, ci) => cutCell(ci));
  const fit = Math.min(1, ...cells.flatMap(({ cv, box }) => {
    const s = HEAD_W / (box.x1 - box.x0 + 1), cx = (box.x0 + box.x1) / 2;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const all = boxOf(d, cv.width, cv.height, (p) => d[p * 4 + 3] > 8);
    return [
      (CHIN - EDGE) / ((box.y1 - all.y0) * s),
      (WORK / 2 - EDGE) / ((cx - all.x0) * s),
      (WORK / 2 - EDGE) / ((all.x1 - cx) * s),
      all.y1 > box.y1 ? (WORK - CHIN - EDGE) / ((all.y1 - box.y1) * s) : 1,
    ];
  }));
  const frames = MOODS.map((mood, ci) => {
    const { cv, box } = cells[ci];
    const s = (fit * HEAD_W) / (box.x1 - box.x0 + 1);
    const wc = new OffscreenCanvas(WORK, WORK), wx = wc.getContext('2d');
    wx.imageSmoothingQuality = 'high';
    wx.drawImage(cv, WORK / 2 - ((box.x0 + box.x1) / 2) * s, CHIN - box.y1 * s, cv.width * s, cv.height * s);
    return { mood, data: wx.getImageData(0, 0, WORK, WORK).data, box, s };
  });
  const idle = frames[0];
  const idleAn = analyse(idle.data, WORK, WORK, { clothes: false });
  const faceLand = landmarks(idle.data, WORK, WORK);
  const faceAns = frames.map((f, i) => (i ? analyse(f.data, WORK, WORK, { clothes: false, ref: idleAn.anchors }) : idleAn));
  // the face is the head alone, so marks sit a little sparser than on the body
  const faceOpts = { k: faceLand.k, front: [0.24 * WORK, 0.76 * WORK, 0.56 * WORK, 0.95 * WORK], band: [0.5 * WORK, 0.86 * WORK], n: 0.7 };
  const faceOut = [], faceCards = [];
  for (const [i, lk] of looks.entries()) {
    const mk = lk.marks && lk.id !== 'classic' ? markMap(idleAn, lk.marks, 7 + i * 101, faceOpts) : null;
    for (const [fi, f] of frames.entries()) {
      const fin = dress(paint(faceAns[fi], lk, mk), lk, faceLand, WORK, WORK, 0);
      const out = new OffscreenCanvas(FACE, FACE), ox = out.getContext('2d');
      ox.imageSmoothingQuality = 'high';
      ox.drawImage(fin, 0, 0, FACE, FACE);
      faceOut.push({ id: lk.id, mood: f.mood, b64: await b64(out, 'image/webp', 0.88) });
      faceCards.push(out);
    }
  }

  /* =========================== the poses */
  // the drum: grown from its gold rim through everything that is not frog
  // (lime skin, red stripe, the black bow tie), so a paw resting on it stays frog
  function drumMask(d, W, H) {
    const N = W * H, m = new Uint8Array(N);
    const hsvAt = (p) => rgbToHsv(d[p * 4] / 255, d[p * 4 + 1] / 255, d[p * 4 + 2] / 255);
    const ok = (p) => {
      if (d[p * 4 + 3] < 8) return false;
      const [h, s, v] = hsvAt(p);
      const hr = h > 300 ? h - 360 : h;
      if (h >= 55 && h <= 170 && s > 0.25) return false;
      if (hr > -30 && hr < 12 && s > 0.45) return false;
      if (v < 0.35 && s < 0.4) return false;
      return true;
    };
    // the rim is the first row (lower half) that is a wide band of gold — the
    // underside of the chin glows as gold in the shirt's bounce light, but
    // narrower; the fill starts there and may rise only as far as the drum
    // skin above it, so it never reaches the chin
    const gold = (p) => {
      if (d[p * 4 + 3] < 200) return false;
      const [h, s, v] = hsvAt(p);
      return h > 36 && h < 56 && s > 0.55 && v > 0.55;
    };
    let rim = H;
    for (let y = Math.floor(0.5 * H); y < H && rim === H; y++) {
      let n = 0;
      for (let x = 0; x < W; x++) if (gold(y * W + x)) n++;
      if (n > 0.4 * W) rim = y;
    }
    const lid = rim - 0.09 * H;
    const st = [];
    for (let p = rim * W; p < N; p++) if (gold(p)) st.push(p);
    while (st.length) {
      const p = st.pop();
      if (m[p] || p < lid * W || !ok(p)) continue;
      m[p] = 1;
      const x = p % W, y = (p / W) | 0;
      if (x > 0) st.push(p - 1);
      if (x < W - 1) st.push(p + 1);
      if (y > 0) st.push(p - W);
      if (y < H - 1) st.push(p + W);
    }
    return m;
  }
  async function cutPose(src) {
    const img = await load(src);
    const { cv } = cutOut(img, 0, 0, img.W, img.H, 28);
    const d = cv.getContext('2d').getImageData(0, 0, img.W, img.H).data;
    return { cv, d, W: img.W, H: img.H, land: landmarks(d, img.W, img.H), box: boxOf(d, img.W, img.H, (p) => d[p * 4 + 3] > 8) };
  }
  /* Set a set of poses on one shared canvas: each scaled by s and moved so its
     anchor point lands on the same spot, the canvas grown to hold them all
     plus a margin and headroom for horns. */
  function stage(poses, POSE_R) {
    const k = POSE_R / 202, margin = 30 * k, head = 120 * k;
    let u = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const f of poses) {
      const b = f.box;
      const X = (x) => (x - f.ax) * f.s, Y = (y) => (y - f.ay) * f.s;
      u = { x0: Math.min(u.x0, X(b.x0)), y0: Math.min(u.y0, Y(b.y0)), x1: Math.max(u.x1, X(b.x1)), y1: Math.max(u.y1, Y(b.y1)) };
    }
    const W = Math.ceil(u.x1 - u.x0 + 2 * margin), H = Math.ceil(u.y1 - u.y0 + 2 * margin + head);
    for (const f of poses) {
      const wc = new OffscreenCanvas(W, H), wx = wc.getContext('2d');
      wx.imageSmoothingQuality = 'high';
      wx.drawImage(f.cv, margin - u.x0 - f.ax * f.s, margin + head - u.y0 - f.ay * f.s, f.W * f.s, f.H * f.s);
      f.placed = wx.getImageData(0, 0, W, H).data;
    }
    return { W, H };
  }
  /* Own renders: the head is the top of the silhouette in a central band of
     columns (raised paws stay outside it) and the middle of what lies under
     that top; a hat or horns ride along, the same in both poses. The drum's
     rim is the first of the widest rows in the lowest 30% of the silhouette
     (the paws rest on the drum, inside it; a raised paw is higher up). */
  function headOf(f) {
    const { d, W, H } = f, b0 = Math.round(0.5 * (f.box.x0 + f.box.x1) - 0.15 * W), b1 = b0 + Math.round(0.3 * W);
    const solid = (x, y) => d[(y * W + x) * 4 + 3] > 128;
    let top = H, sx = 0, n = 0;
    for (let y = 0; y < H && top === H; y++) for (let x = b0; x <= b1; x++) if (solid(x, y)) { top = y; break; }
    for (let y = top; y < Math.min(H, top + 0.12 * H); y++) for (let x = b0; x <= b1; x++) if (solid(x, y)) { sx += x; n++; }
    return { x: sx / n, y: top };
  }
  function rimOf(f) {
    const { d, W, box } = f, rows = [];
    for (let y = Math.round(box.y1 - 0.3 * (box.y1 - box.y0)); y <= box.y1; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 128) { if (a < 0) a = x; b = x; }
      if (a >= 0) rows.push({ y, x0: a, x1: b });
    }
    const wMax = Math.max(...rows.map((r) => r.x1 - r.x0));
    return rows.find((r) => r.x1 - r.x0 >= 0.97 * wMax);
  }
  // one pose on a W x H canvas, scaled by f.s, its anchor (ax, ay) at (px, py)
  function place(f, W, H, px, py) {
    const wc = new OffscreenCanvas(W, H), wx = wc.getContext('2d');
    wx.imageSmoothingQuality = 'high';
    wx.drawImage(f.cv, px - f.ax * f.s, py - f.ay * f.s, f.W * f.s, f.H * f.s);
    f.placed = wx.getImageData(0, 0, W, H).data;
    // how far the frog runs past each edge (px; > 0 is cut off)
    f.clip = { top: -(py + (f.box.y0 - f.ay) * f.s), left: -(px + (f.box.x0 - f.ax) * f.s), right: px + (f.box.x1 - f.ax) * f.s - W };
  }
  const POSE_R = 150;
  const leap = await cutPose(posesSrc.leap), cheer = await cutPose(posesSrc.cheer);
  const drumA = await cutPose(posesSrc['drum-a']), drumB = await cutPose(posesSrc['drum-b']);
  // the win pair, head on head, so the frog lands without its head jumping
  for (const f of [leap, cheer]) {
    if (RAW) {
      const h = headOf(f);
      f.s = POSE_R / 202;
      f.ax = h.x;
      f.ay = h.y;
    } else {
      f.s = POSE_R / f.land.L.r;
      f.ax = f.land.notch.x;
      f.ay = Math.min(f.land.L.y, f.land.R.y);
    }
  }
  const winSize = stage([leap, cheer], POSE_R);
  // the drum pair, drum on drum: the drum is the ground the frog sits on, so it
  // is what must not move between beats (nor, for own renders, between frogs)
  let drumSize;
  if (RAW) {
    for (const f of [drumA, drumB]) {
      f.drum = rimOf(f);
      f.s = DRUM.rimW / (f.drum.x1 - f.drum.x0);
      f.ax = (f.drum.x0 + f.drum.x1) / 2;
      f.ay = f.drum.y;
      place(f, DRUM.W, DRUM.H, DRUM.W / 2, DRUM.rimY);
    }
    drumSize = { W: DRUM.W, H: DRUM.H };
  } else {
    for (const f of [drumA, drumB]) {
      const m = drumMask(f.d, f.W, f.H);
      f.drum = boxOf(f.d, f.W, f.H, (p) => m[p]);
    }
    drumA.s = POSE_R / drumA.land.L.r;
    drumB.s = ((drumA.drum.x1 - drumA.drum.x0) * drumA.s) / (drumB.drum.x1 - drumB.drum.x0);
    for (const f of [drumA, drumB]) { f.ax = (f.drum.x0 + f.drum.x1) / 2; f.ay = f.drum.y1; }
    drumSize = stage([drumA, drumB], POSE_R);
  }
  const POSES = [
    { name: 'leap', f: leap, size: winSize },
    { name: 'cheer', f: cheer, size: winSize },
    { name: 'drum-a', f: drumA, size: drumSize, drum: true },
    { name: 'drum-b', f: drumB, size: drumSize, drum: true },
  ];
  for (const P of POSES) {
    const { W, H } = P.size;
    P.protect = P.drum ? drumMask(P.f.placed, W, H) : null;
    P.land = landmarks(P.f.placed, W, H);
  }
  // drum B shades on drum A's anchors, and carries A's marks moved by however
  // far its head sits from A's, kept to the head — the arms differ between
  // the beats, and a spot that blinked on and off would read as a flicker
  POSES[2].an = analyse(POSES[2].f.placed, drumSize.W, drumSize.H, { clothes: true, protect: POSES[2].protect });
  POSES[3].an = analyse(POSES[3].f.placed, drumSize.W, drumSize.H, { clothes: true, protect: POSES[3].protect, ref: POSES[2].an.anchors });
  for (const P of POSES.slice(0, 2)) P.an = analyse(P.f.placed, winSize.W, winSize.H, { clothes: true });
  const poseOpts = (P, extra) => {
    const { L, R } = P.land, r = L.r, top = Math.min(L.y, R.y);
    return { k: P.land.k, front: [L.x - r, R.x + r, top + 2.5 * r, top + 4 * r], band: [top + 1.85 * r, top + 3.7 * r], ...extra };
  };
  const headBox = (P) => {
    const { L, R } = P.land, r = L.r;
    return [L.x - 1.15 * r, R.x + 1.15 * r, -Infinity, P.an.shirtTop];
  };
  const shiftB = [POSES[3].land.notch.x - POSES[2].land.notch.x, POSES[3].land.notch.y - POSES[2].land.notch.y];
  const WIN_OUT = 760, DRUM_OUT = 360;
  const poseOut = [], poseCards = [];
  for (const [i, lk] of looks.entries()) {
    for (const [pi, P] of POSES.entries()) {
      const { W, H } = P.size;
      let mk = null;
      if (lk.marks && lk.id !== 'classic') {
        const seed = 7 + i * 101 + (P.drum ? 50 : pi * 13);
        mk = P.drum
          ? markMap(POSES[2].an, lk.marks, seed, poseOpts(POSES[2], { within: headBox(POSES[2]), shift: pi === 3 ? shiftB : [0, 0], n: 0.6 }))
          : markMap(P.an, lk.marks, seed, poseOpts(P));
      }
      const fin = dress(paint(P.an, lk, mk), lk, P.land, W, H, 0);
      // an own render's drummer is already on its final canvas
      const sc = P.drum && RAW ? 1 : (P.drum ? DRUM_OUT : WIN_OUT) / Math.max(W, H);
      const out = new OffscreenCanvas(Math.round(W * sc), Math.round(H * sc)), ox = out.getContext('2d');
      ox.imageSmoothingQuality = 'high';
      ox.drawImage(fin, 0, 0, out.width, out.height);
      poseOut.push({ id: lk.id, pose: P.name, b64: await b64(out, 'image/webp', 0.86) });
      poseCards.push(out);
    }
  }

  let sheets = null;
  if (sheet) {
    const hs = 0.3, hw = Math.round(hero.W * hs), hh = Math.round((hero.H + PAD) * hs);
    const hc = new OffscreenCanvas(hw * heroCards.length, hh), hx = hc.getContext('2d');
    hx.fillStyle = '#7cc8f0'; hx.fillRect(0, 0, hc.width, hc.height);
    heroCards.forEach((cv, j) => hx.drawImage(cv, j * hw, 0, hw, hh));
    const fs = 140;
    const fc = new OffscreenCanvas(fs * MOODS.length, fs * looks.length), fx = fc.getContext('2d');
    fx.fillStyle = '#7cc8f0'; fx.fillRect(0, 0, fc.width, fc.height);
    faceCards.forEach((cv, j) => fx.drawImage(cv, (j % MOODS.length) * fs, Math.floor(j / MOODS.length) * fs, fs, fs));
    const ph = 220, pw = POSES.map((P) => Math.round((P.size.W / P.size.H) * ph));
    const pc = new OffscreenCanvas(pw.reduce((a, b) => a + b, 0), ph * looks.length), px2 = pc.getContext('2d');
    px2.fillStyle = '#7cc8f0'; px2.fillRect(0, 0, pc.width, pc.height);
    poseCards.forEach((cv, j) => {
      const c = j % POSES.length;
      px2.drawImage(cv, pw.slice(0, c).reduce((a, b) => a + b, 0), Math.floor(j / POSES.length) * ph, pw[c], ph);
    });
    sheets = { hero: await b64(hc, 'image/png'), faces: await b64(fc, 'image/png'), poses: await b64(pc, 'image/png') };
  }
  return {
    heroOut, faceOut, poseOut, sheets,
    info: {
      heroLand, bow: heroAn.bow, heroShirtTop: heroAn.shirtTop, faceLand, faceFit: +fit.toFixed(3),
      boxes: frames.map((f) => ({ mood: f.mood, ...f.box, s: +f.s.toFixed(3) })),
      poses: POSES.map((P) => ({ pose: P.name, size: P.size, r: P.land.L.r, notch: P.land.notch, shirtTop: P.an.shirtTop, bow: P.an.bow, s: +P.f.s.toFixed(3), drum: P.f.drum, anchor: [Math.round(P.f.ax), Math.round(P.f.ay)], box: P.f.box, clip: P.f.clip })),
    },
  };
}, {
  heroSrc: dataUrl(HERO_SRC), facesSrc: dataUrl(FACES_SRC),
  posesSrc: Object.fromEntries(Object.entries(POSES_SRC).map(([k, u]) => [k, dataUrl(u)])),
  looks, PAD, MOODS, WORK, FACE, HERO_W, DRUM, RAW: !!srcArg, sheet: !!sheetArg,
});

await browser.close();
for (const dir of [OUT_HERO, OUT_FACES, OUT_POSES]) mkdirSync(dir, { recursive: true });
let kb = 0;
for (const o of res.heroOut) {
  const buf = Buffer.from(o.b64, 'base64');
  writeFileSync(new URL(`hero-${o.id}.webp`, OUT_HERO), buf);
  console.log(`hero-${o.id}.webp  ${(buf.length / 1024).toFixed(0)} KB`);
}
for (const o of res.faceOut) {
  const buf = Buffer.from(o.b64, 'base64');
  writeFileSync(new URL(`${o.id}-${o.mood}.webp`, OUT_FACES), buf);
  kb += buf.length / 1024;
}
console.log(`${res.faceOut.length} faces, ${kb.toFixed(0)} KB in all`);
kb = 0;
for (const o of res.poseOut) {
  const buf = Buffer.from(o.b64, 'base64');
  writeFileSync(new URL(`${o.id}-${o.pose}.webp`, OUT_POSES), buf);
  kb += buf.length / 1024;
}
console.log(`${res.poseOut.length} poses, ${kb.toFixed(0)} KB in all`);
if (sheetArg) {
  const dir = sheetArg.slice(8).replace(/[\\/]?$/, '/');
  writeFileSync(dir + 'hero.png', Buffer.from(res.sheets.hero, 'base64'));
  writeFileSync(dir + 'faces.png', Buffer.from(res.sheets.faces, 'base64'));
  writeFileSync(dir + 'poses.png', Buffer.from(res.sheets.poses, 'base64'));
}
console.log(JSON.stringify(res.info));
