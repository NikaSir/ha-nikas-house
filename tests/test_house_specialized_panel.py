from __future__ import annotations

import asyncio
import json
import re
import shutil
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
import yaml

from custom_components.nikas_house.house_panel import (
    HOUSE_PANEL_TEMPLATE,
    HOUSE_PANEL_WEB_COMPONENT,
    async_register_house_panel,
    build_house_panel_spec,
    build_house_unavailable_panel_spec,
    materialize_house_panel_spec,
    select_house_panel_route,
)
from custom_components.nikas_house.const import HOUSE_PANEL_URL_PATH

ROOT = Path(__file__).parents[1]
FRONTEND = ROOT / "custom_components" / "nikas_house" / "frontend"


def _source_tree(tmp_path: Path) -> Path:
    source = tmp_path / "nikas_house"
    (source / "contracts").mkdir(parents=True)
    (source / "manifests").mkdir()
    (source / "navigation").mkdir()
    shutil.copy2(ROOT / "contracts" / "house_home.yaml", source / "contracts" / "house_home.yaml")
    shutil.copy2(ROOT / "manifests" / "house_v13.yaml", source / "manifests" / "house_v13.yaml")
    shutil.copy2(ROOT / "navigation" / "main.yaml", source / "navigation" / "main.yaml")

    contract = yaml.safe_load((source / "contracts" / "house_home.yaml").read_text(encoding="utf-8"))
    manifest = yaml.safe_load((source / "manifests" / "house_v13.yaml").read_text(encoding="utf-8"))
    roles = contract["spec"]["roles"]
    module = manifest["spec"]["views"][0]["modules"][0]
    bindings = {}
    for role, semantic_key in module["bindings"].items():
        domain = roles[role]["allowed_domains"][0]
        bindings[semantic_key] = {
            "entity_id": f"{domain}.{role}",
            "domain": domain,
            "verification": "verified",
        }
    inventory = {
        "api_version": "nikas.home-assistant/semantic-inventory/v1",
        "kind": "SemanticInventory",
        "metadata": {
            "id": "house-test",
            "version": "1.0.0",
            "scrubbed": True,
            "snapshot_id": "sha256:test",
        },
        "spec": {"bindings": bindings},
    }
    (source / "inventory").mkdir()
    (source / "inventory" / "house.yaml").write_text(
        yaml.safe_dump(inventory, allow_unicode=True, sort_keys=False),
        encoding="utf-8",
    )
    return source


def test_house_panel_spec_resolves_verified_semantics(tmp_path: Path) -> None:
    panel = build_house_panel_spec(_source_tree(tmp_path))

    assert panel["id"] == "nikas_house_v13"
    assert panel["title"] == "Дом сейчас"
    assert panel["url_path"] == "dashboard-house-v13"
    assert panel["view_path"] == "home"
    assert panel["default_path"] == "/dashboard-house-v13/home"
    assert [tab["id"] for tab in panel["tabs"]] == [
        "home", "rooms", "telemetry", "statistics", "settings",
    ]
    assert panel["hero"]["standalone"] is True
    assert "type" not in panel["hero"]
    assert "grid_options" not in panel["hero"]
    assert len(panel["hero"]["entities"]["safety"]) == 5
    assert len(panel["hero"]["entities"]["cameras"]) == 8
    assert len(panel["hero"]["entities"]["doors"]) == 15
    assert len(panel["hero"]["entities"]["windows"]) == 14
    assert "binary_sensor.opening_01" in panel["hero"]["entities"]["doors"]
    assert "binary_sensor.opening_15" not in panel["hero"]["entities"]["doors"]
    assert "binary_sensor.opening_17" in panel["hero"]["entities"]["windows"]
    assert panel["hero"]["routes"]["doors"] == "/dashboard-house/doors-all"
    assert panel["hero"]["routes"]["windows"] == "/dashboard-house/windows-all"
    assert panel["hero"]["routes"]["access"] == "/dashboard-access-v1/home"
    assert panel["hero"]["routes"]["climate"] == "/dashboard-zont#zones"
    assert panel["hero"]["routes"]["heating"] == "/dashboard-zont"
    assert panel["hero"]["routes"]["water"] == "/dashboard-water"
    assert panel["hero"]["routes"]["history"] == "/history"
    assert panel["hero"]["routes"]["actions"] == "/dashboard-actions/home"
    assert panel["hero"]["routes"]["infrastructure"] == "/dashboard-infrastructure/overview"
    heating = panel["hero"]["entities"]["heating"]
    assert heating["main_modulation"] == "sensor.heating_main_modulation"
    assert heating["reserve_relay"] == "binary_sensor.heating_reserve_relay"


