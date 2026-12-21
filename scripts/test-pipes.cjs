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
    const launch=page.locator('#pipes-launch'), screen=page.locator('#pipes-screen');
    const zoom=page.locator('#maximize');
    const shot = async name => {
      if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
    };
    for(const theme of ['android','ios','mac','ubuntu','windows']) {
      await page.locator('[data-theme-choice="'+theme+'"]').evaluate(el=>el.click());
      assert.equal(await launch.isVisible(),false);
      if (theme==='android'||theme==='ios') continue;
      await zoom.click();
      const folder=await page.locator('.directory').boundingBox();
      for(const button of await page.locator('.profiles .profile:visible').all()) {
        const box=await button.boundingBox();
        assert.ok(box.y-folder.y<30,theme+' icons at top');
      }
      await shot(theme+'-folder');
      assert.equal(await launch.isVisible(),theme==='windows');
      if (theme!=='windows') continue;
      const box=await launch.boundingBox();
      assert.ok(folder.x+folder.width-box.x-box.width<25 && folder.y+folder.height-box.y-box.height<25);
      await launch.click();
      await screen.waitFor({state:'visible',timeout:2000});
      assert.deepEqual(await screen.boundingBox(),{x:0,y:0,width:1200,height:800});
      const sample=()=>screen.locator('canvas').evaluate(c=>{
        const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let count=0;
        for(let i=0;i<d.length;i+=16) if(d[i]+d[i+1]+d[i+2]>10) count++;
        return count;
      });
      const start=await sample();
      await page.waitForTimeout(800);
      assert.ok((await sample())>start,'Pipes grow');
      if(process.env.SHOTS) {
        await page.waitForTimeout(3200);
        await shot('pipes');
      }
      await page.mouse.move(350,310);
      assert.equal(await screen.count(),0);
      await launch.focus();
      await page.keyboard.press('Enter');
      assert.equal(await screen.isVisible(),true);
      await page.keyboard.press('a');
      assert.equal(await screen.count(),0);
      await launch.click();
      await page.touchscreen.tap(150,100);
      assert.equal(await screen.count(),0);
      for (const [width,height] of [[320,640],[390,844],[844,390],[650,400],[1366,768]]) {
        await page.setViewportSize({width,height});
        const bounds=await page.locator('.directory').boundingBox();
        const icon=await launch.boundingBox();
        assert.ok(icon.y+icon.height<=bounds.y+bounds.height && icon.x+icon.width<=bounds.x+bounds.width);
      }
      await zoom.click();
      assert.equal(await launch.isVisible(),false);
    }
    assert.deepEqual(errors,[]);
    console.log('Passed desktop alignment, Windows-only launch, growth, viewport coverage, mouse, keyboard and touch dismissal.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
