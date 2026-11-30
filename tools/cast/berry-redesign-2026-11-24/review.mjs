import { chromium } from 'file:///C:/Users/zayan/.codex/tmp/mosskip-check/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  for (const pond of [24, 40]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(pond => {
      localStorage.setItem('dominopath.tutorialseen.v1', '1');
      for (const id of ['reveal', 'shield', 'life']) localStorage.setItem(`dominopath.poweruptut.${id}.v1`, '1');
      localStorage.setItem('dominopath.stakesnote.v1', '1');
      localStorage.setItem('dominopath.progress.v1', JSON.stringify({ done: Array.from({ length: pond - 1 }, (_, i) => i), last: pond - 1 }));
    }, pond);
    await page.goto('http://127.0.0.1:5188/');
    await page.locator('.welcome__play').click();
    await page.locator('.home__playbtn').click();
    const berry = page.locator('.pond img[alt="Berry snack"]');
    await berry.waitFor();
    assert.equal(await berry.count(), 1);
    await berry.evaluate(img => img.decode());
    assert.match(await berry.locator('..').getAttribute('aria-label'), /destination/);
    for (const [width, height] of [[390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(350);
      await page.screenshot({ path: `tools/cast/berry-redesign-2026-11-24/pond-${pond}-${width}.png` });
    }
    assert.deepEqual(errors, []);
    console.log(`Pond ${pond}: berry decoded, destination label intact, no runtime errors.`);
    await page.close();
  }
} finally { await browser.close(); }
