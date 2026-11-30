import fs from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
const {source}=JSON.parse(await fs.readFile('tools/home-mosskip/welcome-provenance.json'));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
const page=await browser.newPage();
const webp=await page.evaluate(async data=>{const img=new Image();img.src=data;await img.decode();const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1024;canvas.getContext('2d').drawImage(img,0,0,1024,1024);return canvas.toDataURL('image/webp',.9).split(',')[1];},'data:image/png;base64,'+(await fs.readFile(source)).toString('base64'));
await fs.writeFile('src/assets/splash/mosskip-pals.webp',Buffer.from(webp,'base64'));
let s=await fs.readFile('src/Splash.jsx','utf8');s=s.replace('splash/pond-pals.webp','splash/mosskip-pals.webp').replace('Pip and his frog friends','Mosskip and friends').replace('fetchpriority','fetchPriority');await fs.writeFile('src/Splash.jsx',s);
}finally{await browser.close();}
