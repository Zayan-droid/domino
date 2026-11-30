// Every fx hook plays its approved file (or the wrong-pad voice), at its offset;
// a fast drag is throttled and rotates takes; mute silences all; a file that
// fails to load stays silent (no synth substitute). Needs `npm run dev` on 5173
// and playwright-core (PLAYWRIGHT_MODULE to point at one installed elsewhere).
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const EXPECT={
 mark:'foley/mark.mp3',clearCell:'foley/clear.mp3','regionComplete(0,1)':'foley/region-1.mp3 +0.04','regionComplete(3,4)':'foley/region-4.mp3 +0.04',
 'regionComplete(9,12)':'foley/region-7.mp3 +0.04',connect:'foley/connect.mp3 +0.04',uiTap:'foley/tap.mp3',enter:'foley/enter.mp3',
 hop:'foley/hop.mp3',splash:'foley/splash.mp3',powerup:'foley/powerup.mp3',streakDay:'foley/powerup.mp3','wings(1020)':'foley/wings.mp3',
 'shield()':'foley/shield-arm.mp3','shield(absorb)':'foley/shield-absorb.mp3',life:'foley/life.mp3',fail:'foley/fail.mp3 +0.2',
 landing:'foley/landing.mp3','starHit 0..2':'foley/star-1.mp3, foley/star-2.mp3, foley/star-3.mp3',
 'paint x3 fast':'foley/paint-1.mp3',placePad:'approved/pad-placement-v3.mp3',win:'royal/drum-led-fanfare-v1.mp3',
};
async function run(page){
 return page.evaluate(async()=>{
  const tagOf=new WeakMap(),realFetch=window.fetch;
  window.fetch=async(url,...rest)=>{
   const r=await realFetch(url,...rest);
   if(!String(url).includes('/sfx/')||!r.ok)return r;
   const ab=await r.arrayBuffer();tagOf.set(ab,String(url).split('/sfx/')[1]);
   return {ok:true,status:r.status,arrayBuffer:async()=>ab};
  };
  const dec=BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData=function(data,ok,bad){const tag=tagOf.get(data);return dec.call(this,data,b=>{if(tag)tagOf.set(b,tag);ok&&ok(b)},bad)};
  const {default:fx}=await import('/src/feedback.js?check='+Date.now());
  fx.setSound(true);fx.setHaptics(false);fx.unlock();
  await new Promise(r=>setTimeout(r,2500));
  const started=[],bs=AudioBufferSourceNode.prototype.start,os=OscillatorNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(when=0){const d=when?+(when-this.context.currentTime).toFixed(2):0;started.push((tagOf.get(this.buffer)||'(cue)')+(d?' +'+d:''));return bs.apply(this,arguments)};
  OscillatorNode.prototype.start=function(){started.push('(oscillator)');return os.apply(this,arguments)};
  const calls={
   mark:()=>fx.mark(),'paint x3 fast':()=>{fx.paint();fx.paint();fx.paint()},clearCell:()=>fx.clearCell(),
   'regionComplete(0,1)':()=>fx.regionComplete(0,1),'regionComplete(3,4)':()=>fx.regionComplete(3,4),'regionComplete(9,12)':()=>fx.regionComplete(9,12),
   connect:()=>fx.connect(),uiTap:()=>fx.uiTap(),enter:()=>fx.enter(),hop:()=>fx.hop(),splash:()=>fx.splash(),powerup:()=>fx.powerup(),streakDay:()=>fx.streakDay(),
   'wings(1020)':()=>fx.wings(1020),'shield()':()=>fx.shield(),'shield(absorb)':()=>fx.shield('absorb'),life:()=>fx.life(),fail:()=>fx.fail(),
   landing:()=>fx.landing(),'starHit 0..2':()=>{fx.starHit(0);fx.starHit(1);fx.starHit(2)},placePad:()=>fx.placePad(),error:()=>fx.error(),win:()=>fx.win(),
  };
  const out={};
  for(const [name,call] of Object.entries(calls)){started.length=0;call();out[name]=started.join(', ')||'SILENT';await new Promise(r=>setTimeout(r,60))}
  started.length=0;fx.paint();const paintNext=started.join();
  started.length=0;fx.setSound(false);for(const call of Object.values(calls))call();const muted=started.length;fx.setSound(true);
  AudioBufferSourceNode.prototype.start=bs;OscillatorNode.prototype.start=os;BaseAudioContext.prototype.decodeAudioData=dec;window.fetch=realFetch;
  return {out,paintNext,muted};
 });
}
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const p=await browser.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost:5173/sound-studio.html');
 const {out,paintNext,muted}=await run(p);
 for(const [name,file] of Object.entries(EXPECT))assert.equal(out[name],file,name);
 assert(out.error!=='SILENT'&&!/\.mp3/.test(out.error),'wrong pad is the JavaScript voice, live or pre-rendered');
 assert.equal(paintNext,'foley/paint-2.mp3','the next drag tick takes the next take');
 assert.equal(muted,0,'mute');
 // Files that fail to load stay silent: no synth substitute.
 const missing=await browser.newPage();
 await missing.route('**/sfx/**/*.mp3',r=>r.abort());
 await missing.goto('http://localhost:5173/sound-studio.html');
 const gone=(await run(missing)).out;
 for(const [name,file] of Object.entries(gone))if(name!=='error')assert.equal(file,'SILENT',`${name} with its file missing`);
 assert.deepEqual(errors,[]);
 const shipped=readdirSync('public/sfx',{recursive:true}).filter(x=>/\.(mp3|wav|ogg)$/.test(x)).map(x=>x.replaceAll('\\','/'));
 assert.equal(shipped.length,29,'pad, fanfare and 27 foley files');
 console.log(JSON.stringify({out,paintNext,muted,shipped:shipped.length},null,2));
}finally{await browser.close()}
