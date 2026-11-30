import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { MOSSKIP_IDS, MOSSKIP_FRAMES } from '../../src/mosskipCast.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
for (const id of MOSSKIP_IDS) for (const frame of MOSSKIP_FRAMES) {
  assert(existsSync(`src/assets/mosskip-cast/${id}/${frame}.webp`), `${id}/${frame}`);
}
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const out = 'analysis/mosskip-cast';
mkdirSync(out, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('dominopath.tutorialseen.v1', '1');
    localStorage.setItem('dominopath.tester.devmode.v1', '1');
  });
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5174/');
  const results = await page.evaluate(async ({ ids, frames }) => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js');
    const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
    const { createRoot } = ReactDOM;
    const { Frog, FrogDrummer, FrogHero, heroArt, castArt, mosskipStyle } = await import('/src/art.jsx');
    const { Walker } = await import('/src/RuleFx.jsx');
    const { default: Customize } = await import('/src/Customize.jsx');
    const { setSkin, getSkin } = await import('/src/meta.js');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#e9f4e4;overflow:auto';
    document.body.append(host);
    const root = createRoot(host);
    const pause = () => new Promise(r => setTimeout(r, 45));
    const render = async el => { root.render(el); await pause(); await Promise.all([...host.querySelectorAll('img')].map(im => im.decode())); };
    const records = [];
    for (const id of ids) {
      for (const frame of frames) {
        const src = castArt(id, frame);
        if (!src.includes(`/${id}/${frame}.webp`)) throw Error(`Missing frame ${id}/${frame}: ${src}`);
        const image = new Image(); image.src = src; await image.decode();
      }
      if (mosskipStyle(id)?.filter) throw Error('Colour filter remains');
      // Test saved selection, rather than passing species to all components.
      localStorage.setItem('dominopath.meta.v1', JSON.stringify({ owned: ids, skin: id, coins: 1234 }));
      setSkin(id);
      if (getSkin() !== id) throw Error('Saved selection did not survive');
      const cases = [
        ...['idle','happy','worried','cheer'].map(mood => [mood, React.createElement(Frog,{mood,pad:true})]),
        ...['n','ne','e','se','s','sw','w','nw'].map(gaze => [`look-${gaze}`,React.createElement(Frog,{gaze})]),
        ['shield',React.createElement(Frog,{shielded:true})],
        ['drum',React.createElement(FrogDrummer)],
        ['leap',React.createElement(FrogHero,{pose:'leap'})],
        ['victory',React.createElement(FrogHero)],
        ['walker',React.createElement(Walker,{walker:{at:[0,0],state:'hop',step:1},n:3})],
        ['walker-win',React.createElement(Walker,{walker:{at:[0,0],state:'win',step:1},n:3})],
      ];
      for (const [state, el] of cases) {
        await render(el);
        const images = [...host.querySelectorAll('img')];
        if (!images.length) throw Error(`Empty ${id}/${state}`);
        for (const im of images) {
          if (im.classList.contains('mosskip__pad')) continue;
          if (!im.src.includes(`/mosskip-cast/${id}/`)) throw Error(`Wrong cast ${id}/${state}: ${im.src}`);
        }
        if (state.startsWith('look-') && !images[0].src.includes(`/${state}.webp`)) throw Error('Gaze mismatch');
      }
      await render(React.createElement(Customize,{onBack:()=>{}}));
      // Remounting gives Customize its initial saved selection each time.
      const hero = host.querySelector('.wardrobe__frog');
      if (!hero.src.includes(`/mosskip-cast/${id}/hero.webp`)) throw Error(`Wardrobe mismatch: ${id}`);
      records.push({ id, decodedFrames: frames.length, checkedStates: cases.length, hero: heroArt(id) });
      await render(React.createElement('div'));
    }
    if (castArt('unknown','idle') !== castArt('classic','idle')) throw Error('Invalid ID fallback');
    root.unmount(); host.remove();
    return records;
  }, { ids: MOSSKIP_IDS, frames: MOSSKIP_FRAMES });
  assert.equal(results.length, 7);
  assert.deepEqual(errors, []);
  await page.reload();
  if (await page.locator('.welcome__play').isVisible()) await page.locator('.welcome__play').click();
  await page.locator('.home__playbtn').waitFor();
  assert.match(await page.locator('.home__avatarface img').getAttribute('src'), /mosskip-cast\/prism\/hero/);
  await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
  await page.locator('.wardrobe__frog').evaluate(im => im.decode());
  await page.screenshot({ path: `${out}/mobile-wardrobe.png` });
  await page.getByRole('button', { name: 'Back home', exact: true }).click();
  await page.locator('.home__playbtn').click();
  await page.locator('.pond .frog--mosskip').waitFor();
  await page.locator('.pond .frog-art img').first().evaluate(im => im.decode());
  assert.match(await page.locator('.pond .frog-art img').first().getAttribute('src'), /mosskip-cast\/prism\//);
  await page.screenshot({ path: `${out}/mobile-board.png` });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dominopath.meta.v1')));
  assert.equal(saved.skin, 'prism');
  assert.equal(saved.coins, 1234);
  assert.deepEqual(saved.owned, MOSSKIP_IDS);
  assert.deepEqual(errors, []);
  // A contact sheet uses the actual exported assets at meaningful UI sizes.
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.evaluate(async ids => {
    const { heroArt, castArt } = await import('/src/art.jsx');
    const { speciesById } = await import('/src/species.js');
    document.body.innerHTML = `<main style="padding:24px;background:#edf2ec;color:#153b30;font-family:system-ui;min-height:100vh"><h1>Mosskip cast · seven characters</h1><div style="display:grid;grid-template-columns:repeat(7,1fr)">${ids.map(id => `<section style="text-align:center"><h2>${speciesById(id).name}</h2><img width="180" height="180" src="${heroArt(id)}">${['idle','blink','worried','shield','drum-a','pose-cheer'].map(frame => `<div><img width="115" height="115" src="${castArt(id,frame)}"><small style="display:block">${frame}</small></div>`).join('')}</section>`).join('')}</div></main>`;
    await Promise.all([...document.images].map(im => im.decode()));
  }, MOSSKIP_IDS);
  await page.screenshot({ path: `${out}/cast-review.png`, fullPage: true });
  writeFileSync(`${out}/verification.json`, JSON.stringify({ results, errors }, null, 2));
  console.log(`Verified ${results.length * MOSSKIP_FRAMES.length} frames and ${results.reduce((n,r)=>n+r.checkedStates,0)} component states; no runtime errors.`);
} finally { await browser.close(); }
