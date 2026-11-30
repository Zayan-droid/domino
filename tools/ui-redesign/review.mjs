import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const out = new URL('./screenshots/', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const watchdog = setTimeout(async () => { await browser.close(); process.exitCode = 1; }, 60000);
try {
const errors = [];
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('dominopath.tutorialseen.v1', '1'));
await page.goto('http://127.0.0.1:5173/');
await page.getByRole('button', { name: 'Let?s play!' }).click();
await page.locator('.home').waitFor();
async function shot(name) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${out}${name}.png` });
  const broken = await page.locator('img').evaluateAll(imgs => imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src));
  if (broken.length) throw new Error(`Broken images: ${broken}`);
}
await shot('home');
await page.getByRole('button', { name: 'Settings', exact: true }).click();
await shot('settings');
const sound = page.getByRole('switch', { name: 'Toggle sound effects' });
const before = await sound.getAttribute('aria-checked');
await sound.click();
if (before === await sound.getAttribute('aria-checked')) throw new Error('Sound did not toggle');
await sound.click();
await page.keyboard.press('Escape');
if (await page.locator('.settingsmenu').count()) throw new Error('Escape did not dismiss settings');
await page.locator('.home__stat').first().click();
await shot('daily-rewards');
await page.locator('.menuscrim').click({ position: { x: 10, y: 500 } });
await page.locator('.homenav__slot').filter({ hasText: 'Stats' }).click();
await shot('stats');
await page.getByRole('button', { name: 'Back home', exact: true }).click();
await page.locator('.home__avatar').click();
await shot('collection');
await page.getByRole('button', { name: 'Next frog' }).click();
await shot('collection-locked');
await page.getByRole('button', { name: 'Back home', exact: true }).click();
await page.locator('.home__playbtn').click();
await shot('game');
console.log('game buttons', await page.locator('button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label') || b.textContent).filter(Boolean)));
await page.getByRole('button', { name: 'Open the pause menu' }).click();
await shot('pause');
await page.getByRole('button', { name: 'Resume', exact: true }).click();
const saved = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
globalThis.localStorage = { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } };
const solution = (await import('../../src/ladder.js')).levelAt(1).solution;
console.log('solution', solution);
for (let pass = 0; pass < solution.length; pass++) {
  if (await page.getByRole('dialog', { name: 'Pond solved' }).count()) break;
  for (const [r, c] of solution) {
    const cell = page.getByRole('button', { name: new RegExp(`^row ${r + 1}, column ${c + 1},`) });
    if (await cell.count() && (await cell.getAttribute('aria-label')).includes('empty') && await cell.isEnabled()) {
      await cell.click();
      await page.waitForTimeout(450);
    }
  }
}
await page.getByRole('dialog', { name: 'Pond solved' }).waitFor({ timeout: 10000 });
await page.waitForTimeout(2500);
await shot('win');
for (const [width, height] of [[320, 568], [430, 932], [1280, 800]]) {
  await page.setViewportSize({ width, height });
  await shot(`win-${width}`);
  for (const button of await page.locator('.winover__actions .btn').all()) {
    const bounds = await button.boundingBox();
    if (!bounds || bounds.y + bounds.height > height || bounds.x < 0 || bounds.x + bounds.width > width) throw new Error(`Win action out of bounds at ${width}`);
  }
}
console.log('errors', errors);
await browser.close();
if (errors.length) process.exitCode = 1;
} finally { clearTimeout(watchdog); await browser.close(); }
