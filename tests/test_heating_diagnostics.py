from types import SimpleNamespace

from custom_components.nikas_house.heating_diagnostics import fill_zont_heating_diagnostics


class Registry:
    def __init__(self, entries):
        self.entries = {entry.entity_id: entry for entry in entries}

    def async_get(self, entity_id):
        return self.entries.get(entity_id)

    def async_get_entity_id(self, domain, platform, unique_id):
        for entry in self.entries.values():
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
            entry for entry in registry.entries.values() if entry.device_id == device
        ),
    )


def test_legacy_zont_uses_both_boiler_errors_and_the_dhw_channel_pressure():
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
    )
    assert heating["main_error"] == "sensor.primary_diagnostic"
    assert heating["reserve_error"] == "sensor.secondary_diagnostic"
    assert heating["pressure"] == "sensor.renamed_pressure"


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
