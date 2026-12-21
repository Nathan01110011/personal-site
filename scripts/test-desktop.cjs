const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Serve the built site in memory and keep external resources offline.
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://portfolio.test') return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    await page.goto('https://portfolio.test/index.html');
    const choose = theme => page.locator('[data-theme-choice="' + theme + '"]').click();
    const home = page.locator('#home-window');
    for (const [theme, toggle] of Object.entries({
      windows: '#start', mac: '#mac-appearance', ubuntu: '#ubuntu-system',
      android: '#mobile-settings', ios: '#mobile-settings'
    })) {
      await page.locator('[data-theme-choice="' + theme + '"]').evaluate(el => el.click());
      await page.locator(toggle).click();
      assert.equal(await page.locator('#system-menu').isVisible(), true);
      await choose(theme);
      assert.equal(await page.locator('#system-menu').isVisible(), false);
      if (['android', 'ios'].includes(theme)) continue;
      const title = home.locator('.window-title-text');
      await title.dblclick();
      assert.equal(await page.locator('#maximize').getAttribute('aria-pressed'), 'true');
      await title.dblclick();
      assert.equal(await page.locator('#maximize').getAttribute('aria-pressed'), 'false');
      const box = await title.boundingBox();
      await page.mouse.move(box.x + 3, box.y + 3);
      await page.mouse.down();
      await page.mouse.move(10, 0, { steps: 4 });
      await page.mouse.up();
      const panel = await page.locator('.desktop-panel').boundingBox();
      assert.ok((await home.boundingBox()).y >= (panel?.height || 0));
      if (theme === 'mac' || theme === 'ubuntu') {
        const clock = await page.locator('.panel-clock').boundingBox();
        const offset = clock.y + clock.height / 2 - (panel.y + panel.height / 2);
        assert.ok(Math.abs(offset) <= 1, theme + ' clock should be centred in the menu bar');
        const [label, time] = await page.locator('.panel-clock, #clock').allTextContents();
        assert.ok(time && label.endsWith(time));
        assert.equal(label.length > time.length, theme === 'ubuntu');
      }
      await home.locator('[data-open-cv]').click();
      const active = page.locator('.task-button.active-task');
      assert.equal(await active.getAttribute('aria-controls'), 'cv-window');
      if (theme === 'ubuntu') {
        const button = page.locator('#show-desktop');
        await button.click();
        assert.equal(await page.locator('.window:visible').count(), 0);
        await button.click();
        assert.equal(await page.locator('.window:visible').count(), 2);
        assert.equal(await active.getAttribute('aria-controls'), 'cv-window');
      }
      await page.locator('#cv-window .window-title-text').dblclick();
      assert.ok(await page.locator('#cv-window.maximized').count());
      await page.locator('#cv-window .window-title-text').dblclick();
      assert.equal(await page.locator('#cv-window.maximized').count(), 0);
      await page.locator('#cv-window [data-window-action="close"]').click();
      assert.equal(await active.getAttribute('aria-controls'), 'home-window');
    }
    assert.deepEqual(errors, []);
    console.log('Passed five appearance menus, desktop zoom, drag bounds and task focus.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
