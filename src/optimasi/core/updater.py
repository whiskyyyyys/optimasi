"""User settings persistence. Updates are handled by the signed Tauri updater."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any


def get_app_data_dir() -> Path:
    local = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    d = local / "OptimasiWindows"
    d.mkdir(parents=True, exist_ok=True)
    return d


def get_settings_path() -> Path:
    return get_app_data_dir() / "settings.json"


def load_settings() -> dict[str, Any]:
    defaults: dict[str, Any] = {
        "auto_check_updates": True,
        "minimize_to_tray": True,
        "last_skipped_version": "",
        "auto_ram_clean_enabled": False,
        "auto_ram_clean_threshold": 80,
    }
    p = get_settings_path()
    if not p.exists():
        return defaults
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            defaults.update(data)
    except Exception:
        pass
    return defaults


def save_settings(settings: dict[str, Any]) -> None:
    p = get_settings_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(settings, indent=2), encoding="utf-8")
