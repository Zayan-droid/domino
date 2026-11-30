// Format/size conversion only; character edits were made with built-in imagegen.
import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
const assets=JSON.parse(await fs.readFile(new URL('./art-provenance.json',import.meta.url)));
await fs.mkdir('src/assets/backdrops/mosskip',{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 const page=await browser.newPage();
 for(const {name,source} of assets){
  const data=await fs.readFile(source);
  const webp=await page.evaluate(async src=>{
   const img=new Image();img.src=src;await img.decode();
   const canvas=document.createElement('canvas');canvas.width=886;canvas.height=1773;
   canvas.getContext('2d').drawImage(img,0,0,886,1773);
   return canvas.toDataURL('image/webp',.88).split(',')[1];
  },'data:image/png;base64,'+data.toString('base64'));
  await fs.writeFile(`src/assets/backdrops/mosskip/${name}.webp`,Buffer.from(webp,'base64'));
  console.log(name,Math.round(Buffer.from(webp,'base64').length/1024)+' KB');
 }
} finally { await browser.close(); }
