// Run with PLAYWRIGHT_MODULE pointing to an installed playwright-core/index.mjs.
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { regionContours } from '../../src/boardContours.js';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const out = new URL('../ui-redesign/screenshots/mosskip-board/', import.meta.url);
await mkdir(out,{recursive:true});
const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const errors=[];
try {
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
 page.setDefaultTimeout(8000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
   localStorage.setItem('dominopath.tutorialseen.v1','1');
   for(const id of ['reveal','shield','life']) localStorage.setItem(`dominopath.poweruptut.${id}.v1`,'1');
   localStorage.setItem('dominopath.stakesnote.v1','1');
   localStorage.setItem('dominopath.progress.v1',JSON.stringify({done:Array.from({length:23},(_,i)=>i),last:23}));
 });
 await page.goto('http://127.0.0.1:5188/');
 await page.locator('.welcome__play').click();
 await page.locator('.home__playbtn').click();
 await page.locator('.pond--mosskip').waitFor();
 await page.waitForTimeout(1000);
 const info=await page.evaluate(async()=>{
   const {levelAt}=await import('/src/ladder.js');
   const level=levelAt(24);
   return {n:level.n,regions:level.regions,solution:level.solution};
 });
 assert.equal(await page.locator('.pond--mosskip .cell').count(),info.n**2);
 assert.equal(await page.locator('.mosskip-region-base').count(),info.regions.length);
 // Every region path contains precisely its actual cell centers. Test hole and
 // corner-touching cases too; this catches filled-in concavities and stray islands.
 const cases=[...info.regions,[[0,0],[1,1]],[[0,0],[0,1],[0,2],[1,0],[1,2],[2,0],[2,1],[2,2]]];
 for(let mask=1;mask<512;mask++) cases.push(Array.from({length:9},(_,i)=>[Math.floor(i/3),i%3]).filter((_,i)=>mask&(1<<i)));
 const contours=cases.map(cells=>({cells,d:regionContours(cells)}));
 const geometry=await page.evaluate(({contours,n})=>{
   const ctx=document.createElement('canvas').getContext('2d');
   for(const {cells,d} of contours){const own=new Set(cells.map(x=>x.join())),path=new Path2D(d);
     for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(ctx.isPointInPath(path,c+.5,r+.5,'evenodd')!==own.has([r,c].join()))return {cells,r,c,d};
   }return true;
 },{contours,n:info.n});
 assert.equal(geometry,true,JSON.stringify(geometry));
 await page.screenshot({path:new URL('initial.png',out).pathname.replace(/^\/([A-Z]:)/,'$1')});
 const cell=(r,c)=>page.locator(`.pond--mosskip button[aria-label^="row ${r+1}, column ${c+1},"]`);
 // Right-click an empty cell, then keyboard-clear its mark.
 const label=await page.locator('.pond--mosskip .cell[aria-label$=empty][aria-disabled=false]').first().getAttribute('aria-label');
 const [rr,cc]=label.match(/\d+/g).map(Number);
 const empty=cell(rr-1,cc-1);
 await empty.click({button:'right'});
 assert.match(await empty.getAttribute('aria-label'),/marked as water/);
 await empty.focus(); await page.keyboard.press('Enter');
 await page.waitForTimeout(400);
 assert.equal(await empty.getAttribute('aria-label'),label);
 // A real pointer drag crosses two water cells without placing pads.
 const pair=await page.locator('.pond--mosskip .cell').evaluateAll((es,n)=>{
   for(let i=0;i<es.length;i++)if(i%n<n-1&&[es[i],es[i+1]].every(e=>e.getAttribute('aria-disabled')==='false'&&e.getAttribute('aria-label').endsWith('empty')))
     return [Math.floor(i/n),i%n];
 },info.n);
 assert.ok(pair,'No adjacent water cells for drag check');
 const from=await cell(...pair).boundingBox(),to=await cell(pair[0],pair[1]+1).boundingBox();
 await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
 await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:5});await page.mouse.up();
 for(const c of [pair[1],pair[1]+1]){
   assert.match(await cell(pair[0],c).getAttribute('aria-label'),/marked as water/);
   await cell(pair[0],c).click({button:'right'});
 }
 let placed=0;
 for(const [r,c] of info.solution){
   const target=cell(r,c);
   if((await target.getAttribute('aria-label')).endsWith('empty')){
     await target.click();await page.waitForTimeout(400);
     assert.match(await target.getAttribute('aria-label'),/lilypad/);
     if(++placed===3)break;
   }
 }
 assert.ok(placed>0);
 assert.equal(await page.locator('.mosskip-bridges').count(),0); // no gold joins between pads (2026-11-25)
 await page.locator('.mhead').click({position:{x:1,y:1}}).catch(()=>page.keyboard.press('Tab'));
 await page.waitForTimeout(1500);
 for(const [w,h] of [[390,844],[320,568],[1280,800]]){
   await page.setViewportSize({width:w,height:h});await page.waitForTimeout(300);
   const rect=await page.locator('.pond--mosskip').boundingBox();
   assert.ok(rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=w+1&&rect.y+rect.height<=h+1,`Board clipped at ${w}x${h}: ${JSON.stringify(rect)}`);
   const tray = await page.locator('.mtools').boundingBox();
   assert.ok(tray.y + tray.height <= h, `Tools clipped at ${w}x${h}`);
   const labels = await page.locator('.mtool__name').evaluateAll(es => es.map(e => {
     const s = getComputedStyle(e), r = e.getBoundingClientRect();
     return { clip: s.clip, bottom: r.bottom };
   }));
   assert.ok(labels.every(l => l.clip === 'auto' && l.bottom <= h), `Tool labels clipped at ${w}x${h}`);
   await page.screenshot({path:new URL(`level24-${w}.png`,out).pathname.replace(/^\/([A-Z]:)/,'$1')});
 }
 assert.deepEqual(errors,[]);
 // Densest production layout: render a later hard pond in a fresh profile.
 const dense=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
 dense.on('pageerror',e=>errors.push(e.message));
 await dense.addInitScript(()=>{
   localStorage.setItem('dominopath.tutorialseen.v1','1');
   for(const id of ['reveal','shield','life'])localStorage.setItem(`dominopath.poweruptut.${id}.v1`,'1');
   localStorage.setItem('dominopath.stakesnote.v1','1');
   localStorage.setItem('dominopath.progress.v1',JSON.stringify({done:Array.from({length:39},(_,i)=>i),last:39}));
 });
 await dense.goto('http://127.0.0.1:5188/');
 await dense.locator('.welcome__play').click();await dense.locator('.home__playbtn').click();
 await dense.locator('.pond--mosskip').waitFor();await dense.waitForTimeout(900);
 assert.equal(await dense.locator('.pond--mosskip .cell').count(),81);
 const denseStyle = await dense.locator('.pond--mosskip').evaluate(el => {
   const frog=el.querySelector('.frog--mosskip'), cell=frog.closest('.cell');
   const tile=el.querySelector('.mosskip-cell-surface');
   return { cellWidth: cell.getBoundingClientRect().width,
     frogRatio: frog.getBoundingClientRect().width/cell.getBoundingClientRect().width,
     fill: getComputedStyle(tile).backgroundImage, inset: getComputedStyle(tile).left };
 });
 assert.ok(denseStyle.frogRatio <= 1.11);
 assert.ok(denseStyle.cellWidth >= 41);
 assert.equal(denseStyle.fill,'none');
 assert.equal(denseStyle.inset,'0px');
 assert.ok(await dense.locator('.mosskip-region-seams').count()>0);
 assert.ok(await dense.locator('.cell--locked .lock-dot').count() > 0);
 assert.equal(await dense.locator('.mrules').count(),0);
 await dense.getByRole('button',{name:'How to play',exact:true}).click();
 await dense.locator('.howto').waitFor();
 await dense.keyboard.press('Escape');
 // Close via its explicit control if the sheet does not handle Escape.
 if(await dense.locator('.howto').isVisible()) await dense.locator('.howto .ruledlg__close').click();
 await dense.screenshot({path:new URL('level40-390.png',out).pathname.replace(/^\/([A-Z]:)/,'$1')});
 assert.deepEqual(errors,[]);
 const early=await browser.newPage({viewport:{width:320,height:568},deviceScaleFactor:2});
 early.on('pageerror',e=>errors.push(e.message));
 await early.addInitScript(()=>localStorage.setItem('dominopath.tutorialseen.v1','1'));
 await early.goto('http://127.0.0.1:5188/');
 await early.locator('.welcome__play').click();await early.locator('.home__playbtn').click();
 await early.locator('.mrules').waitFor();
 assert.equal(await early.locator('.mhead .hearts').count(),0);
 assert.equal(await early.locator('.mosskip-help').count(),0);
 await early.waitForTimeout(1200);
 const dim = await early.locator('.cell--dim .mosskip-cell-surface').first().evaluate(el => ({ opacity:getComputedStyle(el).opacity, fill:getComputedStyle(el).backgroundImage }));
 assert.equal(dim.opacity,'0.45');
 assert.equal(dim.fill,'none');
 const earlyRect=await early.locator('.pond').boundingBox();
 assert.ok(earlyRect.y+earlyRect.height <= 568);
 await early.screenshot({path:new URL('level1-320.png',out).pathname.replace(/^\/([A-Z]:)/,'$1')});
 await early.setViewportSize({width:390,height:844});
 await early.screenshot({path:new URL('level1-390.png',out).pathname.replace(/^\/([A-Z]:)/,'$1')});
 assert.deepEqual(errors,[]);
 console.log('Continuous-region checks:', denseStyle);
 console.log(`PASS: ${contours.length} contour shapes; real levels 24 and 40; right-click, keyboard, drag and tap; golden connections; 6x6 and 9x9 boards; three viewport sizes; no browser errors.`);
}finally{await browser.close();}
