"""Persistent newline-delimited JSON-RPC server over stdin/stdout for the Tauri v2 frontend.

Protocol:
  Request (stdin line):   {"id": 1, "method": "ping", "params": {}}
  Response (stdout line): {"id": 1, "ok": true, "result": {...}}
                          {"id": 1, "ok": false, "error": "..."}
  Event (stdout line):    {"event": "log", "line": "..."}
                          {"event": "update_progress", "downloaded": 0, "total": 0, "speed_kbps": 0.0}
"""

from __future__ import annotations

import concurrent.futures
import dataclasses
import json
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable

# Ensure stdout/stderr are UTF-8 on Windows regardless of system codepage
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

from optimasi import APP_NAME, APP_VERSION, REPO_SLUG
from optimasi.core.admin import is_admin
from optimasi.core.backup import (
    create_restore_point,
    export_registry_backup,
    list_undo_sessions,
    revert_session,
)
from optimasi.core.booster import GameBooster, set_laptop_thermal_mode
from optimasi.core.cleaner import (
    clean_junk,
    get_default_junk_categories,
    run_system_repair,
    scan_junk,
)
from optimasi.core.executor import TweakExecutor
from optimasi.core.game_profiles import (
    RECOMMENDED_GAMES_660M,
    ROBLOX_FFLAGS_PROFILES,
    apply_game_windows_boost,
    apply_roblox_fflags,
    auto_reinject_roblox_if_needed,
    clean_roblox_cache,
    discover_game_profile_exes,
    find_roblox_version_dirs,
    get_injected_roblox_status,
    inject_custom_roblox_fflags,
    revert_roblox_fflags,
)
from optimasi.core.health_score import evaluate_optimization_score
from optimasi.core.priority_watchdog import PriorityWatchdog
from optimasi.core.ram_optimizer import (
    MEMORY_MODES,
    clean_ram_deep,
    get_memory_details,
    memreduct_brutal_clean,
    purge_standby_list,
    trim_single_process,
)
from optimasi.core.sensors import get_all_sensors
from optimasi.core.system_info import (
    get_net_io_counters,
    get_system_snapshot,
    get_top_processes,
    terminate_process,
)
from optimasi.core.timer_resolution import (
    get_timer_resolution,
    set_high_resolution_timer,
)
from optimasi.core.updater import (
    UpdateInfo,
    check_for_updates,
    download_update,
    launch_update_installer,
    load_settings,
    save_settings,
)
from optimasi.core.winget_manager import (
    CURATED_WINGET_APPS,
    install_winget_apps,
    list_upgradable_apps,
    upgrade_all_winget,
)
from optimasi.tweaks import (
    ALL_TWEAKS,
    CATEGORIES,
    PRESETS,
    get_preset_tweaks,
)
TWEAKS_BY_ID: dict[str, Tweak] = {t.id: t for t in ALL_TWEAKS}
from optimasi.tweaks.models import AppxRemove, DnsSet, Tweak
from optimasi.tweaks.network_dns import DNS_PRESETS, ping_endpoints
from optimasi.tweaks.privacy_debloat import SAFE_BLOAT_APPX, get_installed_bloat_appx
from optimasi.tweaks.startup import list_startup_items, set_startup_item_enabled

_BOOSTER = GameBooster()
_WATCHDOG = PriorityWatchdog()
_INIT_SETTINGS = load_settings()
_WATCHDOG.configure({
    "enabled": bool(_INIT_SETTINGS.get("watchdog_enabled", False)),
    "park_bg_cores": bool(_INIT_SETTINGS.get("watchdog_park_bg_cores", True)),
    "enable_eco_qos": bool(_INIT_SETTINGS.get("watchdog_eco_qos", True)),
    "trim_bg_ram": bool(_INIT_SETTINGS.get("watchdog_trim_bg_ram", True)),
    "aggressive_low": bool(_INIT_SETTINGS.get("watchdog_aggressive_low", True)),
    "custom_protected": list(_INIT_SETTINGS.get("watchdog_custom_protected", [])),
})
_NET_LOCK = threading.Lock()
_LAST_NET: tuple[float, int, int] = (0.0, 0, 0)
_LAST_UPDATE_INFO: UpdateInfo | None = None

