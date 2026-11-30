const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('dominopath.tutorialseen.v1', '1'));
  await page.goto('http://127.0.0.1:5173/');
  await page.locator('.welcome__play').click();
  await page.locator('.home__playbtn').click();
  await page.locator('.cell .frog--mosskip').waitFor();
  await page.locator('.cell .frog--mosskip img').first().evaluate(img => img.decode());
  mkdirSync('analysis/mosskip', { recursive: true });
  await page.screenshot({ path: 'analysis/mosskip/mobile-board.png' });
  const layout = await page.locator('.cell .frog--mosskip').evaluate(el => {
    const sprite = el.getBoundingClientRect(), tile = el.closest('.cell').getBoundingClientRect();
    return { ratio: sprite.width / tile.width, overhang: sprite.top < tile.top, animation: getComputedStyle(el).animationName,
      pad: el.querySelector('.mosskip__pad')?.src, body: el.querySelector('.frog-art img')?.src };
  });
  assert(layout.overhang);
  assert(layout.pad.includes('mosskip-pad'));
  assert(/mosskip-(idle|look-)/.test(layout.body));
  assert.equal(layout.animation, 'none');   // the pad layer never moves; the body does
  const states = await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js');
    const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
    const { createRoot } = ReactDOM;
    const { Frog, FrogDrummer, heroArt } = await import('/src/art.jsx');
    const host = document.createElement('div'); document.body.append(host);
    const root = createRoot(host);
    const results = [];
    for (const mood of ['idle', 'look', 'happy', 'worried', 'cheer', 'shield', 'drum', 'gaze']) {
      root.render(mood === 'drum' ? React.createElement(FrogDrummer)
        : mood === 'gaze' ? React.createElement(Frog, { mood: 'idle', pad: true, gaze: 'sw' })
        : React.createElement(Frog, { mood, shielded: mood === 'shield' }));
      await new Promise(resolve => setTimeout(resolve, 40));
      const imgs = [...host.querySelectorAll('img')];
      await Promise.all(imgs.map(img => img.decode()));
      results.push({ mood, sources: imgs.map(img => img.src.split('/').pop()) });
    }
    root.unmount(); host.remove();
    return { results, portrait: heroArt('classic') };
  });
  assert(states.results.every(state => state.sources.length && state.sources.every(src => src.startsWith('mosskip-'))));
  assert(states.results.find(state => state.mood === 'shield').sources[0].includes('shield'));
  assert.equal(states.results.find(state => state.mood === 'drum').sources.length, 3);   // pad + two beats
  assert.deepEqual(states.results.find(state => state.mood === 'gaze').sources.slice(0, 2).map(s => s.split('.')[0].replace(/-[\w-]{8}$/, '')),
    ['mosskip-pad', 'mosskip-look-sw']);
  assert(states.portrait.includes('mosskip-hero'));
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ layout, states, errors }, null, 2));
} finally { await browser.close(); }
