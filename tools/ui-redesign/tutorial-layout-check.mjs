import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{for(const [width,height] of [[320,568],[1440,900]]){const p=await b.newPage({viewport:{width,height},reducedMotion:'reduce'});await p.goto('http://127.0.0.1:5199/');await p.locator('.cbub__bubble').waitFor();await p.screenshot({path:`tools/ui-redesign/screenshots/tutorial-story/instructions-${width}.png`,fullPage:true});const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);if(overflow)throw Error('Horizontal overflow '+width);await p.getByRole('button',{name:'Skip the tutorial',exact:true}).click();await p.locator('.app--game').waitFor();await p.reload();await p.locator('.welcome__play').waitFor();console.log('PASS viewport, reduced motion, exit',width,height);await p.close();}}finally{await b.close();}

