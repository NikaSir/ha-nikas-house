// Run with Playwright installed: node scripts/check_house_geometry.cjs
const { chromium, webkit } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const {version: integrationVersion} = require('../custom_components/nikas_house/manifest.json');
const {ui_version: uiVersion} = require('../.nikas-ui-standard.json');
const bundle = fs.readFileSync(path.join(__dirname, '../custom_components/nikas_house/frontend/dist/nikas-house-overview.js'), 'utf8');
const tabs = [
  {id:'home', label:'Обзор', path:'/dashboard-house-v13/home'},
  {id:'rooms', label:'Помещения', path:'/dashboard-rooms-v11/rooms'},
  {id:'telemetry', label:'Телеметрия', path:'/dashboard-house-v13/telemetry'},
  {id:'statistics', label:'Статистика', path:'/dashboard-house-v13/statistics'},
  {id:'settings', label:'Настройки', path:'/dashboard-house-v13/settings'},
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
      [1280,720,256], [1440,900,256], [1440,900,56], [1920,1080,56],
    ];
    for (const [width, height, sidebar = 0] of sizes) {
      const panelWidth = width - sidebar;
      const wide = panelWidth >= wideNavigationWidth;
      const page = await browser.newPage({viewport: {width, height}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://house.test/**', route => route.fulfill({contentType:'text/html', body:'<!doctype html>'}));
      await page.goto('https://house.test/dashboard-house-v13/home');
      await page.setContent(`<!doctype html><style>html,body{margin:0;height:100%;--paper-font-body1_-_font-family:"DejaVu Sans",sans-serif}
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
            main_modulation: 'sensor.main_modulation',
            main_online: 'binary_sensor.main_online',
            reserve_relay: 'binary_sensor.reserve_relay_8',
            main_temp: 'sensor.main_temperature',
            reserve_temp: 'sensor.reserve_temperature',
            pressure: 'sensor.heating_pressure',
            main_error: 'sensor.main_error',
            reserve_error: 'sensor.reserve_error',
          }
        }, routes: {water: '/dashboard-water', heating: '/dashboard-zont', history: '/history',
          actions: '/dashboard-actions/home', infrastructure: '/dashboard-infrastructure/overview'}}, tabs}};
        panel.hass = {themes: {darkMode: true}, states: {
          'binary_sensor.front_window': {state:'off'},
          'climate.current': {state:'heat', attributes:{hvac_action:'heating'}},
          'sensor.drinking_water': {state:'2.9'},
          'sensor.irrigation': {state:'0'},
          'binary_sensor.main': {state:'off'},
          'binary_sensor.reserve': {state:'on'},
          'sensor.main_modulation': {state:'30', attributes:{unit_of_measurement:'%'}, last_reported:new Date().toISOString()},
          'binary_sensor.main_online': {state:'on'},
          'binary_sensor.reserve_relay_8': {state:'off'},
          'sensor.main_temperature': {state:'44'},
          'sensor.reserve_temperature': {state:'42'},
          'sensor.heating_pressure': {state:'2.1'},
          'sensor.main_error': {state:'Ошибок нет'},
          'sensor.reserve_error': {state:'Ошибок нет'},
        }};
        window.testPanel = panel;
      }, {integrationVersion, tabs});
      await page.waitForTimeout(100);
      const versionLabel = await page.evaluate(({integrationVersion, uiVersion, wide}) => {
        const panel = window.testPanel;
        const label = panel.shadowRoot.getElementById('header-version');
        const text = label.innerText;
        const range = document.createRange();
        range.selectNodeContents(label);
        const textBounds = range.getBoundingClientRect();
        const bounds = label.getBoundingClientRect();
        const style = getComputedStyle(label);
        const panelConfig = panel.panel.config;
        panel.panel = {config: {...panelConfig, integration_version: null}};
        const fallback = label.innerText;
        panel.panel = {config: panelConfig};
        return {
          text, expected: wide ? `UI v${uiVersion} / ${integrationVersion}` : `UI v${uiVersion}`,
          fallback, expectedFallback: wide ? `UI v${uiVersion} / —` : `UI v${uiVersion}`,
          settingsVersion: panel.shadowRoot.getElementById('settings-integration-version').textContent,
          clipped: textBounds.left < bounds.left - 1 || textBounds.right > bounds.right + 1,
          textWidth: textBounds.width,
          availableWidth: bounds.width,
          fontFamily: style.fontFamily,
          fontSize: parseFloat(style.fontSize),
          fontWeight: style.fontWeight,
          stable: panel.shadowRoot.getElementById('header-version') === label,
        };
      }, {integrationVersion, uiVersion, wide});
      assert.equal(versionLabel.text, versionLabel.expected);
      assert.equal(versionLabel.fallback, versionLabel.expectedFallback);
      assert.equal(versionLabel.settingsVersion, integrationVersion);
      assert.equal(
        versionLabel.clipped,
        false,
        `Visible version must fit at ${width}px: ${versionLabel.textWidth}px in ${versionLabel.availableWidth}px, ${versionLabel.fontSize}px ${versionLabel.fontFamily}`,
      );
      const expectedFontSize = wide ? 11 : Math.max(11, Math.min(14, 11 + (panelWidth - 320) * 3 / 110));
      assert.ok(Math.abs(versionLabel.fontSize - expectedFontSize) < 0.02);
      assert.equal(versionLabel.fontWeight, '500');
      assert.equal(versionLabel.stable, true, 'Version updates must preserve the title node');
      const actions = await page.evaluate(() => {
        const root = window.testPanel.shadowRoot;
        const frame = root.querySelector('.header-frame');
        const menu = root.getElementById('menu');
        const heading = root.getElementById('heading');
        const refresh = root.getElementById('refresh');
        const bounds = element => element.getBoundingClientRect().toJSON();
        const padding = getComputedStyle(frame);
        const resting = bounds(refresh);
        const refreshStates = ['busy', 'success', 'error'].map(state => {
          refresh.className = `rail ${state}`;
          refresh.disabled = state === 'busy';
          return bounds(refresh);
        });
        refresh.className = 'rail';
        refresh.disabled = false;
        return {
          frame: bounds(frame), menu: bounds(menu), heading: bounds(heading), refresh: resting,
          paddingLeft: parseFloat(padding.paddingLeft), paddingRight: parseFloat(padding.paddingRight),
          refreshStates,
        };
      });
      const near = (a, b) => Math.abs(a - b) <= 1;
      const {frame, menu, heading, refresh, paddingLeft, paddingRight, refreshStates} = actions;
      for (const action of [menu, refresh]) {
        assert.ok(near(action.width, 44) && near(action.height, 44), 'Header action must be 44 × 44 CSS px');
        assert.ok(near(action.top + action.height / 2, heading.top + heading.height / 2),
          'Header actions and title must share one vertical center');
      }
      assert.ok(near(refresh.right, frame.right - paddingRight), 'Refresh must align to the right frame inset');
      if (wide) {
        assert.ok(near(refresh.left - menu.right, 12), 'Desktop header actions must keep their 12px gap');
      } else {
        assert.ok(near(menu.left, frame.left + paddingLeft), 'Menu must align to the left frame inset');
        const leftGap = heading.left - menu.right;
        const rightGap = refresh.left - heading.right;
        assert.ok(leftGap >= 4 && rightGap >= 4 && near(leftGap, rightGap),
          `Compact title gaps must match at ${panelWidth}px: ${leftGap}/${rightGap}px`);
      }
      for (const state of refreshStates) {
        assert.ok(['left', 'top', 'width', 'height'].every(key => near(state[key], refresh[key])),
          'Refresh must not move during loading or result feedback');
      }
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
        const reserve = heatingCard.querySelector('.boiler-reserve');
        const detail = windowCard.querySelector('em');
        if (detail.textContent !== '1 без данных' || !windowCard.classList.contains('orange')) {
          throw new Error('Partial window coverage is not visible');
        }
        if (!waterCard.classList.contains('green') || !waterCard.textContent.includes('2,90 бар')) {
          throw new Error('Drinking-water pressure was not rendered');
        }
        if (!heatingCard.classList.contains('green') || !heatingCard.textContent.includes('Основной · 44 °C')
            || flame.hidden || flame.getAttribute('icon') !== 'mdi:fire'
            || getComputedStyle(flame).color !== 'rgb(167, 75, 11)'
            || !reserve.hidden || reserve.getAttribute('icon') !== 'mdi:flash') {
          throw new Error('Gas modulation must show only the orange flame when the reserve relay is off');
        }
        if (detail.getBoundingClientRect().bottom > windowCard.getBoundingClientRect().bottom + 1) {
          throw new Error('Availability caption falls outside the window card');
        }
        window.testWindowCard = windowCard;
        window.testWaterCard = waterCard;
        const rect = el => el.getBoundingClientRect().toJSON();
        const viewport = root.querySelector('.canvas-viewport');
        const photo = scene.querySelector('.house-scene');
        const photoBounds = rect(photo);
        const infoBottom = Math.max(...[...scene.querySelectorAll('.info-card')].map(card => rect(card).bottom));
        const zones = [...photo.querySelectorAll('.zone')].map(rect);
        const callouts = [...photo.querySelectorAll('.callout')].map(rect);
        const railCards = selector => [...scene.querySelectorAll(selector)].map(rect);
        return {
          header:rect(root.querySelector('.header')),footer:rect(root.querySelector('.bottom')),
          viewport:rect(viewport),scene:rect(scene),scrollHeight:viewport.scrollHeight,
          photo:photoBounds,photoFit:getComputedStyle(photo).backgroundSize.split(',').at(-1).trim(),
          infoBottom,zones,callouts,
          leftCards:railCards('.left-rail :is(.status-card,.info-card)'),
          rightCards:railCards('.right-rail :is(.info-card,.utility-card)'),
          utilities:rect(scene.querySelector('.utilities')),overflow:document.documentElement.scrollWidth > innerWidth,
        };
      });
      console.log(`${width}×${height}, sidebar ${sidebar}: photo ${before.photoFit} ${Math.round(before.photo.width)}×${Math.round(before.photo.height)}`);
      assert.equal(errors.length, 0, errors.join('\n'));
      assert.ok(before.scene.height > 100, 'House scene collapsed');
      assert.ok(before.scene.top >= before.header.bottom, 'Scene overlaps header');
      if (height <= 570) {
        assert.ok(before.scrollHeight > before.viewport.height, 'Short viewport must scroll the scene');
      } else {
        assert.ok(before.scene.bottom <= before.footer.top + 1, 'Scene overlaps footer');
      }
      if (wide && height >= 620) {
        const { photo, zones, callouts, leftCards, rightCards, viewport } = before;
        const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= 1, message);
        assert.equal(before.photoFit, 'contain');
        assert.ok(photo.height > 100, 'Desktop photo collapsed');
        close(photo.width, photo.height * 2 / 3, 'Desktop photo changes the source aspect ratio');
        assert.ok(photo.top >= viewport.top && photo.bottom <= viewport.bottom + 1, 'Photo is vertically clipped');
        assert.equal(leftCards.length, 7);
        assert.equal(rightCards.length, 6);
        assert.ok(leftCards.every(card => card.right < photo.left && card.bottom <= viewport.bottom + 1));
        assert.ok(rightCards.every(card => card.left > photo.right && card.bottom <= viewport.bottom + 1));
        const coordinates = [[182, 738, 170, 158], [112, 986, 260, 188], [724, 974, 128, 200]];
        for (const [index, [x, y, width, height]] of coordinates.entries()) {
          const zone = zones[index], label = callouts[index];
          close(zone.left, photo.left + x / 1024 * photo.width, 'Zone drifted horizontally');
          close(zone.top, photo.top + y / 1536 * photo.height, 'Zone drifted vertically');
          close(zone.width, width / 1024 * photo.width, 'Zone width does not follow the photo');
          close(zone.height, height / 1536 * photo.height, 'Zone height does not follow the photo');
          close(label.left + label.width / 2, zone.left + zone.width / 2, 'Callout drifted horizontally');
          assert.ok(Math.min(Math.abs(label.bottom - zone.top), Math.abs(label.top - zone.bottom)) <= 7,
            'Callout is detached from its zone');
          assert.ok(label.left >= photo.left && label.right <= photo.right && label.top >= photo.top && label.bottom <= photo.bottom,
            'Callout is clipped by the photo');
        }
      } else {
        assert.equal(before.photoFit, 'cover');
        assert.ok(before.callouts[0].top >= before.infoBottom, 'Window callout overlaps the compact information cards');
        assert.ok(before.utilities.top >= before.infoBottom, 'Utilities overlap the compact information cards');
      }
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
      assert.deepEqual(navigation.active, ['Обзор']);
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
      if (width === 430 || (width === 1440 && sidebar === 56)) {
        const panel = page.locator('nikas-house-panel');
        const activate = async (label, route) => {
          const button = panel.getByRole('button', {name: label, exact: true});
          await button.click();
          assert.equal(new URL(page.url()).pathname, `/dashboard-house-v13/${route}`);
          assert.equal(await button.getAttribute('aria-current'), 'page');
          return panel.locator(`[data-section="${route}"]`);
        };
        const telemetry = await activate('Телеметрия', 'telemetry');
        assert.equal(await telemetry.isVisible(), true);
        assert.equal(await telemetry.locator('[data-reading="water"]').textContent(), '2.9 бар');
        assert.equal(await telemetry.getByRole('link', {name: 'Инфраструктура'}).getAttribute('href'), '/dashboard-infrastructure/overview');
        assert.equal(await telemetry.getByRole('link', {name: 'Действия'}).getAttribute('href'), '/dashboard-actions/home');
        const statistics = await activate('Статистика', 'statistics');
        assert.equal(await statistics.isVisible(), true);
        assert.equal(await statistics.getByRole('link', {name: 'История Home Assistant'}).getAttribute('href'), '/history');
        const settings = await activate('Настройки', 'settings');
        assert.equal(await settings.isVisible(), true);
        await panel.evaluate(element => element._setTransform(1.25, 0, 0));
        await settings.getByRole('button', {name: 'Сбросить масштаб'}).click();
        assert.equal(await panel.evaluate(element => element._state.scale), 1);
        await page.goBack();
        assert.equal(await statistics.isVisible(), true);
        assert.equal(await panel.getByRole('button', {name: 'Статистика'}).getAttribute('aria-current'), 'page');
        await activate('Обзор', 'home');
        assert.equal(await panel.locator('nikas-house-main-hero').isVisible(), true);
      }
      if (width === 320) {
        const scenarios = await page.evaluate(() => {
          const panel = window.testPanel;
          const hero = panel.shadowRoot.querySelector('nikas-house-main-hero');
          const selector = '[data-route="/dashboard-zont"]';
          const card = hero.shadowRoot.querySelector(selector);
          const flame = card.querySelector('.boiler-flame');
          const reserve = card.querySelector('.boiler-reserve');
          const ok = 'Ошибок нет';
          const observed = (modulation, relay, {
            pressure = '2.1', mainError = ok, reserveError = ok, unit = '%',
            online = 'on', onlineRestored = false, mainRestored = false, reserveRestored = false,
            reportAge = 0, updateAge = null, reconnectAge = null,
          } = {}) => {
            const stamp = age => age === null ? undefined : new Date(Date.now() - age).toISOString();
            panel.hass = {...panel.hass, states: {...panel.hass.states,
              'sensor.heating_pressure': {state: pressure},
              'binary_sensor.main': {state: 'on'},
              'binary_sensor.reserve': {state: 'on'},
              'sensor.main_modulation': {state: modulation, attributes: {unit_of_measurement: unit, restored: mainRestored},
                last_reported: stamp(reportAge), last_updated: stamp(updateAge)},
              'binary_sensor.main_online': {state: online, attributes: {restored: onlineRestored}, last_changed: stamp(reconnectAge)},
              'binary_sensor.reserve_relay_8': {state: relay, attributes: {restored: reserveRestored}},
              'sensor.main_error': {state: mainError},
              'sensor.reserve_error': {state: reserveError},
            }};
            if (card !== hero.shadowRoot.querySelector(selector)
                || flame !== card.querySelector('.boiler-flame') || reserve !== card.querySelector('.boiler-reserve')) {
              throw new Error('The boiler status update replaced the heating card or its indicators');
            }
            return [card.classList[1], card.querySelector('span').textContent,
              getComputedStyle(flame).display !== 'none', getComputedStyle(reserve).display !== 'none'];
          };
          return [
            observed('0', 'off', {pressure: '1,6'}),
            observed('0,1', 'off'),
            observed('0', 'on'),
            observed('100', 'on'),
            observed('unavailable', 'on'),
            observed('25junk', 'off'),
            observed('-1', 'off'),
            observed('101', 'off'),
            observed('25', 'off', {unit: '°C'}),
            observed('25', 'off', {unit: null}),
            observed('25', 'on', {mainRestored: true}),
            observed('25', 'off', {online: 'off'}),
            observed('25', 'off', {onlineRestored: true}),
            observed('25', 'off', {reportAge: 121_000, updateAge: 122_000}),
            observed('25', 'off', {reportAge: null}),
            observed('25', 'off', {reportAge: null, updateAge: 10_000}),
            observed('25', 'off', {reportAge: 20_000, reconnectAge: 10_000}),
            observed('25', 'on', {reserveRestored: true}),
            observed('25', 'unknown'),
            observed('unknown', 'unavailable'),
            observed('0', 'on', {pressure: '1.59'}),
            observed('0', 'off', {pressure: '1.5', reserveError: 'F.28'}),
            observed('25', 'off', {pressure: 'unavailable', mainError: 'F.22'}),
            observed('0', 'off', {pressure: '2.1x'}),
            observed('0', 'off', {reserveError: 'unknown'}),
          ];
        });
        assert.deepEqual(scenarios, [
          ['green', 'Ожидание', false, false],
          ['green', 'Основной · 44 °C', true, false],
          ['green', 'Резервный · 42 °C', false, true],
          ['green', 'Оба котла активны', true, true],
          ['grey', 'Нет данных: eBUS', false, true],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, true],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['green', 'Основной · 44 °C', true, false],
          ['grey', 'Нет данных: eBUS', false, false],
          ['grey', 'Нет данных: реле № 8', true, false],
          ['grey', 'Нет данных: реле № 8', true, false],
          ['grey', 'Нет данных: eBUS и реле № 8', false, false],
          ['orange', 'Давление 1,59 бар', false, true],
          ['red', 'Ошибка резервного', false, false],
          ['red', 'Ошибка основного', true, false],
          ['grey', 'Нет данных', false, false],
          ['grey', 'Нет данных', false, false],
        ]);
      }
      if (width === 320 || width === 430) {
        const modulation = width === 320 ? '25' : '0';
        const receipts = await page.evaluate(async (modulation) => {
          const panel = window.testPanel;
          const hero = panel.shadowRoot.querySelector('nikas-house-main-hero');
          const card = hero.shadowRoot.querySelector('[data-route="/dashboard-zont"]');
          const capture = () => [card.querySelector('span').textContent, !card.querySelector('.boiler-flame').hidden];
          const requests = [];
          const aged = new Date(Date.now() - 180_000).toISOString();
          const attributes = {unit_of_measurement:'%'};
          const stream = (value) => ({state: value, attributes, last_updated: aged});
          panel.hass = {...panel.hass, states: {...panel.hass.states,
            'sensor.heating_pressure': {state:'2.1'},
            'sensor.main_error': {state:'Ошибок нет'},
            'sensor.reserve_error': {state:'Ошибок нет'},
            'binary_sensor.main_online': {state:'on'},
            'binary_sensor.reserve_relay_8': {state:'off'},
            'sensor.main_modulation': stream(modulation),
          }, callApi: async (method, path) => {
            requests.push([method, path]);
            return {state: modulation, attributes, last_reported:new Date().toISOString()};
          }};
          const beforeReceipt = capture();
          await new Promise(resolve => setTimeout(resolve, 0));
          const afterReceipt = capture();
          panel.hass = {...panel.hass, states: {...panel.hass.states, 'sensor.main_modulation': stream('30')}};
          const afterChange = capture();
          await new Promise(resolve => setTimeout(resolve, 0));
          return {beforeReceipt, afterReceipt, afterChange, requests};
        }, modulation);
        assert.deepEqual(receipts, {
          beforeReceipt: ['Нет данных: eBUS', false],
          afterReceipt: modulation === '0' ? ['Ожидание', false] : ['Основной · 44 °C', true],
          afterChange: ['Нет данных: eBUS', false],
          requests: [['GET', 'states/sensor.main_modulation']],
        });
      }
      if (width === 430) {
        const states = await page.evaluate(() => {
          const panel = window.testPanel;
          const hero = panel.shadowRoot.querySelector('nikas-house-main-hero');
          const root = hero.shadowRoot;
          const config = panel.panel.config;
          panel.panel = {config: {...config, hero: {...config.hero, entities: {
            ...config.hero.entities,
            weather: 'weather.test',
            safety: ['binary_sensor.perimeter'],
            cameras: ['camera.entrance', 'camera.garage'],
            access: {sectional: 'binary_sensor.gate', entrance: 'binary_sensor.door'},
          }}}};
          const responsiveCards = () => Object.fromEntries([
            ['.window-callout', 'windows'], ['.gate-callout', 'gate'], ['.door-callout', 'door'],
            ['.security-card', 'perimeter'], ['.cameras-card', 'cameras'],
          ].map(([selector, key]) => {
            const card = root.querySelector(selector);
            return [key, [getComputedStyle(card).backgroundColor, card.querySelector('span').textContent.trim().replace(/\s+/gu, ' ')]];
          }));
          const setStates = (windowState, gateState, doorState, alarmState, cameraState) => {
            panel.hass = {...panel.hass, states: {...panel.hass.states,
              'weather.test': {state: 'snowy', attributes: {temperature: -5.2, temperature_unit: '°C'}},
              'binary_sensor.front_window': {state: windowState},
              'binary_sensor.rear_window': {state: 'off'},
              'binary_sensor.gate': {state: gateState},
              'binary_sensor.door': {state: doorState},
              'binary_sensor.perimeter': {state: alarmState},
              'camera.entrance': {state: cameraState},
              'camera.garage': {state: 'idle'},
            }};
          };
          setStates('off', 'off', 'off', 'off', 'idle');
          const normal = responsiveCards();
          const gate = root.querySelector('.gate-callout');
          const passive = [...root.querySelectorAll('.weather-card,.info-card.blue')].map(card => getComputedStyle(card).backgroundColor);
          setStates('on', 'on', 'on', 'on', 'unavailable');
          const active = responsiveCards();
          setStates('unavailable', 'unavailable', 'unknown', 'unknown', 'unavailable');
          const missing = responsiveCards();
          return {normal, active, missing, passive, stable: gate === root.querySelector('.gate-callout')};
        });
        const green = 'rgb(228, 242, 230)';
        const yellow = 'rgb(255, 241, 198)';
        const pink = 'rgb(252, 230, 237)';
        assert.deepEqual(states.passive, Array(2).fill('rgb(231, 243, 253)'));
        assert.deepEqual(Object.values(states.normal).map(([fill]) => fill), Array(5).fill(green));
        assert.deepEqual(states.normal.windows, [green, 'Все закрыты']);
        assert.deepEqual(states.normal.gate, [green, 'Закрыты']);
        assert.deepEqual(states.normal.door, [green, 'Закрыта']);
        assert.deepEqual(states.active.windows, [yellow, '1 открыто']);
        assert.deepEqual(states.active.gate, [yellow, 'Открыты']);
        assert.deepEqual(states.active.door, [yellow, 'Открыта']);
        assert.deepEqual(Object.values(states.active).slice(3).map(([fill]) => fill), [pink, pink]);
        assert.deepEqual(Object.values(states.missing).map(([fill]) => fill), Array(5).fill(pink));
        assert.match(states.missing.windows[1], /1 без данных/u);
        assert.deepEqual(states.missing.gate, [pink, 'Нет данных']);
        assert.deepEqual(states.missing.door, [pink, 'Нет данных']);
        assert.equal(states.stable, true, 'An access sensor update replaced its callout');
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
          recovered:window.testWindowCard.classList.contains('green') && window.testWindowCard.querySelector('em').textContent === 'открыто',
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
