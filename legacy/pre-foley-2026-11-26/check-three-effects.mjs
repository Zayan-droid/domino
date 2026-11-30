import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const silent=['mark','paint','clearCell','regionComplete','connect','hop','splash','powerup','landing','starHit','wings','shield','life','fail','uiTap'];
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const p=await browser.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{window.buzzes=[];window.PondHaptics={vibrate:(ms,a)=>window.buzzes.push([ms,a]),totalRamMb:()=>3000,cancel:()=>{}}});
 await p.goto('http://localhost:5173/sound-studio.html');
 const result=await p.evaluate(async silent=>{
  const {default:fx}=await import('/src/feedback.js');
  fx.setSound(true);fx.setHaptics(true);
  const started=[];
  const bs=AudioBufferSourceNode.prototype.start,os=OscillatorNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...a){started.push({kind:'buffer',duration:this.buffer?.duration});return bs.apply(this,a)};
  OscillatorNode.prototype.start=function(...a){started.push({kind:'oscillator'});return os.apply(this,a)};
  for(const name of silent)fx[name]();
  const silentCold=started.length===0,hapticsRemain=window.buzzes.length>0;
  await new Promise(r=>setTimeout(r,600));
  fx.setHaptics(false);
  fx.placePad();fx.drumroll();
  const files=started.splice(0);
  fx.error();const wrongLive=started.length>0;
  await new Promise(r=>setTimeout(r,600));started.length=0;
  for(const name of silent)fx[name]();
  const silentWarm=started.length===0;
  fx.error();const wrongCached=started.some(s=>s.kind==='buffer');
  started.length=0;fx.win();const winAlias=started.length===1;
  fx.setSound(false);started.length=0;
  fx.placePad();fx.error();fx.drumroll();fx.win();for(const name of silent)fx[name]();
  const mute=started.length===0;
  AudioBufferSourceNode.prototype.start=bs;OscillatorNode.prototype.start=os;
  return {silentCold,silentWarm,hapticsRemain,files,wrongLive,wrongCached,winAlias,mute};
 },silent);
 for(const key of ['silentCold','silentWarm','hapticsRemain','wrongLive','wrongCached','winAlias','mute'])assert(result[key],key);
 assert.equal(result.files.length,2);assert(result.files.every(f=>f.kind==='buffer'));
 assert(Math.abs(result.files[1].duration-2.8)<.002);
 // Missing files must not resurrect old synth placement/drum fallbacks.
 const missing=await browser.newPage();
 await missing.route('**/sfx/**/*.mp3',r=>r.abort());
 await missing.goto('http://localhost:5173/sound-studio.html');
 const missingCount=await missing.evaluate(async()=>{
  const {default:fx}=await import('/src/feedback.js');fx.setHaptics(false);fx.setSound(true);
  let n=0;const a=OscillatorNode.prototype.start,b=AudioBufferSourceNode.prototype.start;
  OscillatorNode.prototype.start=function(...args){n++;return a.apply(this,args)};
  AudioBufferSourceNode.prototype.start=function(...args){n++;return b.apply(this,args)};
  fx.placePad();fx.drumroll();await new Promise(r=>setTimeout(r,200));fx.placePad();fx.win();return n;
 });
 assert.equal(missingCount,0);assert.deepEqual(errors,[]);
 const shipped=readdirSync('public/sfx',{recursive:true}).filter(x=>/\.(mp3|wav|ogg)$/.test(x)).map(x=>x.replaceAll('\\','/')).sort();
 assert.deepEqual(shipped,['approved/pad-placement-v3.mp3','royal/drum-led-fanfare-v1.mp3']);
 assert(!/fx\.win\(\);\s*fx\.drumroll\(\)/.test(readFileSync('src/LabGame.jsx','utf8')));
 console.log(JSON.stringify({result,missingCount,shipped,errors},null,2));
}finally{await browser.close()}
