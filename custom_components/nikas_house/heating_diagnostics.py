"""Resolve ZONT diagnostics for existing House inventories."""

from __future__ import annotations

from typing import TYPE_CHECKING, Callable, Iterable

if TYPE_CHECKING:
    from homeassistant.helpers.entity_registry import EntityRegistry, RegistryEntry

_ZONT_PLATFORMS = {"zont", "zont_ha"}
_DHW_SUFFIX = " t° гвс"
_RESERVE_RELAY_SUFFIX = "_relay_8"


def _same_source(entry: RegistryEntry, anchor: RegistryEntry) -> bool:
    return (
        entry.disabled_by is None
        and entry.device_id == anchor.device_id
        and entry.config_entry_id == anchor.config_entry_id
        and entry.platform == anchor.platform
    )


def fill_zont_heating_diagnostics(
    heating: dict[str, str | None],
    registry: EntityRegistry,
    entries_for_device: Callable[[EntityRegistry, str], Iterable[RegistryEntry]],
) -> None:
    """Resolve missing diagnostics and operating signals from the ZONT registry."""
    for source in ("main", "reserve"):
        field = f"{source}_error"
        if heating.get(field):
            continue
        boiler = registry.async_get(heating.get(source) or "")
        if (
            boiler is None
            or not boiler.device_id
            or boiler.platform not in _ZONT_PLATFORMS
            or not boiler.unique_id.endswith("_boiler")
        ):
            continue
        entity_id = registry.async_get_entity_id(
            "sensor", boiler.platform, f"{boiler.unique_id}_error"
        )
        error = registry.async_get(entity_id) if entity_id else None
        if error is not None and _same_source(error, boiler):
            heating[field] = error.entity_id

    dhw = registry.async_get(heating.get("dhw") or "")
    if dhw is not None and dhw.device_id and dhw.platform in _ZONT_PLATFORMS:
        name = (dhw.original_name or "").casefold()
        if name.endswith(_DHW_SUFFIX):
            # Use only the eBUS channel of the verified DHW sensor. Other
            # channels on the same controller can expose the same diagnostics.
            prefix = name.removesuffix(_DHW_SUFFIX)
            sensors = [
                entry for entry in entries_for_device(registry, dhw.device_id)
                if _same_source(entry, dhw) and entry.entity_id.startswith("sensor.")
            ]
            for field, suffix, device_classes in (
                ("pressure", " давление тн", {"pressure"}),
                ("main_modulation", " модуляция", {"modulation", None}),
            ):
                if heating.get(field):
                    continue
                matches = [
                    entry.entity_id for entry in sensors
                    if entry.original_device_class in device_classes
                    and (entry.original_name or "").casefold() == prefix + suffix
                ]
                if len(matches) == 1:
                    heating[field] = matches[0]

    modulation = registry.async_get(heating.get("main_modulation") or "")
    if modulation is not None and modulation.device_id and modulation.platform in _ZONT_PLATFORMS:
        online = [
            entry.entity_id for entry in entries_for_device(registry, modulation.device_id)
            if _same_source(entry, modulation)
            and entry.entity_id.startswith("binary_sensor.")
            and entry.unique_id.casefold().endswith("_online")
            and entry.original_device_class in {"connectivity", None}
        ]
        if len(online) == 1:
            heating["main_online"] = online[0]

    if not heating.get("reserve_relay"):
        relays = [
            entry.entity_id for entry in registry.entities.values()
            if entry.platform == "zont_local"
            and entry.disabled_by is None
            and entry.entity_id.startswith("binary_sensor.")
            and entry.config_entry_id
            and entry.unique_id == entry.config_entry_id + _RESERVE_RELAY_SUFFIX
        ]
        if len(relays) == 1:
            heating["reserve_relay"] = relays[0]
