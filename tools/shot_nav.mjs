import { chromium } from 'playwright-core';

const URL = 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.env.TEMP + '/claude/D--Enabers-Domino/a61186d7-ff8a-4976-aa63-35d00da5644a/scratchpad';

const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.setItem('dominopath.tutorialseen.v1', '1'));
await page.reload({ waitUntil: 'networkidle' });
const splash = page.locator('.splash');
if (await splash.count()) await splash.click().catch(() => {});
await page.waitForSelector('.map', { timeout: 5000 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/11-map-nav-bottom.png` });

// open the settings menu
await page.locator('.map__settings .hubbtn').click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/12-settings-menu.png` });

await browser.close();
console.log('done');
