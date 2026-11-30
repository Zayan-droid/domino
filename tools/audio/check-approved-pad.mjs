import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
assert.deepEqual(readFileSync('public/sfx/approved/pad-placement-v3.mp3'),readFileSync('tools/audio/reference-match-v3/pad-match.mp3'));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const p=await browser.newPage();const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost:5173/');
 const result=await p.evaluate(async()=>{
  localStorage.setItem('dominopath.sound-palette.v1',JSON.stringify({pad:'c',wrong:'b',win:'b'}));
  const {default:fx}=await import('/src/feedback.js');
  fx.setHaptics(false);fx.setSound(true);fx.unlock();
  await new Promise(r=>setTimeout(r,1200));
  const c=new AudioContext();
  const expected=await c.decodeAudioData(await (await fetch('/sfx/approved/pad-placement-v3.mp3')).arrayBuffer());
  const started=[];const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){started.push(this.buffer);return start.apply(this,args)};
  fx.placePad();fx.placePad(5);
  const matches=started.map(b=>{
   const x=b.getChannelData(0),y=expected.getChannelData(0);
   return x.length===y.length&&x.every((v,i)=>v===y[i]);
  });
  fx.setSound(false);fx.placePad();
  const muteWorks=started.length===2;
  AudioBufferSourceNode.prototype.start=start;
  await c.close();return {matches,muteWorks,duration:expected.duration};
 });
 assert.deepEqual(result.matches,[true,true]);assert(result.muteWorks);
 await p.goto('http://localhost:5173/sound-studio.html');
 assert.equal(await p.locator('audio').count(),4);
 const wrong=await p.locator('#wrong-tight-v4').evaluate(async a=>{
  const c=new AudioContext();const b=await c.decodeAudioData(await(await fetch(a.src)).arrayBuffer());
  await c.close();return b.duration;
 });
 assert(Math.abs(wrong-.24)<.002);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result,wrongPreviewDuration:wrong,errors},null,2));
}finally{await browser.close()}
