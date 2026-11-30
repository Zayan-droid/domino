import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const errors=[];
try {
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem('dominopath.tutorialseen.v1','1');
  localStorage.setItem('dominopath.meta.v1',JSON.stringify({skin:'gold',owned:['classic','gold'],coins:123}));
 });
 await page.goto('http://127.0.0.1:5188/');
 await page.locator('.welcome__pals').evaluate(img=>img.decode());
 assert.match(await page.locator('.welcome__pals').getAttribute('src'),/mosskip/);
 await page.screenshot({path:'tools/home-mosskip/screenshots/welcome-mosskip.png'});
 await page.locator('.welcome__play').click();
 assert.match(await page.locator('.home__avatar img').getAttribute('src'),/mosskip/);
 assert.match(await page.locator('.home__avatar img').getAttribute('style'),/55deg/);
 await page.locator('.home__playbtn').click();
 await page.locator('.pond .frog--mosskip').waitFor();
 assert.match(await page.locator('.pond .frog-art').getAttribute('style'),/55deg/);
 await page.screenshot({path:'tools/home-mosskip/screenshots/game-mosskip.png'});
 const results=await page.evaluate(async()=>{
  const {default:React}=await import('/node_modules/.vite/deps/react.js');
  const {default:client}=await import('/node_modules/.vite/deps/react-dom_client.js');
  const {default:dom}=await import('/node_modules/.vite/deps/react-dom.js');
  const art=await import('/src/art.jsx');
  const {SPECIES}=await import('/src/species.js');
  const host=document.createElement('div');document.body.append(host);const root=client.createRoot(host);
  let count=0;
  for(const sp of SPECIES){
   for(const mood of ['idle','happy','worried','cheer','look']){
    dom.flushSync(()=>root.render(React.createElement(art.Frog,{species:sp.id,mood,pad:true,gaze:'ne',shielded:mood==='worried'})));
    if(!host.querySelector('.frog--mosskip')||[...host.querySelectorAll('img')].some(i=>!i.src.includes('/mosskip/')))throw Error(sp.id+' '+mood);
    count++;
   }
   for(const pose of ['leap','cheer']){
    dom.flushSync(()=>root.render(React.createElement(art.FrogHero,{species:sp.id,pose})));
    if(!host.querySelector('img').src.includes('mosskip-pose-'))throw Error('old win pose');
   }
   if(!art.heroArt(sp.id).includes('/mosskip/'))throw Error('old wardrobe');
  }
  dom.flushSync(()=>root.render(React.createElement(art.FrogDrummer)));
  if(!host.querySelector('.drummer--mosskip')||host.querySelectorAll('.drummer__beat').length!==2)throw Error('drummer');
  root.unmount();host.remove();
  const meta=JSON.parse(localStorage.getItem('dominopath.meta.v1'));
  return {count,skin:meta.skin,owned:meta.owned,coins:meta.coins};
 });
 assert.equal(results.count,35);assert.equal(results.skin,'gold');assert.deepEqual(results.owned,['classic','gold']);assert.equal(results.coins,123);
 assert.deepEqual(errors,[]);
 console.log('PASS welcome, home, saved skin on board, all 7 skins × 5 moods, shields, gaze, win poses, drummer, wardrobe sources, ownership and coins preserved');
} finally {await browser.close();}