def test_stair_motion_uses_individual_roles_and_ignores_retired_inventory_binding(tmp_path: Path) -> None:
    source = _source_tree(tmp_path)
    inventory_path, = (source / "inventory").glob("*.yaml")
    document = yaml.safe_load(inventory_path.read_text(encoding="utf-8"))
    # Existing installations may retain the legacy aggregate until their private
    # inventory is revised. It must not be counted or rendered by the new contract.
    document["spec"]["bindings"]["house.home.motion_02"] = {
        "entity_id": "binary_sensor.stair_motion_aggregate",
        "domain": "binary_sensor",
        "verification": "verified",
    }
    inventory_path.write_text(yaml.safe_dump(document), encoding="utf-8")

    motion = build_house_panel_spec(source)["hero"]["entities"]["motion"]
    assert "binary_sensor.stair_motion_aggregate" not in motion
    assert motion.count("binary_sensor.motion_18") == 1
    assert motion.count("binary_sensor.motion_19") == 1
    assert len(motion) == 21


def test_house_panel_accepts_legacy_inventory_without_optional_roles(tmp_path: Path) -> None:
    source = _source_tree(tmp_path)
    inventory_path, = (source / "inventory").glob("*.yaml")
    document = yaml.safe_load(inventory_path.read_text(encoding="utf-8"))
    for role in (
        "climate_13", "heating_pressure", "heating_main_error", "heating_reserve_error",
        "heating_main_modulation", "heating_reserve_relay",
    ):
        document["spec"]["bindings"].pop(f"house.home.{role}")
    inventory_path.write_text(yaml.safe_dump(document), encoding="utf-8")

    panel = build_house_panel_spec(source)

    assert len(panel["hero"]["entities"]["climate"]) == 12
    assert panel["hero"]["entities"]["water"] == "sensor.water_drinking"
    heating = panel["hero"]["entities"]["heating"]
    assert heating["dhw"] == "sensor.heating_dhw"
    assert {"pressure", "main_error", "reserve_error", "main_modulation", "reserve_relay"}.isdisjoint(heating)


def test_house_panel_uses_only_the_declared_parallel_route(tmp_path: Path) -> None:
    selected = select_house_panel_route(set().__contains__, HOUSE_PANEL_URL_PATH)
    assert selected == HOUSE_PANEL_URL_PATH

    panel = materialize_house_panel_spec(build_house_panel_spec(_source_tree(tmp_path)), selected)
    assert panel["url_path"] == "dashboard-house-v13"
    assert panel["default_path"] == "/dashboard-house-v13/home"
    assert panel["sidebar_title"] == "Дом · новая"
    assert panel["tabs"][0]["path"] == "/dashboard-house-v13/home"
    assert panel["tabs"][1]["path"] == "/dashboard-rooms-v11/rooms"
    assert panel["tabs"][2]["path"] == "/dashboard-house-v13/telemetry"
    assert panel["tabs"][3]["path"] == "/dashboard-house-v13/statistics"
    assert panel["tabs"][4]["path"] == "/dashboard-house-v13/settings"


