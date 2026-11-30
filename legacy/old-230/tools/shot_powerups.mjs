import { chromium } from 'playwright-core';

const URL = 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.env.TEMP + '/claude/D--Enabers-Domino/a61186d7-ff8a-4976-aa63-35d00da5644a/scratchpad';

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const cell = (r, c) => page.locator(`button[aria-label^="row ${r + 1}, column ${c + 1},"]`);

async function reachMap() {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.setItem('dominopath.tutorialseen.v1', '1');
    localStorage.removeItem('dominopath.poweruptut.reveal.v1');
    localStorage.removeItem('dominopath.poweruptut.shield.v1');
  });
  await page.reload({ waitUntil: 'networkidle' });
  const splash = page.locator('.splash');
  if (await splash.count()) { await splash.click().catch(() => {}); }
  await page.waitForSelector('.map', { timeout: 5000 });
  await page.waitForTimeout(250);
}

async function openPond(i) {
  await page.locator('.node').nth(i).click();
  await page.waitForSelector('.gamebar', { timeout: 5000 });
  await page.waitForTimeout(450);
}

const rejectsFor = (idx) => page.evaluate(async (i) => {
  const L = (await import('/src/levels.js')).default[i];
  const E = await import('/src/engine.js');
  const b = E.makeBoard(L);
  const out = [];
  for (let r = 0; r < L.n; r++) for (let c = 0; c < L.n; c++)
    if (b[r][c] === E.EMPTY && E.placementBreaksRule(L, b, r, c)) out.push([r, c]);
  return out;
}, idx);

const dtap = async (r, c) => { const b = cell(r, c); await b.click(); await page.waitForTimeout(30); await b.click(); await page.waitForTimeout(160); };

// 1) Pond 5 — Reveal a Hop tutorial
await reachMap();
await openPond(4);
await shot('01-pond5-reveal-tutorial');

// dismiss, then mid-play: lose a heart + reveal a hop
await page.locator('.putut .btn').filter({ hasText: 'Got it' }).click();
await page.waitForTimeout(200);
const rj5 = await rejectsFor(4);
await dtap(...rj5[0]);                 // lose a heart
await page.locator('.powerups .pu').nth(0).click(); // reveal
await page.waitForTimeout(400);
await shot('02-pond5-tray-hearts-midplay');

// 3) pause menu with hearts + stock
await page.locator('.gamebar__menu').click();
await page.waitForSelector('.sheet');
await page.waitForTimeout(250);
await shot('03-pause-hearts-stock');
await page.locator('.sheet__actions .btn').filter({ hasText: 'Reset' }).click();
await page.waitForTimeout(300);

// 4) fail card — burn all three hearts
const rj5b = await rejectsFor(4);
await dtap(...rj5b[0]); await dtap(...rj5b[1]); await dtap(...rj5b[2]);
await page.waitForTimeout(300);
await shot('04-fail-card');
await page.locator('.wincard--fail .btn').filter({ hasText: 'Try again' }).click();
await page.waitForTimeout(300);

// 5) Pond 7 — Second Chance armed
await page.locator('.gamebar__menu').click();
await page.waitForTimeout(200);
await page.locator('.sheet__actions .btn').filter({ hasText: 'Back to the map' }).click();
await page.waitForSelector('.map', { timeout: 5000 });
await page.waitForTimeout(200);
await openPond(6);
await shot('05-pond7-shield-tutorial');
await page.locator('.putut .btn').filter({ hasText: 'Got it' }).click();
await page.waitForTimeout(200);
await page.locator('.powerups .pu').nth(1).click(); // arm shield
await page.waitForTimeout(300);
await shot('06-pond7-shield-armed');

await browser.close();
console.log('done — shots written to', OUT);
