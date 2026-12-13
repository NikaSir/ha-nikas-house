const ELEMENT_NAME = "nikas-house-main-hero";
const DEFAULT_ASSET = "/nikas_house/frontend/assets/house-hero-photo-day-v3.webp?build=v1_0_0_b001";
const GLOBAL_TABBAR_ID = "nikas-house-global-tabbar";
const BAD_STATES = new Set(["unknown", "unavailable", "none", "null", ""]);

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

function pressureValue(value) {
  const raw = String(value ?? "").trim();
  return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw) ? numeric(raw) : null;
}

function boilerFault(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (BAD_STATES.has(raw)) return null;
  return !["ошибок нет", "no errors", "0"].includes(raw);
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
    const pressure = pressureValue(this._state(id));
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

  _heating(cfg = {}) {
    const main = this._state(cfg.main);
    const reserve = this._state(cfg.reserve);
    const mainActive = main === "on";
    const reserveActive = reserve === "on";
    const active = mainActive || reserveActive;
    const idle = main === "off" && reserve === "off";
    const pressure = pressureValue(this._state(cfg.pressure));
    const mainFault = boilerFault(this._state(cfg.main_error));
    const reserveFault = boilerFault(this._state(cfg.reserve_error));

    if (mainFault || reserveFault) {
      const detail = mainFault && reserveFault
        ? "Ошибки котлов"
        : mainFault ? "Ошибка основного" : "Ошибка резервного";
      return { active, idle, tone: "red", detail };
    }
    if (pressure !== null && pressure < 1.6) {
      return { active, idle, tone: "orange", detail: `Давление ${String(pressure).replace(".", ",")} бар` };
    }
    if (pressure === null || mainFault === null || reserveFault === null) {
      return { active, idle, tone: "grey", detail: "Нет данных" };
    }
    if (!active) {
      return { active, idle, tone: "green", detail: idle ? "Ожидание" : "Активность неизвестна" };
    }
    const name = mainActive ? "Основной" : "Резервный";
    const temperature = numeric(this._state(mainActive ? cfg.main_temp : cfg.reserve_temp));
    const detail = temperature === null ? name : `${name} · ${temperature.toFixed(0)} °C`;
    return { active, idle, tone: "green", detail };
  }

  _weather(id) {
    const entity = this._entity(id);
    if (!entity || BAD_STATES.has(String(entity.state).toLowerCase())) return { label: "Погода", detail: "Нет данных", icon: "mdi:weather-cloudy", tone: "grey" };
    const temperature = numeric(entity.attributes?.temperature);
    return {
      label: temperature === null ? WEATHER_LABELS[entity.state] ?? entity.state : `${temperature.toFixed(1)}°`,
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
    const openIcon = kind === "gate" ? "mdi:garage-open" : "mdi:door-open";
    const closedIcon = kind === "gate" ? "mdi:garage" : "mdi:door-closed";
    if (state === "on") return { label, detail: "Открыто", tone: "yellow", icon: openIcon };
    if (state === "off") return { label, detail: "Закрыто", tone: "green", icon: closedIcon };
    return { label, detail: "Нет данных", tone: "grey", icon: kind === "gate" ? "mdi:garage-alert" : "mdi:door-alert" };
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

  _utility(title, tone, route, detail = "") {
    return `<button class="utility-card ${tone}" data-route="${escapeHtml(route)}" type="button"><strong>${escapeHtml(title)}</strong><span${detail ? "" : " hidden"}>${escapeHtml(detail || " ")}</span></button>`;
  }

  _heatingUtility(heating, route) {
    const flameLabel = heating.active
      ? "Котёл активен"
      : heating.idle ? "Котлы в ожидании" : "Активность котлов неизвестна";
    return `<button class="utility-card ${heating.tone}" data-route="${escapeHtml(route)}" type="button"><strong class="heating-title">Отопление<ha-icon class="boiler-flame" icon="mdi:fire" role="img" aria-label="${flameLabel}" data-active="${heating.active}"></ha-icon></strong><span>${escapeHtml(heating.detail)}</span></button>`;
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
    const entrance = this._access(entities.access?.entrance, "Входная");
    const weather = this._weather(entities.weather);
    const cameras = this._camera(entities.cameras);
    const power = this._power(entities.power);
    const water = this._water(entities.water);
    const internet = this._internet(entities.internet);
    const heating = this._heating(entities.heating ?? {});

    const windowLabel = windows.available > 0 ? `${windows.active} открыто` : "Нет данных";
    const windowDetail = windows.available > 0 && windows.missing ? ` · ${windows.detail}` : "";
    const now = new Date();
    const time = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const date = now.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

    const markup = `<style>
      :host{
        display:block;
        --green:#348644;--yellow:#925019;--orange:#96501d;--red:#b83033;--blue:#007b9e;--grey:#62615f;
        --ink:#191919;--muted:#575757;--scene-card:#fbfbfb;--scene-border:#d9d8d6;--scene-frame:#efeeec;
        --green-chip:#e9f1e9;--green-chip-ink:#2d6c3a;--warning-chip:#f3eae3;--warning-chip-ink:#8c4616;
        --red-chip:#f6e5e5;--red-chip-ink:#a52c30;--grey-chip:#eeedeb;--grey-chip-ink:#575757;
        --zone-green:#3a984c;--zone-orange:#ac621f;
      }
      :host([dark]){
        --green:#87ce92;--yellow:#f3bf85;--orange:#f3ae79;--red:#f38c91;--blue:#84cfe3;--grey:#c3bdb7;
        --ink:var(--primary-text-color,#f3f1ee);--muted:var(--secondary-text-color,#c3bdb7);
        --scene-card:var(--card-background-color,var(--ha-card-background,#252321));
        --scene-border:var(--divider-color,#494440);--scene-frame:var(--primary-background-color,#1d1b19);
        --green-chip:#283b2d;--green-chip-ink:#a4d8ac;--warning-chip:#463427;--warning-chip-ink:#ffd0a6;
        --red-chip:#4a2d2f;--red-chip-ink:#ffc0c2;--grey-chip:#393632;--grey-chip-ink:#d7d0c8;
        --zone-green:#81c78c;--zone-orange:#efa369;
      }
      ha-card{overflow:hidden;border-radius:14px;background:var(--scene-frame);border:1px solid var(--scene-border);box-shadow:0 0 0 4px var(--scene-frame)}
      .hero{position:relative;height:760px;min-height:calc(100svh - 166px);max-height:850px;overflow:hidden;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0) 30%,rgba(255,255,255,.06) 76%,rgba(235,248,255,.18)),url("${escapeHtml(asset)}") center 50%/cover no-repeat;color:var(--ink);font-family:var(--paper-font-body1_-_font-family,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif)}
      button{font:inherit;color:inherit}
      .top-grid{position:absolute;z-index:4;left:12px;right:12px;top:12px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
      .status-card,.float-card,.utility-card,.callout{border:1px solid var(--scene-border);background:var(--scene-card);border-radius:12px}
      .status-card{min-width:0;height:74px;padding:9px 8px;border-radius:16px;display:flex;gap:7px;align-items:center;cursor:pointer;text-align:left;appearance:none}
      [hidden]{display:none!important}.status-card ha-icon{width:24px;flex:0 0 24px}.status-copy{min-width:0;display:flex;flex-direction:column;line-height:1.1}.status-copy small{font-size:12px;font-weight:750;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.status-copy strong{margin-top:5px;font-size:15px;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.status-copy em{margin-top:4px;font-size:12px;font-style:normal;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .green{--status-tone:var(--green)}.yellow{--status-tone:var(--yellow)}.orange{--status-tone:var(--orange)}
      .red{--status-tone:var(--red)}.blue{--status-tone:var(--blue)}.grey{--status-tone:var(--grey)}
      .status-card ha-icon,.info-card ha-icon{color:var(--status-tone)}
      .status-card.orange em{color:var(--orange)}
      .info-grid{position:absolute;z-index:4;left:12px;right:12px;top:102px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      .info-card{min-width:0;min-height:66px;border-radius:16px;padding:10px 14px;display:flex;align-items:center;gap:10px;text-align:left;appearance:none}.info-card[data-route]{cursor:pointer}.info-card ha-icon{--mdc-icon-size:25px;width:25px;height:25px;flex:0 0 25px}.info-copy{min-width:0;display:flex;flex-direction:column;line-height:1.12}.info-copy small{font-size:12px;font-weight:750;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.info-copy strong{margin-top:4px;font-size:20px;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.info-copy em{margin-top:3px;font-size:12px;font-style:normal;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .zones{position:absolute;z-index:2;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}.zone{fill:none;stroke:var(--zone-green);stroke-width:4;vector-effect:non-scaling-stroke;filter:drop-shadow(0 0 7px rgba(46,189,89,.34))}.zone.yellow{stroke:var(--yellow);filter:drop-shadow(0 0 7px rgba(255,191,0,.42))}.zone.orange{stroke:var(--zone-orange);filter:drop-shadow(0 0 7px rgba(242,139,0,.42))}.zone.red{stroke:var(--red);filter:drop-shadow(0 0 7px rgba(229,57,53,.4))}.zone.grey{stroke:rgba(122,137,148,.6);filter:none}
      .callout{position:absolute;z-index:4;padding:9px 12px;cursor:pointer;min-width:108px;appearance:none}.callout b{display:block;font-size:13px;color:var(--ink)}.callout span{display:block;margin-top:3px;font-size:12px;font-weight:800}.window-callout{left:7%;top:max(39%,286px)}.gate-callout{left:4%;top:max(59%,344px)}.door-callout{right:5%;top:56%}
      .utilities{position:absolute;z-index:4;left:12px;right:12px;bottom:12px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.utility-card{padding:8px 10px;min-height:60px;cursor:pointer;appearance:none;display:grid;align-content:center;justify-items:center;text-align:center}
      .utility-card span{border-radius:6px;padding:3px 7px;font-size:12px;font-weight:700;line-height:1.15}
      .utility-card.green span{background:var(--green-chip);color:var(--green-chip-ink)}
      .utility-card:is(.yellow,.orange) span{background:var(--warning-chip);color:var(--warning-chip-ink)}
      .utility-card.red span{background:var(--red-chip);color:var(--red-chip-ink)}
      .utility-card.grey span{background:var(--grey-chip);color:var(--grey-chip-ink)}
      .utility-card strong{margin-top:3px;min-width:0;max-width:100%;font-size:17px;font-weight:700;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .heating-title{display:inline-flex;align-items:center;gap:4px}.heating-title .boiler-flame{--mdc-icon-size:16px;width:16px;height:16px;flex:0 0 16px;color:var(--grey)}.heating-title .boiler-flame[data-active="true"]{color:#e53935}
      [data-route]:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
      @media(max-width:600px){
        .hero{height:var(--house-hero-available-height,calc(100dvh - 224px));min-height:0;max-height:none;background-size:cover;background-position:center 50%}
        .top-grid{gap:5px;left:8px;right:8px;top:8px}.status-card{box-sizing:border-box;height:92px;padding:5px 3px;gap:2px;flex-direction:column;justify-content:center;text-align:center}.status-card ha-icon{width:20px;flex:0 0 20px}.status-copy{width:100%;align-items:center}.status-copy small{font-size:12px}.status-copy strong{margin-top:2px;font-size:14px}.status-copy em{margin-top:2px;white-space:normal;line-height:12px;min-height:24px}
        .info-grid{left:8px;right:8px;top:108px;gap:6px}.info-card{min-height:58px;padding:7px 9px;gap:7px}.info-card ha-icon{--mdc-icon-size:21px;width:21px;height:21px;flex-basis:21px}.info-copy small{font-size:12px}.info-copy strong{font-size:17px}.info-copy em{font-size:12px}
        .window-callout{left:5%;top:max(38%,268px)}.gate-callout{left:3%;top:max(57%,325px)}.door-callout{right:3%;top:55%}.callout{min-width:92px;padding:7px 8px}.callout b{font-size:12px}.callout span{font-size:12px}
        .utilities{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;left:8px;right:8px;bottom:8px}.utility-card{min-height:56px;padding:7px 8px}.utility-card strong{font-size:16px}
      }
      :host([standalone]){height:100%;min-height:0}
      :host([standalone]) ha-card,:host([standalone]) .hero{height:100%;min-height:0;max-height:none}
    </style>
    <ha-card><div class="hero" aria-label="${escapeHtml(this._config.title || "Дом сейчас")}">
      <div class="top-grid">
        ${this._card("mdi:window-open-variant","Окна",windows.value,windows.tone,windowsRoute,windows.detail)}
        ${this._card("mdi:door-open","Двери",doors.value,doors.tone,doorsRoute,doors.detail)}
        ${this._card("mdi:lightbulb-group","Свет",lights.value,lights.tone,routes.lights,lights.detail)}
        ${this._card("mdi:motion-sensor","Движение",motion.value,motion.tone,routes.activity,motion.detail)}
        ${this._card("mdi:thermostat","Климат",climate.value,climate.tone,routes.climate,climate.detail)}
      </div>
      <div class="info-grid">
        <button class="info-card float-card ${weather.tone}" data-route="${escapeHtml(routes.weather)}" type="button"><ha-icon icon="${escapeHtml(weather.icon)}"></ha-icon><span class="info-copy"><small>Погода</small><strong>${escapeHtml(weather.label)}</strong><em>${escapeHtml(weather.detail)}</em></span></button>
        <button class="info-card float-card ${security.tone}" data-route="${escapeHtml(routes.safety)}" type="button"><ha-icon icon="${escapeHtml(security.icon)}"></ha-icon><span class="info-copy"><small>Защита</small><strong>${escapeHtml(security.label)}</strong><em>${escapeHtml(security.detail || "Состояние дома")}</em></span></button>
        <div class="info-card float-card blue"><ha-icon icon="mdi:calendar-clock"></ha-icon><span class="info-copy"><small>Дата и время</small><strong>${escapeHtml(time)}</strong><em>${escapeHtml(date)}</em></span></div>
        <button class="info-card float-card ${cameras.tone}" data-route="${escapeHtml(routes.cameras)}" type="button"><ha-icon icon="${escapeHtml(cameras.icon)}"></ha-icon><span class="info-copy"><small>Камеры</small><strong>${escapeHtml(cameras.label)}</strong><em>${escapeHtml(cameras.detail)}</em></span></button>
      </div>
      <svg class="zones" viewBox="0 0 1024 1536" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect class="zone ${windows.tone}" x="182" y="738" width="170" height="158" rx="14"></rect>
        <rect class="zone ${gate.tone}" x="112" y="986" width="260" height="188" rx="14"></rect>
        <rect class="zone ${entrance.tone}" x="724" y="974" width="128" height="200" rx="14"></rect>
      </svg>
      <button class="callout window-callout ${windows.tone}" data-route="${escapeHtml(windowsRoute)}" type="button"><b>Окна</b><span>${escapeHtml(windowLabel + windowDetail)}</span></button>
      <button class="callout gate-callout ${gate.tone}" data-route="${escapeHtml(accessRoute)}" type="button"><b>${escapeHtml(gate.label)}</b><span>${escapeHtml(gate.detail)}</span></button>
      <button class="callout door-callout ${entrance.tone}" data-route="${escapeHtml(accessRoute)}" type="button"><b>${escapeHtml(entrance.label)}</b><span>${escapeHtml(entrance.detail)}</span></button>
      <div class="utilities">
        ${this._utility("Электросеть",power.tone,routes.electricity,power.detail || power.label)}
        ${this._utility("Вода",water.tone,routes.water,water.label)}
        ${this._utility("Интернет",internet.tone,routes.network,internet.label)}
        ${this._heatingUtility(heating,routes.heating)}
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
