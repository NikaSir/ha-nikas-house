const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require('playwright');

const production = fs.readFileSync(path.join(__dirname, '../custom_components/nikas_house/frontend/dist/nikas-house-overview.js'), 'utf8');
const baseline = process.env.BASELINE_HOUSE_BUNDLE && fs.readFileSync(process.env.BASELINE_HOUSE_BUNDLE, 'utf8');
const evidence = [];
const housePath = '/dashboard-house-v13/home?return_to=/dashboard-actions/home';

(async () => {
  const browserType = process.env.HOUSE_BROWSER === 'webkit' ? webkit : chromium;
  const browser = await browserType.launch({headless: true, executablePath: process.env.HOUSE_BROWSER_EXECUTABLE || process.env.CHROMIUM_EXECUTABLE});
  try {
    for (const viewport of [{width:430,height:932},{width:1440,height:900}]) {
      const context = await browser.newContext({viewport, hasTouch:true});
      async function fixture(source) {
        const page = await context.newPage();
        await page.route('https://ha.test/**', route => route.fulfill({contentType:'text/html', body:'<!doctype html><style>html,body{margin:0;height:100%;font-family:Arial}ha-card{display:block}</style>'}));
        await page.goto(`https://ha.test${housePath}`);
        await page.evaluate(() => {
          window.navigationTargets = [];
          window.addEventListener('location-changed', () => window.navigationTargets.push(location.pathname));
          localStorage.setItem('nikas.house.return_route.v1', '/dashboard-actions/home');
          sessionStorage.setItem('nikas.specialized.source_route.v1', '/dashboard-infrastructure/overview');
        });
        await page.addScriptTag({content:source});
        await page.evaluate(() => {
          const panel = document.body.appendChild(document.createElement('nikas-house-panel'));
          panel.panel = {config: {
            hero: {routes: {
              open: '/dashboard-house/open',
              access: '/dashboard-access-v1/home',
              climate: '/dashboard-zont#zones',
              heating: '/dashboard-zont',
            }},
            tabs: [{id: 'rooms', label: 'Помещения', path: '/dashboard-rooms-v11/rooms'}],
          }};
          panel.hass = {states: {}};
        });
        return page;
      }
      const page = await fixture(production);
      const panel = page.locator('nikas-house-panel');
      const title = panel.locator('#heading');
      const resetLocation = () => page.evaluate(path => history.replaceState(null, '', path), housePath);
      await title.focus();
      await page.keyboard.press('Enter');
      await resetLocation();
      await page.keyboard.press('Space');
      await resetLocation();
      await title.tap();
      assert.deepEqual(await page.evaluate(() => window.navigationTargets), Array(3).fill('/home/overview'));
      const geometry = await title.boundingBox();
      if (baseline) {
        const before = await fixture(baseline);
        const oldGeometry = await before.locator('nikas-house-panel').locator('.heading').boundingBox();
        assert.deepEqual(geometry, oldGeometry, 'semantic title change must preserve its exact bounding box');
        await before.close();
      }
      evidence.push({viewport,geometry,actions:['Enter','Space','touch'],target:'/home/overview'});
      await resetLocation();
      await panel.getByRole('button', {name: 'Помещения'}).tap();
      assert.equal(new URL(page.url()).pathname, '/dashboard-rooms-v11/rooms');
      await resetLocation();
      const windows = panel.locator('.status-card').filter({hasText: 'Окна'});
      await windows.tap();
      assert.equal(new URL(page.url()).pathname, '/dashboard-house/open');
      await resetLocation();
      await panel.locator('.gate-callout').tap();
      assert.equal(new URL(page.url()).pathname, '/dashboard-access-v1/home');
      await resetLocation();
      await panel.getByRole('button', {name: /^Климат/}).tap();
      assert.equal(page.url(), 'https://ha.test/dashboard-zont#zones');
      await resetLocation();
      await panel.getByRole('button', {name: /^Отопление/}).tap();
      assert.equal(page.url(), 'https://ha.test/dashboard-zont');
      await resetLocation();
      await panel.evaluate(element => element._setTransform(1.5, 0, 0));
      await windows.tap();
      assert.equal(new URL(page.url()).pathname, '/dashboard-house/open', 'A tap must reach the tile at 150% zoom');
      if (process.env.NIKAS_SCREENSHOT_DIR) {
        fs.mkdirSync(process.env.NIKAS_SCREENSHOT_DIR,{recursive:true});
        await page.screenshot({path:path.join(process.env.NIKAS_SCREENSHOT_DIR,`house-title-${viewport.width}.png`)});
      }
      await context.close();
    }
    console.log(JSON.stringify(evidence,null,2));
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exit(1);});
