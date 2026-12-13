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
