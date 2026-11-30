const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const phase = process.argv[2] || 'after';
mkdirSync('analysis/hint-glow', { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  for (const pond of [1, 3]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(12000);
    console.log(`Checking pond ${pond}`);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(pond => {
      localStorage.setItem('dominopath.tutorialseen.v1', '1');
      localStorage.setItem('dominopath.progress.v1', JSON.stringify({ done: Array.from({ length: pond - 1 }, (_, i) => i), last: pond - 1 }));
    }, pond);
    await page.goto(process.env.REVIEW_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.locator('.welcome__play').click();
    await page.locator('.home__playbtn').click();
    const target = page.locator('.pond--mosskip .cell--spot').first();
    if (pond === 3) {
      await page.locator('.pond--mosskip .cell--focus').first().waitFor({ timeout: 20000 });
      await page.screenshot({ path: `analysis/hint-glow/${phase}-pond3-patch.png` });
    }
    await target.waitFor({ timeout: 20000 });
    await page.screenshot({ path: `analysis/hint-glow/${phase}-pond${pond}-target.png` });
    if (phase === 'after') {
      const surface = target.locator('.mosskip-cell-surface');
      const read = () => surface.evaluate(el => {
        const css = getComputedStyle(el, '::after');
        return { content: css.content, animation: css.animationName, count: css.animationIterationCount, opacity: css.opacity, pointer: css.pointerEvents };
      });
      const animated = await read();
      assert.equal(animated.animation, 'mosskip-hint-breathe');
      assert.equal(animated.count, '3');
      assert.equal(animated.pointer, 'none');
      await page.evaluate(() => document.documentElement.classList.add('lite'));
      assert.equal((await read()).count, '2');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const still = await read();
      assert.equal(still.animation, 'none');
      assert.ok(Number(still.opacity) > 0.5);
      await page.screenshot({ path: `analysis/hint-glow/after-pond${pond}-reduced.png` });
      const label = await target.getAttribute('aria-label');
      await target.click();
      await page.waitForTimeout(650);
      const moved = page.locator(`.pond--mosskip .cell[aria-label^="${label.split(', empty')[0]}"]`).first();
      assert.ok(!(await moved.getAttribute('class')).includes('cell--spot'), 'Hint must clear from the played tile');
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(`${phase}: hint review passed for ponds 1 and 3`);
} finally { await browser.close(); }
