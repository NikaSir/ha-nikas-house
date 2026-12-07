// Run with Playwright installed: node scripts/check_house_geometry.cjs
const { chromium, webkit } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const {version: integrationVersion} = require('../custom_components/nikas_house/manifest.json');
const {ui_version: uiVersion} = require('../.nikas-ui-standard.json');

(async () => {
  const browserType = process.env.HOUSE_BROWSER === 'webkit' ? webkit : chromium;
  const browser = await browserType.launch({headless: true, executablePath: process.env.HOUSE_BROWSER_EXECUTABLE});
  try {
    for (const [width, height] of [[320,700], [359,700], [360,700], [430,932], [932,430], [768,1024], [1024,768], [1440,900]]) {
      const page = await browser.newPage({viewport: {width, height}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setContent('<style>html,body{margin:0;height:100%;--paper-font-body1_-_font-family:"DejaVu Sans",sans-serif}ha-card{display:block}</style>');
      await page.evaluate(() => {
        customElements.define('ha-card', class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({mode:'open'}).innerHTML = '<style>:host{display:block}</style><slot></slot>';
          }
        });
      });
      await page.addScriptTag({content: fs.readFileSync(path.join(__dirname, '../custom_components/nikas_house/frontend/dist/nikas-house-overview.js'), 'utf8')});
      await page.evaluate(({integrationVersion}) => {
        const panel = document.createElement('nikas-house-panel');
        document.body.append(panel);
        panel.panel = {config: {integration_version: integrationVersion, hero: {entities: {
          windows: ['binary_sensor.front_window', 'binary_sensor.rear_window'],
          climate: ['climate.current', 'climate.missing'],
          water: 'sensor.drinking_water',
          heating: {
            main: 'binary_sensor.main',
            reserve: 'binary_sensor.reserve',
            main_temp: 'sensor.main_temperature',
            pressure: 'sensor.heating_pressure',
            main_error: 'sensor.main_error',
            reserve_error: 'sensor.reserve_error',
          }
        }, routes: {water: '/dashboard-water', heating: '/dashboard-zont'}}, tabs: [{id:'home',label:'Дом',path:'/dashboard-house-v13/home'}]}};
        panel.hass = {themes: {darkMode: true}, states: {
          'binary_sensor.front_window': {state:'off'},
          'climate.current': {state:'heat', attributes:{hvac_action:'heating'}},
          'sensor.drinking_water': {state:'2.9'},
          'sensor.irrigation': {state:'0'},
          'binary_sensor.main': {state:'on'},
          'binary_sensor.reserve': {state:'off'},
          'sensor.main_temperature': {state:'44'},
          'sensor.heating_pressure': {state:'2.1'},
          'sensor.main_error': {state:'Ошибок нет'},
          'sensor.reserve_error': {state:'Ошибок нет'},
        }};
        window.testPanel = panel;
      }, {integrationVersion});
      await page.waitForTimeout(100);
      const versionLabel = await page.evaluate(({integrationVersion, uiVersion}) => {
        const panel = window.testPanel;
        const label = panel.shadowRoot.getElementById('header-version');
        const text = label.textContent;
        const range = document.createRange();
        range.selectNodeContents(label);
        const textBounds = range.getBoundingClientRect();
        const bounds = label.getBoundingClientRect();
        const style = getComputedStyle(label);
        const panelConfig = panel.panel.config;
        panel.panel = {config: {...panelConfig, integration_version: null}};
        const fallback = label.textContent;
        panel.panel = {config: panelConfig};
        return {
          text, expected: `UI v${uiVersion} / ${integrationVersion}`,
          fallback, expectedFallback: `UI v${uiVersion} / —`,
          clipped: textBounds.left < bounds.left - 1 || textBounds.right > bounds.right + 1,
          textWidth: textBounds.width,
          availableWidth: bounds.width,
          fontFamily: style.fontFamily,
          fontSize: parseFloat(style.fontSize),
          fontWeight: style.fontWeight,
          stable: panel.shadowRoot.getElementById('header-version') === label,
        };
      }, {integrationVersion, uiVersion});
      assert.equal(versionLabel.text, versionLabel.expected);
      assert.equal(versionLabel.fallback, versionLabel.expectedFallback);
      assert.equal(
        versionLabel.clipped,
        false,
        `Both versions must fit at ${width}px: ${versionLabel.textWidth}px in ${versionLabel.availableWidth}px, ${versionLabel.fontSize}px ${versionLabel.fontFamily}`,
      );
      const expectedFontSize = Math.max(11, Math.min(14, 11 + (width - 320) * 3 / 110));
      assert.ok(Math.abs(versionLabel.fontSize - expectedFontSize) < 0.02);
      assert.equal(versionLabel.fontWeight, '500');
      assert.equal(versionLabel.stable, true, 'Version updates must preserve the title node');
      const before = await page.evaluate(() => {
        const root = window.testPanel.shadowRoot;
        const hero = root.querySelector('nikas-house-main-hero');
        const scene = hero.shadowRoot.querySelector('.hero');
        const refresh = root.querySelector('#refresh');
        const darkColor = getComputedStyle(refresh).color;
        const darkBackground = getComputedStyle(refresh).backgroundColor;
        window.testPanel.hass = {...window.testPanel.hass, themes: {darkMode: false}};
        const lightColor = getComputedStyle(refresh).color;
        if (darkColor !== 'rgb(255, 255, 255)' || lightColor !== 'rgb(0, 0, 0)') {
          throw new Error('Incorrect refresh arrow colors: ' + darkColor + ' / ' + lightColor);
        }
        const lightBackground = getComputedStyle(refresh).backgroundColor;
        if (lightBackground !== 'rgb(255, 255, 255)' || darkBackground === lightBackground) {
          throw new Error('Incorrect refresh surfaces: ' + darkBackground + ' / ' + lightBackground);
        }
        window.testScene = scene;
        const windowCard = scene.querySelector('.status-card');
        const waterCard = scene.querySelector('[data-route="/dashboard-water"]');
        const heatingCard = scene.querySelector('[data-route="/dashboard-zont"]');
        const flame = heatingCard.querySelector('.boiler-flame');
        const detail = windowCard.querySelector('em');
        if (detail.textContent !== '1 без данных' || !windowCard.classList.contains('orange')) {
          throw new Error('Partial window coverage is not visible');
        }
        if (!waterCard.classList.contains('green') || !waterCard.textContent.includes('2,90 бар')) {
          throw new Error('Drinking-water pressure was not rendered');
        }
        if (!heatingCard.classList.contains('green') || !heatingCard.textContent.includes('Основной · 44 °C')
            || flame.getAttribute('icon') !== 'mdi:fire' || getComputedStyle(flame).color !== 'rgb(229, 57, 53)') {
          throw new Error('Normal active heating needs a green card and red flame');
        }
        if (detail.getBoundingClientRect().bottom > windowCard.getBoundingClientRect().bottom + 1) {
          throw new Error('Availability caption falls outside the window card');
        }
        window.testWindowCard = windowCard;
        window.testWaterCard = waterCard;
        const rect = el => { const r = el.getBoundingClientRect(); return {top:r.top,bottom:r.bottom,width:r.width,height:r.height}; };
        const viewport = root.querySelector('.canvas-viewport');
        return {
          header:rect(root.querySelector('.header')),footer:rect(root.querySelector('.bottom')),
          viewport:rect(viewport),scene:rect(scene),scrollHeight:viewport.scrollHeight,
          info:rect(scene.querySelector('.info-grid')),windows:rect(scene.querySelector('.window-callout')),
          utilities:rect(scene.querySelector('.utilities')),overflow:document.documentElement.scrollWidth > innerWidth,
        };
      });
      console.log(width, height, before);
      assert.equal(errors.length, 0, errors.join('\n'));
      assert.ok(before.scene.height > 100, 'House scene collapsed');
      assert.ok(before.scene.top >= before.header.bottom, 'Scene overlaps header');
      if (height <= 570) {
        assert.ok(before.scrollHeight > before.viewport.height, 'Short viewport must scroll the scene');
      } else {
        assert.ok(before.scene.bottom <= before.footer.top + 1, 'Scene overlaps footer');
      }
      assert.ok(before.windows.top >= before.info.bottom, 'Window callout overlaps the weather and safety cards');
      assert.ok(before.utilities.top >= before.info.bottom, 'Utilities overlap the weather and safety cards');
      assert.equal(before.overflow, false, 'Horizontal page overflow');
      if (width === 320) {
        const scenarios = await page.evaluate(() => {
          const panel = window.testPanel;
          const card = window.testScene.querySelector('[data-route="/dashboard-zont"]');
          const flame = card.querySelector('.boiler-flame');
          const observed = (pressure, main, reserve, mainError, reserveError) => {
            panel.hass = {...panel.hass, states: {...panel.hass.states,
              'sensor.heating_pressure': {state: pressure},
              'binary_sensor.main': {state: main},
              'binary_sensor.reserve': {state: reserve},
              'sensor.main_error': {state: mainError},
              'sensor.reserve_error': {state: reserveError},
            }};
            return [card.classList[1], flame.dataset.active, card.querySelector('span').textContent,
              getComputedStyle(flame).color, flame.getAttribute('aria-label')];
          };
          const ok = 'Ошибок нет';
          return [
            observed('1,6', 'off', 'off', ok, ok),
            observed('1.59', 'off', 'on', ok, ok),
            observed('1.5', 'off', 'off', ok, 'F.28'),
            observed('unavailable', 'on', 'off', 'F.22', ok),
            observed('2.1', 'unavailable', 'off', ok, 'unknown'),
            observed('2.1x', 'off', 'off', ok, ok),
          ];
        });
        const red = 'rgb(229, 57, 53)';
        const grey = 'rgb(133, 146, 155)';
        assert.deepEqual(scenarios, [
          ['green', 'false', 'Ожидание', grey, 'Котлы в ожидании'],
          ['orange', 'true', 'Давление 1,59 бар', red, 'Котёл активен'],
          ['red', 'false', 'Ошибка резервного', grey, 'Котлы в ожидании'],
          ['red', 'true', 'Ошибка основного', red, 'Котёл активен'],
          ['grey', 'false', 'Нет данных', grey, 'Активность котлов неизвестна'],
          ['grey', 'false', 'Нет данных', grey, 'Котлы в ожидании'],
        ]);
      }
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
