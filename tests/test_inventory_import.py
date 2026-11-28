from pathlib import Path

import pytest
import yaml

from custom_components.nikas_house.inventory_import import (
    InventoryImportError,
    install_inventory,
    prepare_inventory_import,
    restore_inventory,
)
from test_house_specialized_panel import _source_tree


def _prepare(tmp_path: Path) -> tuple[Path, Path, set[str]]:
    source = _source_tree(tmp_path)
    target = source / "inventory" / "house_private_inventory.yaml"
    original, = (source / "inventory").glob("*.yaml")
    original.rename(target)
    document = yaml.safe_load(target.read_text())
    document["metadata"] = {
        "generated_at": "2026-11-28T21:00:00+03:00",
        "source": "home_assistant",
        "scrubbed": True,
    }
    target.write_text(yaml.safe_dump(document))
    document["spec"]["bindings"]["house.home.climate_01"]["entity_id"] = "climate.replacement"
    document["spec"]["bindings"].pop("house.home.climate_13")
    incoming = tmp_path / "incoming.yaml"
    incoming.write_text(yaml.safe_dump(document))
    return source, incoming, {"climate.replacement"}


def test_install_preserves_verified_backup_and_restores_exact_bytes(tmp_path: Path) -> None:
    source, incoming, known = _prepare(tmp_path)
    change = prepare_inventory_import(incoming, source, known)
    target = source / "inventory" / "house_private_inventory.yaml"
    assert (change.added, change.changed, change.removed) == (0, 1, 1)
    assert install_inventory(source, change)
    backup, = (source / "inventory_backups").glob("*.yaml")
    assert backup.read_bytes() == change.previous
    assert target.read_bytes() == change.replacement
    assert not install_inventory(source, prepare_inventory_import(incoming, source, known))
    restore_inventory(source, change)
    assert target.read_bytes() == change.previous


def test_rejects_unknown_replacement_and_concurrent_edit(tmp_path: Path) -> None:
    source, incoming, known = _prepare(tmp_path)
    with pytest.raises(InventoryImportError, match="unknown_binding"):
        prepare_inventory_import(incoming, source, set())
    change = prepare_inventory_import(incoming, source, known)
    target = source / "inventory" / "house_private_inventory.yaml"
    target.write_bytes(target.read_bytes() + b"# Changed after preview\n")
    with pytest.raises(InventoryImportError, match="inventory_changed"):
        install_inventory(source, change)
    assert target.read_bytes().endswith(b"# Changed after preview\n")


def test_rejects_duplicate_upload_keys_without_writing(tmp_path: Path) -> None:
    source, incoming, known = _prepare(tmp_path)
    original = (source / "inventory" / "house_private_inventory.yaml").read_bytes()
    incoming.write_text(incoming.read_text() + "\nkind: SemanticInventory\n")
    with pytest.raises(InventoryImportError, match="invalid_inventory"):
        prepare_inventory_import(incoming, source, known)
    assert (source / "inventory" / "house_private_inventory.yaml").read_bytes() == original
