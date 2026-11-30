import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('dominopath.tutorialseen.v1', '1');
    for (const id of ['reveal', 'shield', 'life']) localStorage.setItem(`dominopath.poweruptut.${id}.v1`, '1');
    localStorage.setItem('dominopath.stakesnote.v1', '1');
    localStorage.setItem('dominopath.progress.v1', JSON.stringify({ done: Array.from({ length: 23 }, (_, i) => i), last: 23 }));
  });
  await page.goto('http://127.0.0.1:5188/');
  await page.locator('.welcome__play').click();
  await page.locator('.home__playbtn').click();
  await page.locator('.pond--mosskip').waitFor();
  await page.locator('.pond--mosskip .cell[aria-label$=empty][aria-disabled=false]').first().click();
  await page.waitForTimeout(900);
  for (const [width, height] of [[390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const pads = await page.locator('img.mosskip-piece').evaluateAll(es => es.map(e => ({
      loaded: e.complete && e.naturalWidth === 512,
      ratio: e.getBoundingClientRect().width / e.closest('.cell').getBoundingClientRect().width,
    })));
    assert.ok(pads.length && pads.every(p => p.loaded && p.ratio > .86 && p.ratio < .90), JSON.stringify(pads));
    await page.screenshot({ path: `tools/cast/lily-redesign-2026-11-24/simple-board-${width}.png` });
    console.log(`${width}px: ${pads.length} pads loaded at 88% cell width.`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