def test_house_panel_never_replaces_an_existing_v13_owner() -> None:
    occupied = {"dashboard-house-v13"}
    assert select_house_panel_route(occupied.__contains__, HOUSE_PANEL_URL_PATH) is None
    assert select_house_panel_route(set().__contains__, "dashboard-house-v12") is None


def test_house_panel_keeps_fail_closed_route_without_private_inventory(
    tmp_path: Path,
) -> None:
    panel = build_house_unavailable_panel_spec(tmp_path / "missing-source")

    assert panel["url_path"] == "dashboard-house-v13"
    assert panel["default_path"] == "/dashboard-house-v13/home"
    assert panel["availability"] == "unavailable"
    assert panel["hero"]["availability"] == "unavailable"
    assert all(not value for value in panel["hero"]["entities"].values())
    assert [tab["id"] for tab in panel["tabs"]] == [
        "home",
        "rooms",
        "telemetry",
        "statistics",
        "settings",
    ]
    assert panel["hero"]["routes"]["climate"] == "/dashboard-zont#zones"
    assert panel["hero"]["routes"]["water"] == "/dashboard-water"


def test_fail_closed_panel_ignores_an_invalid_mutable_route(tmp_path: Path) -> None:
    source = _source_tree(tmp_path)
    manifest_path = source / "manifests" / "house_v13.yaml"
    manifest = yaml.safe_load(manifest_path.read_text(encoding="utf-8"))
    manifest["spec"]["dashboard_path"] = "/unexpected-owner"
    manifest_path.write_text(
        yaml.safe_dump(manifest, allow_unicode=True, sort_keys=False),
        encoding="utf-8",
    )

    panel = build_house_unavailable_panel_spec(source)

    assert panel["url_path"] == "dashboard-house-v13"
    assert panel["default_path"] == "/dashboard-house-v13/home"


def test_house_manifest_declares_integration_owned_specialized_panel() -> None:
    manifest = yaml.safe_load((ROOT / "manifests" / "house_v13.yaml").read_text(encoding="utf-8"))
    frontend = (FRONTEND / "nikas-house-overview.js").read_text(encoding="utf-8")
    bundle = (FRONTEND / "dist/nikas-house-overview.js").read_text(encoding="utf-8")
    const = (FRONTEND.parent / "const.py").read_text(encoding="utf-8")
    contract = json.loads((ROOT / ".nikas-ui-standard.json").read_text(encoding="utf-8"))
    ui_version = manifest["metadata"]["version"]
    assert re.fullmatch(r"\d+\.\d+\.\d+(?:-beta\d{3})?", ui_version)
    assert contract["ui_version"] == ui_version
    assert f'const UI_VERSION = "{ui_version}"' in frontend
    assert f'const UI_VERSION = "{ui_version}"' in bundle
    build_version = ui_version.replace(".", "_").replace("-", "_")
    assert f'HOUSE_PANEL_BUILD = "v{build_version}_b001"' in const
    assert manifest["spec"]["specialized_panel"]["template"] == HOUSE_PANEL_TEMPLATE
    assert HOUSE_PANEL_WEB_COMPONENT == "nikas-house-panel"


@pytest.mark.parametrize("installed_version", ["0.9.9-beta123", None])
def test_registration_passes_the_loaded_integration_version(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, installed_version: str | None,
) -> None:
    class IntegrationNotFound(Exception):
        pass

    calls = []

    async def get_integration(hass, domain):
        assert domain == "nikas_house"
        if installed_version is None:
            raise IntegrationNotFound
        return SimpleNamespace(version=installed_version)

    async def register_panel(**options):
        calls.append(options)

    async def run_executor(callback, *args):
        return callback(*args)

    monkeypatch.setitem(sys.modules, "homeassistant.components", SimpleNamespace(
        frontend=SimpleNamespace(async_panel_exists=lambda *_: False),
        panel_custom=SimpleNamespace(async_register_panel=register_panel),
    ))
    monkeypatch.setitem(sys.modules, "homeassistant.helpers", SimpleNamespace(
        entity_registry=SimpleNamespace(async_get=lambda *_: None, async_entries_for_device=None),
    ))
    monkeypatch.setitem(sys.modules, "homeassistant.loader", SimpleNamespace(
        async_get_integration=get_integration,
        IntegrationNotFound=IntegrationNotFound,
    ))
    hass = SimpleNamespace(data={}, async_add_executor_job=run_executor)
    asyncio.run(async_register_house_panel(hass, tmp_path / "missing-inventory"))

    [registration] = calls
    assert registration["frontend_url_path"] == HOUSE_PANEL_URL_PATH
    assert registration["config"]["integration_version"] == installed_version


