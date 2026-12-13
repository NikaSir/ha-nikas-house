(() => {
  const BOOTSTRAP_KEY = "__nikas_house_navigation_v1_0_3_beta006_b001";
  if (window[BOOTSTRAP_KEY]) return;
  window[BOOTSTRAP_KEY] = true;

  function sameOriginNavigationPath(path) {
    if (typeof path !== "string" || !path.startsWith("/")) return null;
    try {
      const target = new URL(path, window.location.origin);
      if (target.origin !== window.location.origin) return null;
      return `${target.pathname}${target.search}${target.hash}`;
    } catch (_error) {
      return null;
    }
  }

  function navigate(path) {
    const target = sameOriginNavigationPath(path);
    if (!target) return false;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (current === target) return true;
    window.history.pushState(null, "", target);
    window.dispatchEvent(new Event("location-changed"));
    return true;
  }

  // Navigation only: never inject, replace or hide legacy YAML dashboard DOM.
  window.NikasHouseNavigation = Object.freeze({
    contractVersion: "1.3",
    navigate,
  });
})();
const ELEMENT_NAME = "nikas-house-main-hero";
const DEFAULT_ASSET = "/nikas_house/frontend/assets/house-hero-photo-day-v3.webp?build=v1_0_0_b001";
const GLOBAL_TABBAR_ID = "nikas-house-global-tabbar";
const BAD_STATES = new Set(["unknown", "unavailable", "none", "null", ""]);
const PHOTO_WIDTH = 1024;
const PHOTO_HEIGHT = 1536;
const PHOTO_ZONES = {
  window: { x: 182, y: 738, width: 170, height: 158 },
  gate: { x: 112, y: 986, width: 260, height: 188 },
  door: { x: 724, y: 974, width: 128, height: 200 },
};
const MODULATION_MAX_AGE_MS = 120_000;
const MODULATION_POLL_INTERVAL_MS = 60_000;

const WEATHER_LABELS = {
  sunny: "Ясно",
  "clear-night": "Ясно",
  partlycloudy: "Переменная облачность",
  cloudy: "Облачно",
  rainy: "Дождь",
  pouring: "Ливень",
  snowy: "Снег",
  fog: "Туман",
  windy: "Ветрено",
  lightning: "Гроза",
  "lightning-rainy": "Гроза с дождём",
};

