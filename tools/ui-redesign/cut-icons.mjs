// Extract the 4x4 generated atlas without altering its alpha channel.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const names = ['gear', 'back', 'close', 'play', 'nav-home', 'nav-league', 'nav-daily', 'nav-stats', 'heart', 'star', 'coin', 'gift', 'sound-on', 'sound-off', 'hint', 'power-shield'];
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage();
const images = await page.evaluate(async (src) => {
  const img = new Image(); img.src = src; await img.decode();
  return Array.from({ length: 16 }, (_, i) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, (i % 4) * img.width / 4, Math.floor(i / 4) * img.height / 4, img.width / 4, img.height / 4, 0, 0, 256, 256);
    return canvas.toDataURL('image/webp', .94).split(',')[1];
  });
}, `data:image/png;base64,${readFileSync(new URL('./pond-icons-source.png', import.meta.url)).toString('base64')}`);
const dir = new URL('../../src/assets/ui/atelier/', import.meta.url);
mkdirSync(dir, { recursive: true });
images.forEach((data, i) => writeFileSync(new URL(`${names[i]}.webp`, dir), Buffer.from(data, 'base64')));
await browser.close();
console.log(`Saved ${images.length} transparent icons.`);