_MEM_STATE_LOCK = threading.Lock()
_MEM_MODE_STATE: dict[str, Any] = {
    "mode": str(load_settings().get("memory_mode", "balanced")),
    "auto_clean_count": 0,
    "total_freed_mb": 0.0,
    "last_clean_msg": "",
}
_MEM_DAEMON_STARTED = False


def _run_memory_mode_daemon(emit_cb: Callable[[dict[str, Any]], None]) -> None:
    """Background daemon that executes automatic RAM management for active Memory Mode."""
    import psutil as _psutil

    last_periodic = time.monotonic()
    last_roblox_check = 0.0
    last_mem_check = 0.0
    while True:
        time.sleep(1.5)
        now = time.monotonic()
        # Priority Watchdog real-time foreground/background governor (every 1.5s)
        try:
            _WATCHDOG.tick(log_cb=lambda m: emit_cb({"event": "log", "line": m}))
        except Exception:
            pass
        # Check if Roblox updated to a new version-* folder every 30s and auto-reinject FFlags
        if (now - last_roblox_check) >= 30.0:
            last_roblox_check = now
            try:
                rbx_msg = auto_reinject_roblox_if_needed()
                if rbx_msg:
                    emit_cb({"event": "log", "line": rbx_msg})
            except Exception:
                pass
        if (now - last_mem_check) < 5.0:
            continue
        last_mem_check = now
        with _MEM_STATE_LOCK:
            mode = _MEM_MODE_STATE["mode"]
        if mode == "balanced":
            continue
        try:
            vm = _psutil.virtual_memory()
            pct = vm.percent
            avail_mb = vm.available / (1024 * 1024)
            freed = 0.0
            msg = ""

            if mode == "gaming_islc":
                if pct >= 78.0 or avail_mb < 2048.0:
                    ok, s_msg = purge_standby_list(low_priority_only=False, dry_run=False)
                    after_mb = _psutil.virtual_memory().available / (1024 * 1024)
                    freed = round(max(0.0, after_mb - avail_mb), 1)
                    if ok:
                        msg = f"[ISLC Auto] Standby purged (+{freed:.0f} MB free)"
            elif mode == "memreduct_brutal":
                if pct >= 72.0 or (now - last_periodic) >= 90.0:
                    last_periodic = now
                    res = memreduct_brutal_clean(dry_run=False)
                    freed = float(res.get("freed_mb", 0.0))
                    msg = f"[MemReduct Auto] {res.get('summary', '')}"
            elif mode == "ultra_lean":
                if pct >= 70.0 or (now - last_periodic) >= 20.0:
                    last_periodic = now
                    res = clean_ram_deep(
                        purge_standby=pct >= 72.0,
                        trim_working_sets=True,
                        flush_file_cache=False,
                        dry_run=False,
                    )
                    freed = float(res.get("freed_mb", 0.0))
                    msg = f"[Ultra-Lean Auto] {res.get('summary', '')}"

            if msg:
                with _MEM_STATE_LOCK:
                    _MEM_MODE_STATE["auto_clean_count"] += 1
                    _MEM_MODE_STATE["total_freed_mb"] = round(
                        _MEM_MODE_STATE["total_freed_mb"] + freed, 1
                    )
                    _MEM_MODE_STATE["last_clean_msg"] = msg
                emit_cb({"event": "log", "line": msg})
        except Exception:
            continue


def _serialize_tweak(t: Tweak) -> dict[str, Any]:
    return {
        "id": t.id,
        "name": t.name,
        "category": t.category,
        "risk": t.risk.value if hasattr(t.risk, "value") else str(t.risk),
        "source": t.source,
        "description": t.description,
        "default_selected": t.default_selected,
        "tags": list(t.tags),
        "has_revert": bool(t.revert_actions),
        "action_count": len(t.apply_actions),
    }


def _to_jsonable(obj: Any) -> Any:
    if dataclasses.is_dataclass(obj) and not isinstance(obj, type):
        return dataclasses.asdict(obj)
    if isinstance(obj, Path):
        return str(obj)
    if isinstance(obj, set):
        return sorted(obj)
    return obj


