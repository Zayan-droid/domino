import { chromium } from 'playwright-core';
const URL='http://localhost:5173/';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const b=await chromium.launch({executablePath:CHROME});
const ctx=await b.newContext({viewport:{width:430,height:900},deviceScaleFactor:2});
const p=await ctx.newPage();
await p.goto(URL,{waitUntil:'networkidle'});
await p.evaluate(()=>localStorage.setItem('dominopath.tutorialseen.v1','1'));
await p.reload({waitUntil:'networkidle'});
const s=p.locator('.splash'); if(await s.count()) await s.click().catch(()=>{});
await p.waitForSelector('.map',{timeout:5000}); await p.waitForTimeout(300);

// settings toggle via a REAL click (would fail if scrim intercepts)
await p.locator('.map__settings .hubbtn').click();
await p.waitForTimeout(200);
const before = await p.locator('.settingsmenu .toggle').first().getAttribute('class');
await p.locator('.settingsmenu .toggle').first().click({timeout:4000});
await p.waitForTimeout(150);
const after = await p.locator('.settingsmenu .toggle').first().getAttribute('class');
console.log('settings toggle clickable:', before!==after, '| menu still open:', await p.locator('.settingsmenu').count()>0);
// close, then streak popover day cell hit-test already covered by play button in reward test
await b.close();