def test_house_panel_uses_one_transform_owned_canvas_and_native_chrome() -> None:
    frontend = (FRONTEND / "nikas-house-overview.js").read_text(encoding="utf-8")

    assert 'const ELEMENT_NAME = "nikas-house-panel"' in frontend
    assert frontend.count('class="canvas-viewport"') == 1
    assert frontend.count('class="work-canvas"') == 1
    assert "translate3d(${x}px, ${y}px, 0) scale(${scale})" in frontend
    assert "transform-origin:0 0" in frontend
    assert "scrollLeft" not in frontend
    assert "overflow-x:hidden;overflow-y:auto" in frontend
    assert "if (this._state.scale <= 1) return;" in frontend
    assert "viewport.scrollTop = 0" in frontend
    assert "style.zoom" not in frontend
    assert "window.localStorage" in frontend
    assert "pointercancel" in frontend
    assert "CLICK_GUARD" in frontend
    assert "this._state.scale >= 0.97 && this._state.scale <= 1.03" in frontend
    assert "Масштаб 100%" in frontend
    assert "_lastTwoFingerTap" in frontend

    assert 'icon="mdi:menu"' in frontend
    assert 'new CustomEvent("hass-toggle-menu"' in frontend
    assert "mdi:arrow-left" not in frontend
    assert frontend.index('<header class="header">') < frontend.index('class="canvas-viewport"')
    assert frontend.index('class="canvas-viewport"') < frontend.index('<div class="bottom">')
    assert "height:52px" in frontend
    assert ".rail{width:44px;height:44px" in frontend
    assert "nikas-house-main-hero{position:absolute;inset:12px 12px 20px" in frontend
    assert "height:100dvh" not in frontend
    assert "position:fixed" not in frontend
    assert "grid-template-rows:calc(60px + env(safe-area-inset-top,0px))" in frontend
    assert "calc(64px + env(safe-area-inset-bottom,0px))" in frontend
    assert 'this._hass.callService("nikas_house", "refresh")' in frontend
    assert "window.location.reload" not in frontend
    assert 'button.className = "rail busy"' in frontend
    assert 'icon.setAttribute("icon", success ? "mdi:check"' in frontend


def test_setup_registers_route_and_refresh_service_before_initial_io() -> None:
    setup = (ROOT / "custom_components" / "nikas_house" / "__init__.py").read_text(
        encoding="utf-8"
    )

    register_service = setup.index(
        "hass.services.async_register(DOMAIN, SERVICE_REFRESH, async_handle_refresh)"
    )
    register_panel = setup.index("await async_register_house_panel(hass, source_root)")
    first_refresh = setup.index("await coordinator.async_config_entry_first_refresh()")
    assert register_service < register_panel < first_refresh


def test_house_panel_has_no_permanent_scale_controls() -> None:
    frontend = (FRONTEND / "nikas-house-overview.js").read_text(encoding="utf-8")
    assert "data-zoom" not in frontend
    assert "zoom-in" not in frontend
    assert "zoom-out" not in frontend
    assert "mdi:magnify-plus" not in frontend
    assert "mdi:magnify-minus" not in frontend
