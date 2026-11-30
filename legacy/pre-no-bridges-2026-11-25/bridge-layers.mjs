import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await b.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});await p.goto('http://localhost:5199');await p.locator('.tut2__pond').waitFor();
const check=()=>p.locator('.pond--mosskip').first().evaluate(pond=>{const cell=pond.querySelector('.cell'); const surface=cell.querySelector('.mosskip-cell-surface');const bridge=pond.querySelector('.mosskip-bridges');let c=getComputedStyle(cell);return {cell:c.zIndex,opacity:c.opacity,transform:c.transform,animation:c.animationName,surface:getComputedStyle(surface).zIndex,bridge:getComputedStyle(bridge).zIndex};});
for(const state of ['', 'cell--spot','cell--good','cell--bad','cell--press','cell--dim','cell--pop']){await p.locator('.pond--mosskip .cell').first().evaluate((e,state)=>{e.className='cell tint-2 '+state},state);const s=await check();assert.equal(s.cell,'auto',state);assert.equal(s.transform,'none',state);assert.equal(s.opacity,'1',state);assert.equal(s.animation,'none',state);assert(+s.bridge>+s.surface,state);}
await p.screenshot({path:'tools/ui-redesign/screenshots/tutorial-story/connections-fixed.png'});console.log('PASS: bridge above surfaces across normal, spotlight, praise, error, press, dim and celebration states.');
}finally{await b.close();}
