import { chromium } from 'playwright-core';

const URL = 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.env.TEMP + '/claude/D--Enabers-Domino/a61186d7-ff8a-4976-aa63-35d00da5644a/scratchpad';

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const cell = (r, c) => page.locator(`button[aria-label^="row ${r + 1}, column ${c + 1},"]`);
const dtap = async (r, c) => { const b = cell(r, c); await b.click(); await page.waitForTimeout(30); await b.click(); await page.waitForTimeout(160); };

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.setItem('dominopath.tutorialseen.v1', '1');
  localStorage.setItem('dominopath.poweruptut.reveal.v1', '1');
  localStorage.setItem('dominopath.poweruptut.shield.v1', '1');
});
await page.reload({ waitUntil: 'networkidle' });
const splash = page.locator('.splash');
if (await splash.count()) await splash.click().catch(() => {});
await page.waitForSelector('.map', { timeout: 5000 });
await page.locator('.node').nth(4).click();
await page.waitForSelector('.gamebar', { timeout: 5000 });
await page.waitForTimeout(400);

const rj = await page.evaluate(async () => {
  const L = (await import('/src/levels.js')).default[4];
  const E = await import('/src/engine.js');
  const b = E.makeBoard(L); const out = [];
  for (let r = 0; r < L.n; r++) for (let c = 0; c < L.n; c++)
    if (b[r][c] === E.EMPTY && E.placementBreaksRule(L, b, r, c)) out.push([r, c]);
  return out;
});

// fail #1
await dtap(...rj[0]); await dtap(...rj[1]); await dtap(...rj[2]);
await page.waitForTimeout(250);
// revive via ad
await page.locator('.reward-btn').click();
await page.waitForTimeout(5400);
await page.locator('.admodal .btn').click(); // claim
await page.waitForTimeout(300);
// fail #2 (same attempt) -> capped card
const stillEmpty = await page.evaluate((cells) => cells.filter(([r, c]) => {
  const b = document.querySelector(`button[aria-label^="row ${r + 1}, column ${c + 1},"]`);
  return b && !/marked as water/.test(b.getAttribute('aria-label') || '');
}), rj);
await dtap(...stillEmpty[0]);
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/10-fail-capped-no-ad.png` });

await browser.close();
console.log('done');
