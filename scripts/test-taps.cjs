const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const errors = [];
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const gradient = proto.createRadialGradient;
      window.siltGradients = 0;
      proto.createRadialGradient = function (...args) {
        window.siltGradients++;
        return gradient.apply(this, args);
      };
    });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://portfolio.test') return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    const picker = page.locator('.tap-picker');
    const canvas = page.locator('.pint-canvas');
    const menu = page.locator('#tap-menu');
    const shot = async name => {
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, name + '.png') });
    };
    for (const [theme,width,height] of [['ios',390,844],['android',320,640],['ios',844,390],['android',1024,768]]) {
      await page.setViewportSize({width,height});
      await page.goto('https://portfolio.test/index.html');
      await page.locator('[data-theme-choice="'+theme+'"]').evaluate(el => el.click());
      await page.locator('[data-open-pint]').click();
      assert.deepEqual(await canvas.boundingBox(), await page.locator('.pint-app').boundingBox(),
        'Phone and touch tablet drinks cover the whole app');
      for (const id of ['lager','amber','stout','carling']) {
        await picker.click();
        assert.ok(await menu.isVisible());
        if (id === 'lager') {
          assert.deepEqual(await menu.locator('[data-beer]').allInnerTexts(), ['Lager','Amber Ale','Stout','Carling']);
          assert.equal(await menu.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
          await shot('taps'+width);
        }
        assert.ok(await menu.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1));
        await menu.locator('[data-beer="'+id+'"]').click();
        assert.equal(await menu.isVisible(),false);
        assert.equal(await canvas.getAttribute('data-beer'), id);
        await page.waitForFunction(() => document.querySelector('.pint-canvas').dataset.fill === '1.000');
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        if (width === 390) await shot(id);
      }
      const gradients = await page.evaluate(() => window.siltGradients);
      await page.waitForTimeout(180);
      assert.equal(await page.evaluate(() => window.siltGradients), gradients,
        'The animated drink should reuse the sediment texture');
      const slider = page.locator('#pint-tilt');
      await slider.evaluate(el => {el.value = '75'; el.dispatchEvent(new Event('input'));});
      await page.waitForFunction(() => Number(document.querySelector('.pint-canvas').dataset.fill) < .94);
      if (width === 390 && process.env.SHOTS) {
        await page.waitForFunction(() => Number(document.querySelector('.pint-canvas').dataset.tilt) >= 43);
        await shot('carling-tilted');
      }
      await picker.click();
      const level = await canvas.getAttribute('data-fill');
      await page.waitForTimeout(180);
      assert.equal(await canvas.getAttribute('data-fill'),level);
      await page.keyboard.press('Escape');
      assert.equal(await menu.isVisible(),false);
      assert.equal(await canvas.getAttribute('data-beer'),'carling');
      await picker.click();
      await menu.locator('[data-beer="stout"]').click();
      await page.waitForFunction(() => document.querySelector('.pint-canvas').dataset.fill === '1.000');
      await page.locator('.pint-back').click();
      console.log(theme,width,'passed');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
