from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).parents[1]
FRONTEND = ROOT / "custom_components" / "nikas_house" / "frontend"


def test_house_visual_scene_is_local_layered_and_fail_closed() -> None:
    bundle = (FRONTEND / "nikas-house-hero.js").read_text(encoding="utf-8")
    asset_path = FRONTEND / "assets" / "house-hero-photo-day-v3.webp"
    asset = asset_path.read_bytes()

    assert 'const ELEMENT_NAME = "nikas-house-main-hero"' in bundle
    assert "base64" not in bundle.lower()
    assert "https://" not in bundle
    assert '"unknown"' in bundle
    assert '"unavailable"' in bundle
    assert "min < 125 || max > 275" in bundle
    assert "min < 150 || max > 265" in bundle
    assert "Нет данных" in bundle
    assert "Авария" in bundle
    assert "Рабочий предел" in bundle
    assert "Внимание" in bundle

    # The decorative asset is a local binary image, not Base64 or an external URL.
    assert asset_path.suffix == ".webp"
    assert len(asset) > 10_000
    assert asset[:4] == b"RIFF"
    assert b"WEBP" in asset[:16]
    assert int.from_bytes(asset[4:8], "little") + 8 == len(asset)
    assert asset[12:16] in {b"VP8 ", b"VP8L", b"VP8X"}


def test_house_visual_scene_keeps_data_and_art_separate() -> None:
    renderer = (ROOT / "generator" / "render_house.py").read_text(encoding="utf-8")
    assert '"type": "custom:nikas-house-main-hero"' in renderer
    assert '"power": [entities["power_a"], entities["power_b"], entities["power_c"]]' in renderer
    assert '"water": entities["water_drinking"]' in renderer
    assert '"internet": entities["internet"]' in renderer
    assert '"access": {' in renderer
    assert "HOUSE_HERO_ASSET_URL" in renderer
    assert "house-hero-photo-day-v3.webp?build=v1_0_0_b001" in renderer


def test_house_frontend_anchors_zones_in_source_image_space() -> None:
    frontend = (ROOT / "custom_components" / "nikas_house" / "frontend" / "nikas-house-hero.js").read_text(encoding="utf-8")
    assert 'viewBox="0 0 ${PHOTO_WIDTH} ${PHOTO_HEIGHT}"' in frontend
    assert 'preserveAspectRatio="xMidYMid slice"' in frontend
    assert "vector-effect:non-scaling-stroke" in frontend
    assert "camera-pill" not in frontend
    assert "info-stack" in frontend
    assert "Дата и время" in frontend
    assert "min < 125 || max > 275" in frontend
    assert "min < 150 || max > 265" in frontend


def test_house_generated_fallback_uses_upstream_stabilizer_policy() -> None:
    renderer = (ROOT / "generator" / "house_base.py").read_text(encoding="utf-8")
    assert "(pe.v|min)<125" in renderer
    assert "(pe.v|max)>275" in renderer
    assert "(pe.v|min)<150" in renderer
    assert "(pe.v|max)>265" in renderer
    assert "(pe.v|min)<198" not in renderer


def test_house_visual_scene_is_daytime_light_and_mobile_first() -> None:
    bundle = (FRONTEND / "nikas-house-hero.js").read_text(encoding="utf-8")
    asset_path = FRONTEND / "assets" / "house-hero-photo-day-v3.webp"

    # The first screen still ends above the fixed global tab bar.
    assert "height:var(--house-hero-available-height,calc(100dvh - 224px))" in bundle
    assert "min-height:0" in bundle
    assert 'const GLOBAL_TABBAR_ID = "nikas-house-global-tabbar"' in bundle
    assert "tabBar.getBoundingClientRect().top" in bundle
    assert "bottom - top" in bundle

    # The same art covers the phone scene and fits in a dedicated desktop frame.
    assert asset_path.exists()
    assert "center 50%/cover no-repeat" in bundle
    assert "background-size:contain" in bundle

    # Opaque card surfaces follow the Home Assistant theme in the live photo scene.
    assert 'this.toggleAttribute("dark", Boolean(hass?.themes?.darkMode))' in bundle
    assert "background:var(--scene-card)" in bundle
    assert "--scene-card:var(--card-background-color" in bundle

    # Five top statuses remain legible by stacking icon/text vertically on mobile.
    assert "flex-direction:column" in bundle
    assert "justify-content:center" in bundle

    # Zones and desktop callouts use one source coordinate system.
    assert "const PHOTO_WIDTH = 1024" in bundle
    assert "const PHOTO_HEIGHT = 1536" in bundle
    assert 'preserveAspectRatio="xMidYMid slice"' in bundle
    assert "window: { x: 182, y: 738, width: 170, height: 158 }" in bundle
    assert "gate: { x: 112, y: 986, width: 260, height: 188 }" in bundle
    assert "door: { x: 724, y: 974, width: 128, height: 200 }" in bundle


