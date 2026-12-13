from types import SimpleNamespace

from custom_components.nikas_house.heating_diagnostics import fill_zont_heating_diagnostics


class Registry:
    def __init__(self, entries):
        self.entities = {entry.entity_id: entry for entry in entries}

    def async_get(self, entity_id):
        return self.entities.get(entity_id)

    def async_get_entity_id(self, domain, platform, unique_id):
        for entry in self.entities.values():
            if (
                entry.entity_id.startswith(f"{domain}.")
                and entry.platform == platform
                and entry.unique_id == unique_id
            ):
                return entry.entity_id
        return None


def _entry(entity_id, unique_id, **overrides):
    return SimpleNamespace(**{
        "entity_id": entity_id,
        "unique_id": unique_id,
        "device_id": "zont-device",
        "config_entry_id": "zont-config",
        "platform": "zont_ha",
        "disabled_by": None,
        "original_name": None,
        "original_device_class": None,
        **overrides,
    })


def _resolve(heating, *entries):
    registry = Registry(entries)
    fill_zont_heating_diagnostics(
        heating, registry,
        lambda registry, device: (
            entry for entry in registry.entities.values() if entry.device_id == device
        ),
    )


def test_legacy_zont_uses_the_verified_channel_and_registered_relay():
    heating = {"main": "binary_sensor.primary", "reserve": "binary_sensor.secondary", "dhw": "sensor.hot_water"}
    _resolve(
        heating,
        _entry("binary_sensor.primary", "1_boiler"),
        _entry("binary_sensor.secondary", "2_boiler"),
        _entry("sensor.primary_diagnostic", "1_boiler_error"),
        _entry("sensor.secondary_diagnostic", "2_boiler_error"),
        _entry("sensor.hot_water", "3", original_name="eBUS №2 t° ГВС"),
        _entry("sensor.renamed_pressure", "4", original_name="eBUS №2 Давление ТН", original_device_class="pressure"),
        _entry("sensor.other_pressure", "5", original_name="eBUS №1 Давление ТН", original_device_class="pressure"),
        _entry("sensor.irrigation", "6", original_name="Вода на полив", original_device_class="pressure"),
        _entry("sensor.renamed_modulation", "7", original_name="eBUS №2 Модуляция", original_device_class="modulation"),
        _entry("sensor.other_modulation", "8", original_name="eBUS №1 Модуляция", original_device_class="modulation"),
        _entry("sensor.unrelated_modulation", "9", config_entry_id="other-config", original_name="eBUS №2 Модуляция"),
        _entry("binary_sensor.controller_online", "10_online", original_device_class="connectivity"),
        _entry("binary_sensor.other_online", "11_online", device_id="other-device", original_device_class="connectivity"),
        _entry("binary_sensor.renamed_relay", "local-config_relay_8", platform="zont_local", config_entry_id="local-config", device_id=None),
        _entry("binary_sensor.disabled_relay", "disabled_relay_8", platform="zont_local", config_entry_id="disabled", disabled_by="user"),
        _entry("binary_sensor.unrelated_relay", "wrong_relay_8", platform="zont_local", config_entry_id="local-config", device_id=None),
        _entry("switch.another_control", "local-config_relay_8", platform="zont_local", config_entry_id="local-config", device_id=None),
    )
    assert heating["main_error"] == "sensor.primary_diagnostic"
    assert heating["reserve_error"] == "sensor.secondary_diagnostic"
    assert heating["pressure"] == "sensor.renamed_pressure"
    assert heating["main_modulation"] == "sensor.renamed_modulation"
    assert heating["main_online"] == "binary_sensor.controller_online"
    assert heating["reserve_relay"] == "binary_sensor.renamed_relay"


def test_explicit_binding_is_kept_and_ambiguous_pressure_is_ignored():
    heating = {"main": "binary_sensor.primary", "main_error": "sensor.verified_error", "dhw": "sensor.hot_water"}
    _resolve(
        heating,
        _entry("binary_sensor.primary", "1_boiler"),
        _entry("sensor.suggested_error", "1_boiler_error"),
        _entry("sensor.hot_water", "3", original_name="eBUS №2 t° ГВС"),
        _entry("sensor.pressure_a", "4", original_name="eBUS №2 Давление ТН", original_device_class="pressure"),
        _entry("sensor.pressure_b", "5", original_name="eBUS №2 Давление ТН", original_device_class="pressure"),
    )
    assert heating["main_error"] == "sensor.verified_error"
    assert "pressure" not in heating


def test_ambiguous_disabled_and_unrelated_signals_are_not_guessed():
    heating = {"dhw": "sensor.hot_water"}
    _resolve(
        heating,
        _entry("sensor.hot_water", "3", original_name="eBUS №2 t° ГВС"),
        _entry("sensor.modulation_1", "4", original_name="eBUS №2 Модуляция"),
        _entry("sensor.modulation_2", "5", original_name="eBUS №2 Модуляция"),
        _entry("binary_sensor.local_1", "local-1_relay_8", platform="zont_local", config_entry_id="local-1"),
        _entry("binary_sensor.local_2", "local-2_relay_8", platform="zont_local", config_entry_id="local-2"),
        _entry("binary_sensor.disabled_relay", "disabled_relay_8", platform="zont_local", config_entry_id="disabled", disabled_by="user"),
    )
    assert {"main_modulation", "main_online", "reserve_relay"}.isdisjoint(heating)


def test_explicit_operating_sources_are_preserved():
    heating = {
        "dhw": "sensor.hot_water",
        "main_modulation": "sensor.explicit_modulation",
        "reserve_relay": "binary_sensor.explicit_relay",
    }
    _resolve(
        heating,
        _entry("sensor.hot_water", "3", original_name="eBUS №2 t° ГВС"),
        _entry("sensor.suggested_modulation", "4", original_name="eBUS №2 Модуляция"),
        _entry("binary_sensor.suggested_relay", "local_relay_8", platform="zont_local", config_entry_id="local"),
    )
    assert heating["main_modulation"] == "sensor.explicit_modulation"
    assert heating["reserve_relay"] == "binary_sensor.explicit_relay"