const WEATHER_ICONS = {
  sunny: "mdi:weather-sunny",
  "clear-night": "mdi:weather-night",
  partlycloudy: "mdi:weather-partly-cloudy",
  cloudy: "mdi:weather-cloudy",
  rainy: "mdi:weather-rainy",
  pouring: "mdi:weather-pouring",
  snowy: "mdi:weather-snowy",
  fog: "mdi:weather-fog",
  windy: "mdi:weather-windy",
  lightning: "mdi:weather-lightning",
  "lightning-rainy": "mdi:weather-lightning-rainy",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function numeric(value) {
  const parsed = Number.parseFloat(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function decimalValue(value) {
  const raw = String(value ?? "").trim();
  return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw) ? numeric(raw) : null;
}

function boilerFault(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (BAD_STATES.has(raw)) return null;
  return !["ошибок нет", "no errors", "0"].includes(raw);
}

function reportTime(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sameTreeShape(current, desired) {
  if (!current || !desired || current.nodeType !== desired.nodeType) return false;
  if (current.nodeType === Node.ELEMENT_NODE && current.tagName !== desired.tagName) return false;
  if (current.childNodes.length !== desired.childNodes.length) return false;
  for (let index = 0; index < current.childNodes.length; index += 1) {
    if (!sameTreeShape(current.childNodes[index], desired.childNodes[index])) return false;
  }
  return true;
}

function syncTree(current, desired) {
  if (current.nodeType === Node.TEXT_NODE || current.nodeType === Node.COMMENT_NODE) {
    if (current.nodeValue !== desired.nodeValue) current.nodeValue = desired.nodeValue;
    return;
  }
  if (current.nodeType === Node.ELEMENT_NODE) {
    for (const attribute of [...current.attributes]) {
      if (!desired.hasAttribute(attribute.name)) current.removeAttribute(attribute.name);
    }
    for (const attribute of [...desired.attributes]) {
      if (current.getAttribute(attribute.name) !== attribute.value) {
        current.setAttribute(attribute.name, attribute.value);
      }
    }
  }
  for (let index = 0; index < current.childNodes.length; index += 1) {
    syncTree(current.childNodes[index], desired.childNodes[index]);
  }
}

function commitStableMarkup(root, markup) {
  if (typeof document === "undefined" || typeof document.createElement !== "function" || typeof Node === "undefined") {
    root.innerHTML = markup;
    return true;
  }
  const template = document.createElement("template");
  template.innerHTML = markup;
  const current = [...root.childNodes];
  const desired = [...template.content.childNodes];
  const compatible = current.length === desired.length && current.every((node, index) => sameTreeShape(node, desired[index]));
  if (!compatible) {
    root.replaceChildren(template.content.cloneNode(true));
    return true;
  }
  current.forEach((node, index) => syncTree(node, desired[index]));
  return false;
}

class NikasHouseHero extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = null;
    this._hass = null;
    this._modulationReport = null;
    this._timer = null;
    this._fitFrame = null;
    this._boundViewportFit = () => this._scheduleViewportFit();
  }

  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("nikas-house-main-hero requires a config object");
    this._config = config;
    this.toggleAttribute("standalone", config.standalone === true);
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this.toggleAttribute("dark", Boolean(hass?.themes?.darkMode));
    this._render();
  }

  getCardSize() { return 9; }

  connectedCallback() {
    if (!this._timer) this._timer = window.setInterval(() => this._render(), 60_000);
    window.addEventListener?.("resize", this._boundViewportFit, { passive: true });
    window.visualViewport?.addEventListener?.("resize", this._boundViewportFit, { passive: true });
    this._scheduleViewportFit();
  }

  disconnectedCallback() {
    if (this._timer) window.clearInterval(this._timer);
    this._timer = null;
    window.removeEventListener?.("resize", this._boundViewportFit);
    window.visualViewport?.removeEventListener?.("resize", this._boundViewportFit);
    if (this._fitFrame !== null) {
      (window.cancelAnimationFrame || window.clearTimeout)(this._fitFrame);
      this._fitFrame = null;
    }
  }

  _scheduleViewportFit() {
    if (!this.isConnected || typeof document === "undefined") return;
    if (this._fitFrame !== null) {
      (window.cancelAnimationFrame || window.clearTimeout)(this._fitFrame);
    }
    const schedule = window.requestAnimationFrame || ((callback) => window.setTimeout(callback, 0));
    this._fitFrame = schedule(() => {
      this._fitFrame = null;
      this._fitViewport();
    });
  }

  _fitViewport() {
    if (this._config?.standalone === true) return;
    const hero = this.shadowRoot?.querySelector(".hero");
    const tabBar = document.getElementById(GLOBAL_TABBAR_ID);
    if (!hero || !tabBar || typeof hero.getBoundingClientRect !== "function" || typeof tabBar.getBoundingClientRect !== "function") {
      return;
    }
    const top = hero.getBoundingClientRect().top;
    const bottom = tabBar.getBoundingClientRect().top;
    const available = Math.floor(bottom - top);
    if (!Number.isFinite(available) || available <= 0) return;
    const value = `${available}px`;
    if (this.style.getPropertyValue("--house-hero-available-height") !== value) {
      this.style.setProperty("--house-hero-available-height", value);
    }
  }

  _entity(id) { return id && this._hass?.states?.[id] ? this._hass.states[id] : null; }
  _state(id) { return this._entity(id)?.state ?? "unknown"; }
  _available(id) { return !BAD_STATES.has(String(this._state(id)).toLowerCase()); }

  _summary(ids, activeWhen, knownWhen) {
    const source = new Set(Array.isArray(ids) ? ids : []);
    let active = 0;
    let available = 0;
    for (const id of source) {
      const entity = this._entity(id);
      if (!entity || !knownWhen(entity)) continue;
      available += 1;
      if (activeWhen(entity)) active += 1;
    }
    const missing = source.size - available;
    const tone = available === 0 ? "grey" : missing > 0 ? "orange" : active > 0 ? "yellow" : "green";
    return {
      active,
      available,
      missing,
      tone,
      value: available > 0 ? String(active) : "—",
      detail: missing > 0 ? `${missing} без данных` : available === 0 ? "Нет данных" : "",
    };
  }

  _binarySummary(ids) {
    return this._summary(ids, (entity) => entity.state === "on", (entity) => ["on", "off"].includes(entity.state));
  }

  _climate(ids) {
    return this._summary(
      ids,
      (entity) => ["heating", "cooling"].includes(entity.attributes?.hvac_action),
      (entity) => !BAD_STATES.has(String(entity.state ?? "").toLowerCase()),
    );
  }

  _security(ids) {
    const status = this._binarySummary(ids);
    if (status.active > 0) return { label: `Тревога ${status.active}`, detail: status.detail, tone: "red", icon: "mdi:shield-alert" };
    if (status.available === 0) return { label: "Нет данных", detail: status.detail, tone: "grey", icon: "mdi:shield-alert-outline" };
    if (status.missing > 0) return { label: "Внимание", detail: status.detail, tone: "orange", icon: "mdi:shield-alert-outline" };
    return { label: "В норме", tone: "green", icon: "mdi:shield-check" };
  }

  _power(ids) {
    const values = (Array.isArray(ids) ? ids : []).map((id) => numeric(this._state(id)));
    if (values.length !== 3 || values.some((value) => value === null)) {
      return { label: "Нет данных", tone: "grey", detail: "Фазы недоступны", icon: "mdi:home-lightning-bolt-outline" };
    }
    const min = Math.min(...values);
    const max = Math.max(...values);
    // These three phases are measured before the LIDER PS7500W-30
    // stabilizers. Evaluate them against the stabilizer passport, not the
    // downstream ГОСТ voltage-quality policy.
    let label = "В норме";
    let tone = "green";
    if (min < 125 || max > 275) { label = "Авария"; tone = "red"; }
    else if (min < 150 || max > 265) { label = "Рабочий предел"; tone = "orange"; }
    return { label, tone, detail: `${min.toFixed(0)}–${max.toFixed(0)} В`, icon: "mdi:home-lightning-bolt" };
  }

  _water(id) {
    const pressure = decimalValue(this._state(id));
    if (pressure === null) return { label: "Нет данных", tone: "grey" };
    if (pressure === 0) return { label: "Нет давления", tone: "red" };
    const label = `${pressure.toFixed(2).replace(".", ",")} бар`;
    return { label, tone: pressure >= 2.4 && pressure <= 3.1 ? "green" : "orange" };
  }

  _internet(id) {
    const state = this._state(id);
    if (state === "on") return { label: "Доступен", tone: "green", detail: "", icon: "mdi:web" };
    if (state === "off") return { label: "Нет связи", tone: "red", detail: "Проверить WAN", icon: "mdi:web-off" };
    return { label: "Нет данных", tone: "grey", detail: "Статус неизвестен", icon: "mdi:web-off" };
  }

  _pollModulationReport(entityId, now) {
    const hass = this._hass;
    if (!this.isConnected || typeof hass?.callApi !== "function") return;
    if (this._modulationReport?.entityId !== entityId) {
      this._modulationReport = { entityId, requestedAt: -Infinity, pending: false, state: null, reportedAt: 0 };
    }
    const report = this._modulationReport;
    if (report.pending || now - report.requestedAt < MODULATION_POLL_INTERVAL_MS) return;
    report.requestedAt = now;
    report.pending = true;
    Promise.resolve()
      .then(() => hass.callApi("GET", `states/${encodeURIComponent(entityId)}`))
      .then((reading) => {
        const valid = reading?.attributes?.unit_of_measurement === "%" && !reading.attributes.restored;
        report.state = valid ? reading.state : null;
        report.reportedAt = valid ? reportTime(reading.last_reported) : 0;
      }, () => {})
      .finally(() => {
        report.pending = false;
        if (this._modulationReport === report && this.isConnected) this._render();
      });
  }

  _hasFreshModulation(entityId, source, online) {
    const now = Date.now();
    const minimum = Math.max(now - MODULATION_MAX_AGE_MS, reportTime(online?.last_changed));
    const updated = reportTime(source.last_updated);
    const reported = reportTime(source.last_reported);
    const fresh = (time) => time >= minimum && time <= now;
    if (fresh(reported)) return true;

    // The frontend state stream can omit unchanged reports. A GET confirms
    // the current reading only if its value still agrees with the stream.
    this._pollModulationReport(entityId, now);
    const receipt = this._modulationReport;
    return fresh(updated) || (receipt?.entityId === entityId && receipt.state === source.state &&
      receipt.reportedAt >= updated && fresh(receipt.reportedAt));
  }

  _heating(cfg = {}) {
    const mainSource = this._entity(cfg.main_modulation);
    const online = this._entity(cfg.main_online);
    const connected = !cfg.main_online || (online?.state === "on" && !online.attributes?.restored);
    const modulation = connected && mainSource?.attributes?.unit_of_measurement === "%" && !mainSource.attributes.restored
      ? decimalValue(mainSource.state) : null;
    const modulationKnown = modulation !== null && modulation >= 0 && modulation <= 100
      && this._hasFreshModulation(cfg.main_modulation, mainSource, online);
    const reserveSource = this._entity(cfg.reserve_relay);
    const relay = reserveSource?.attributes?.restored ? null : reserveSource?.state;
    const relayKnown = relay === "on" || relay === "off";
    const mainActive = modulationKnown && modulation > 0;
    const reserveActive = relay === "on";
    const activity = { mainActive, reserveActive };
    const pressure = decimalValue(this._state(cfg.pressure));
    const mainFault = boilerFault(this._state(cfg.main_error));
    const reserveFault = boilerFault(this._state(cfg.reserve_error));

    if (mainFault || reserveFault) {
      const detail = mainFault && reserveFault
        ? "Ошибки котлов"
        : mainFault ? "Ошибка основного" : "Ошибка резервного";
      return { ...activity, tone: "red", detail };
    }
    if (pressure !== null && pressure < 1.6) {
      return { ...activity, tone: "orange", detail: `Давление ${String(pressure).replace(".", ",")} бар` };
    }
    if (pressure === null || mainFault === null || reserveFault === null) {
      return { ...activity, tone: "grey", detail: "Нет данных" };
    }
    if (!modulationKnown || !relayKnown) {
      const missing = [];
      if (!modulationKnown) missing.push("eBUS");
      if (!relayKnown) missing.push("реле № 8");
      return { ...activity, tone: "grey", detail: `Нет данных: ${missing.join(" и ")}` };
    }
    if (mainActive && reserveActive) return { ...activity, tone: "green", detail: "Оба котла активны" };
    if (!mainActive && !reserveActive) return { ...activity, tone: "green", detail: "Ожидание" };
    const name = mainActive ? "Основной" : "Резервный";
    const temperature = numeric(this._state(mainActive ? cfg.main_temp : cfg.reserve_temp));
    const detail = temperature === null ? name : `${name} · ${temperature.toFixed(0)} °C`;
    return { ...activity, tone: "green", detail };
  }

  _weather(id) {
    const entity = this._entity(id);
    if (!entity || BAD_STATES.has(String(entity.state).toLowerCase())) return { label: "—", detail: "Нет данных", icon: "mdi:weather-cloudy", tone: "grey" };
    const temperature = numeric(entity.attributes?.temperature);
    const unit = entity.attributes?.temperature_unit || this._hass?.config?.unit_system?.temperature;
    const reading = temperature?.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace("-", "−");
    return {
      label: temperature === null ? "—" : `${reading}${unit ? ` ${unit}` : "°"}`,
      detail: WEATHER_LABELS[entity.state] ?? entity.state,
      icon: WEATHER_ICONS[entity.state] ?? "mdi:weather-partly-cloudy",
      tone: "blue",
    };
  }

  _camera(ids) {
    const total = Array.isArray(ids) ? ids.length : 0;
    const ok = (Array.isArray(ids) ? ids : []).filter((id) => this._available(id)).length;
    if (total === 0) return { label: "—", detail: "Нет данных", tone: "grey", icon: "mdi:cctv-off" };
    return { label: `${ok}/${total}`, detail: ok === total ? "Доступны в HA" : "Проверить", tone: ok === total ? "green" : ok > 0 ? "orange" : "red", icon: "mdi:cctv" };
  }

  _access(id, label, kind = "door") {
    const state = this._state(id);
    if (state === "on") return { label, detail: kind === "gate" ? "Открыты" : "Открыта", tone: "yellow" };
    if (state === "off") return { label, detail: kind === "gate" ? "Закрыты" : "Закрыта", tone: "green" };
    return { label, detail: "Нет данных", tone: "grey" };
  }

  _navigate(path) {
    if (!path || !String(path).startsWith("/")) return;
    window.NikasHouseNavigation?.navigate?.(path);
  }

  _bindRoutes() {
    this.shadowRoot?.querySelectorAll("[data-route]").forEach((node) => {
      if (node._nikasRouteBound) return;
      node._nikasRouteBound = true;
      node.addEventListener("click", () => this._navigate(node.dataset.route));
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this._navigate(node.dataset.route);
        }
      });
    });
  }

  _card(icon, title, value, tone, route, extra = "") {
    return `<button class="status-card ${tone}" data-route="${escapeHtml(route)}" type="button">
      <ha-icon icon="${escapeHtml(icon)}"></ha-icon>
      <span class="status-copy"><small>${escapeHtml(title)}</small><strong>${escapeHtml(value)}</strong><em>${extra ? escapeHtml(extra) : "&nbsp;"}</em></span>
    </button>`;
  }

  _utility(title, tone, route, detail = "", icon = "") {
    const symbol = icon ? `<ha-icon class="resource-icon" icon="${escapeHtml(icon)}" aria-hidden="true"></ha-icon>` : "";
    return `<button class="utility-card ${tone}" data-route="${escapeHtml(route)}" type="button">${symbol}<strong>${escapeHtml(title)}</strong><span${detail ? "" : " hidden"}>${escapeHtml(detail || " ")}</span></button>`;
  }

  _heatingUtility(heating, route) {
    return `<button class="utility-card ${heating.tone}" data-route="${escapeHtml(route)}" type="button">
      <ha-icon class="resource-icon" icon="mdi:radiator" aria-hidden="true"></ha-icon>
      <strong class="heating-title">Отопление<ha-icon class="boiler-flame" icon="mdi:fire" role="img" aria-label="Горелка основного котла работает"${heating.mainActive ? "" : " hidden"}></ha-icon><ha-icon class="boiler-reserve" icon="mdi:flash" role="img" aria-label="Резервный котёл работает (реле № 8)"${heating.reserveActive ? "" : " hidden"}></ha-icon></strong>
      <span>${escapeHtml(heating.detail)}</span>
    </button>`;
  }

  _render() {
    if (!this._config || !this.shadowRoot) return;
    if (!this._hass) {
      if (!this.shadowRoot.firstChild) {
        this.shadowRoot.innerHTML = `<ha-card><div style="padding:24px;font-size:16px">Дом сейчас · загрузка…</div></ha-card>`;
      }
      return;
    }

    const entities = this._config.entities ?? {};
    const routes = this._config.routes ?? {};
    const accessRoute = routes.access || routes.open;
    const doorsRoute = routes.doors || accessRoute;
    const windowsRoute = routes.windows || routes.open;
    const asset = this._config.asset || DEFAULT_ASSET;
    const security = this._security(entities.safety);
    const motion = this._binarySummary(entities.motion);
    const lights = this._binarySummary(entities.lights);
    const climate = this._climate(entities.climate);
    const windows = this._binarySummary(entities.windows);
    const doors = this._binarySummary(entities.doors);
    const gate = this._access(entities.access?.sectional, "Ворота", "gate");
    const entrance = this._access(entities.access?.entrance, "Входная дверь");
    const weather = this._weather(entities.weather);
    const cameras = this._camera(entities.cameras);
    const power = this._power(entities.power);
    const powerDetail = ["orange", "red"].includes(power.tone)
      ? `${power.detail} · ${power.label}` : power.detail || power.label;
    const water = this._water(entities.water);
    const waterDetail = water.tone === "orange" ? `${water.label} · Вне нормы` : water.label;
    const internet = this._internet(entities.internet);
    const heating = this._heating(entities.heating ?? {});

    let windowLabel = "Нет данных";
    if (windows.available > 0) {
      windowLabel = windows.active === 0 && windows.missing === 0 ? "Все закрыты" : `${windows.active} открыто`;
    }
    const windowDetail = windows.available > 0 && windows.missing ? ` · ${windows.detail}` : "";
    const markers = [
      { kind: "window", state: windows, title: "Окна", detail: windowLabel + windowDetail, route: windowsRoute },
      { kind: "gate", state: gate, title: gate.label, detail: gate.detail, route: accessRoute },
      { kind: "door", state: entrance, title: entrance.label, detail: entrance.detail, route: accessRoute },
    ];
    const now = new Date();
    const time = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const date = now.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

    const markup = `<style>
      :host{
        display:block;container:house-hero/inline-size;
        --green:#22683a;--yellow:#916100;--orange:#a74b0b;--red:#b83033;--blue:#007b9e;--grey:#62615f;
        --ink:#191919;--muted:#575757;--scene-card:#fbfbfb;--scene-border:#d9d8d6;--scene-frame:#efeeec;
        --green-surface:#e4f2e6;--green-border:#a9caae;
        --yellow-surface:#fff1c6;--yellow-border:#d9b560;
        --pink-surface:#fce6ed;--pink-border:#e1abbc;
        --blue-surface:#e7f3fd;--blue-border:#b7d4e6;
        --zone-green:#3a984c;
      }
      :host([dark]){
        --green:#a4d8ac;--yellow:#f5ce70;--orange:#ffc19a;--red:#f38c91;--blue:#84cfe3;--grey:#c3bdb7;
        --ink:var(--primary-text-color,#f3f1ee);--muted:var(--secondary-text-color,#c3bdb7);
        --scene-card:var(--card-background-color,var(--ha-card-background,#252321));
        --scene-border:var(--divider-color,#494440);--scene-frame:var(--primary-background-color,#1d1b19);
        --green-surface:#283b2d;--green-border:#56715c;
        --yellow-surface:#483b23;--yellow-border:#826d41;
        --pink-surface:#482d3b;--pink-border:#84596e;
        --blue-surface:#253947;--blue-border:#4d6b7d;
        --zone-green:#81c78c;
      }
      ha-card{overflow:hidden;border-radius:14px;background:var(--scene-frame);border:1px solid var(--scene-border);box-shadow:0 0 0 4px var(--scene-frame)}
      .hero{position:relative;height:760px;min-height:calc(100svh - 166px);max-height:850px;overflow:hidden;color:var(--ink);font-family:var(--paper-font-body1_-_font-family,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif)}
      .house-scene{position:absolute;inset:0;isolation:isolate;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0) 30%,rgba(255,255,255,.06) 76%,rgba(235,248,255,.18)),url("${escapeHtml(asset)}") center 50%/cover no-repeat}
      .overview-cards{--info-inset:12px;--info-top:102px;--info-gap:8px;position:absolute;z-index:4;inset:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:var(--info-top) auto auto minmax(0,1fr);column-gap:var(--info-gap);padding-inline:var(--info-inset);pointer-events:none}
      .overview-rail,.info-stack{display:contents}
      .overview-cards button{pointer-events:auto}
      button{font:inherit;color:inherit}
      .top-grid{position:absolute;z-index:4;left:12px;right:12px;top:12px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
      .status-card,.float-card,.utility-card,.callout{border:1px solid var(--scene-border);background:var(--scene-card);border-radius:12px}
      :is(.status-card,.float-card,.utility-card,.callout){background:var(--status-surface,var(--scene-card));border-color:var(--status-border,var(--scene-border))}
      .status-card{min-width:0;height:74px;padding:9px 8px;border-radius:16px;display:flex;gap:7px;align-items:center;cursor:pointer;text-align:left;appearance:none}
      [hidden]{display:none!important}.status-card ha-icon{width:24px;flex:0 0 24px}.status-copy{min-width:0;display:flex;flex-direction:column;line-height:1.1}.status-copy small{font-size:12px;font-weight:750;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.status-copy strong{margin-top:5px;font-size:15px;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.status-copy em{margin-top:4px;font-size:12px;font-style:normal;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .green{--status-tone:var(--green);--status-surface:var(--green-surface);--status-border:var(--green-border)}
      .yellow{--status-tone:var(--yellow);--status-surface:var(--yellow-surface);--status-border:var(--yellow-border)}
      :is(.orange,.red,.grey){--status-tone:var(--orange);--status-surface:var(--pink-surface);--status-border:var(--pink-border)}
      .blue{--status-tone:var(--blue)}
      :is(.weather-card,.info-card.blue){--status-surface:var(--blue-surface);--status-border:var(--blue-border)}
      .status-card ha-icon,.info-card ha-icon{color:var(--status-tone)}
      .status-card:is(.orange,.red,.grey) em{color:var(--status-tone)}
      :is(.info-card.green,.info-card.orange,.info-card.red,.info-card.grey) strong,.utility-card span,.callout span{color:var(--status-tone)}
      .info-card{grid-row:2}.weather-card,.date-card{grid-column:1}.security-card,.cameras-card{grid-column:2}.date-card,.cameras-card{grid-row:3;margin-top:var(--info-gap)}
      .info-card{min-width:0;min-height:66px;border-radius:16px;padding:10px 14px;display:flex;align-items:center;gap:10px;text-align:left;appearance:none}.info-card[data-route]{cursor:pointer}.info-card ha-icon{--mdc-icon-size:25px;width:25px;height:25px;flex:0 0 25px}.info-copy{min-width:0;display:flex;flex-direction:column;line-height:1.12}.info-copy small{font-size:12px;font-weight:750;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.info-copy strong{margin-top:4px;font-size:20px;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.info-copy em{margin-top:3px;font-size:12px;font-style:normal;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .zones{position:absolute;z-index:2;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}.zone{fill:none;stroke:var(--zone-green);stroke-width:4;vector-effect:non-scaling-stroke;filter:drop-shadow(0 0 7px rgba(46,189,89,.34))}.zone.yellow{stroke:var(--yellow);filter:drop-shadow(0 0 7px rgba(255,191,0,.42))}.zone.orange{stroke:var(--orange);filter:drop-shadow(0 0 7px rgba(242,139,0,.42))}.zone.red{stroke:var(--red);filter:drop-shadow(0 0 7px rgba(229,57,53,.4))}.zone.grey{stroke:var(--orange);stroke-dasharray:6 4;filter:none}
      .callout{position:absolute;z-index:4;padding:9px 12px;cursor:pointer;min-width:108px;appearance:none}.callout b{display:block;font-size:13px;color:var(--ink)}.callout span{display:block;margin-top:3px;font-size:12px;font-weight:800}.window-callout{left:7%;top:max(39%,286px)}.gate-callout{left:4%;top:max(59%,344px)}.door-callout{right:5%;top:56%}
      .utilities{position:absolute;z-index:4;left:12px;right:12px;bottom:12px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.utility-card{padding:8px 10px;min-height:60px;cursor:pointer;appearance:none;display:grid;align-content:center;justify-items:center;text-align:center}
      .utility-card span{padding:3px 0;font-size:12px;font-weight:700;line-height:1.15}
      .utility-card strong{margin-top:3px;min-width:0;max-width:100%;font-size:17px;font-weight:700;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .resource-icon{display:none}
      .heating-title{display:inline-flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px}
      .heating-title ha-icon{--mdc-icon-size:16px;width:16px;height:16px;flex:0 0 16px;color:var(--orange)}
      [data-route]:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
      @container house-hero (max-width:600px){
        .hero{height:var(--house-hero-available-height,calc(100dvh - 224px));min-height:0;max-height:none}
        .top-grid{gap:4px;left:6px;right:6px;top:8px}.status-card{box-sizing:border-box;height:92px;padding:5px 0;gap:2px;flex-direction:column;justify-content:center;text-align:center}.status-card ha-icon{width:20px;flex:0 0 20px}.status-copy{width:100%;align-items:center}.status-copy small{font-size:12px;max-width:100%}.status-copy strong{margin-top:2px;font-size:14px}.status-copy em{margin-top:2px;white-space:normal;line-height:12px;min-height:24px;letter-spacing:-.04em}
        .overview-cards{--info-inset:8px;--info-top:108px;--info-gap:6px}.info-card{min-height:58px;padding:7px 9px;gap:7px}.info-card ha-icon{--mdc-icon-size:21px;width:21px;height:21px;flex-basis:21px}.info-copy small{font-size:12px}.info-copy strong{font-size:17px}.info-copy em{font-size:12px}
        .window-callout{left:5%;top:max(38%,268px)}.gate-callout{left:3%;top:max(57%,325px)}.door-callout{right:3%;top:55%}.callout{min-width:92px;padding:7px 8px}.callout b{font-size:12px}.callout span{font-size:12px}
        .utilities{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;left:8px;right:8px;bottom:8px}.utility-card{min-height:56px;padding:7px 8px}.utility-card strong{font-size:16px}
      }
      :host([standalone]){height:100%;min-height:0;container-type:size}
      :host([standalone]) ha-card,:host([standalone]) .hero{height:100%;min-height:0;max-height:none}
      :host([standalone]) .hero{
        --photo-width:min(48%,calc(100cqh * ${PHOTO_WIDTH / PHOTO_HEIGHT}));
        --rail-gap:clamp(12px,1.8cqw,24px);
        --card-gap:clamp(8px,1.25cqh,10px);
        --counter-height:clamp(56px,8.5cqh,73px);
        --info-height:clamp(64px,11cqh,88px);
        --utility-height:clamp(56px,10cqh,80px);
      }
      @media(min-height:620px){
        @container house-hero (min-width:908px){
          :host([standalone]) ha-card{border:0;background:transparent;box-shadow:none;overflow:visible}
          :host([standalone]) .overview-cards{
            grid-template-columns:minmax(0,1fr) var(--photo-width) minmax(0,1fr);
            grid-template-rows:auto;align-items:start;gap:var(--rail-gap);padding:0 2px;
          }
          :host([standalone]) :is(.overview-rail,.info-stack,.top-grid,.utilities){display:grid;gap:var(--card-gap);min-width:0}
          :host([standalone]) .right-rail{grid-column:3}
          :host([standalone]) :is(.top-grid,.utilities){position:static;grid-template-columns:minmax(0,1fr)}
          :host([standalone]) :is(.left-rail .info-stack,.utilities){margin-top:5px}
          :host([standalone]) .status-card{box-sizing:border-box;height:var(--counter-height);padding:9px 14px;gap:12px;border-radius:12px}
          :host([standalone]) .status-copy{flex:1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-content:center;align-items:center;column-gap:4px}
          :host([standalone]) .status-copy small{grid-row:1 / 3;font-size:14px}
          :host([standalone]) .status-copy strong{margin:0;text-align:right;font-size:23px}
          :host([standalone]) .status-copy em{grid-column:2;margin-top:2px;text-align:right}
          :host([standalone]) .info-card{box-sizing:border-box;grid-area:auto;margin:0;min-height:var(--info-height);padding:10px 14px;border-radius:12px}
          :host([standalone]) .info-copy small{font-size:14px;color:var(--ink)}
          :host([standalone]) .utility-card{grid-template-columns:24px minmax(0,1fr);column-gap:10px;justify-items:start;align-items:center;min-height:var(--utility-height);padding:9px 14px;text-align:left}
          :host([standalone]) .utility-card strong{min-width:0;white-space:normal;margin:0;font-size:14px}
          :host([standalone]) .utility-card span{padding:0;margin-top:3px;font-size:17px}
          :host([standalone]) .resource-icon{display:block;color:var(--status-tone);grid-row:1 / span 2}
          :host([standalone]) .utility-card>strong,:host([standalone]) .utility-card>span{grid-column:2}
          :host([standalone]) .house-scene{
            inset:0 auto auto 50%;width:var(--photo-width);aspect-ratio:${PHOTO_WIDTH}/${PHOTO_HEIGHT};
            transform:translateX(-50%);background-size:contain;border-radius:12px;
          }
          :host([standalone]) .callout{
            left:clamp(23%,var(--marker-x),77%);right:auto;top:var(--marker-top);
            min-width:0;min-height:44px;width:max-content;max-width:44%;
            transform:translate(-50%,calc(-100% - 6px));padding:5px 8px;border-radius:8px;
          }
          :host([standalone]) .gate-callout{top:var(--marker-bottom);transform:translate(-50%,6px)}
        }
        /* The gap above the gate fits its label once the photo is 805px tall. */
        @container house-hero (min-width:1118px) and (min-height:805px){
          :host([standalone]) .gate-callout{
            top:var(--marker-top);transform:translate(-50%,calc(-100% - 3px));
          }
        }
      }
    </style>
    <ha-card><div class="hero" aria-label="${escapeHtml(this._config.title || "Дом сейчас")}">
      <div class="overview-cards">
        <div class="overview-rail left-rail">
          <div class="top-grid">
            ${this._card(windows.active ? "mdi:window-open-variant" : "mdi:window-closed-variant","Окна",windows.value,windows.tone,windowsRoute,windows.detail || "открыто")}
            ${this._card(doors.active ? "mdi:door-open" : "mdi:door-closed","Двери",doors.value,doors.tone,doorsRoute,doors.detail || "открыто")}
            ${this._card("mdi:lightbulb-group","Свет",lights.value,lights.tone,routes.lights,lights.detail || "вкл.")}
            ${this._card("mdi:motion-sensor","Движение",motion.value,motion.tone,routes.activity,motion.detail || (motion.active ? "есть" : "нет"))}
            ${this._card("mdi:thermostat","Климат",climate.value,climate.tone,routes.climate,climate.detail)}
          </div>
          <div class="info-stack">
            <button class="info-card float-card weather-card ${weather.tone}" data-route="${escapeHtml(routes.weather)}" type="button"><ha-icon icon="${escapeHtml(weather.icon)}"></ha-icon><span class="info-copy"><small>Погода</small><strong>${escapeHtml(weather.label)}</strong><em>${escapeHtml(weather.detail)}</em></span></button>
            <div class="info-card float-card date-card blue"><ha-icon icon="mdi:calendar-clock"></ha-icon><span class="info-copy"><small>Дата и время</small><strong>${escapeHtml(time)}</strong><em>${escapeHtml(date)}</em></span></div>
          </div>
        </div>
        <div class="overview-rail right-rail">
          <div class="info-stack">
            <button class="info-card float-card security-card ${security.tone}" data-route="${escapeHtml(routes.safety)}" type="button"><ha-icon icon="${escapeHtml(security.icon)}"></ha-icon><span class="info-copy"><small>Защита</small><strong>${escapeHtml(security.label)}</strong><em>${escapeHtml(security.detail || "Состояние дома")}</em></span></button>
            <button class="info-card float-card cameras-card ${cameras.tone}" data-route="${escapeHtml(routes.cameras)}" type="button"><ha-icon icon="${escapeHtml(cameras.icon)}"></ha-icon><span class="info-copy"><small>Камеры</small><strong>${escapeHtml(cameras.label)}</strong><em>${escapeHtml(cameras.detail)}</em></span></button>
          </div>
          <div class="utilities">
            ${this._utility("Электросеть",power.tone,routes.electricity,powerDetail,"mdi:flash")}
            ${this._utility("Вода",water.tone,routes.water,waterDetail,"mdi:water-outline")}
            ${this._utility("Интернет",internet.tone,routes.network,internet.label,"mdi:wifi")}
            ${this._heatingUtility(heating,routes.heating)}
          </div>
        </div>
      </div>
      <div class="house-scene">
        <svg class="zones" viewBox="0 0 ${PHOTO_WIDTH} ${PHOTO_HEIGHT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          ${markers.map(({kind, state}) => {
            const { x, y, width, height } = PHOTO_ZONES[kind];
            return `<rect class="zone ${state.tone}" x="${x}" y="${y}" width="${width}" height="${height}" rx="14"></rect>`;
          }).join("")}
        </svg>
        ${markers.map(({kind, state, title, detail, route}) => {
          const { x, y, width, height } = PHOTO_ZONES[kind];
          const position = `--marker-x:${(x + width / 2) / PHOTO_WIDTH * 100}%;--marker-top:${y / PHOTO_HEIGHT * 100}%;--marker-bottom:${(y + height) / PHOTO_HEIGHT * 100}%`;
          return `<button class="callout ${kind}-callout ${state.tone}" style="${position}" data-route="${escapeHtml(route)}" type="button"><b>${escapeHtml(title)}</b><span>${escapeHtml(detail)}</span></button>`;
        }).join("")}
      </div>
    </div></ha-card>`;
    commitStableMarkup(this.shadowRoot, markup);
    // Stable state updates deliberately preserve the existing DOM tree. Route
    // handlers must therefore be reconciled independently from DOM replacement.
    // _bindRoutes is idempotent and only attaches listeners to unbound nodes.
    this._bindRoutes();
    this._scheduleViewportFit();
  }
}

