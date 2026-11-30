import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
await mkdir('tools/ui-redesign/screenshots/goal-assets', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5199/');
  await page.getByRole('button', { name: 'Skip the tutorial' }).click();
  const goal = page.locator('.app--game .board .goal-asset');
  await goal.waitFor();
  const labels = () => page.locator('.app--game .board .cell').evaluateAll(es => es.map(e => e.getAttribute('aria-label').split(', destination')[0].replace(/, (Leaf Lantern|Dew Pearl|Moonstone|Star Seed)$/, '')));
  const before = await labels();
  for (const name of ['Leaf Lantern', 'Dew Pearl', 'Moonstone', 'Star Seed']) {
    assert.equal(await goal.getAttribute('data-goal'), name);
    assert.equal(await goal.getAttribute('data-state'), 'sleeping');
    await page.getByRole('button', { name: 'Goal preview: auto. Change preview state', exact: true }).click();
    assert.equal(await goal.getAttribute('data-state'), 'sleeping');
    await page.getByRole('button', { name: 'Goal preview: before. Change preview state', exact: true }).click();
    assert.equal(await goal.getAttribute('data-state'), 'awake');
    await page.screenshot({ path: `tools/ui-redesign/screenshots/goal-assets/${name.replaceAll(' ', '-')}.png` });
    await page.getByRole('button', { name: 'Goal preview: after. Change preview state', exact: true }).click();
    assert.equal(await goal.getAttribute('data-state'), 'sleeping');
    await page.getByRole('button', { name: 'Test flower' }).click();
  }
  assert.equal(await goal.getAttribute('data-goal'), 'Leaf Lantern');
  assert.deepEqual(await labels(), before, 'Preview controls must not change puzzle cells');
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    const rect = await page.getByRole('group', { name: 'Test goal assets', exact: true }).boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  assert.deepEqual(errors, []);
  console.log('PASS: all four assets, both previews, wraparound, unchanged puzzle cells, responsive controls, no runtime errors.');
} finally { await browser.close(); }
