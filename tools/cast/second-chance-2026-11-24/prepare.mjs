import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async src => {
    const image = new Image(); image.src = src; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 16, 16, 480, 480);
    return canvas.toDataURL('image/webp', .94);
  }, `data:image/png;base64,${readFileSync(new URL('source.png', import.meta.url)).toString('base64')}`);
  writeFileSync(new URL('../../../src/assets/ui/powerups/shield.webp', import.meta.url), Buffer.from(result.split(',')[1], 'base64'));
} finally { await browser.close(); }
