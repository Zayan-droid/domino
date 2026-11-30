// Recolours the painted UI frames (src/assets/ui/frame/) into the candy palette:
// Fluffy Drop's chrome colours, Meowdoku's cream. The painting is kept — every
// highlight, bevel and shadow — and only its key colour moves: each map takes the
// pixels near one source colour (in OKLCH: within `win` degrees of hue and above
// `minC` chroma, feathered at both edges) and shifts them by the difference
// between the source and the target, so the gloss stays lighter than the body
// and the rim stays darker. The cream rims sit below every button map's chroma
// floor and are left alone. New files only; the originals stay as they are.
//
//   npm i --no-save playwright-core
//   node tools/cast/recolour-frames.mjs [--only=name,name]
//
// Sources were sampled with the frame contact sheet: lime #6AD401, gold #F3B902,
// panel rim #D92532, panel body #FDE7B9. Targets: FD green #28C602 (Nwe_Img_bt1)
// lifted a step toward its own highlight #49E205,
// Meowdoku orange #F19320 (btn_primary) lifted toward FD's #F5AA36, FD dialog
// indigo #5543DA (Common_Img_DialogBanner), Meowdoku panel cream #FEF6E8.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'src/assets/ui/frame';
const RECIPES = [
  { out: 'btn-green',    from: 'btn-lime',    maps: [{ src: '#6AD401', to: '#38D008', win: 50, minC: 0.07 }] },
  { out: 'btn-orange',   from: 'btn-gold',    maps: [{ src: '#F3B902', to: '#F79A22', win: 40, minC: 0.09 }] },
  { out: 'btn-sky',      from: 'btn-blue',    maps: [{ src: '#0CAAF2', to: '#0BB4EE', win: 45, minC: 0.07 }] },
  { out: 'btn-red',      from: 'btn-crimson', maps: [{ src: '#DC333D', to: '#E8262A', win: 40, minC: 0.07 }] },
  { out: 'panel-violet', from: 'panel',       maps: [
    { src: '#D92532', to: '#5543DA', win: 45, minC: 0.07 },
    { src: '#FDE7B9', to: '#FEF6E8', win: 40, minC: 0.015, maxC: 0.09 },
  ] },
];

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage();

for (const r of RECIPES) {
  if (only && !only.includes(r.out)) continue;
  const src = `data:image/webp;base64,${readFileSync(join(DIR, `${r.from}.webp`)).toString('base64')}`;
  const b64 = await page.evaluate(async ({ src, maps }) => {
    // --- sRGB <-> OKLab (Björn Ottosson) ---
    const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    const toLab = (R, G, B) => {
      const r = lin(R / 255), g = lin(G / 255), b = lin(B / 255);
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
      const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
              1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
              0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
    };
    const toRgb = (L, a, b) => {
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
      const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
      const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
              -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
              -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
        .map((c) => Math.round(255 * Math.min(1, Math.max(0, gam(Math.max(0, c))))));
    };
    const lch = (hex) => {
      const [L, a, b] = toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16));
      return [L, Math.hypot(a, b), Math.atan2(b, a)];
    };
    const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const dh = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    const prepared = maps.map((m) => {
      const [sL, sC, sh] = lch(m.src), [tL, tC, th] = lch(m.to);
      return { ...m, sL, sC, sh, dL: tL - sL, kC: tC / sC, dH: dh(th, sh), win: (m.win * Math.PI) / 180 };
    });

    const img = new Image();
    img.src = src;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const cv = new OffscreenCanvas(W, H);
    const cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, W, H);
    const d = px.data;
    for (let k = 0; k < d.length; k += 4) {
      if (!d[k + 3]) continue;
      let [L, a, b] = toLab(d[k], d[k + 1], d[k + 2]);
      const C = Math.hypot(a, b), h = Math.atan2(b, a);
      for (const m of prepared) {
        // how much this pixel belongs to the map: hue window x chroma band, feathered
        const w = (1 - smooth(m.win * 0.6, m.win, Math.abs(dh(h, m.sh))))
          * smooth(m.minC, m.minC + 0.04, C)
          * (m.maxC ? 1 - smooth(m.maxC - 0.02, m.maxC, C) : 1);
        if (w <= 0) continue;
        const L2 = L + m.dL * w;
        const C2 = C * (1 + (m.kC - 1) * w);
        const h2 = h + m.dH * w;
        [L, a, b] = [L2, C2 * Math.cos(h2), C2 * Math.sin(h2)];
        break;
      }
      [d[k], d[k + 1], d[k + 2]] = toRgb(L, a, b);
    }
    cx.putImageData(px, 0, 0);
    const blob = await cv.convertToBlob({ type: 'image/webp', quality: 0.95 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }, { src, maps: r.maps });
  const out = join(DIR, `${r.out}.webp`);
  writeFileSync(out, Buffer.from(b64, 'base64'));
  console.log(`${r.from} -> ${out}`);
}
await browser.close();
