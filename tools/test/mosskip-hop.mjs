import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 600, height: 420 } });
const errors = [];
page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
const out = 'tools/ui-redesign/screenshots/mosskip-hop';
await mkdir(out, { recursive: true });
try {
  await page.route('**/__hop-check', route => route.fulfill({ contentType: 'text/html', body: `
    <html><body style="background:#b6dccc"><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
    window.__vite_plugin_react_preamble_installed__=true;
    </script><script type="module">
    import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    import {Walker} from '/src/RuleFx.jsx';
    import '/src/guide.css';
    const root=ReactDOM.createRoot(document.getElementById('root'));
    window.renderHop=(state='hop',step=1)=>root.render(React.createElement('div',
      {style:{position:'relative',width:360,height:360,margin:'20px auto'}},
      React.createElement(Walker,{n:3,walker:{at:[1,1],from:[1,0],duration:480,step,state}})));
    window.renderHop();
    </script></body></html>` }));
  await page.goto('http://127.0.0.1:5199/__hop-check');
  await page.locator('.rwalker__pose').first().waitFor({ state: 'attached' });
  await page.evaluate(async () => {
    await Promise.all([...document.images].map(img => img.decode()));
    document.getAnimations().forEach(a => a.pause());
  });
  const samples = [0, 50, 90, 135, 180, 240, 315, 395, 455, 480];
  const expected = [0, 1, 2, 3, 4, 5, 6, 7, 1, 0];
  for (let i = 0; i < samples.length; i++) {
    const visible = await page.evaluate(time => {
      document.getAnimations().forEach(a => { a.currentTime = time; });
      return [...document.querySelectorAll('.rwalker__pose')].flatMap((el, index) =>
        Number(getComputedStyle(el).opacity) > 0.5 ? [index] : []);
    }, samples[i]);
    assert.deepEqual(visible, [expected[i]], `one registered pose at ${samples[i]}ms`);
    await page.screenshot({ path: `${out}/frame-${i}.png` });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.locator('.rwalker__pose--0').evaluate(el => getComputedStyle(el).opacity), '1');
  assert.equal(await page.locator('.rwalker__travel').evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.goto('http://127.0.0.1:5199/');
  await page.locator('.cbub__frog').waitFor();
  await page.evaluate(async () => { const {setSkin} = await import('/src/meta.js'); setSkin('coral'); });
  await page.reload();
  await page.locator('.cbub__frog.frog--mosskip').waitFor();
  assert.equal(await page.locator('.tut-story .frog--coral').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: eight distinct poses, single visible frame, settle, reduced motion, and tutorial Mosskip override.');
} finally { await browser.close(); }
