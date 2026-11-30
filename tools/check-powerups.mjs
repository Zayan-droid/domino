const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const out = new URL('./powerup-review/', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  for (const [id, pond] of [['reveal', 7], ['shield', 9], ['life', 11]]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(({ id, pond }) => {
      localStorage.setItem('dominopath.tutorialseen.v1', '1');
      localStorage.setItem('dominopath.progress.v1', JSON.stringify({ last: pond - 1, done: Array.from({ length: pond - 1 }, (_, i) => i) }));
      for (const other of ['reveal', 'shield', 'life']) if (other !== id) localStorage.setItem(`dominopath.poweruptut.${other}.v1`, '1');
    }, { id, pond });
    await page.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
    await page.locator('.welcome__play').click();
    await page.locator('.home__playbtn').click();
    await page.locator('.putut').waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${id}-intro.png` });
    assert.equal(await page.locator('.putut img').evaluateAll(imgs => imgs.every(i => i.complete && i.naturalWidth > 0)), true);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForTimeout(250);
    const card = await page.locator('.putut .sheet__inner').boundingBox();
    assert.ok(card.x >= 0 && card.y >= 0 && card.x + card.width <= 320 && card.y + card.height <= 569, 'Small-screen card stays in viewport');
    await page.screenshot({ path: `${out}/${id}-small.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.putut .btn').click();
    if (id !== 'life') {
      await page.locator(`.mtool--${id}`).click();
      if (id === 'shield' && await page.locator('.cell--spot:not(.cell--dim)').count()) {
        await page.locator('.cell--spot:not(.cell--dim)').first().click();
      }
      await page.locator('.powerlesson__continue').waitFor({ timeout: 6000 });
      await page.waitForTimeout(2000);
    }
    await page.screenshot({ path: `${out}/${id}-result.png` });
    await page.locator('.powerlesson__continue').click();
    assert.equal(await page.locator('.coachslot--lesson').count(), 0);
    assert.equal(await page.evaluate(id => localStorage.getItem(`dominopath.poweruptut.${id}.v1`), id), '1');
    if (id === 'life') {
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('dominopath.meta.v1')).bank.life), 3);
      for (let attempt = 0; attempt < 40 && !(await page.locator('.mtool--life.pu--spotlight').count()); attempt++) {
        await page.locator('.cell:not(.cell--locked):not(.cell--pad):not(.cell--dry)').first().click();
        await page.waitForTimeout(450);
      }
      await page.locator('.mtool--life.pu--spotlight').click();
      await page.locator('.powerlesson__continue').waitFor();
      await page.screenshot({ path: `${out}/life-restored.png` });
      await page.locator('.powerlesson__continue').click();
      assert.equal(await page.evaluate(() => localStorage.getItem('dominopath.poweruptut.life-wait.v1')), null);
    }
    assert.equal(await page.evaluate(id => JSON.parse(localStorage.getItem('dominopath.meta.v1')).bank[id], id), 2);
    assert.deepEqual(errors, []);
    console.log(`${id}: intro, artwork, guided use/deferred life, acknowledgement passed`);
    await context.close();
  }
} finally { await browser.close(); }
