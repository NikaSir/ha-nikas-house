// Run with Playwright installed: node scripts/check_house_geometry.cjs
const { chromium, webkit } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const {version: integrationVersion} = require('../custom_components/nikas_house/manifest.json');
const {ui_version: uiVersion} = require('../.nikas-ui-standard.json');
const bundle = fs.readFileSync(path.join(__dirname, '../custom_components/nikas_house/frontend/dist/nikas-house-overview.js'), 'utf8');
const tabs = [
  {id:'home', label:'Дом', path:'/dashboard-house-v13/home'},
  {id:'rooms', label:'Помещения', path:'/dashboard-rooms-v11/rooms'},
  {id:'actions', label:'Действия', path:'/dashboard-actions/home'},
  {id:'infrastructure', label:'Инфра', path:'/dashboard-infrastructure/overview'},
];
const wideNavigationWidth = 940;

(async () => {
  const browserType = process.env.HOUSE_BROWSER === 'webkit' ? webkit : chromium;
  const browser = await browserType.launch({headless: true, executablePath: process.env.HOUSE_BROWSER_EXECUTABLE});
  try {
    const sizes = [
      [320,700], [359,700], [360,700], [430,932], [932,430], [768,1024], [1024,768],
      [1440,900,1440 - wideNavigationWidth + 1], [1440,900,1440 - wideNavigationWidth],
      [1440,900,1440 - wideNavigationWidth - 1],
      [1440,900,256], [1440,900,56], [1920,1080,56],
    ];
    for (const [width, height, sidebar = 0] of sizes) {
      const panelWidth = width - sidebar;
      const wide = panelWidth >= wideNavigationWidth;
      const page = await browser.newPage({viewport: {width, height}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setContent(`<style>html,body{margin:0;height:100%;--paper-font-body1_-_font-family:"DejaVu Sans",sans-serif}
        body{display:grid;grid-template-columns:${sidebar}px minmax(0,1fr)}
        ha-panel,ha-card{display:block;position:relative;min-width:0}</style><aside></aside><ha-panel></ha-panel>`);
      await page.evaluate(() => {
        customElements.define('ha-card', class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({mode:'open'}).innerHTML = '<style>:host{display:block}</style><slot></slot>';
          }
        });
      });
      await page.addScriptTag({content: bundle});
      await page.evaluate(({integrationVersion, tabs}) => {
        const panel = document.createElement('nikas-house-panel');
        document.querySelector('ha-panel').append(panel);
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
        }, routes: {water: '/dashboard-water', heating: '/dashboard-zont'}}, tabs}};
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
      }, {integrationVersion, tabs});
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
      const expectedFontSize = wide ? 11 : Math.max(11, Math.min(14, 11 + (panelWidth - 320) * 3 / 110));
      assert.ok(Math.abs(versionLabel.fontSize - expectedFontSize) < 0.02);
      assert.equal(versionLabel.fontWeight, '500');
      assert.equal(versionLabel.stable, true, 'Version updates must preserve the title node');
      const before = await page.evaluate(() => {
        const root = window.testPanel.shadowRoot;
        const hero = root.querySelector('nikas-house-main-hero');
        const scene = hero.shadowRoot.querySelector('.hero');
        const refresh = root.querySelector('#refresh');
        const [current, alternate] = root.querySelectorAll('nav .tab');
        const tabFill = getComputedStyle(current).backgroundColor;
        const darkColor = getComputedStyle(refresh).color;
        const darkBackground = getComputedStyle(refresh).backgroundColor;
        if (tabFill === getComputedStyle(alternate).backgroundColor) {
          throw new Error('Current tab has no distinct fill in dark mode');
        }
        window.testPanel.hass = {...window.testPanel.hass, themes: {darkMode: false}};
        if (tabFill === getComputedStyle(current).backgroundColor) {
          throw new Error('Current tab fill does not adapt to light mode');
        }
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
      console.log(width, height, {sidebar, ...before});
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
      const navigation = await page.evaluate(() => {
        const root = window.testPanel.shadowRoot;
        const nav = root.querySelector('nav');
        const rect = element => element.getBoundingClientRect().toJSON();
        const items = [...nav.querySelectorAll('button')];
        return {
          active: items.filter(item => item.getAttribute('aria-current') === 'page').map(item => item.textContent.trim()),
          labels: items.map(item => item.textContent.trim()),
          boxes: items.map(rect),
          clipped: items.flatMap(item => {
            const label = item.querySelector('span');
            return label.scrollWidth > label.clientWidth + 1
              ? [`${label.textContent} ${label.scrollWidth}/${label.clientWidth}px`] : [];
          }),
          colors: items.map(item => getComputedStyle(item).backgroundColor),
          inHeader: nav.parentElement === root.querySelector('.header-frame'),
          navCount: root.querySelectorAll('nav').length,
          frame: rect(root.querySelector('.header-frame')),
          work: rect(root.querySelector('.work-content')),
          host: rect(document.querySelector('ha-panel')),
        };
      });
      assert.equal(navigation.navCount, 1);
      assert.equal(navigation.inHeader, wide, `Navigation placement at host width ${panelWidth}px`);
      assert.deepEqual(navigation.labels, tabs.map(tab => tab.label));
      assert.deepEqual(navigation.active, ['Дом']);
      assert.deepEqual(navigation.clipped, [], `Tab labels clipped at host width ${panelWidth}px`);
      assert.notEqual(navigation.colors[0], navigation.colors[1], 'The current destination has a distinct fill');
      for (const box of navigation.boxes) {
        assert.ok(Math.abs(box.width - navigation.boxes[0].width) <= 1, 'Unequal navigation targets');
        assert.equal(box.height, wide ? 44 : 52);
        assert.ok(box.left >= navigation.host.left - 1 && box.right <= navigation.host.right + 1);
      }
      if (wide) {
        assert.ok(Math.abs(navigation.frame.left - navigation.work.left) <= 1);
        assert.ok(Math.abs(navigation.frame.right - navigation.work.right) <= 1);
        assert.equal(before.footer.height, 0);
      } else {
        assert.equal(before.footer.height, 64);
      }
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
        const grey = 'rgb(98, 97, 95)';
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

      if (width === 1440 && sidebar === 256) {
        const roomsTab = page.getByRole('button', {name:'Помещения', exact:true});
        await page.keyboard.press('Tab');
        await roomsTab.focus();
        await page.evaluate(() => {
          const root = window.testPanel.shadowRoot;
          window.adaptiveNavigation = {nav: root.querySelector('nav'), tab: root.activeElement};
        });
        for (const [nextSidebar, parent] of [[1440 - wideNavigationWidth + 1, '.bottom'], [56, '.header-frame']]) {
          await page.evaluate(value => {
            document.body.style.gridTemplateColumns = `${value}px minmax(0,1fr)`;
          }, nextSidebar);
          await page.waitForFunction(selector => window.testPanel.shadowRoot.querySelector(`${selector} nav`), parent);
          const focus = await page.evaluate(async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const root = window.testPanel.shadowRoot;
            const {nav, tab} = window.adaptiveNavigation;
            return {
              sameNavigation: root.querySelector('nav') === nav,
              sameFocus: root.activeElement === tab,
              visibleFocus: tab.matches(':focus-visible'),
            };
          });
          assert.deepEqual(focus, {sameNavigation:true, sameFocus:true, visibleFocus:true});
          assert.deepEqual(errors, [], 'Resizing the HA host must not generate a ResizeObserver loop error');
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
