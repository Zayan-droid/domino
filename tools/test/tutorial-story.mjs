import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
import { STEPS } from '../../src/tutorialLessons.js';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const out='tools/ui-redesign/screenshots/tutorial-story'; await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const page=await browser.newPage({viewport:{width:390,height:844}}); const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto('http://127.0.0.1:5199/');
 await page.locator('.tut2__pond .cell[aria-disabled=false]').first().waitFor();
 assert.equal(await page.locator('.splash, .tut-story__welcome').count(),0);
 await page.screenshot({path:`${out}/direct-start.png`});
 for(let i=1;i<STEPS.length;i++){
 const s=STEPS[i]; console.log(i,s.kind);
 if(s.kind==='card') {await page.locator('.tut2card__title').filter({hasText:s.title}).waitFor();if(i===0)await page.screenshot({path:`${out}/lesson.png`});await page.locator('.tut2card .tut2__btn').click();}
 else if(s.kind==='tap'){
 const cell=page.locator(`.tut2__pond button[aria-label^="row ${s.want.r+1}, column ${s.want.c+1},"]`);
 await cell.waitFor();if(s.want.to==='mark')await cell.dblclick();else await cell.click();
 await page.waitForTimeout(s.show?.length ? 1900 : s.praise ? 1500 : 650);
 }else if(s.kind==='oops') {await page.getByRole('button',{name:'Show me what happens'}).click();await page.getByRole('button',{name:'Got it',exact:true}).click();}
 else if(s.kind==='review') {assert.equal(await page.locator('.rwalker').count(),0);if(s.explain)await page.getByRole('button',{name:'Got it',exact:true}).click();else await page.waitForTimeout(1900);}
 else if(s.kind==='free') {
 await page.screenshot({path:`${out}/practice.png`});
 for(const [r,c] of s.board.solution){if(s.board.anchors.some(([a,b])=>a===r&&b===c))continue;await page.locator(`.tut2__pond button[aria-label^="row ${r+1}, column ${c+1},"]`).click();await page.waitForTimeout(250);}
 }
 }
 await page.getByText('Snack time!',{exact:true}).waitFor({timeout:15000});await page.screenshot({path:`${out}/complete.png`});
 await page.getByRole('button',{name:'Play Pond 1'}).click(); await page.locator('.app--game').waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: all tutorial chapters, guided taps, demonstrations, double-tap mark, free solve, completion and Pond 1 handoff; no runtime errors.');
}catch(error){await page.screenshot({path:`${out}/failure.png`});console.log(await page.locator(".tut-story").innerText());throw error;}finally{await browser.close();}



