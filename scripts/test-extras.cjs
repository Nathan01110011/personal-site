const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_PATH });
  try {
    const page = await browser.newPage({ hasTouch:true, viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Serve the built site in memory and keep external resources offline.
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://portfolio.test') return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    await page.goto('https://portfolio.test/index.html');
    page.setDefaultTimeout(4000);
    const choose=theme=>page.locator('[data-theme-choice="'+theme+'"]').evaluate(el=>el.click());
    const zoom=page.locator('#maximize');
    const shot=async name=>{
      if(process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
    };
    for(const [theme,id] of [['mac','toast'],['ubuntu','matrix']]) {
      await choose(theme);
      assert.equal(await page.locator('.desktop-extras button:visible').count(),0);
      await zoom.click();
      const launcher=page.locator('#'+id+'-launch');
      const screen=page.locator('#'+id+'-screen');
      assert.equal(await page.locator('.desktop-extras button:visible').count(),theme==='mac'?1:2);
      await shot(theme+'-extras');
      await launcher.click();
      await screen.waitFor({state:'visible'});
      const canvas=screen.locator('canvas');
      const sample=()=>canvas.evaluate(el=>{
        const c=el.getContext('2d');
        const data=c.getImageData(0,0,el.width,el.height).data;
        let sum=0;
        for(let i=1;i<data.length;i+=16) sum+=data[i];
        return sum;
      });
      await page.waitForTimeout(200);
      const first=await sample();
      assert.ok(first>1000);
      await page.waitForTimeout(600);
      assert.notEqual(await sample(),first);
      await shot(id);
      await page.keyboard.press('Escape');
      assert.equal(await screen.count(),0);
      await launcher.click();
      await page.mouse.move(151,159);
      assert.equal(await screen.count(),0);
      await launcher.click();
      await page.touchscreen.tap(50,50);
      assert.equal(await screen.count(),0);
    }
    const compiz=page.locator('#compiz');
    await compiz.click();
    assert.equal(await compiz.getAttribute('aria-pressed'),'true');
    await zoom.click();
    async function drag(selector,enabled) {
      const shell=page.locator(selector);
      const box=await shell.locator('.title-bar').boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+15);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width/2+95,box.y+40,{steps:5});
      await page.mouse.up();
      const active=()=>shell.evaluate(el=>!!el.style.getPropertyValue('--wobble'));
      assert.equal(await active(),enabled);
      if(enabled) await page.waitForFunction(sel=>!document.querySelector(sel).style.getPropertyValue('--wobble'),selector);
    }
    await drag('#home-window',true);
    await page.locator('.profiles [data-open-profile]').click();
    await drag('#profile-window',true);
    await page.locator('#profile-window [data-window-action="close"]').click();
    await zoom.click();
    await compiz.click();
    await zoom.click();
    await drag('#home-window',false);
    for(const theme of ['ios','android','windows']) {
      await choose(theme);
      if(theme==='windows') await zoom.click();
      assert.equal(await page.locator('#compiz:visible,#toast-launch:visible,#matrix-launch:visible').count(),0);
    }
    assert.deepEqual(errors,[]);
    console.log('Passed extra launchers, animated scenes, keyboard/pointer/touch exit, Compiz drag, settle and disable.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