def _get_telemetry_tick() -> dict[str, Any]:
    global _LAST_NET
    snap = get_system_snapshot(fast=True)
    now = time.monotonic()
    sent, recv = get_net_io_counters()
    rx_kbps = 0.0
    tx_kbps = 0.0
    with _NET_LOCK:
        prev_t, prev_sent, prev_recv = _LAST_NET
        if prev_t > 0.0 and now > prev_t:
            dt = now - prev_t
            tx_kbps = round(max(0, sent - prev_sent) / 1024.0 / dt, 1)
            rx_kbps = round(max(0, recv - prev_recv) / 1024.0 / dt, 1)
        _LAST_NET = (now, sent, recv)

    timer = get_timer_resolution()
    cpu_info = snap.get("cpu") or {}
    ram_info = snap.get("ram") or {}
    disk_info = snap.get("disk_c") or {}
    bat_info = snap.get("battery") or {}
    return {
        "cpu_percent": cpu_info.get("usage_percent", 0.0),
        "ram_percent": ram_info.get("percent", 0.0),
        "ram_used_gb": ram_info.get("used_gb", 0.0),
        "ram_total_gb": ram_info.get("total_gb", 0.0),
        "ram_available_gb": ram_info.get("available_gb", 0.0),
        "disk_percent": disk_info.get("percent", 0.0),
        "battery_percent": bat_info.get("percent"),
        "battery_plugged": bat_info.get("plugged"),
        "net_rx_kbps": rx_kbps,
        "net_tx_kbps": tx_kbps,
        "timer_current_ms": timer.get("current_ms", 15.625),
        "timer_active": timer.get("high_res_active", False),
        "boost_active": _BOOSTER.active,
        "memory_mode": _MEM_MODE_STATE["mode"],
        "watchdog_enabled": _WATCHDOG.enabled,
    }


