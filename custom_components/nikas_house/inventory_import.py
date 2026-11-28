"""Validate and install a user-supplied House inventory off the event loop."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import os
import shutil
import tempfile
from typing import Any

import yaml

from .house_panel import build_house_panel_spec
from .inventory_migration import HOUSE_INVENTORY_FILENAME, _house_bindings
from .validation import load_schema, validate_source_tree

MAX_INVENTORY_BYTES = 256 * 1024


class InventoryImportError(ValueError):
    """An import error with a safe translation key for the options form."""


class _InventoryLoader(yaml.SafeLoader):
    """Disallow duplicate keys in the uploaded document."""

    def construct_mapping(self, node: yaml.MappingNode, deep: bool = False) -> dict:
        keys = [key.value for key, _ in node.value]
        if any(key.tag != "tag:yaml.org,2002:str" for key, _ in node.value):
            raise InventoryImportError("invalid_inventory")
        if len(set(keys)) != len(keys):
            raise InventoryImportError("invalid_inventory")
        return super().construct_mapping(node, deep)


@dataclass(frozen=True, slots=True)
class InventoryImport:
    """Validated replacement with the previous bytes for conflict detection."""

    replacement: bytes
    previous: bytes | None
    total: int
    added: int
    changed: int
    removed: int


def _target(source_root: Path) -> Path:
    return source_root / "inventory" / HOUSE_INVENTORY_FILENAME


def _existing(path: Path) -> bytes | None:
    if path.is_symlink() or path.parent.is_symlink():
        raise InventoryImportError("invalid_current_inventory")
    if not path.exists():
        return None
    if not path.is_file():
        raise InventoryImportError("invalid_current_inventory")
    return path.read_bytes()


def _decode(data: bytes) -> Any:
    try:
        text = data.decode("utf-8-sig")
        if any(isinstance(t, yaml.AliasToken) for t in yaml.scan(text)):
            raise InventoryImportError("invalid_inventory")
        return yaml.load(text, Loader=_InventoryLoader)
    except (UnicodeError, yaml.YAMLError, RecursionError) as err:
        raise InventoryImportError("invalid_inventory") from err


def prepare_inventory_import(
    uploaded: Path, source_root: Path, known_entities: set[str]
) -> InventoryImport:
    """Validate the file, verify changed bindings and render the candidate panel."""
    with uploaded.open("rb") as stream:
        data = stream.read(MAX_INVENTORY_BYTES + 1)
    if len(data) > MAX_INVENTORY_BYTES:
        raise InventoryImportError("file_too_large")

    from jsonschema import Draft202012Validator, FormatChecker

    document = _decode(data)
    schema = load_schema(Path(__file__).with_name("schemas") / "inventory.schema.json")
    if not Draft202012Validator(schema, format_checker=FormatChecker()).is_valid(document):
        raise InventoryImportError("invalid_inventory")

    required, optional = _house_bindings(source_root)
    bindings = document["spec"]["bindings"]
    if not required <= bindings.keys() or not bindings.keys() <= (required | optional):
        raise InventoryImportError("wrong_inventory_roles")

    previous = _existing(_target(source_root))
    previous_bindings: dict[str, dict[str, Any]] = {}
    if previous is not None:
        try:
            old = _decode(previous)
            previous_bindings = old["spec"]["bindings"]
            if not isinstance(previous_bindings, dict):
                previous_bindings = {}
        except (InventoryImportError, KeyError, TypeError):
            # A valid import may recover a corrupt file. Its original bytes are still backed up.
            pass

    old_ids = {
        key: item.get("entity_id")
        for key, item in previous_bindings.items() if isinstance(item, dict)
    }
    new_ids = {key: item["entity_id"] for key, item in bindings.items()}
    if any(
        old_ids.get(key) != entity_id and entity_id not in known_entities
        for key, entity_id in new_ids.items()
    ):
        raise InventoryImportError("unknown_binding")

    replacement = yaml.safe_dump(document, allow_unicode=True, sort_keys=False).encode()
    with tempfile.TemporaryDirectory(prefix="nikas-house-preview-") as directory:
        staging = Path(directory)
        for name in ("contracts", "inventory", "manifests", "navigation"):
            root = source_root / name
            if root.is_dir():
                shutil.copytree(root, staging / name)
        candidate = _target(staging)
        candidate.parent.mkdir(exist_ok=True)
        candidate.write_bytes(replacement)
        try:
            if validate_source_tree(staging, Path(__file__).with_name("schemas")).status != "valid":
                raise InventoryImportError("unusable_inventory")
            build_house_panel_spec(staging)
        except (ValueError, RuntimeError, yaml.YAMLError) as err:
            raise InventoryImportError("unusable_inventory") from err

    old_keys, new_keys = old_ids.keys(), new_ids.keys()
    return InventoryImport(
        replacement,
        previous,
        len(new_ids),
        len(new_keys - old_keys),
        sum(old_ids[key] != new_ids[key] for key in old_keys & new_keys),
        len(old_keys - new_keys),
    )


def _atomic_write(path: Path, data: bytes) -> None:
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
            stream.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def install_inventory(source_root: Path, change: InventoryImport) -> bool:
    """Back up and replace the managed file if it still matches the preview."""
    target = _target(source_root)
    if _existing(target) != change.previous:
        raise InventoryImportError("inventory_changed")
    if change.previous == change.replacement:
        return False

    target.parent.mkdir(parents=True, exist_ok=True)
    if change.previous is not None:
        backups = source_root / "inventory_backups"
        backups.mkdir(mode=0o700, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=backups, prefix="house-", suffix=".yaml", delete=False) as backup:
            backup.write(change.previous)
            backup.flush()
            os.fsync(backup.fileno())
    _atomic_write(target, change.replacement)
    return True


def restore_inventory(source_root: Path, change: InventoryImport) -> None:
    """Restore only the file written by this import."""
    target = _target(source_root)
    if _existing(target) != change.replacement:
        raise InventoryImportError("inventory_changed")
    if change.previous is None:
        target.unlink()
    else:
        _atomic_write(target, change.previous)
