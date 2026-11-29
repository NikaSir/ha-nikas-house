"""Resolve ZONT diagnostics for existing House inventories."""

from __future__ import annotations

from typing import TYPE_CHECKING, Callable, Iterable

if TYPE_CHECKING:
    from homeassistant.helpers.entity_registry import EntityRegistry, RegistryEntry

_ZONT_PLATFORMS = {"zont", "zont_ha"}
_DHW_SUFFIX = " t° гвс"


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
    """Fill missing fields using companions of already-bound ZONT entities."""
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

    if heating.get("pressure"):
        return
    dhw = registry.async_get(heating.get("dhw") or "")
    if dhw is None or not dhw.device_id or dhw.platform not in _ZONT_PLATFORMS:
        return
    name = (dhw.original_name or "").casefold()
    if not name.endswith(_DHW_SUFFIX):
        return
    # Match the eBUS channel of the verified DHW sensor. Water-line pressure
    # sensors can share the same controller and the same pressure device class.
    pressure_name = name.removesuffix(_DHW_SUFFIX) + " давление тн"
    matches = [
        entry.entity_id
        for entry in entries_for_device(registry, dhw.device_id)
        if _same_source(entry, dhw)
        and entry.entity_id.startswith("sensor.")
        and entry.original_device_class == "pressure"
        and (entry.original_name or "").casefold() == pressure_name
    ]
    if len(matches) == 1:
        heating["pressure"] = matches[0]
