// Preserve generated transparency and match the previous sprite's exact footprint.
import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async ({ source, before }) => {
    const load = async src => { const img = new Image(); img.src = src; await img.decode(); return img; };
    const bounds = img => {
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
      let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
        if (data[(y * cv.width + x) * 4 + 3] > 32) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      }
      return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
    };
    const img = await load(source), old = await load(before);
    const from = bounds(img), to = bounds(old);
    const cv = document.createElement('canvas'); cv.width = old.width; cv.height = old.height;
    const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, ...from, ...to);
    const pad = cv.toDataURL('image/webp', 0.94);
    const shadow = document.createElement('canvas'); shadow.width = cv.width; shadow.height = cv.height;
    const sc = shadow.getContext('2d'), scale = cv.width / 44;
    sc.shadowColor = 'rgba(20,40,30,0.3)'; sc.shadowOffsetY = 2 * scale; sc.shadowBlur = 2 * scale;
    sc.drawImage(cv, 0, 0);
    return { pad, shadow: shadow.toDataURL('image/webp', 0.94), from, to, size: cv.width };
  }, {
    source: `data:image/png;base64,${readFileSync(new URL(process.argv[2] || 'source.png', import.meta.url)).toString('base64')}`,
    before: `data:image/webp;base64,${readFileSync(new URL('pad-before.webp', import.meta.url)).toString('base64')}`,
  });
  for (const [key, name] of [['pad', 'pad.webp'], ['shadow', 'pad-shadow.webp']]) {
    writeFileSync(new URL(`../../../src/assets/lily/${name}`, import.meta.url), Buffer.from(result[key].split(',')[1], 'base64'));
  }
  console.log(JSON.stringify({ size: result.size, sourceBounds: result.from, outputBounds: result.to }));
} finally { await browser.close(); }
