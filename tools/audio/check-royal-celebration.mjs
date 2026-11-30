import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const p=await browser.newPage({viewport:{width:390,height:844}}),errors=[],requests=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(r.url().includes('/sfx/'))requests.push(r.url())});
 await p.goto('http://localhost:5173/sound-studio.html');
 const result=await p.evaluate(async()=>{
  localStorage.setItem('dominopath.sound-palette.v1',JSON.stringify({win:'c'}));
  const decoder=new AudioContext();
  const expected=await decoder.decodeAudioData(await(await fetch('/sfx/royal/drum-led-fanfare-v1.mp3')).arrayBuffer());
  let peak=0;for(let ch=0;ch<expected.numberOfChannels;ch++)for(const v of expected.getChannelData(ch))peak=Math.max(peak,Math.abs(v));
  const {default:fx}=await import('/src/feedback.js');
  fx.setHaptics(false);fx.setSound(true);fx.unlock();
  await new Promise(r=>setTimeout(r,1000));
  const start=AudioBufferSourceNode.prototype.start,played=[];
  AudioBufferSourceNode.prototype.start=function(...args){played.push(this.buffer);return start.apply(this,args)};
  fx.drumroll();fx.win();
  const match=played.map(b=>b.numberOfChannels===expected.numberOfChannels&&b.length===expected.length&&b.getChannelData(0).every((v,i)=>v===expected.getChannelData(0)[i]));
  fx.setSound(false);fx.drumroll();const mute=played.length===2;
  AudioBufferSourceNode.prototype.start=start;
  await decoder.close();
  const audio=document.querySelector('#royal-preview');await audio.play();audio.pause();
  return {match,mute,peak,duration:expected.duration,channels:expected.numberOfChannels,previewGain:audio.volume,overflow:document.documentElement.scrollWidth>innerWidth};
 });
 assert.deepEqual(result.match,[true,true]);assert(result.mute);
 assert.equal(result.channels,2);assert(Math.abs(result.duration-2.8)<.002);
 assert(result.peak<1&&result.peak>.5);assert.equal(result.previewGain,.82*.85);assert(!result.overflow);
 assert(!requests.some(url=>url.includes('/cartoon/')));assert.deepEqual(errors,[]);
 const mix=JSON.parse(readFileSync('tools/audio/previews/royal-mix-report.json','utf8'));
 assert(Math.abs(20*Math.log10(mix.drumRms/mix.backingRms)-8)<.01);
 console.log(JSON.stringify({result,backingBelowDrumsDb:8,errors},null,2));
}finally{await browser.close()}
