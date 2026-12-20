const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_PATH });
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}, deviceScaleFactor:2});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://portfolio.test') return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname) });
    });
    await page.goto('https://portfolio.test/index.html');
    await page.locator('[data-theme-choice="android"]').evaluate(el => el.click());
    await page.locator('[data-open-angry]').click();
    const canvas = page.locator('.angry-canvas');
    const start = await canvas.evaluate(el => ({ x:+el.dataset.headX, y:+el.dataset.headY }));
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    const counts = await canvas.evaluate(async (el, {x,y}) => {
      const ctx = el.getContext('2d');
      const original = ctx.beginPath;
      let paths = 0;
      ctx.beginPath = function () { paths++; return original.call(this); };
      const move = dx => el.dispatchEvent(new PointerEvent('pointermove',{
        clientX:x-dx,clientY:y+20,pointerId:1,pointerType:'mouse',buttons:1
      }));
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      for (let i=0;i<12;i++) move(i*4);
      const synchronous = paths;
      await frame();
      const first = +el.dataset.headX;
      move(45); move(46);
      await frame();
      ctx.beginPath = original;
      return {synchronous,first,second:+el.dataset.headX};
    },start);
    assert.equal(counts.synchronous,0,'No redundant render inside pointermove');
    assert.ok(Math.abs(counts.first - (start.x-44)) < 1, 'Latest pull drawn on the next frame');
    assert.ok(Math.abs(counts.second - (start.x-46)) < 1, 'Small deliberate movements register');
    if(process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'aim.png')});
    const tips = await canvas.evaluate((el,{x,y})=>{
      const box=el.getBoundingClientRect(), scale=box.width/600;
      // Sample the wood above each binding, away from the stretched elastic.
      return [-37,37].map(dx=>el.getContext('2d').getImageData(
        (x-box.x+dx*scale)*el.width/box.width,
        (y-box.y-22*scale)*el.height/box.height,1,1).data[3]);
    },start);
    assert.deepEqual(tips,[255,255],'Both wooden tips extend above the bindings');
    await page.mouse.up();
    await page.waitForTimeout(400);
    assert.equal(await canvas.getAttribute('data-shots'),'3');
    const band = await canvas.evaluate((el,{x,y})=>{
      const box=el.getBoundingClientRect(), scale=box.width/600;
      // The resting leather pouch should be visible just above the loaded position.
      return el.getContext('2d').getImageData((x-box.x)*el.width/box.width,
        (y-box.y-4*scale)*el.height/box.height,1,1).data[3];
    },start);
    assert.equal(band,255,'Pouch stays visible during flight');
    if(process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,'flight.png')});
    console.log('Passed burst, fine aim, release and in-flight band checks.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
