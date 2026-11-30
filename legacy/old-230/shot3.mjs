import { chromium } from 'playwright-core';
import LEVELS from './src/levels.js';

const URL = 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.argv[2];

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
const cell = (r, c) => page.locator(`button[aria-label^="row ${r + 1}, column ${c + 1},"]`);

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.setItem('dominopath.tutorialseen.v1', '1'));
await page.reload({ waitUntil: 'networkidle' });
await page.locator('.splash').click();
await page.waitForSelector('.map', { timeout: 6000 });
await page.locator('.node').nth(0).click();
await page.waitForSelector('.gamebar', { timeout: 6000 });
await page.waitForTimeout(400);

// play ponds 1-10 straight through with the Next pond button
for (let i = 0; i < 10; i++) {
  const title = await page.locator('.gamebar__pond').innerText();
  const sub = await page.locator('.gamebar__sub').innerText();
  let placed = 0;
  for (const [r, c] of LEVELS[i].solution) {
    const b = cell(r, c);
    if (!(await b.count()) || await b.isDisabled()) continue;
    await b.dblclick();
    placed++;
    await page.waitForTimeout(110);
  }
  let won = false;
  try { await page.waitForSelector('.winover', { timeout: 9000 }); won = true; } catch { /* noted below */ }
  const hearts = await page.locator('.heart:not(.heart--gone)').count();
  console.log(`${title.padEnd(9)} ${sub.padEnd(22)} placed ${placed}  won: ${won}  hearts ${hearts}`);
  if (!won) { await page.screenshot({ path: `${OUT}/T-fail-${i + 1}.png` }); break; }
  await page.waitForTimeout(2100);
  if (i === 0) await page.screenshot({ path: `${OUT}/T-pond1-win.png` });
  await page.locator('.winover__actions .btn--hero').click();
  await page.waitForTimeout(800);
}

console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
