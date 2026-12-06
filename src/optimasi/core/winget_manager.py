"""Winget App Installer & Updater manager (inspired by Chris Titus Tech WinUtil)."""

from __future__ import annotations

import re
import subprocess
from typing import Any, Callable

_CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)

CURATED_WINGET_APPS: list[dict[str, str]] = [
    # Gaming
    {"id": "Valve.Steam", "name": "Steam", "category": "Gaming", "description": "PC gaming storefront & launcher."},
    {"id": "Discord.Discord", "name": "Discord", "category": "Gaming", "description": "Voice, video & gaming community chat."},
    {"id": "pizzaboxer.Bloxstrap", "name": "Bloxstrap", "category": "Gaming", "description": "Open-source Roblox bootstrapper with FFlags & FPS unlocker."},
    {"id": "EpicGames.EpicGamesLauncher", "name": "Epic Games Launcher", "category": "Gaming", "description": "Epic Games Store & Fortnite launcher."},
    {"id": "OBSProject.OBSStudio", "name": "OBS Studio", "category": "Gaming", "description": "Low-overhead screen recorder & streaming studio."},
    {"id": "Guru3D.Afterburner", "name": "MSI Afterburner", "category": "Gaming", "description": "GPU monitoring, fan curve & RivaTuner FPS overlay."},
    # Browsers
    {"id": "Brave.Brave", "name": "Brave Browser", "category": "Browsers", "description": "Fast Chromium browser with built-in ad & tracker blocker."},
    {"id": "Mozilla.Firefox", "name": "Mozilla Firefox", "category": "Browsers", "description": "Independent privacy-focused browser."},
    {"id": "Google.Chrome", "name": "Google Chrome", "category": "Browsers", "description": "Standard Google Chromium browser."},
    # Utilities
    {"id": "7zip.7zip", "name": "7-Zip", "category": "Utilities", "description": "Lightweight high-compression archiver."},
    {"id": "voidtools.Everything", "name": "Everything Search", "category": "Utilities", "description": "Instant filename search across NTFS drives."},
    {"id": "Microsoft.PowerToys", "name": "Microsoft PowerToys", "category": "Utilities", "description": "Official Windows power-user utilities (FancyZones, Command Palette)."},
    {"id": "VideoLAN.VLC", "name": "VLC Media Player", "category": "Utilities", "description": "Plays any video/audio codec cleanly."},
    {"id": "ShareX.ShareX", "name": "ShareX", "category": "Utilities", "description": "Fast screenshot, GIF & screen capture tool."},
    {"id": "Notepad++.Notepad++", "name": "Notepad++", "category": "Utilities", "description": "Ultra-fast native text & code editor."},
    # Runtimes & Dev
    {"id": "Microsoft.VCRedist.2015+.x64", "name": "Visual C++ Redistributable (x64)", "category": "Runtimes", "description": "Essential runtime required by most PC games."},
    {"id": "Microsoft.DirectX", "name": "DirectX End-User Runtime", "category": "Runtimes", "description": "Legacy DirectX 9/10/11 libraries for older games."},
    {"id": "Git.Git", "name": "Git for Windows", "category": "Runtimes", "description": "Distributed version control CLI."},
    {"id": "Microsoft.VisualStudioCode", "name": "Visual Studio Code", "category": "Runtimes", "description": "Popular code editor."},
]


def list_upgradable_apps() -> list[dict[str, str]]:
    """Query `winget upgrade` and parse available application updates."""
    try:
        res = subprocess.run(
            ["winget", "upgrade", "--include-unknown", "--accept-source-agreements"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=35,
            creationflags=_CREATE_NO_WINDOW,
        )
    except Exception:
        return []

    lines = (res.stdout or "").splitlines()
    items: list[dict[str, str]] = []
    started = False
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.startswith("---"):
            started = True
            continue
        if not started:
            continue
        if "upgrades available" in line.lower() or line.lower().startswith("the following"):
            break
        parts = re.split(r"\s{2,}", line)
        if len(parts) >= 4:
            items.append(
                {
                    "name": parts[0],
                    "id": parts[1],
                    "version": parts[2],
                    "available": parts[3],
                }
            )
    return items


def install_winget_apps(
    app_ids: list[str],
    dry_run: bool = False,
    log_cb: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """Install one or more Winget packages silently."""
    def log(msg: str) -> None:
        if log_cb:
            log_cb(msg)

    if not app_ids:
        return {"installed": 0, "failed": 0, "summary": "Tidak ada aplikasi yang dipilih."}

    installed = 0
    failed = 0
    for pkg_id in app_ids:
        if dry_run:
            log(f"[DRY-RUN] Would run: winget install --id {pkg_id} --exact --silent")
            installed += 1
            continue
        log(f"Menginstall {pkg_id} via Winget...")
        try:
            res = subprocess.run(
                [
                    "winget",
                    "install",
                    "--id",
                    pkg_id,
                    "--exact",
                    "--silent",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                ],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="ignore",
                timeout=300,
                creationflags=_CREATE_NO_WINDOW,
            )
            if res.returncode == 0:
                log(f"  Berhasil install {pkg_id}.")
                installed += 1
            else:
                out = (res.stdout or res.stderr or "").strip().splitlines()
                tail = out[-1][:120] if out else f"exit={res.returncode}"
                log(f"  Catatan ({pkg_id}): {tail}")
                # Winget returns -1978335189 when already installed
                if "already installed" in (res.stdout or "").lower():
                    installed += 1
                else:
                    failed += 1
        except Exception as exc:
            log(f"  Error install {pkg_id}: {exc}")
            failed += 1

    summary = f"Winget selesai: {installed} berhasil, {failed} gagal."
    log(summary)
    return {"installed": installed, "failed": failed, "summary": summary}


def upgrade_all_winget(
    dry_run: bool = False,
    log_cb: Callable[[str], None] | None = None,
) -> tuple[bool, str]:
    """Upgrade all outdated Windows apps via `winget upgrade --all`."""
    def log(msg: str) -> None:
        if log_cb:
            log_cb(msg)

    if dry_run:
        msg = "[DRY-RUN] Would run: winget upgrade --all --silent --accept-package-agreements --accept-source-agreements"
        log(msg)
        return True, msg

    log("Menjalankan winget upgrade --all (mohon tunggu)...")
    try:
        res = subprocess.run(
            [
                "winget",
                "upgrade",
                "--all",
                "--silent",
                "--accept-package-agreements",
                "--accept-source-agreements",
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=600,
            creationflags=_CREATE_NO_WINDOW,
        )
        msg = "Upgrade semua aplikasi via Winget selesai." if res.returncode == 0 else f"Winget upgrade selesai (code {res.returncode})."
        log(msg)
        return res.returncode == 0, msg
    except Exception as exc:
        msg = f"Winget upgrade error: {exc}"
        log(msg)
        return False, msg
