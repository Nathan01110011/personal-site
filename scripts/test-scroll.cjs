const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_PATH });
  try {
    const page = await browser.newPage({viewport:{width:1120,height:780}, deviceScaleFactor:2});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://portfolio.test') return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    page.setDefaultTimeout(4000);
    const mouse = page.mouse;
    for (const theme of ['windows','mac','ubuntu','ios','android']) {
      const mobile = ['ios','android'].includes(theme);
      if (mobile) await page.setViewportSize({width:390,height:844});
      await page.goto('https://portfolio.test/index.html');
      await page.locator('[data-theme-choice="'+theme+'"]').evaluate(el => el.click());
      await page.locator('.profiles [data-open-cv]').click();
      const pane = page.locator('.cv-paper'), bar = page.locator('.cv-paper + .os-scroll');
      await bar.waitFor({state:'visible'});
      const top = () => pane.evaluate(el=>el.scrollTop);
      const thumb = bar.locator('.os-thumb');
      const start = await thumb.boundingBox();
      assert.equal(start.width,mobile ? 5 : 16);
      if (mobile) {
        assert.equal(await bar.locator('.os-down').isVisible(),false);
        await pane.evaluate(el=>el.scrollTop=300);
        await page.waitForFunction(()=>document.querySelector('.cv-paper + .os-scroll .os-thumb').style.transform!=='translateY(0px)');
        assert.ok((await thumb.boundingBox()).y > start.y);
        continue;
      }
      const down = await bar.locator('.os-down').boundingBox();
      await mouse.move(down.x+8,down.y+8);
      await mouse.down();
      await page.waitForFunction(()=>document.querySelector('.cv-paper').scrollTop>32);
      await mouse.up();
      const afterHold = await top();
      await page.waitForTimeout(160);
      assert.equal(await top(),afterHold);
      const track = await bar.locator('.os-track').boundingBox();
      await mouse.click(track.x+8,track.y+track.height-4);
      assert.ok(await top()>afterHold);
      const grip = await thumb.boundingBox();
      await mouse.move(grip.x+8,grip.y+5);
      await mouse.down();
      await mouse.move(track.x+8,track.y-10,{steps:5});
      await mouse.up();
      assert.equal(await top(),0);
      await mouse.move(track.x+8,track.y+5);
      await mouse.wheel(0,120);
      await page.waitForFunction(()=>document.querySelector('.cv-paper').scrollTop>0);
      await page.keyboard.press('End');
      await page.waitForFunction(()=>{const p=document.querySelector('.cv-paper');return p.scrollHeight-p.clientHeight-p.scrollTop<1;});
      await page.emulateMedia({forcedColors:'active'});
      await bar.waitFor({state:'hidden'});
      await page.emulateMedia({forcedColors:'none'});
      await bar.waitFor({state:'visible'});
    }
    console.log('Passed hidden browser bars, arrow repeat, track, drag, wheel, keyboard, contrast and mobile indicators.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