if (!customElements.get(ELEMENT_NAME)) customElements.define(ELEMENT_NAME, NikasHouseHero);
window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === ELEMENT_NAME)) {
  window.customCards.push({ type: ELEMENT_NAME, name: "NikaS House Visual State Scene", description: "Daytime visual state scene for the NikaS Home dashboard.", preview: false });
}

(() => {
  const ELEMENT_NAME = "nikas-house-panel";
  const UI_VERSION = "1.0.3-beta013";
  if (customElements.get(ELEMENT_NAME)) return;

  const MIN_SCALE = 0.75;
  const MAX_SCALE = 2.0;
  const PAN_THRESHOLD = 6;
  const TAP_DURATION = 300;
  const DOUBLE_TAP_GAP = 420;
  const CLICK_GUARD = 460;
  const BOUNDARY_THRESHOLD = 4;
  const REFRESH_MINIMUM_MS = 900;
  const REFRESH_RESULT_MS = 1400;
  const WIDE_NAVIGATION_MIN_WIDTH = 940;
  const LOCAL_SECTIONS = new Set(["telemetry", "statistics", "settings"]);
  const ROUTE_EVENTS = ["location-changed", "popstate"];
  const UNAVAILABLE_STATES = new Set(["", "unknown", "unavailable", "none", "null"]);

  function shouldBlockBoundaryMove({ deltaX, deltaY, inViewport, scrollTop, scrollHeight, clientHeight }) {
    if (!Number.isFinite(deltaY) || Math.abs(deltaY) <= Math.abs(Number(deltaX) || 0)) return false;
    if (!inViewport) return true;
    const maximumScroll = Math.max(0, (Number(scrollHeight) || 0) - (Number(clientHeight) || 0));
    if (maximumScroll <= 1) return true;
    const currentScroll = Math.max(0, Number(scrollTop) || 0);
    if (deltaY > 0 && currentScroll <= 1) return true;
    return deltaY < 0 && currentScroll >= maximumScroll - 1;
  }

  function createScrollBoundaryGuard(host, viewport) {
    let touch = null;
    const startedInViewport = (event) => {
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      return path.includes(viewport) || Boolean(viewport.contains?.(event.target));
    };
    const remember = (event) => {
      if (event.touches.length !== 1) { touch = null; return; }
      const current = event.touches[0];
      touch = { x: current.clientX, y: current.clientY, startX: current.clientX, startY: current.clientY, inViewport: startedInViewport(event), blocked: false };
    };
    const move = (event) => {
      if (event.touches.length !== 1) { touch = null; return; }
      const current = event.touches[0];
      if (!touch) { remember(event); return; }
      const deltaX = current.clientX - touch.x;
      const deltaY = current.clientY - touch.y;
      const travelX = current.clientX - touch.startX;
      const travelY = current.clientY - touch.startY;
      touch.x = current.clientX;
      touch.y = current.clientY;
      const verticalIntent = Math.abs(travelY) > BOUNDARY_THRESHOLD && Math.abs(travelY) > Math.abs(travelX);
      if (!touch.blocked && verticalIntent) {
        touch.blocked = shouldBlockBoundaryMove({
          deltaX,
          deltaY,
          inViewport: touch.inViewport,
          scrollTop: viewport.scrollTop,
          scrollHeight: viewport.scrollHeight,
          clientHeight: viewport.clientHeight,
        });
      }
      if (touch.blocked && event.cancelable) event.preventDefault();
    };
    const end = (event) => { if (event.touches.length === 1) remember(event); else touch = null; };
    const cancel = () => { touch = null; };
    host.addEventListener("touchstart", remember, { passive: false, capture: true });
    host.addEventListener("touchmove", move, { passive: false, capture: true });
    host.addEventListener("touchend", end, { passive: true, capture: true });
    host.addEventListener("touchcancel", cancel, { passive: true, capture: true });
    return () => {
      host.removeEventListener("touchstart", remember, true);
      host.removeEventListener("touchmove", move, true);
      host.removeEventListener("touchend", end, true);
      host.removeEventListener("touchcancel", cancel, true);
      touch = null;
    };
  }

  function navigate(path) {
    window.NikasHouseNavigation?.navigate?.(path);
  }

  function readingText(hass, entityId, fallbackUnit) {
    const entity = hass?.states?.[entityId];
    const raw = entity?.state;
    if (typeof raw !== "string" || UNAVAILABLE_STATES.has(raw.trim().toLowerCase())) return "Нет данных";
    if (entity.entity_id && typeof hass.formatEntityState === "function") return hass.formatEntityState(entity);
    const unit = entity.attributes?.unit_of_measurement || fallbackUnit;
    if (unit) return `${raw} ${unit}`;
    if (raw === "on") return "Доступен";
    if (raw === "off") return "Недоступен";
    return raw;
  }

  function distance(left, right) {
    return Math.hypot(right.clientX - left.clientX, right.clientY - left.clientY);
  }

  function midpoint(left, right) {
    return {
      clientX: (left.clientX + right.clientX) / 2,
      clientY: (left.clientY + right.clientY) / 2,
    };
  }

  function finite(value, fallback) {
    return Number.isFinite(Number(value)) ? Number(value) : fallback;
  }

  class NikasHouseOverview extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._hass = null;
      this._panel = null;
      this._pointers = new Map();
      this._session = null;
      this._pinch = null;
      this._lastTwoFingerTap = 0;
      this._suppressClicksUntil = 0;
      this._sendingPointerCancel = false;
      this._statusTimer = null;
      this._refreshResultTimer = null;
      this._refreshPending = false;
      this._refreshGeneration = 0;
      this._removeBoundaryGuard = null;
      this._resizeObserver = null;
      this._frame = null;
      this._state = { scale: 1, x: 0, y: 0 };
      this._activeSection = "home";
      this._tabs = null;

      this._onPointerDown = (event) => this._pointerDown(event);
      this._onPointerMove = (event) => this._pointerMove(event);
      this._onPointerUp = (event) => this._pointerEnd(event, false);
      this._onPointerCancel = (event) => this._pointerEnd(event, true);
      this._onGuardedActivation = (event) => this._guardActivation(event);
      this._onRouteChanged = () => this._syncSection();
      this._renderShell();
    }

    set hass(value) {
      this._hass = value;
      this.toggleAttribute("dark", Boolean(value?.themes?.darkMode));
      const hero = this.shadowRoot?.querySelector("nikas-house-main-hero");
      if (hero) hero.hass = value;
      if (this._activeSection === "telemetry") this._updateTelemetry();
    }

    get hass() {
      return this._hass;
    }

    set panel(value) {
      this._panel = value;
      this._loadState();
      this._renderPanelConfig();
      this._applyTransform();
      this._scheduleClamp();
    }

    get panel() {
      return this._panel;
    }

    connectedCallback() {
      this._installGestureListeners();
      for (const type of ROUTE_EVENTS) window.addEventListener(type, this._onRouteChanged);
      if (!this._removeBoundaryGuard) {
        this._removeBoundaryGuard = createScrollBoundaryGuard(this, this._viewport());
      }
      this._syncNavigationLayout();
      this._observeGeometry();
      this._renderPanelConfig();
      this._applyTransform();
      this._scheduleClamp();
    }

    disconnectedCallback() {
      this._removeGestureListeners();
      for (const type of ROUTE_EVENTS) window.removeEventListener?.(type, this._onRouteChanged);
      this._removeBoundaryGuard?.();
      this._removeBoundaryGuard = null;
      this._refreshGeneration += 1;
      this._refreshPending = false;
      if (this._refreshResultTimer !== null) window.clearTimeout(this._refreshResultTimer);
      this._refreshResultTimer = null;
      const refresh = this.shadowRoot?.getElementById("refresh");
      const refreshIcon = refresh?.querySelector("ha-icon");
      if (refresh) {
        refresh.disabled = false;
        refresh.className = "rail";
        refresh.removeAttribute("aria-busy");
        refresh.setAttribute("aria-label", "Обновить");
      }
      refreshIcon?.setAttribute("icon", "mdi:refresh");
      const refreshStatus = this.shadowRoot?.querySelector(".refresh-status");
      if (refreshStatus) {
        refreshStatus.textContent = "";
        refreshStatus.className = "refresh-status";
      }
      this._resizeObserver?.disconnect();
      this._resizeObserver = null;
      if (this._frame !== null) {
        (window.cancelAnimationFrame || window.clearTimeout)(this._frame);
        this._frame = null;
      }
      if (this._statusTimer !== null) window.clearTimeout(this._statusTimer);
      this._statusTimer = null;
    }

    _config() {
      return this._panel?.config || this._panel || {};
    }

    _renderShell() {
      this.shadowRoot.innerHTML = `
        <style>
          :host{
            --house-background:#f5f5f5;--house-card:#fbfbfb;--house-divider:#d9d8d6;
            --house-text:#161616;--house-muted:#575757;--house-title:#f4f1ee;--house-title-edge:#d8d3cd;
            --house-accent:#f5c443;
            display:block;position:relative;inline-size:100%;block-size:100%;min-inline-size:0;min-block-size:0;overflow:hidden;overscroll-behavior:none;
            background:var(--house-background);color:var(--house-text);font-family:var(--paper-font-body1_-_font-family,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif)
          }
          :host([dark]){
            --house-background:var(--primary-background-color,#171717);--house-card:var(--card-background-color,#242424);
            --house-divider:var(--divider-color,#454340);--house-text:var(--primary-text-color,#f4f4f4);
            --house-muted:var(--secondary-text-color,#bdbab7);--house-title:color-mix(in srgb,#8a7969 14%,var(--house-card));
            --house-title-edge:var(--house-divider)
          }
          *{box-sizing:border-box}
          .app{position:absolute;inset:0;inline-size:100%;block-size:100%;min-inline-size:0;min-block-size:0;display:grid;grid-template-rows:calc(60px + env(safe-area-inset-top,0px)) minmax(0,1fr) calc(64px + env(safe-area-inset-bottom,0px));overflow:hidden;overscroll-behavior:none;container:nikas-panel / inline-size;background:var(--house-background)}
          .header{z-index:20;min-inline-size:0;padding-top:env(safe-area-inset-top,0px);background:var(--house-background);border-bottom:1px solid var(--house-divider)}
          .header-frame{height:100%;min-inline-size:0;margin-inline:auto;padding-inline:calc(12px + env(safe-area-inset-left,0px)) calc(12px + env(safe-area-inset-right,0px));display:grid;grid-template-columns:52px minmax(0,1fr) 52px;align-items:center}
          .rail{width:44px;height:44px;border:1px solid var(--house-divider);border-radius:8px;display:grid;place-items:center;padding:0;background:var(--house-card);color:var(--house-text);box-shadow:0 6px 16px #26201b0a;cursor:pointer;-webkit-tap-highlight-color:transparent}
          #menu{justify-self:start}
          #refresh{justify-self:end;background:#ffffff;color:#000000}
          :host([dark]) #refresh{background:color-mix(in srgb,var(--card-background-color,#1c1c1c) 8%,#1c1c1c)}
          :host([dark]) #refresh:not(.success):not(.error){color:#ffffff}
          #refresh.success{color:#43a047}#refresh.error{color:#e53935}#refresh:disabled{opacity:.72;cursor:wait}
          #refresh.busy ha-icon{animation:nikas-house-refresh-spin .9s linear infinite}
          @keyframes nikas-house-refresh-spin{to{transform:rotate(360deg)}}
          .rail:focus-visible,.heading:focus-visible,.tab:focus-visible{outline:2px solid var(--primary-color,#3278bf);outline-offset:1px}
          .tab:focus-visible{outline-offset:-3px}
          .rail ha-icon{--mdc-icon-size:22px;width:22px;height:22px}
          .heading{font:inherit;cursor:pointer;justify-self:center;width:min(360px,100%);height:52px;min-width:0;padding:5px 14px;border:1px solid var(--house-title-edge);border-radius:16px;background:var(--house-title);box-shadow:0 4px 12px #29211b08;color:inherit;display:grid;grid-template-columns:minmax(0,1fr);align-content:center;text-align:center;line-height:1.08}
          .heading-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:22px;font-weight:700}
          .heading:active{background:color-mix(in srgb,var(--house-accent) 15%,var(--house-title))}
          #header-version{display:block;white-space:nowrap;margin-top:3px;font-size:clamp(11px,calc(2.27px + 2.73cqw),14px);font-weight:500;line-height:1.2;color:var(--house-muted)}
          .brand-icon,.brand-name,.heading-separator,#header-integration-version{display:none}
          .canvas-viewport{position:relative;min-width:0;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior-x:none;overscroll-behavior-y:none;touch-action:pan-y;background:var(--house-background)}
          .canvas-viewport.zoomed{overflow:hidden;overscroll-behavior:none;touch-action:none;user-select:none;-webkit-user-select:none}
          .work-canvas{position:absolute;inset:0;width:100%;min-width:0;min-height:0;transform-origin:0 0;transform:translate3d(0px,0px,0) scale(1);will-change:transform;contain:layout style;visibility:visible}
          .work-content{position:relative;width:100%;height:100%;max-width:1280px;min-height:100%;margin:0 auto}
          .work-canvas.ready{visibility:visible}
          nikas-house-main-hero{position:absolute;inset:12px 12px 20px;display:block;width:auto;height:auto;min-height:0}
          [hidden]{display:none!important}
          .section-view{max-width:760px;margin:12px auto;padding:16px;border:1px solid var(--house-divider);border-radius:16px;background:var(--house-card)}
          .section-view h2{margin:0 0 16px;font-size:22px;line-height:1.2}
          .section-view dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:12px;margin:0 0 16px}
          .section-view dl>div{padding:10px;border:1px solid var(--house-divider);border-radius:8px;min-width:0}
          .section-view dt{font-size:13px;color:var(--house-muted)}
          .section-view dd{margin:4px 0 0;font-weight:650;overflow-wrap:anywhere}
          .section-links{display:flex;flex-wrap:wrap;gap:8px}
          .section-link{appearance:none;display:inline-flex;align-items:center;min-height:44px;padding:8px 12px;border:1px solid var(--house-divider);border-radius:8px;background:var(--house-card);color:inherit;font:inherit;text-decoration:none;cursor:pointer}
          .section-link:focus-visible{outline:2px solid var(--primary-color,#3278bf);outline-offset:1px}
          @media(hover:hover){.section-link:hover{background:color-mix(in srgb,var(--house-accent) 10%,var(--house-card))}}
          .bottom{z-index:20;padding:6px calc(6px + env(safe-area-inset-right,0px)) calc(6px + env(safe-area-inset-bottom,0px)) calc(6px + env(safe-area-inset-left,0px));background:var(--house-card);border-top:1px solid var(--house-divider)}
          .primary-nav{width:min(100%,720px);margin:0 auto;display:grid;grid-template-columns:repeat(var(--house-tab-count,5),minmax(0,1fr));gap:2px}
          .tab{appearance:none;border:1px solid transparent;background:transparent;color:var(--house-text);min-width:0;height:52px;padding:2px 1px 4px;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font:inherit;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent}
          .tab ha-icon{--mdc-icon-size:20px;width:20px;height:20px;flex:0 0 20px}
          .tab span{display:block;width:100%;flex:0 0 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;font-size:clamp(9px,2.6cqi,11px);line-height:14px;font-weight:600}
          .tab.active{background:color-mix(in srgb,var(--house-accent) 24%,var(--house-card));border-color:color-mix(in srgb,var(--house-accent) 60%,var(--house-divider));cursor:default}
          .app.wide-navigation{grid-template-rows:calc(60px + env(safe-area-inset-top,0px)) minmax(0,1fr) 0}
          .wide-navigation .header{background:var(--house-card)}
          .wide-navigation .header-frame{max-width:1280px;padding-inline:var(--frame-padding,12px);grid-template-columns:max-content minmax(0,1fr) 44px 44px;gap:12px}
          .wide-navigation .heading{justify-self:start;width:auto;padding:0 3px;grid-template-columns:36px minmax(0,1fr);column-gap:9px;text-align:start;border-color:transparent;border-radius:8px;background:transparent;box-shadow:none}
          .wide-navigation .heading:active{background:color-mix(in srgb,var(--house-accent) 15%,var(--house-card))}
          .wide-navigation .brand-icon{grid-row:1/3;display:grid;place-items:center;align-self:center;--mdc-icon-size:25px;width:36px;height:36px;border-radius:8px;background:#30353b;color:#fff}
          .wide-navigation .brand-name{display:block;font-size:clamp(16px,1.8cqi,23px);font-weight:750;line-height:1.13;white-space:nowrap}
          .wide-navigation .heading-caption{display:flex;align-items:baseline;gap:4px;color:var(--house-muted)}
          .wide-navigation :is(.heading-title,#header-version,.heading-separator){display:block;font-size:11px;font-weight:500;line-height:1.2}
          .wide-navigation #header-version{margin-top:0}
          .wide-navigation #header-integration-version{display:inline}
          .wide-navigation .bottom{visibility:hidden;padding:0;border:0}
          .wide-navigation .primary-nav{align-self:stretch;align-items:center;width:100%;padding-inline-start:10px;border-inline-start:1px solid var(--house-divider)}
          .wide-navigation .tab{height:44px;flex-direction:row;gap:6px;padding:3px 4px}
          .wide-navigation .tab span{width:auto;flex:0 1 auto;font-size:clamp(12px,1.3cqi,13px);line-height:16px}
          @media(hover:hover){.tab:not(.active):hover{background:color-mix(in srgb,var(--house-accent) 10%,var(--house-card))}}
          .scale-status{position:absolute;z-index:40;left:50%;bottom:calc(82px + env(safe-area-inset-bottom,0px));transform:translate(-50%,10px);opacity:0;pointer-events:none;padding:9px 14px;border-radius:999px;background:rgba(20,27,34,.88);color:#fff;font-size:13px;font-weight:720;white-space:nowrap;transition:opacity .14s ease,transform .14s ease}
          .scale-status.visible{opacity:1;transform:translate(-50%,0)}
          .refresh-status{position:absolute;z-index:40;right:calc(12px + env(safe-area-inset-right,0px));top:calc(66px + env(safe-area-inset-top,0px));transform:translateY(-8px);opacity:0;pointer-events:none;padding:8px 12px;border-radius:14px;background:rgba(20,27,34,.9);color:#fff;font-size:13px;font-weight:700;white-space:nowrap;transition:opacity .14s ease,transform .14s ease}
          .refresh-status.visible{opacity:1;transform:translateY(0)}
          .wide-navigation .refresh-status{right:max(var(--frame-padding,12px),calc((100% - 1280px) / 2 + var(--frame-padding,12px)))}
          @container nikas-panel (min-width:600px){.header-frame,nikas-house-main-hero,.refresh-status{--frame-padding:16px}nikas-house-main-hero{inset-inline:var(--frame-padding)}}
          @container nikas-panel (min-width:1024px){.header-frame,nikas-house-main-hero,.refresh-status{--frame-padding:24px}}
          @container nikas-panel (max-width:1199px){.wide-navigation .tab{flex-direction:column;gap:0;padding:1px 2px}.wide-navigation .tab span{width:100%;flex:0 0 14px;font-size:11px;line-height:14px}}
          @container nikas-panel (max-width:792px){.section-view{margin-inline:12px}}
          @container nikas-panel (max-width:399px){#header-version{letter-spacing:-.025em}.tab{padding-inline:0}.tab span{font-weight:500;letter-spacing:-.015em}}
          @container nikas-panel (max-width:359px){.header-frame{grid-template-columns:48px minmax(0,1fr) 48px}.heading{width:100%;padding-inline:8px}.heading-title{font-size:20px}}
          @media(max-height:570px){.work-canvas{min-height:582px}}
          @media(prefers-reduced-motion:reduce){.scale-status{transition:none}#refresh.busy ha-icon{animation:none;opacity:.58}}
        </style>
        <div class="app">
          <header class="header">
            <div class="header-frame">
              <button class="rail" id="menu" type="button" aria-label="Меню Home Assistant"><ha-icon icon="mdi:menu"></ha-icon></button>
              <button class="heading" id="heading" type="button" aria-label="Дом сейчас — перейти к обзору" aria-describedby="header-version">
                <ha-icon class="brand-icon" icon="mdi:home-outline" aria-hidden="true"></ha-icon>
                <span class="brand-name" aria-hidden="true">Home Assistant NikaS</span>
                 <span class="heading-caption"><strong class="heading-title">Дом сейчас</strong><span class="heading-separator" aria-hidden="true">·</span><span id="header-version">UI v${UI_VERSION}<span id="header-integration-version"> / —</span></span></span>
              </button>
              <button class="rail" id="refresh" type="button" aria-label="Обновить"><ha-icon icon="mdi:refresh"></ha-icon></button>
            </div>
          </header>
          <main class="canvas-viewport" aria-label="Рабочая область панели Дом">
            <div class="work-canvas"><div class="work-content">
              <nikas-house-main-hero data-section="home"></nikas-house-main-hero>
              <section class="section-view" data-section="telemetry" aria-labelledby="telemetry-title" hidden>
                <h2 id="telemetry-title">Телеметрия</h2>
                <dl>
                  <div><dt>Фаза A</dt><dd data-reading="phase-a">Нет данных</dd></div>
                  <div><dt>Фаза B</dt><dd data-reading="phase-b">Нет данных</dd></div>
                  <div><dt>Фаза C</dt><dd data-reading="phase-c">Нет данных</dd></div>
                  <div><dt>Давление воды</dt><dd data-reading="water">Нет данных</dd></div>
                  <div><dt>Интернет</dt><dd data-reading="internet">Нет данных</dd></div>
                  <div><dt>Температура основного котла</dt><dd data-reading="heating">Нет данных</dd></div>
                </dl>
                <div class="section-links">
                  <a class="section-link" data-section-route="infrastructure" hidden>Инфраструктура</a>
                  <a class="section-link" data-section-route="actions" hidden>Действия</a>
                </div>
              </section>
              <section class="section-view" data-section="statistics" aria-labelledby="statistics-title" hidden>
                <h2 id="statistics-title">Статистика</h2>
                <div class="section-links">
                  <a class="section-link" data-section-route="history" hidden>История Home Assistant</a>
                  <a class="section-link" data-section-route="electricity" hidden>Электросеть</a>
                  <a class="section-link" data-section-route="water" hidden>Учёт воды</a>
                  <a class="section-link" data-section-route="heating" hidden>Отопление</a>
                </div>
              </section>
              <section class="section-view" data-section="settings" aria-labelledby="settings-title" hidden>
                <h2 id="settings-title">Настройки</h2>
                <dl>
                  <div><dt>Версия UI</dt><dd>${UI_VERSION}</dd></div>
                  <div><dt>Версия интеграции</dt><dd id="settings-integration-version">—</dd></div>
                </dl>
                <button class="section-link" id="reset-scale" type="button">Сбросить масштаб</button>
              </section>
            </div></div>
          </main>
          <div class="bottom"><nav class="primary-nav" aria-label="Основная навигация"></nav></div>
          <div class="scale-status" role="status" aria-live="polite">Масштаб 100%</div>
          <div class="refresh-status" role="status" aria-live="polite"></div>
        </div>`;

      this.shadowRoot.getElementById("menu").onclick = () => {
        this.dispatchEvent(new CustomEvent("hass-toggle-menu", {
          bubbles: true,
          composed: true,
        }));
      };
      this.shadowRoot.getElementById("heading").onclick = () => navigate("/home/overview");
      this.shadowRoot.getElementById("refresh").onclick = () => this._refresh();
      const resetScale = this.shadowRoot.getElementById("reset-scale");
      if (resetScale) resetScale.onclick = () => this._resetTransform(true);
    }

    async _refresh() {
      if (this._refreshPending) return;
      const button = this.shadowRoot?.getElementById("refresh");
      const icon = button?.querySelector("ha-icon");
      if (!button || !icon) return;
      if (this._refreshResultTimer !== null) window.clearTimeout(this._refreshResultTimer);
      this._refreshResultTimer = null;
      const status = this.shadowRoot?.querySelector(".refresh-status");
      if (status) {
        status.textContent = "";
        status.className = "refresh-status";
      }
      const generation = ++this._refreshGeneration;
      this._refreshPending = true;
      button.disabled = true;
      button.className = "rail busy";
      button.setAttribute("aria-busy", "true");
      button.setAttribute("aria-label", "Обновление данных");
      icon.setAttribute("icon", "mdi:refresh");
      const startedAt = performance.now();
      let success = false;
      try {
        if (!this._hass?.callService) throw new Error("Home Assistant service API is unavailable");
        const result = await this._hass.callService("nikas_house", "refresh");
        success = result !== false;
      } catch (_error) {
        success = false;
      }
      const remaining = Math.max(0, REFRESH_MINIMUM_MS - (performance.now() - startedAt));
      if (remaining > 0) await new Promise((resolve) => window.setTimeout(resolve, remaining));
      if (generation !== this._refreshGeneration) return;
      this._refreshPending = false;
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.className = `rail ${success ? "success" : "error"}`;
      const resultMessage = success ? "Запрос обновления выполнен" : "Не удалось обновить данные";
      button.setAttribute("aria-label", resultMessage);
      icon.setAttribute("icon", success ? "mdi:check" : "mdi:alert-circle-outline");
      if (status) {
        status.textContent = resultMessage;
        status.className = `refresh-status visible ${success ? "success" : "error"}`;
      }
      this._refreshResultTimer = window.setTimeout(() => {
        if (generation !== this._refreshGeneration) return;
        button.className = "rail";
        button.setAttribute("aria-label", "Обновить");
        icon.setAttribute("icon", "mdi:refresh");
        if (status) {
          status.textContent = "";
          status.className = "refresh-status";
        }
        this._refreshResultTimer = null;
      }, REFRESH_RESULT_MS);
    }

    _renderPanelConfig() {
      const config = this._config();
      const title = this.shadowRoot?.querySelector(".heading-title");
      if (title && config.title) title.textContent = config.title;
      const integrationVersion = config.integration_version || "—";
      const versionLabel = this.shadowRoot?.getElementById("header-integration-version");
      if (versionLabel) versionLabel.textContent = ` / ${integrationVersion}`;
      const settingsVersion = this.shadowRoot?.getElementById("settings-integration-version");
      if (settingsVersion) settingsVersion.textContent = integrationVersion;

      const hero = this.shadowRoot?.querySelector("nikas-house-main-hero");
      if (hero && config.hero && hero._nikasConfig !== config.hero) {
        hero._nikasConfig = config.hero;
        hero.setConfig({ ...config.hero, standalone: true });
      }
      if (hero && this._hass) hero.hass = this._hass;
      this._renderSectionLinks(config.hero?.routes || {});
      this._renderTabs();
    }

    _renderSectionLinks(routes) {
      for (const link of this.shadowRoot.querySelectorAll("[data-section-route]")) {
        const path = routes[link.dataset.sectionRoute];
        if (typeof path !== "string" || !/^\/(?!\/)/.test(path)) {
          link.hidden = true;
          link.removeAttribute("href");
          continue;
        }
        link.hidden = false;
        link.setAttribute("href", path);
        link.onclick = (event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          this._resetForNavigation();
          navigate(path);
        };
      }
    }

    _renderTabs() {
      const nav = this.shadowRoot?.querySelector("nav");
      if (!nav) return;
      const tabs = Array.isArray(this._config().tabs) ? this._config().tabs : [];
      if (this._tabs === tabs) {
        this._syncSection();
        return;
      }
      this._tabs = tabs;
      nav.style.setProperty("--house-tab-count", String(Math.max(tabs.length, 1)));
      nav.replaceChildren();

      for (const tab of tabs) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tab";
        button.dataset.tabId = tab.id;

        const icon = document.createElement("ha-icon");
        icon.setAttribute("icon", tab.icon || "mdi:view-dashboard-outline");
        icon.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.textContent = tab.label || tab.title || tab.id;
        button.append(icon, label);
        button.onclick = () => {
          if (button.getAttribute("aria-current") !== "page") {
            if (tab.id !== "home" && !LOCAL_SECTIONS.has(tab.id)) this._resetForNavigation();
            navigate(tab.path);
          }
        };
        nav.appendChild(button);
      }
      this._syncSection();
    }

    _syncSection() {
      const path = window.location.pathname.replace(/\/$/, "");
      const tabId = this._tabs?.find((tab) => tab.path === path)?.id || "home";
      const sectionId = LOCAL_SECTIONS.has(tabId) ? tabId : "home";
      for (const button of this.shadowRoot.querySelectorAll("[data-tab-id]")) {
        const active = button.dataset.tabId === tabId;
        button.classList.toggle("active", active);
        if (active) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
      if (this._activeSection !== sectionId) {
        this._activeSection = sectionId;
        for (const section of this.shadowRoot.querySelectorAll("[data-section]")) {
          section.hidden = section.dataset.section !== sectionId;
        }
        this._resetForNavigation();
      }
      if (sectionId === "telemetry") this._updateTelemetry();
    }

    _updateTelemetry() {
      const entities = this._config().hero?.entities || {};
      const readings = [
        ["phase-a", entities.power?.[0], "В"],
        ["phase-b", entities.power?.[1], "В"],
        ["phase-c", entities.power?.[2], "В"],
        ["water", entities.water, "бар"],
        ["internet", entities.internet],
        ["heating", entities.heating?.main_temp, "°C"],
      ];
      for (const [name, id, unit] of readings) {
        const node = this.shadowRoot.querySelector(`[data-reading="${name}"]`);
        const text = readingText(this._hass, id, unit);
        if (node.textContent !== text) node.textContent = text;
      }
    }

    _syncNavigationLayout() {
      const root = this.shadowRoot;
      const app = root.querySelector(".app");
      const nav = root.querySelector(".primary-nav");
      const wide = app.clientWidth >= WIDE_NAVIGATION_MIN_WIDTH;
      const destination = root.querySelector(wide ? ".header-frame" : ".bottom");
      if (nav.parentElement === destination) return;
      const menu = root.getElementById("menu");
      const focused = root.activeElement;
      app.classList.toggle("wide-navigation", wide);
      if (wide) {
        destination.insertBefore(menu, root.getElementById("refresh"));
        destination.insertBefore(nav, menu);
      } else {
        destination.append(nav);
        menu.parentElement.insertBefore(menu, root.getElementById("heading"));
      }
      if (focused && root.activeElement !== focused) focused.focus({ preventScroll: true });
    }

    _storageKey() {
      const panelId = String(this._config().id || "house-overview").replace(/[^a-z0-9._-]/gi, "_");
      return `nikas-house:transform-canvas:v1:${panelId}`;
    }

    _loadState() {
      this._state = { scale: 1, x: 0, y: 0 };
      try {
        const stored = JSON.parse(window.localStorage.getItem(this._storageKey()) || "null");
        if (!stored || typeof stored !== "object") return;
        this._state = {
          scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, finite(stored.scale, 1))),
          x: finite(stored.x, 0),
          y: finite(stored.y, 0),
        };
        if (this._state.scale <= 1) this._state = { scale: this._state.scale, x: 0, y: 0 };
      } catch (_error) {
        // Local preference storage is optional; the in-memory transform remains usable.
      }
    }

    _persistState() {
      try {
        window.localStorage.setItem(this._storageKey(), JSON.stringify(this._state));
      } catch (_error) {
        // Keep the current session functional when storage is unavailable.
      }
    }

    _canvas() {
      return this.shadowRoot?.querySelector(".work-canvas");
    }

    _viewport() {
      return this.shadowRoot?.querySelector(".canvas-viewport");
    }

    _contentBounds(scale = this._state.scale) {
      const canvas = this._canvas();
      const viewport = this._viewport();
      if (!canvas || !viewport || scale <= 1) return { minX: 0, minY: 0 };
      const viewportWidth = Math.max(0, (viewport.clientWidth || 0) - (canvas.offsetLeft || 0));
      const viewportHeight = Math.max(0, (viewport.clientHeight || 0) - (canvas.offsetTop || 0));
      const contentWidth = Math.max(canvas.offsetWidth || 0, canvas.scrollWidth || 0);
      const contentHeight = Math.max(canvas.offsetHeight || 0, canvas.scrollHeight || 0);
      return {
        minX: Math.min(0, viewportWidth - contentWidth * scale),
        minY: Math.min(0, viewportHeight - contentHeight * scale),
      };
    }

    _clampedState(scale, x, y) {
      const safeScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, finite(scale, 1)));
      if (safeScale <= 1) return { scale: safeScale, x: 0, y: 0 };
      const bounds = this._contentBounds(safeScale);
      return {
        scale: safeScale,
        x: Math.min(0, Math.max(bounds.minX, finite(x, 0))),
        y: Math.min(0, Math.max(bounds.minY, finite(y, 0))),
      };
    }

    _setTransform(scale, x, y) {
      this._state = this._clampedState(scale, x, y);
      this._applyTransform();
    }

    _applyTransform() {
      const canvas = this._canvas();
      const viewport = this._viewport();
      if (!canvas || !viewport) return;
      const zoomed = this._state.scale > 1.0001;
      if (!zoomed) this._state = { scale: this._state.scale, x: 0, y: 0 };
      viewport.classList.toggle("zoomed", zoomed);
      const { scale, x, y } = this._state;
      canvas.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
      canvas.classList.add("ready");
    }

    _scheduleClamp() {
      if (this._frame !== null) {
        (window.cancelAnimationFrame || window.clearTimeout)(this._frame);
      }
      const schedule = window.requestAnimationFrame || ((callback) => window.setTimeout(callback, 0));
      this._frame = schedule(() => {
        this._frame = null;
        this._syncNavigationLayout();
        const current = this._state;
        this._state = this._clampedState(current.scale, current.x, current.y);
        this._applyTransform();
        this._persistState();
      });
    }

    _observeGeometry() {
      if (this._resizeObserver || typeof ResizeObserver !== "function") return;
      this._resizeObserver = new ResizeObserver(() => this._scheduleClamp());
      const viewport = this._viewport();
      const canvas = this._canvas();
      if (viewport) this._resizeObserver.observe(viewport);
      if (canvas) this._resizeObserver.observe(canvas);
    }

    _installGestureListeners() {
      const viewport = this._viewport();
      if (!viewport || viewport.dataset.gesturesInstalled === "true") return;
      viewport.dataset.gesturesInstalled = "true";
      viewport.addEventListener("pointerdown", this._onPointerDown, { passive: false });
      viewport.addEventListener("pointermove", this._onPointerMove, { passive: false });
      viewport.addEventListener("pointerup", this._onPointerUp, { passive: false });
      viewport.addEventListener("pointercancel", this._onPointerCancel, { passive: false });
      viewport.addEventListener("click", this._onGuardedActivation, true);
      viewport.addEventListener("contextmenu", this._onGuardedActivation, true);
    }

    _removeGestureListeners() {
      const viewport = this._viewport();
      if (!viewport || viewport.dataset.gesturesInstalled !== "true") return;
      delete viewport.dataset.gesturesInstalled;
      viewport.removeEventListener("pointerdown", this._onPointerDown);
      viewport.removeEventListener("pointermove", this._onPointerMove);
      viewport.removeEventListener("pointerup", this._onPointerUp);
      viewport.removeEventListener("pointercancel", this._onPointerCancel);
      viewport.removeEventListener("click", this._onGuardedActivation, true);
      viewport.removeEventListener("contextmenu", this._onGuardedActivation, true);
    }

    _pointerRecord(event) {
      return {
        id: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        holdTarget: event.composedPath?.()[0] || event.target,
      };
    }

    _pointerDown(event) {
      if (event.pointerType !== "touch") return;
      const record = this._pointerRecord(event);
      this._pointers.set(event.pointerId, record);
      if (this._state.scale > 1) this._capturePointer(event.pointerId);

      if (this._pointers.size === 1) {
        this._session = {
          startedAt: performance.now(),
          maxPointers: 1,
          moved: false,
          multi: false,
          cancelledHold: false,
          startState: { ...this._state },
          startX: record.clientX,
          startY: record.clientY,
        };
      } else if (this._pointers.size === 2 && this._session) {
        for (const pointer of this._pointers.values()) this._capturePointer(pointer.id);
        this._session.multi = true;
        this._session.maxPointers = 2;
        this._cancelPendingHolds();
        this._suppressClicksUntil = Date.now() + CLICK_GUARD;
        this._beginPinch();
        event.preventDefault();
      } else if (this._session) {
        this._session.maxPointers = Math.max(this._session.maxPointers, this._pointers.size);
        this._session.moved = true;
        this._cancelPendingHolds();
        event.preventDefault();
      }
    }

    _beginPinch() {
      const points = [...this._pointers.values()].slice(0, 2);
      if (points.length !== 2) return;
      const mid = midpoint(points[0], points[1]);
      const canvas = this._canvas();
      const viewport = this._viewport();
      if (!canvas || !viewport) return;
      const rect = viewport.getBoundingClientRect();
      const localX = mid.clientX - rect.left - canvas.offsetLeft;
      const localY = mid.clientY - rect.top - canvas.offsetTop;
      const nativeScrollY = this._state.scale <= 1 ? viewport.scrollTop : 0;
      this._pinch = {
        distance: Math.max(1, distance(points[0], points[1])),
        scale: this._state.scale,
        contentX: (localX - this._state.x) / this._state.scale,
        contentY: (localY + nativeScrollY - this._state.y) / this._state.scale,
        startMidX: mid.clientX,
        startMidY: mid.clientY,
      };
    }

    _pointerMove(event) {
      if (event.pointerType !== "touch") return;
      const record = this._pointers.get(event.pointerId);
      if (!record || !this._session) return;
      record.clientX = event.clientX;
      record.clientY = event.clientY;

      if (this._session.multi) {
        if (this._pointers.size < 2 || !this._pinch) return;
        const points = [...this._pointers.values()].slice(0, 2);
        const currentDistance = Math.max(1, distance(points[0], points[1]));
        const mid = midpoint(points[0], points[1]);
        const distanceDelta = Math.abs(currentDistance - this._pinch.distance);
        const midpointDelta = Math.hypot(
          mid.clientX - this._pinch.startMidX,
          mid.clientY - this._pinch.startMidY,
        );
        if (!this._session.moved && distanceDelta < PAN_THRESHOLD && midpointDelta < PAN_THRESHOLD) {
          return;
        }
        this._session.moved = true;
        const canvas = this._canvas();
        const viewport = this._viewport();
        if (!canvas || !viewport) return;
        const rect = viewport.getBoundingClientRect();
        const localX = mid.clientX - rect.left - canvas.offsetLeft;
        const localY = mid.clientY - rect.top - canvas.offsetTop;
        const scale = this._pinch.scale * currentDistance / this._pinch.distance;
        const boundedScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
        const x = localX - this._pinch.contentX * boundedScale;
        const y = localY - this._pinch.contentY * boundedScale;
        if (boundedScale > 1) viewport.scrollTop = 0;
        this._setTransform(boundedScale, x, y);
        this._suppressClicksUntil = Date.now() + CLICK_GUARD;
        event.preventDefault();
        return;
      }

      if (this._state.scale <= 1) return;
      const deltaX = event.clientX - this._session.startX;
      const deltaY = event.clientY - this._session.startY;
      if (!this._session.moved && Math.hypot(deltaX, deltaY) < PAN_THRESHOLD) return;
      if (!this._session.moved) {
        this._session.moved = true;
        this._cancelPendingHolds();
      }
      this._setTransform(
        this._session.startState.scale,
        this._session.startState.x + deltaX,
        this._session.startState.y + deltaY,
      );
      this._suppressClicksUntil = Date.now() + CLICK_GUARD;
      event.preventDefault();
    }

    _pointerEnd(event, cancelled) {
      if (this._sendingPointerCancel || event.pointerType !== "touch") return;
      const session = this._session;
      if (!session || !this._pointers.has(event.pointerId)) return;
      this._pointers.delete(event.pointerId);
      try {
        this._viewport()?.releasePointerCapture?.(event.pointerId);
      } catch (_error) {
        // The browser may already have released capture.
      }

      if (cancelled) session.moved = true;
      if (session.multi && this._pointers.size < 2 && this._pinch) {
        this._pinch = null;
        if (session.moved && this._state.scale >= 0.97 && this._state.scale <= 1.03) {
          this._resetTransform(true);
        } else {
          this._persistState();
        }
      }

      if (this._pointers.size !== 0) return;
      const elapsed = performance.now() - session.startedAt;
      const twoFingerTap = !cancelled
        && session.multi
        && session.maxPointers === 2
        && !session.moved
        && elapsed <= TAP_DURATION;

      if (twoFingerTap) {
        const now = performance.now();
        if (now - this._lastTwoFingerTap <= DOUBLE_TAP_GAP) {
          this._lastTwoFingerTap = 0;
          this._resetTransform(true);
        } else {
          this._lastTwoFingerTap = now;
        }
      } else if (session.moved || session.multi) {
        this._persistState();
      }

      if (session.moved || session.multi) {
        this._suppressClicksUntil = Date.now() + CLICK_GUARD;
      }
      this._session = null;
      this._pinch = null;
    }

    _cancelPendingHolds() {
      if (!this._session || this._session.cancelledHold) return;
      this._session.cancelledHold = true;
      this._sendingPointerCancel = true;
      try {
        for (const pointer of this._pointers.values()) {
          const target = pointer.holdTarget;
          if (!target?.dispatchEvent) continue;
          const init = {
            bubbles: true,
            composed: true,
            cancelable: false,
            pointerId: pointer.id,
            pointerType: "touch",
          };
          const cancelEvent = typeof PointerEvent === "function"
            ? new PointerEvent("pointercancel", init)
            : new Event("pointercancel", init);
          target.dispatchEvent(cancelEvent);
        }
      } finally {
        this._sendingPointerCancel = false;
      }
    }

    _guardActivation(event) {
      if (Date.now() >= this._suppressClicksUntil && !this._session?.moved && !this._session?.multi) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
    }

    _resetTransform(showStatus) {
      this._state = { scale: 1, x: 0, y: 0 };
      const viewport = this._viewport();
      if (viewport) viewport.scrollTop = 0;
      this._applyTransform();
      this._persistState();
      if (showStatus) this._showScaleStatus();
    }

    _resetForNavigation() {
      const viewport = this._viewport();
      if (viewport) viewport.scrollTop = 0;
      const current = this._state;
      this._state = this._clampedState(current.scale, 0, 0);
      this._applyTransform();
      this._persistState();
    }

    _capturePointer(pointerId) {
      try {
        this._viewport()?.setPointerCapture?.(pointerId);
      } catch (_error) {
        // Pointer capture is an optimization, not a state dependency.
      }
    }

    _showScaleStatus() {
      const status = this.shadowRoot?.querySelector(".scale-status");
      if (!status) return;
      if (this._statusTimer !== null) window.clearTimeout(this._statusTimer);
      status.classList.add("visible");
      this._statusTimer = window.setTimeout(() => {
        status.classList.remove("visible");
        this._statusTimer = null;
      }, 1100);
    }
  }

  customElements.define(ELEMENT_NAME, NikasHouseOverview);
})();
