import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
await mkdir('tools/ui-redesign/screenshots/pad-assets', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5199/');
  await page.getByRole('button', { name: 'Skip the tutorial' }).click();
  const cycle = page.getByRole('button', { name: 'Test pads', exact: true });
  await cycle.waitFor();
  const labels = () => page.locator('.app--game .board .cell').evaluateAll(es => es.map(e => e.getAttribute('aria-label')));
  const before = await labels();
  const sources = new Set();
  for (const name of ['Classic Lime', 'Fresh Leaf', 'Dew Pad', 'Golden Pad']) {
    const pads = page.locator('.app--game .board img[data-pad]');
    assert.ok(await pads.count() > 0);
    assert.equal(await pads.first().getAttribute('data-pad'), name);
    for (const pad of await pads.all()) {
      assert.equal(await pad.getAttribute('data-pad'), name);
      await pad.evaluate(img => img.decode());
    }
    const src = await pads.first().getAttribute('src');
    sources.add(src);
    if (name !== 'Classic Lime') assert.equal(await page.locator('.app--game .board .mosskip__pad').getAttribute('src'), src);
    assert.equal(await page.locator('.app--game .goal-asset').getAttribute('data-goal'), 'Leaf Lantern');
    assert.deepEqual(await labels(), before);
    await page.screenshot({ path: `tools/ui-redesign/screenshots/pad-assets/${name.replaceAll(' ', '-')}.png` });
    await cycle.click();
  }
  assert.equal(sources.size, 4);
  assert.equal(await page.locator('.pad-test__preview').getAttribute('src'), [...sources][0]);
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await cycle.click();
    await page.screenshot({ path: `tools/ui-redesign/screenshots/pad-assets/layout-${width}.png` });
  }
  assert.deepEqual(errors, []);
  console.log('PASS: four decoded pad styles, starting pad, wraparound, independent goal selection, unchanged puzzle, responsive controls.');
} finally { await browser.close(); }
