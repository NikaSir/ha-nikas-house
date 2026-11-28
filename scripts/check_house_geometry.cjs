// Run with Playwright installed: node scripts/check_house_geometry.cjs
const { chromium, webkit } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browserType = process.env.HOUSE_BROWSER === 'webkit' ? webkit : chromium;
  const browser = await browserType.launch({headless: true, executablePath: process.env.HOUSE_BROWSER_EXECUTABLE});
  try {
    for (const [width, height] of [[320,700], [430,932], [932,430], [768,1024], [1024,768], [1440,900]]) {
      const page = await browser.newPage({viewport: {width, height}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setContent('<style>html,body{margin:0;height:100%}ha-card{display:block}</style>');
      await page.evaluate(() => {
        customElements.define('ha-card', class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({mode:'open'}).innerHTML = '<style>:host{display:block}</style><slot></slot>';
          }
        });
      });
      await page.addScriptTag({content: fs.readFileSync(path.join(__dirname, '../custom_components/nikas_house/frontend/dist/nikas-house-overview.js'), 'utf8')});
      await page.evaluate(() => {
        const panel = document.createElement('nikas-house-panel');
        document.body.append(panel);
        panel.panel = {config: {hero: {entities: {
          windows: ['binary_sensor.front_window', 'binary_sensor.rear_window'],
          climate: ['climate.current', 'climate.missing'],
          water: 'sensor.drinking_water'
        }, routes: {water: '/dashboard-water'}}, tabs: [{id:'home',label:'Дом',path:'/dashboard-house-v13/home'}]}};
        panel.hass = {states: {
          'binary_sensor.front_window': {state:'off'},
          'climate.current': {state:'heat', attributes:{hvac_action:'heating'}},
          'sensor.drinking_water': {state:'2.9'},
          'sensor.irrigation': {state:'0'}
        }};
        window.testPanel = panel;
      });
      await page.waitForTimeout(100);
      const before = await page.evaluate(() => {
        const root = window.testPanel.shadowRoot;
        const hero = root.querySelector('nikas-house-main-hero');
        const scene = hero.shadowRoot.querySelector('.hero');
        window.testScene = scene;
        const windowCard = scene.querySelector('.status-card');
        const waterCard = scene.querySelector('[data-route="/dashboard-water"]');
        const detail = windowCard.querySelector('em');
        if (detail.textContent !== '1 без данных' || !windowCard.classList.contains('orange')) {
          throw new Error('Partial window coverage is not visible');
        }
        if (!waterCard.classList.contains('green') || !waterCard.textContent.includes('2,90 бар')) {
          throw new Error('Drinking-water pressure was not rendered');
        }
        if (detail.getBoundingClientRect().bottom > windowCard.getBoundingClientRect().bottom + 1) {
          throw new Error('Availability caption falls outside the window card');
        }
        window.testWindowCard = windowCard;
        window.testWaterCard = waterCard;
        const rect = el => { const r = el.getBoundingClientRect(); return {top:r.top,bottom:r.bottom,width:r.width,height:r.height}; };
        return {header:rect(root.querySelector('.header')),footer:rect(root.querySelector('.bottom')),viewport:rect(root.querySelector('.canvas-viewport')),scene:rect(scene),overflow:document.documentElement.scrollWidth > innerWidth};
      });
      console.log(width, height, before);
      assert.equal(errors.length, 0, errors.join('\n'));
      assert.ok(before.scene.height > 100, 'House scene collapsed');
      assert.ok(before.scene.top >= before.header.bottom, 'Scene overlaps header');
      assert.ok(before.scene.bottom <= before.footer.top + 1, 'Scene overlaps footer');
      assert.equal(before.overflow, false, 'Horizontal page overflow');
      const after = await page.evaluate(() => {
        const panel = window.testPanel;
        panel.hass = {states: {
          'binary_sensor.front_window': {state:'off'},
          'binary_sensor.rear_window': {state:'off'},
          'sensor.irrigation': {state:'2.9'}
        }};
        panel._setTransform(1.5, -20, -20);
        panel._resetTransform(false);
        const scene = panel.shadowRoot.querySelector('nikas-house-main-hero').shadowRoot.querySelector('.hero');
        return {
          same:scene === window.testScene && scene.querySelector('.status-card') === window.testWindowCard,
          height:scene.getBoundingClientRect().height,
          recovered:window.testWindowCard.classList.contains('green') && !window.testWindowCard.querySelector('em').textContent.trim(),
          waterMissing:window.testWaterCard.classList.contains('grey') && window.testWaterCard.textContent.includes('Нет данных'),
        };
      });
      assert.equal(after.same, true, 'Telemetry replaced scene');
      assert.equal(after.height, before.scene.height, 'Zoom reset changed scene height');
      assert.equal(after.recovered, true, 'Restored sensor is still marked as missing');
      assert.equal(after.waterMissing, true, 'Missing drinking-water sensor used a different source');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
