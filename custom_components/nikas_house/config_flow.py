"""Config flow for NikaS House."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.components.file_upload import process_uploaded_file
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import selector
from homeassistant.config_entries import ConfigFlowResult

from .const import COORDINATOR, DOMAIN, HOUSE_PANEL_PATH, NAME, SOURCE_DIRECTORY
from .inventory_import import (
    InventoryImport,
    InventoryImportError,
    install_inventory,
    prepare_inventory_import,
    restore_inventory,
)

_LOGGER = logging.getLogger(__name__)
_UPLOAD_SCHEMA = vol.Schema({
    vol.Required("inventory_file"): selector.FileSelector(
        selector.FileSelectorConfig(accept=".yaml,.yml,.json")
    ),
})


def _prepare_upload(
    hass: HomeAssistant, file_id: str, source_root: Path, known: set[str]
) -> InventoryImport:
    with process_uploaded_file(hass, file_id) as path:
        return prepare_inventory_import(path, source_root, known)


class NikasHouseConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle the NikaS House config flow."""

    VERSION = 1

    async def async_step_user(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Create the single local NikaS House instance."""
        if user_input is not None:
            return self.async_create_entry(title=NAME, data={})

        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema({}),
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry) -> HouseInventoryOptions:
        """Offer a private inventory upload in the HA integration settings."""
        return HouseInventoryOptions()


class HouseInventoryOptions(config_entries.OptionsFlow):
    """Preview and apply an explicitly selected file."""

    _pending: InventoryImport | None = None

    @property
    def _source_root(self) -> Path:
        return Path(self.hass.config.path(SOURCE_DIRECTORY))

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            registry = er.async_get(self.hass)
            known = set(self.hass.states.async_entity_ids())
            known.update(entity.entity_id for entity in registry.entities.values() if not entity.disabled)
            try:
                self._pending = await self.hass.async_add_executor_job(
                    _prepare_upload, self.hass, user_input["inventory_file"], self._source_root, known
                )
            except InventoryImportError as err:
                errors["base"] = str(err)
            except (OSError, ValueError, RuntimeError, KeyError):
                errors["base"] = "upload_failed"
            else:
                return await self.async_step_confirm()

        return self.async_show_form(step_id="init", data_schema=_UPLOAD_SCHEMA, errors=errors)

    async def async_step_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        change = self._pending
        if change is None:
            return await self.async_step_init()
        if user_input is not None:
            lock = self.hass.data.setdefault(DOMAIN, {}).setdefault("inventory_import_lock", asyncio.Lock())
            try:
                await asyncio.shield(self.hass.async_create_task(self._apply(lock, change)))
            except InventoryImportError as err:
                self._pending = None
                return self.async_show_form(
                    step_id="init", data_schema=_UPLOAD_SCHEMA, errors={"base": str(err)}
                )
            except OSError:
                self._pending = None
                return self.async_show_form(
                    step_id="init", data_schema=_UPLOAD_SCHEMA, errors={"base": "apply_failed"}
                )
            return self.async_create_entry(title="", data=dict(self.config_entry.options))

        return self.async_show_form(
            step_id="confirm",
            description_placeholders={
                "total": str(change.total),
                "added": str(change.added),
                "changed": str(change.changed),
                "removed": str(change.removed),
            },
        )

    async def _apply(self, lock: asyncio.Lock, change: InventoryImport) -> None:
        async with lock:
            if not await self.hass.async_add_executor_job(install_inventory, self._source_root, change):
                return
            try:
                loaded = await self.hass.config_entries.async_reload(self.config_entry.entry_id)
                domain_data = self.hass.data.get(DOMAIN, {})
                coordinator = domain_data.get(COORDINATOR)
                if (
                    not loaded or not domain_data.get(HOUSE_PANEL_PATH)
                    or coordinator is None or coordinator.data.status != "valid"
                ):
                    raise HomeAssistantError("House panel was not loaded")
            except Exception as err:
                try:
                    await self.hass.async_add_executor_job(restore_inventory, self._source_root, change)
                    loaded = await self.hass.config_entries.async_reload(self.config_entry.entry_id)
                    if not loaded:
                        raise HomeAssistantError("The previous House integration did not reload")
                except Exception as rollback_error:
                    _LOGGER.exception("House inventory import rollback failed")
                    raise InventoryImportError("rollback_failed") from rollback_error
                raise InventoryImportError("apply_failed") from err