def handle_request(
    method: str,
    params: dict[str, Any] | None = None,
    emit_event: Callable[[dict[str, Any]], None] | None = None,
) -> Any:
    """Dispatch a single JSON-RPC method and return a JSON-serializable result."""
    global _LAST_UPDATE_INFO
    p = params or {}

    def log_cb(line: str) -> None:
        if emit_event:
            emit_event({"event": "log", "line": str(line)})

    if method == "ping":
        return {
            "app_name": APP_NAME,
            "version": APP_VERSION,
            "repo": REPO_SLUG,
            "is_admin": is_admin(),
            "pid": os.getpid(),
        }

    if method == "trim_self":
        import ctypes
        import gc

        gc.collect()
        trimmed = False
        try:
            k32 = ctypes.windll.kernel32
            k32.GetCurrentProcess.restype = ctypes.c_void_p
            k32.SetProcessWorkingSetSize.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_size_t]
            k32.SetProcessWorkingSetSize.restype = ctypes.c_int
            hproc = k32.GetCurrentProcess()
            trimmed = bool(k32.SetProcessWorkingSetSize(hproc, ctypes.c_size_t(-1), ctypes.c_size_t(-1)))
        except Exception:
            pass
        return {"ok": True, "trimmed": trimmed}

    if method == "get_snapshot":
        snap = get_system_snapshot(fast=bool(p.get("fast", False)))
        snap["is_admin"] = is_admin()
        snap["version"] = APP_VERSION
        snap["boost_active"] = _BOOSTER.active
        return snap

    if method == "get_telemetry_tick":
        return _get_telemetry_tick()

    if method == "get_health_score":
        return evaluate_optimization_score()

    if method == "get_sensors":
        return get_all_sensors()

    if method == "get_timer_resolution":
        return get_timer_resolution()

    if method == "set_timer_resolution":
        enable = bool(p.get("enable", True))
        target_ms = float(p.get("target_ms", 0.5))
        dry_run = bool(p.get("dry_run", False))
        res = set_high_resolution_timer(enable=enable, target_ms=target_ms, dry_run=dry_run)
        log_cb(res.get("message", "Timer resolution updated."))
        return res

    if method == "get_catalog":
        return {
            "categories": list(CATEGORIES),
            "presets": PRESETS,
            "tweaks": [_serialize_tweak(t) for t in ALL_TWEAKS],
            "dns_presets": [
                {"key": key, "name": label, "primary": primary, "secondary": secondary}
                for key, label, primary, secondary in DNS_PRESETS
            ],
            "winget_apps": CURATED_WINGET_APPS,
            "roblox_profiles": [
                {
                    "key": k,
                    "label": v["label"],
                    "flag_count": len(v["fflags"]),
                }
                for k, v in ROBLOX_FFLAGS_PROFILES.items()
            ],
            "recommended_games": RECOMMENDED_GAMES_660M,
            "junk_categories": [
                {"key": c["key"], "label": c["label"], "desc": c.get("desc", "")}
                for c in get_default_junk_categories()
            ],
            "memory_modes": MEMORY_MODES,
        }

    if method == "run_tweaks":
        ids = list(p.get("ids") or [])
        dry_run = bool(p.get("dry_run", False))
        revert = bool(p.get("revert", False))
        session_name = str(p.get("session_name") or ("revert" if revert else "apply"))
        tweaks = [TWEAKS_BY_ID[tid] for tid in ids if tid in TWEAKS_BY_ID]
        if not tweaks:
            return {"ok": False, "message": "No valid tweak IDs provided.", "succeeded": 0, "failed": 0}
        executor = TweakExecutor(dry_run=dry_run, log_cb=log_cb)
        summary = executor.run_tweaks(tweaks, revert=revert)
        return dataclasses.asdict(summary)

    if method == "run_preset":
        preset_id = str(p.get("preset_id") or "")
        dry_run = bool(p.get("dry_run", False))
        tweaks = get_preset_tweaks(preset_id)
        if not tweaks:
            return {"ok": False, "message": f"Unknown preset: {preset_id}", "succeeded": 0, "failed": 0}
        executor = TweakExecutor(dry_run=dry_run, log_cb=log_cb)
        summary = executor.run_tweaks(tweaks, revert=False)
        result = dataclasses.asdict(summary)
        # If ADVAN 1701 Roblox preset, also apply Roblox Smooth 120 FPS & game boost
        if preset_id in ("advan_roblox_gaming", "advan_1701_brutal"):
            ok_rb, msg_rb = apply_roblox_fflags("smooth_660m", dry_run=dry_run)
            log_cb(f"[ROBLOX] {msg_rb}")
            ok_gb, msg_gb = apply_game_windows_boost("roblox", dry_run=dry_run)
            log_cb(f"[ROBLOX GPU] {msg_gb}")
            ok_mm, msg_mm = apply_game_windows_boost("mumuplayer", dry_run=dry_run)
            log_cb(f"[MUMU GPU] {msg_mm}")
            result["roblox_note"] = msg_rb
        if preset_id == "advan_1701_brutal":
            tr = set_high_resolution_timer(enable=True, target_ms=0.5, dry_run=dry_run)
            log_cb(f"[TIMER 0.50ms] {tr.get('message', '')}")
            if not dry_run:
                with _MEM_STATE_LOCK:
                    _MEM_MODE_STATE["mode"] = "gaming_islc"
                settings = load_settings()
                settings["memory_mode"] = "gaming_islc"
                save_settings(settings)
            ram_res = memreduct_brutal_clean(dry_run=dry_run, log_cb=log_cb)
            result["ram_freed_mb"] = ram_res.get("freed_mb", 0.0)
            result["memory_mode"] = "gaming_islc"
        return result

    if method == "get_ram_details":
        return get_memory_details()

    if method == "clean_ram_deep":
        return clean_ram_deep(
            purge_standby=bool(p.get("purge_standby", True)),
            trim_working_sets=bool(p.get("trim_working_sets", True)),
            flush_file_cache=bool(p.get("flush_file_cache", True)),
            dry_run=bool(p.get("dry_run", False)),
            log_cb=log_cb,
        )

    if method == "clean_ram_memreduct":
        return memreduct_brutal_clean(
            dry_run=bool(p.get("dry_run", False)),
            log_cb=log_cb,
        )

    if method == "get_memory_mode":
        with _MEM_STATE_LOCK:
            return dict(_MEM_MODE_STATE)

    if method == "set_memory_mode":
        mode = str(p.get("mode", "balanced"))
        valid_ids = {m["id"] for m in MEMORY_MODES}
        if mode not in valid_ids:
            raise ValueError(f"Unknown memory mode: {mode}")
        dry_run = bool(p.get("dry_run", False))
        if not dry_run:
            with _MEM_STATE_LOCK:
                _MEM_MODE_STATE["mode"] = mode
            settings = load_settings()
            settings["memory_mode"] = mode
            save_settings(settings)
        immediate_summary = f"Memory Mode set to '{mode}'."
        if mode == "memreduct_brutal":
            res = memreduct_brutal_clean(dry_run=dry_run, log_cb=log_cb)
            immediate_summary = res["summary"]
        elif mode in ("gaming_islc", "ultra_lean"):
            res = clean_ram_deep(
                purge_standby=True,
                trim_working_sets=(mode == "ultra_lean"),
                flush_file_cache=False,
                dry_run=dry_run,
                log_cb=log_cb,
            )
            immediate_summary = res["summary"]
        else:
            log_cb(immediate_summary)
        with _MEM_STATE_LOCK:
            out = dict(_MEM_MODE_STATE)
        out["mode"] = mode
        out["message"] = immediate_summary
        return out

    if method == "purge_standby":
        ok, msg = purge_standby_list(
            low_priority_only=bool(p.get("low_priority_only", False)),
            dry_run=bool(p.get("dry_run", False)),
        )
        log_cb(msg)
        return {"ok": ok, "message": msg, "ram": get_memory_details()}

    if method == "get_top_processes":
        return get_top_processes(limit=int(p.get("limit", 25)))

    if method == "trim_process":
        ok, msg = trim_single_process(int(p["pid"]), dry_run=bool(p.get("dry_run", False)))
        log_cb(msg)
        return {"ok": ok, "message": msg}

    if method == "kill_process":
        ok, msg = terminate_process(int(p["pid"]), dry_run=bool(p.get("dry_run", False)))
        log_cb(msg)
        return {"ok": ok, "message": msg}

    if method == "toggle_boost":
        enable = bool(p.get("enable", not _BOOSTER.active))
        dry_run = bool(p.get("dry_run", False))
        if enable:
            ok, msg = _BOOSTER.activate_boost(dry_run=dry_run, log_cb=log_cb)
        else:
            ok, msg = _BOOSTER.restore_boost(dry_run=dry_run, log_cb=log_cb)
        return {"ok": ok, "active": _BOOSTER.active, "message": msg}

    if method == "set_thermal_mode":
        mode = str(p.get("mode", "balanced"))
        ok, msg = set_laptop_thermal_mode(mode, dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)
        return {"ok": ok, "mode": mode, "message": msg}

    if method == "get_game_status":
        roblox_dirs = [str(d) for d in find_roblox_version_dirs()]
        detected = {
            g["profile_id"]: discover_game_profile_exes(g["profile_id"])
            for g in RECOMMENDED_GAMES_660M
        }
        return {
            "roblox_dirs": roblox_dirs,
            "detected_exes": detected,
        }

    if method == "get_watchdog_status":
        return _WATCHDOG.get_status()

    if method == "configure_watchdog":
        opts = dict(p.get("options") or p)
        status = _WATCHDOG.configure(opts)
        settings = load_settings()
        settings["watchdog_enabled"] = status["enabled"]
        settings["watchdog_park_bg_cores"] = status["park_bg_cores"]
        settings["watchdog_eco_qos"] = status["enable_eco_qos"]
        settings["watchdog_trim_bg_ram"] = status["trim_bg_ram"]
        settings["watchdog_aggressive_low"] = status["aggressive_low"]
        settings["watchdog_custom_protected"] = status["custom_protected"]
        save_settings(settings)
        log_cb(
            f"[Priority Watchdog] {'ENABLED' if status['enabled'] else 'DISABLED (all processes restored)'}"
        )
        return status

    if method == "watchdog_add_protected":
        status = _WATCHDOG.add_protected(str(p.get("exe_name", "")))
        settings = load_settings()
        settings["watchdog_custom_protected"] = status["custom_protected"]
        save_settings(settings)
        return status

    if method == "watchdog_remove_protected":
        status = _WATCHDOG.remove_protected(str(p.get("exe_name", "")))
        settings = load_settings()
        settings["watchdog_custom_protected"] = status["custom_protected"]
        save_settings(settings)
        return status

    if method == "get_roblox_studio":
        return get_injected_roblox_status()

    if method == "inject_roblox_studio":
        options = dict(p.get("options") or {})
        dry_run = bool(p.get("dry_run", False))
        ok, msg, fflags = inject_custom_roblox_fflags(options, dry_run=dry_run)
        log_cb(msg)
        return {
            "ok": ok,
            "message": msg,
            "injected_count": len(fflags),
            "active_fflags": fflags,
        }

    if method == "apply_roblox_profile":
        key = str(p.get("profile_key", "smooth_660m"))
        dry_run = bool(p.get("dry_run", False))
        ok1, msg1 = apply_roblox_fflags(key, dry_run=dry_run)
        log_cb(msg1)
        ok2, msg2 = apply_game_windows_boost("roblox", dry_run=dry_run)
        log_cb(msg2)
        return {"ok": ok1 and ok2, "message": f"{msg1} | {msg2}"}

    if method == "revert_roblox_profile":
        ok, msg = revert_roblox_fflags(dry_run=bool(p.get("dry_run", False)))
        log_cb(msg)
        return {"ok": ok, "message": msg}

    if method == "clean_roblox_cache":
        deleted, mb = clean_roblox_cache(dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)
        return {"deleted": deleted, "freed_mb": mb}

    if method == "boost_game_profile":
        profile_id = str(p.get("profile_id", "roblox"))
        ok, msg = apply_game_windows_boost(profile_id, dry_run=bool(p.get("dry_run", False)))
        log_cb(msg)
        return {"ok": ok, "message": msg}

    if method == "apply_dns":
        preset_key = str(p.get("preset", ""))
        dry_run = bool(p.get("dry_run", False))
        match = next(
            (item for item in DNS_PRESETS if item[0] == preset_key or item[1] == preset_key),
            None,
        )
        if match is None:
            return {"ok": False, "message": f"Unknown DNS preset: {preset_key}"}
        _key, label, primary, secondary = match
        tweak = Tweak(
            id="adhoc_dns",
            name=f"Apply DNS: {label}",
            category="Network & DNS",
            apply_actions=[DnsSet(primary=primary, secondary=secondary)],
        )
        executor = TweakExecutor(dry_run=dry_run, log_cb=log_cb)
        summary = executor.run_tweaks([tweak], revert=False)
        return dataclasses.asdict(summary)

    if method == "run_ping":
        return ping_endpoints()

    if method == "detect_appx":
        installed = get_installed_bloat_appx()
        return [
            {"package": pkg, "label": label, "installed": pkg in installed}
            for pkg, label in SAFE_BLOAT_APPX
        ]

    if method == "remove_appx":
        packages = list(p.get("packages") or [])
        dry_run = bool(p.get("dry_run", False))
        if not packages:
            return {"ok": False, "message": "No packages selected."}
        tweak = Tweak(
            id="adhoc_appx_remove",
            name=f"Remove {len(packages)} AppX Package(s)",
            category="Privacy & Debloat",
            apply_actions=[AppxRemove(packages=packages)],
        )
        executor = TweakExecutor(dry_run=dry_run, log_cb=log_cb)
        summary = executor.run_tweaks([tweak], revert=False)
        return dataclasses.asdict(summary)

    if method == "scan_junk":
        stats = scan_junk()
        return [dataclasses.asdict(s) for s in stats]

    if method == "clean_junk":
        keys = list(p.get("keys") or [])
        include_recycle = bool(p.get("include_recycle_bin", False))
        dry_run = bool(p.get("dry_run", False))
        summary = clean_junk(
            selected_keys=keys,
            include_recycle_bin=include_recycle,
            dry_run=dry_run,
            log_cb=log_cb,
        )
        return dataclasses.asdict(summary)

    if method == "run_repair":
        mode = str(p.get("mode", "sfc"))
        ok, msg = run_system_repair(mode, dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)
        return {"ok": ok, "message": msg}

    if method == "list_startup":
        return [dataclasses.asdict(item) for item in list_startup_items()]

    if method == "toggle_startup":
        ok, msg = set_startup_item_enabled(
            hive=str(p["hive"]),
            name=str(p["name"]),
            enabled=bool(p["enabled"]),
            dry_run=bool(p.get("dry_run", False)),
        )
        log_cb(msg)
        return {"ok": ok, "message": msg}

    if method == "list_winget_upgrades":
        return list_upgradable_apps()

    if method == "install_winget":
        app_ids = list(p.get("app_ids") or [])
        return install_winget_apps(app_ids, dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)

    if method == "upgrade_all_winget":
        ok, msg = upgrade_all_winget(dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)
        return {"ok": ok, "message": msg}

    if method == "create_restore_point":
        desc = str(p.get("description", "OptimasiWindowsRestorePoint"))
        ok, msg = create_restore_point(desc, dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)
        return {"ok": ok, "message": msg}

    if method == "export_registry":
        ok, msg = export_registry_backup(
            full=bool(p.get("full", False)),
            dry_run=bool(p.get("dry_run", False)),
            log_cb=log_cb,
        )
        return {"ok": ok, "message": msg}

    if method == "list_undo_sessions":
        return list_undo_sessions()

    if method == "revert_session":
        ok, msg = revert_session(str(p["path"]), dry_run=bool(p.get("dry_run", False)), log_cb=log_cb)
        return {"ok": ok, "message": msg}

    if method == "check_update":
        info, err = check_for_updates()
        _LAST_UPDATE_INFO = info
        return {
            "update": dataclasses.asdict(info) if info else None,
            "error": err,
            "current_version": APP_VERSION,
        }

    if method == "download_and_install_update":
        info = _LAST_UPDATE_INFO
        if info is None:
            info, err = check_for_updates()
            _LAST_UPDATE_INFO = info
            if info is None:
                return {"ok": False, "message": err or "Already on the latest version."}
        dry_run = bool(p.get("dry_run", False))
        if dry_run:
            return {"ok": True, "message": f"[DRY-RUN] Would download & install {info.tag_name} ({info.asset_name})."}

        def prog_cb(dl: int, total: int, speed: float) -> None:
            if emit_event:
                emit_event({
                    "event": "update_progress",
                    "downloaded": dl,
                    "total": total,
                    "speed_kbps": round(speed, 1),
                })

        log_cb(f"Downloading {info.asset_name} ({info.tag_name})...")
        path = download_update(info, progress_cb=prog_cb)
        log_cb(f"Downloaded to {path}. Launching installer...")
        ok, msg = launch_update_installer(path, info.is_installer, dry_run=False)
        return {"ok": ok, "message": msg, "path": str(path)}

    if method == "get_settings":
        return load_settings()

    if method == "update_setting":
        settings = load_settings()
        key = str(p.get("key", ""))
        if key:
            settings[key] = p.get("value")
            save_settings(settings)
        return settings

    raise ValueError(f"Unknown RPC method: {method}")


