import { chromium } from 'playwright-core';
const URL = 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.env.TEMP + '/claude/D--Enabers-Domino/a61186d7-ff8a-4976-aa63-35d00da5644a/scratchpad';
const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

const dateKeys = () => {
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  const k = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = k(new Date());
  const yd = new Date(); yd.setDate(yd.getDate() - 1);
  return { today, yesterday: k(yd) };
};

async function seed(daily) {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate((d) => {
    localStorage.setItem('dominopath.tutorialseen.v1', '1');
    localStorage.setItem('dominopath.meta.v1', JSON.stringify({ daily: d }));
  }, daily);
  await page.reload({ waitUntil: 'networkidle' });
  const splash = page.locator('.splash');
  if (await splash.count()) await splash.click().catch(() => {});
  await page.waitForSelector('.map', { timeout: 5000 });
  await page.waitForTimeout(300);
}

const { today, yesterday } = dateKeys();

// State A: 3-day streak, played yesterday (today claimable -> Day 4)
await seed({ last: yesterday, streak: 3, best: 5, count: 3 });
console.log('daily banner present (should be false):', await page.locator('.daily').count() > 0);
await page.locator('.streak-chip').click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/streak-open-day4.png` });

// State B: 5-day streak, played today (rewards 1-5 done, play disabled)
await seed({ last: today, streak: 5, best: 5, count: 5 });
await page.locator('.streak-chip').click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/streak-open-played.png` });

await browser.close();
console.log('done');