def test_house_visual_scene_point_patches_without_optional_indicator() -> None:
    bundle = (FRONTEND / "nikas-house-hero.js").read_text(encoding="utf-8")

    # The only direct innerHTML write is the pre-live loading placeholder.
    assert bundle.count("this.shadowRoot.innerHTML") == 1
    assert "commitStableMarkup(this.shadowRoot, markup)" in bundle
    assert "sameTreeShape" in bundle
    assert "syncTree" in bundle
    assert "_nikasRouteBound" in bundle
    assert "commitStableMarkup(this.shadowRoot, markup);\n    // Stable state updates" in bundle
    assert "this._bindRoutes();\n    this._scheduleViewportFit();" in bundle
    assert "if (replaced) this._bindRoutes()" not in bundle
    assert "connection-primary" not in bundle
    assert "connection-secondary" not in bundle
    top = bundle[bundle.index('<div class="top-grid">'):bundle.index('</div>', bundle.index('<div class="top-grid">'))]
    assert top.index('"Окна"') < top.index('"Двери"') < top.index('"Свет"') < top.index('"Движение"') < top.index('"Климат"')
    overview = bundle[bundle.index('<div class="overview-cards">'):bundle.index('<div class="house-scene">')]
    assert overview.index("Погода") < overview.index("Дата и время") < overview.index("Защита") < overview.index("Камеры")
    assert 'this._card(security.icon,"Безопасность",security.label,security.tone,routes.safety)' not in bundle

    # Meaningful mobile text never falls below the v1.7 12px floor.
    for forbidden in (
        "font-size:8px",
        "font-size:9px",
        "font-size:9.5px",
        "font-size:10px",
        "font-size:11px",
    ):
        assert forbidden not in bundle


def test_house_status_uses_only_its_semantic_bindings() -> None:
    bundle = (FRONTEND / "nikas-house-hero.js").read_text(encoding="utf-8")

    assert "this._water(entities.water)" in bundle
    assert "IRRIGATION_PRESSURE_ENTITY" not in bundle
    assert "friendly_name" not in bundle
    assert "this._binarySummary(entities.windows)" in bundle


def test_house_utility_cards_include_separate_gas_and_electric_indicators() -> None:
    bundle = (FRONTEND / "nikas-house-hero.js").read_text(encoding="utf-8")

    assert '_utility(title, tone, route, detail = "", icon = "")' in bundle
    assert '<button class="utility-card ${tone}"' in bundle
    assert ".utility-card{min-height:56px" in bundle
    assert ".utility-card strong{font-size:16px}" in bundle
    assert "utility-copy" not in bundle
    assert ".resource-icon{display:none}" in bundle
    assert 'this._utility("Электросеть",power.tone,routes.electricity,powerDetail,"mdi:flash")' in bundle
    assert 'this._utility("Вода",water.tone,routes.water,waterDetail,"mdi:water-outline")' in bundle
    assert 'this._utility("Интернет",internet.tone,routes.network,internet.label,"mdi:wifi")' in bundle
    assert 'this._heatingUtility(heating,routes.heating)' in bundle
    assert 'class="boiler-flame" icon="mdi:fire"' in bundle
    assert 'class="boiler-reserve" icon="mdi:flash"' in bundle
    assert 'this._card("mdi:thermostat","Климат",climate.value,climate.tone,routes.climate,climate.detail)' in bundle
    assert "climateBad" not in bundle
    assert "climateActive" not in bundle


def test_access_cards_use_the_verified_autonomous_access_route() -> None:
    bundle = (FRONTEND / "nikas-house-hero.js").read_text(encoding="utf-8")

    assert "const accessRoute = routes.access || routes.open" in bundle
    assert '"Двери",doors.value,doors.tone,doorsRoute' in bundle
    assert '{ kind: "gate", state: gate, title: gate.label, detail: gate.detail, route: accessRoute }' in bundle
    assert '{ kind: "door", state: entrance, title: entrance.label, detail: entrance.detail, route: accessRoute }' in bundle
    assert '{ kind: "window", state: windows, title: "Окна", detail: windowLabel + windowDetail, route: windowsRoute }' in bundle
    assert 'data-route="${escapeHtml(route)}"' in bundle
