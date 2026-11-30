import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/sound-studio.html');
 assert.equal(await page.locator('audio').count(),6);
 const clips=await page.evaluate(async()=>{
  const c=new AudioContext();const result=[];
  for(const audio of document.querySelectorAll('audio')){
   const r=await fetch(audio.src);if(!r.ok)throw Error(audio.src);
   const b=await c.decodeAudioData(await r.arrayBuffer());
   const x=b.getChannelData(0);let peak=0,power=0;
   for(const v of x){peak=Math.max(peak,Math.abs(v));power+=v*v}
   result.push({file:audio.src.split('/').pop(),duration:b.duration,peak,rms:Math.sqrt(power/x.length)});
  }
  await c.close();return result;
 });
 assert(clips.every(c=>c.peak>.3&&c.peak<1&&c.rms>.02));
 await page.locator('input[name=pad][value=b]').check();
 await page.locator('input[name=wrong][value=a]').check();
 await page.locator('input[name=win][value=b]').check();
 await page.locator('#save').click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('dominopath.sound-palette.v1')),null);
 await page.reload();
 assert(await page.locator('input[name=pad][value=b]').isChecked());
 await page.locator('audio').first().evaluate(a=>a.play());
 await page.locator('audio').nth(1).evaluate(a=>a.play());
 assert(await page.locator('audio').first().evaluate(a=>a.paused));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({clips,draftOnly:true,errors},null,2));
}finally{await browser.close()}
