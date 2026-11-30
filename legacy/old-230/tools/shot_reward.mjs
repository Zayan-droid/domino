import { chromium } from 'playwright-core';
const URL = 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.env.TEMP + '/claude/D--Enabers-Domino/a61186d7-ff8a-4976-aa63-35d00da5644a/scratchpad';
const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const cell = (r, c) => page.locator(`button[aria-label^="row ${r + 1}, column ${c + 1},"]`);
const dtap = async (r, c) => { const b = cell(r, c); await b.click(); await page.waitForTimeout(25); await b.click(); await page.waitForTimeout(120); };

const pad = (n) => (n < 10 ? '0' + n : '' + n);
const kd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const yd = new Date(); yd.setDate(yd.getDate() - 1);

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate((y) => {
  localStorage.setItem('dominopath.tutorialseen.v1', '1');
  // streak 2 played yesterday -> solving today = Day 3 (Extra Life); empty bank
  localStorage.setItem('dominopath.meta.v1', JSON.stringify({ daily: { last: y, streak: 2, best: 2, count: 2 }, bank: { reveal: 0, shield: 0, life: 0 } }));
}, kd(yd));
await page.reload({ waitUntil: 'networkidle' });
const splash = page.locator('.splash');
if (await splash.count()) await splash.click().catch(() => {});
await page.waitForSelector('.map', { timeout: 5000 });
await page.waitForTimeout(300);

// open the Daily Pond via the streak popover
await page.locator('.streak-chip').click();
await page.waitForTimeout(200);
await page.locator('.streakpop__play').click();
await page.waitForSelector('.gamebar', { timeout: 5000 });
await page.waitForTimeout(300);

// solve it: place every non-anchor solution cell
const plan = await page.evaluate(async () => {
  const meta = await import('/src/meta.js');
  const LEVELS = (await import('/src/levels.js')).default;
  const idx = meta.dailyIndex();
  const lv = LEVELS[idx];
  const anchors = new Set(lv.anchors.map(([r, c]) => r + ',' + c));
  return { idx, place: lv.solution.filter(([r, c]) => !anchors.has(r + ',' + c)) };
});
for (const [r, c] of plan.place) await dtap(r, c);

// let the victory hop play and the card rise
await page.waitForTimeout(6500);
await page.screenshot({ path: `${OUT}/reward-wincard.png` });
const info = await page.evaluate(() => ({
  reward: document.querySelector('.wincard__reward')?.textContent?.trim() || null,
  bank: JSON.parse(localStorage.getItem('dominopath.meta.v1')).bank,
}));
console.log('daily idx', plan.idx, 'reward line:', JSON.stringify(info.reward), 'bank:', JSON.stringify(info.bank));
await browser.close();