def serve_forever() -> None:
    """Main stdin/stdout JSON-RPC loop with thread-pool dispatch."""
    write_lock = threading.Lock()

    def write_json(payload: dict[str, Any]) -> None:
        line = json.dumps(payload, default=_to_jsonable, ensure_ascii=False)
        with write_lock:
            sys.stdout.write(line + "\n")
            sys.stdout.flush()

    def process_line(raw: str) -> None:
        req_id: Any = None
        try:
            req = json.loads(raw)
            req_id = req.get("id")
            method = str(req.get("method") or "")
            params = req.get("params") or {}
            result = handle_request(method, params, emit_event=write_json)
            write_json({"id": req_id, "ok": True, "result": result})
        except Exception as exc:
            write_json({"id": req_id, "ok": False, "error": str(exc)})

    global _MEM_DAEMON_STARTED
    if not _MEM_DAEMON_STARTED:
        _MEM_DAEMON_STARTED = True
        threading.Thread(
            target=_run_memory_mode_daemon,
            args=(write_json,),
            daemon=True,
        ).start()

    write_json({"event": "ready", "version": APP_VERSION, "is_admin": is_admin()})

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for raw in sys.stdin:
            raw = raw.strip()
            if not raw:
                continue
            pool.submit(process_line, raw)


if __name__ == "__main__":
    serve_forever()
