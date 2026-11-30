import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const errors=[];
await fs.mkdir('tools/home-mosskip/screenshots',{recursive:true});
try {
 for(const [width,height] of [[390,844],[320,568],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   localStorage.setItem('dominopath.tutorialseen.v1','1');
   localStorage.setItem('dominopath.scene.v1','7');
   Math.random=()=>0;
  });
  await page.goto('http://127.0.0.1:5188/');
  await page.locator('.welcome__play').click();
  await page.locator('.home__painting').evaluate(img=>img.decode());
  assert.match(await page.locator('.home__painting').getAttribute('src'),/backdrops\/mosskip/);
  assert.equal(await page.locator('.home img').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0)),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const box=await page.locator('.home__playbtn').boundingBox();
  assert.ok(box.y>=0&&box.y+box.height<=height);
  await page.screenshot({path:`tools/home-mosskip/screenshots/home-${width}.png`});
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('dialog',{name:'Your little pond'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog',{name:'Your little pond'}).count(),0);
  await page.getByRole('button',{name:'Wardrobe',exact:true}).click();
  await page.locator('.app--customize').waitFor();
  await page.close();
  console.log(`PASS ${width}x${height}: home, assets, overflow, settings, wardrobe`);
 }
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('dominopath.tutorialseen.v1','1'));
 await page.goto('http://127.0.0.1:5188/');
 await page.locator('.welcome__play').click();
 await page.locator('.home__playbtn').click();
 await page.locator('.pond').waitFor();
 console.log('PASS play opens puzzle');
 assert.deepEqual(errors,[]);
} finally { await browser.close(); }
