// Recorded orchestral celebration. Node + ffmpeg; no Python/runtime synthesis.
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const source=resolve(root,'tools/audio/vsco-source');
const out=resolve(root,'public/sfx/royal');
const preview=resolve(root,'tools/audio/previews');
for(const dir of [source,out,preview])mkdirSync(dir,{recursive:true});
const base='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/';
const files={
 trumpetC:'Brass/Trumpet/stac/Sum_SHTrumpet_stac_C3_v2_rr1.wav',
 trumpetG:'Brass/Trumpet/stac/Sum_SHTrumpet_stac_G3_v2_rr1.wav',
 trumpetLong:'Brass/Trumpet/sus/Sum_SHTrumpet_sus_C3_v1_rr1.wav',
 horn:'Brass/F Horn/sus/MOHorn_sus_C3_v2_1.wav',
 harpC:'Strings/Harp/KSHarp_C5_mf.wav',
 harpE:'Strings/Harp/KSHarp_E5_mf.wav',
 harpG:'Strings/Harp/KSHarp_G5_mf.wav',
};
await Promise.all(Object.entries(files).map(async([key,path])=>{
 const dest=resolve(source,key+'.wav');if(existsSync(dest))return;
 const response=await fetch(base+path.split('/').map(encodeURIComponent).join('/'));
 if(!response.ok)throw Error(`${response.status}: ${path}`);
 writeFileSync(dest,Buffer.from(await response.arrayBuffer()));
}));
const manifest=JSON.parse(readFileSync(resolve(source,'sources.json'),'utf8'));
for(const [key,path]of Object.entries(files))manifest[key]=base+path.split('/').map(encodeURIComponent).join('/');
writeFileSync(resolve(source,'sources.json'),JSON.stringify(manifest,null,2));
const SR=44100,seconds=2.8,length=Math.ceil(SR*seconds);
function read(key){
 const data=execFileSync('ffmpeg',['-v','error','-i',resolve(source,key+'.wav'),'-f','f32le','-ac','1','-ar',String(SR),'pipe:1'],{maxBuffer:32*1024*1024});
 const x=Float32Array.from({length:data.length/4},(_,i)=>data.readFloatLE(i*4));
 let peak=0;for(const v of x)peak=Math.max(peak,Math.abs(v));
 let start=0;while(start<x.length&&Math.abs(x[start])<peak*.012)start++;
 return x.slice(Math.max(0,start-88)).map(v=>v/peak);
}
const sounds=Object.fromEntries([...Object.keys(files),'bass','snare','snare2','timp','timp2','crash'].map(k=>[k,read(k)]));
const drums=new Float32Array(length*2),backing=new Float32Array(length*2);
function add(bus,key,at,duration,gain,pan=0,semitones=0,attack=.001,release=.06){
 const src=sounds[key],rate=2**(semitones/12),start=Math.round(at*SR);
 const n=Math.min(Math.round(duration*SR),Math.floor((src.length-1)/rate),length-start);
 const left=Math.cos((pan+1)*Math.PI/4),right=Math.sin((pan+1)*Math.PI/4);
 for(let i=0;i<n;i++){
  const pos=i*rate,k=Math.floor(pos),v=src[k]+(src[k+1]-src[k])*(pos-k);
  const env=Math.min(1,i/(attack*SR), (n-1-i)/(release*SR));
  const value=v*gain*Math.max(0,env);
  bus[(start+i)*2]+=value*left;bus[(start+i)*2+1]+=value*right;
 }
}
// Five animation-aligned drum strokes; bass stays central, snares add presence
// for phone speakers, and the timpani carries the ceremonial weight.
for(let i=0;i<5;i++){
 const at=i*.3,last=i===4;
 add(drums,'bass',at,last?1.45:.65,last?.95:.72,0);
 // Tune the membrane resonances to C/G beneath the C-major brass.
 const timpShift=12*Math.log2(i%2?196/169:130.813/122);
 add(drums,i%2?'timp2':'timp',at,last?1.5:.65,last?.64:.45,i%2?.12:-.12,timpShift);
 add(drums,i%2?'snare2':'snare',at,.27,last?.60:.44,0);
}
for(let i=0;i<9;i++)add(drums,i%2?'snare':'snare2',.66+i*.06,.18,.13+i*.028,(i%2?1:-1)*.12);
add(drums,'crash',1.2,1.6,.27,.08,.0,.002,.30);
// A rising trumpet announcement sits just behind each drum attack.
add(backing,'trumpetC',.035,.22,.30,-.20);
add(backing,'trumpetC',.335,.22,.28,-.20);
add(backing,'trumpetG',.635,.23,.34,-.15);
add(backing,'trumpetG',.935,.22,.30,-.15);
add(backing,'trumpetLong',1.235,.85,.32,-.12,12,.012,.20);
// Warm C-major horn support (C/E/G), resolving under the final drum stroke.
for(const [shift,pan] of [[0,.30],[4,.12],[7,.42]]){
 add(backing,'horn',.075,.96,.14,pan,shift,.045,.13);
 add(backing,'horn',1.235,1.05,.18,pan,shift,.035,.24);
}
for(const [key,at,pan]of [['harpC',1.23,-.45],['harpE',1.29,0],['harpG',1.35,.45]])add(backing,key,at,.95,.12,pan,0,.002,.18);
// Briefly lower accompaniment under every drum transient. Never duck drums.
for(let i=0;i<length;i++){
 const t=i/SR;let duck=1;
 for(const beat of [0,.3,.6,.9,1.2])if(t>=beat&&t<beat+.10)duck=Math.min(duck,.56+.44*(t-beat)/.10);
 backing[2*i]*=duck;backing[2*i+1]*=duck;
}
const rms=(x,n=x.length)=>Math.sqrt(x.slice(0,n).reduce((s,v)=>s+v*v,0)/n);
// Accompaniment is 8 dB below the drum stem during the played phrase.
const active=Math.round(1.5*SR)*2;
const backingScale=rms(drums,active)/rms(backing,active)*10**(-8/20);
for(let i=0;i<backing.length;i++)backing[i]*=backingScale;
let peak=0;const mix=drums.map((v,i)=>v+backing[i]);
for(const v of mix)peak=Math.max(peak,Math.abs(v));
const scale=.82/peak;
for(const array of [drums,backing,mix])for(let i=0;i<array.length;i++)array[i]*=scale;
function save(path,x){
 const pcm=Buffer.alloc(x.length*4);x.forEach((v,i)=>pcm.writeFloatLE(v,i*4));
 execFileSync('ffmpeg',['-y','-v','error','-f','f32le','-ac','2','-ar',String(SR),'-i','pipe:0','-codec:a','libmp3lame','-b:a','192k',path],{input:pcm});
}
save(resolve(out,'drum-led-fanfare-v1.mp3'),mix);
// Preview the exact game gain, not an independently normalized demo.
save(resolve(preview,'royal-drum-led-fanfare.mp3'),mix.map(v=>v*.82*.85));
save(resolve(preview,'royal-drum-stem.mp3'),drums.map(v=>v*.82*.85));
save(resolve(preview,'royal-accompaniment-stem.mp3'),backing.map(v=>v*.82*.85));
const report={duration:seconds,downbeats:[0,.3,.6,.9,1.2],drumRms:rms(drums,active),backingRms:rms(backing,active),backingBelowDrumsDb:8,peak:.82,instruments:['bass drum','marching snare','timpani','cymbal','trumpet','French horn','harp']};
writeFileSync(resolve(preview,'royal-mix-report.json'),JSON.stringify(report,null,2));
writeFileSync(resolve(out,'CREDITS.txt'),'Recorded instruments: VSCO 2 Community Edition, Versilian Studios / Sam Gossner and Ivy Audio / Simon Dalzell. CC0 1.0.\nhttps://github.com/sgossner/VSCO-2-CE\nMosskip arrangement: five drum downbeats, snare crescendo, trumpet fanfare, C-major French horns, harp finish; trimmed, transposed and mixed. Sources retained in tools/audio/vsco-source/sources.json.\n');
console.log(JSON.stringify(report,null,2));
