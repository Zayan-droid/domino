import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:5173/sound-studio.html');
  assert.equal(await page.locator('audio').count(),9);
  const decoded=await page.evaluate(async()=>{
    const context=new AudioContext();
    const results=[];
    for(const audio of document.querySelectorAll('audio')){
      const response=await fetch(audio.src);
      if(!response.ok) throw new Error(audio.src);
      const buffer=await context.decodeAudioData(await response.arrayBuffer());
      const data=buffer.getChannelData(0);
      let peak=0;for(const value of data)peak=Math.max(peak,Math.abs(value));
      results.push({file:audio.src.split('/').pop(),duration:buffer.duration,peak});
    }
    await context.close();return results;
  });
  assert(decoded.every(x=>x.peak>.2&&x.peak<1&&x.duration>.2));
  await page.locator('input[name=pad][value=b]').check();
  await page.locator('input[name=wrong][value=c]').check();
  await page.locator('input[name=win][value=b]').check();
  await page.locator('#save').click();
  await page.reload();
  assert(await page.locator('input[name=pad][value=b]').isChecked());
  assert(await page.locator('input[name=wrong][value=c]').isChecked());
  assert(await page.locator('input[name=win][value=b]').isChecked());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const audio=page.locator('audio').first();
  await audio.evaluate(el=>el.play());
  await page.locator('audio').nth(1).evaluate(el=>el.play());
  assert(await audio.evaluate(el=>el.paused));
  // Exercise all game cue entry points with real Web Audio, including selected
  // buffers, synthesized secondary cues, and mute. Intercept buffer starts to
  // verify the actual selected decoded audio reaches the output.
  await page.goto('http://localhost:5173/');
  const result=await page.evaluate(async()=>{
    const {default:fx}=await import('/src/feedback.js');
    fx.setHaptics(false);fx.setSound(true);fx.unlock();
    await new Promise(resolve=>setTimeout(resolve,1200));
    const played=[];const original=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){played.push(this.buffer?.duration);return original.apply(this,args)};
    fx.placePad();fx.error();fx.drumroll();
    const selected=played.slice();
    fx.setSound(false);fx.placePad();fx.error();fx.win();
    const muted=played.length===selected.length;
    fx.setSound(true);
    for(const method of ['mark','paint','clearCell','regionComplete','connect','hop','splash','powerup','landing','starHit','wings','shield','life','fail','uiTap'])fx[method]();
    AudioBufferSourceNode.prototype.start=original;
    return {selected,muted,hasAnimalCall:'ribbit' in fx};
  });
  assert.equal(result.selected.length,3);
  for(const [i,file] of ['pad-b.mp3','wrong-c.mp3','win-b.mp3'].entries())assert.equal(result.selected[i],decoded.find(x=>x.file===file).duration);
  assert(result.muted);assert(!result.hasAnimalCall);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({decoded,result,errors},null,2));
} finally {await browser.close()}
