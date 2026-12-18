const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://portfolio.test') return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    const session = await page.context().newCDPSession(page);
    const finger = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    const tilt = beta => page.evaluate(beta => window.dispatchEvent(
      new DeviceOrientationEvent('deviceorientation', { beta, gamma: 90 })
    ), beta);
    const game = page.locator('.angry-canvas');
    const pint = page.locator('.pint-canvas');
    const slider = page.locator('#pint-tilt');
    const head = () => game.evaluate(el => ({ x: Number(el.dataset.headX), y: Number(el.dataset.headY) }));
    for (const theme of ['ios', 'android']) {
      await page.goto('https://portfolio.test/index.html');
      await page.locator('[data-theme-choice="' + theme + '"]').evaluate(el => el.click());
      await page.locator('[data-open-angry]').click();
      await page.waitForSelector('.angry-canvas[data-head-x]');
      const origin = await head();
      const grab = { x: origin.x + 16, y: origin.y + 3 };
      const pull = { x: grab.x - 34, y: grab.y + 20 };
      await finger('touchStart', grab);
      await finger('touchMove', { x: grab.x + 6, y: grab.y });
      await finger('touchEnd');
      assert.equal(await game.getAttribute('data-shots'), '4', 'Tap drift must not spend a shot');
      await finger('touchStart', grab);
      await finger('touchMove', pull);
      await finger('touchCancel');
      assert.deepEqual(await head(), origin);
      await finger('touchStart', grab);
      await finger('touchMove', pull);
      const aimed = await head();
      assert.ok(Math.abs(aimed.x - origin.x + 34) < 1, 'Preserve grab offset');
      await finger('touchMove', { x: pull.x + 4, y: pull.y + 1 });
      assert.deepEqual(await head(), aimed, 'Ignore finger roll on release');
      await finger('touchEnd');
      assert.equal(await game.getAttribute('data-shots'), '3');
      await page.locator('.angry-back').click();
      await page.locator('[data-open-pint]').click();
      const box = await pint.boundingBox();
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await finger('touchStart', center);
      await page.waitForTimeout(300);
      await finger('touchMove', { x: center.x + 18, y: center.y + 35 });
      await tilt(20);
      assert.equal(await slider.inputValue(), '0', 'No sensor takeover while holding');
      assert.equal(await pint.getAttribute('data-filling'), 'true');
      await finger('touchEnd');
      await tilt(20);
      assert.equal(await slider.inputValue(), '0', 'Ignore lift-off tilt');
      await page.waitForTimeout(250);
      await tilt(87);
      assert.equal(await slider.inputValue(), '0', 'Ignore small deviations from vertical');
      await tilt(20);
      assert.equal(await slider.inputValue(), '70', 'Resume deliberate sensor pouring');
      await tilt(19);
      assert.equal(await slider.inputValue(), '70', 'Ignore steady-hand jitter');
      const refill = await page.locator('.pint-refill').boundingBox();
      const button = { x: refill.x + refill.width / 2, y: refill.y + refill.height / 2 };
      await finger('touchStart', button);
      await finger('touchMove', { x: button.x + 8, y: button.y - 12 });
      await tilt(20);
      assert.equal(await slider.inputValue(), '0', 'Refill levels a sensor-tilted glass');
      await finger('touchEnd');
      await page.waitForFunction(() => document.querySelector('.pint-canvas').dataset.filling === 'false');
      await tilt(90);
      await finger('touchStart', center);
      await finger('touchMove', { x: center.x + 90, y: center.y });
      assert.ok(Number(await slider.inputValue()) > 25);
      await finger('touchCancel');
      assert.equal(await slider.inputValue(), '0', 'Cancel levels the glass');
      console.log(theme, 'passed slingshot, hold, tilt and release checks');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
