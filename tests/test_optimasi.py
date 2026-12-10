"""Comprehensive offline & dry-run tests for Optimasi Windows v3.0.1."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from optimasi import APP_VERSION
from optimasi.core.booster import GameBooster, set_laptop_thermal_mode
from optimasi.core.cleaner import clean_junk, scan_junk
from optimasi.core.executor import (
    HOSTS_BEGIN_MARKER,
    HOSTS_END_MARKER,
    TweakExecutor,
    apply_hosts_block,
    remove_hosts_block,
)
from optimasi.core.health_score import evaluate_optimization_score
from optimasi.core.system_info import get_system_snapshot, get_top_processes, terminate_process
from optimasi.core.updater import (
    is_newer_version,
    launch_update_installer,
    parse_semver,
    select_release_asset,
)
from optimasi.tweaks import ALL_TWEAKS, CATEGORIES, PRESETS, TWEAK_BY_ID, get_preset_tweaks, search_tweaks
from optimasi.tweaks.models import RiskLevel


def test_python_runtime_is_311() -> None:
    assert sys.version_info[:2] == (3, 11)


def test_tweaks_catalog_integrity() -> None:
    assert len(ALL_TWEAKS) >= 59
    ids = [t.id for t in ALL_TWEAKS]
    assert len(ids) == len(set(ids)), "Duplicate tweak IDs found"

    for t in ALL_TWEAKS:
        assert t.name.strip()
        assert t.category in CATEGORIES
        assert isinstance(t.risk, RiskLevel)
        assert len(t.apply_actions) > 0, f"Tweak {t.id} has no apply_actions"
        assert t.source.strip()


def test_presets_include_laptop_profiles() -> None:
    assert len(PRESETS) == 6
    preset_ids = {p.id for p in PRESETS}
    assert {"advan_1701_brutal", "advan_roblox_gaming", "laptop_pro", "laptop_battery", "gaming_pro", "safe_daily"} == preset_ids

    for preset in PRESETS:
        assert len(preset.tweak_ids) > 5
        for tid in preset.tweak_ids:
            assert tid in TWEAK_BY_ID, f"Preset {preset.id} references unknown tweak {tid}"
        resolved = get_preset_tweaks(preset.id)
        assert len(resolved) == len(preset.tweak_ids)

    # Laptop Pro preset must NOT disable memory compression or hibernation
    laptop_ids = set(next(p for p in PRESETS if p.id == "laptop_pro").tweak_ids)
    assert "ram_disable_compression" not in laptop_ids
    assert "cpu_disable_hibernation" not in laptop_ids
    assert "cpu_laptop_ac_dc_smart" in laptop_ids


def test_search_tweaks() -> None:
    assert len(search_tweaks("")) == len(ALL_TWEAKS)
    assert any(t.id == "net_disable_nagle" for t in search_tweaks("nagle"))
    assert any(t.id == "priv_disable_ai_copilot" for t in search_tweaks("copilot"))
    assert any(t.id == "cpu_laptop_ac_dc_smart" for t in search_tweaks("laptop"))


def test_executor_dry_run_all_tweaks() -> None:
    logs: list[str] = []
    executor = TweakExecutor(dry_run=True, log_cb=logs.append)
    result = executor.run_tweaks(ALL_TWEAKS, revert=False, session_label="PytestDryRunAll")
    assert result.failed == 0
    assert result.succeeded > 0
    assert result.session_file is None
    assert any("[DRY-RUN]" in line for line in logs)

    rev_res = executor.run_tweaks(ALL_TWEAKS, revert=True, session_label="PytestDryRunRevert")
    assert rev_res.failed == 0


def test_health_score_structure() -> None:
    score = evaluate_optimization_score()
    assert 0 <= score["score"] <= 100
    assert score["grade"] in ("S", "A", "B", "C", "D")
    assert score["total_count"] == 8
    assert len(score["checks"]) == 8


def test_updater_semver_and_asset_selection(tmp_path: Path) -> None:
    assert parse_semver("v2.1.0") == (2, 1, 0)
    assert is_newer_version("v2.1.0", "2.0.0") is True
    assert is_newer_version("v2.0.0", "2.0.0") is False
    assert is_newer_version("v1.0.0", "2.0.0") is False

    assets = [
        {"name": "OptimasiWindows.exe", "browser_download_url": "https://example.com/portable.exe"},
        {"name": "OptimasiWindows-Setup-2.1.0.exe", "browser_download_url": "https://example.com/setup.exe"},
    ]
    chosen = select_release_asset(assets)
    assert chosen is not None
    assert chosen["name"] == "OptimasiWindows-Setup-2.1.0.exe"

    fake_setup = tmp_path / "OptimasiWindows-Setup-2.1.0.exe"
    ok, msg = launch_update_installer(fake_setup, is_installer=True, dry_run=True)
    assert ok and "[DRY-RUN]" in msg


def test_booster_and_thermal_dry_run() -> None:
    booster = GameBooster()
    res = booster.activate_boost(dry_run=True)
    assert res["active"] is True
    assert booster.active is True

    ok_r, _ = booster.restore_boost(dry_run=True)
    assert ok_r is True
    assert booster.active is False

    ok_t, msg_t = set_laptop_thermal_mode("cool_quiet", dry_run=True)
    assert ok_t and "[DRY-RUN]" in msg_t


def test_hosts_block_idempotent_and_revert(tmp_path: Path) -> None:
    hosts = tmp_path / "hosts"
    hosts.write_text("127.0.0.1 localhost\n", encoding="utf-8")

    ok, _ = apply_hosts_block(["telemetry.example.com", "ads.example.com"], hosts_path=hosts, dry_run=False)
    assert ok
    content1 = hosts.read_text(encoding="utf-8")
    assert "127.0.0.1 localhost" in content1
    assert HOSTS_BEGIN_MARKER in content1
    assert "0.0.0.0\ttelemetry.example.com" in content1
    assert HOSTS_END_MARKER in content1

    apply_hosts_block(["telemetry.example.com", "ads.example.com"], hosts_path=hosts, dry_run=False)
    content2 = hosts.read_text(encoding="utf-8")
    assert content2.count(HOSTS_BEGIN_MARKER) == 1

    ok_rem, _ = remove_hosts_block(hosts_path=hosts, dry_run=False)
    assert ok_rem
    content3 = hosts.read_text(encoding="utf-8")
    assert HOSTS_BEGIN_MARKER not in content3
    assert "127.0.0.1 localhost" in content3


def test_cleaner_scan_and_clean_isolated(tmp_path: Path) -> None:
    junk_dir = tmp_path / "temp_junk"
    junk_dir.mkdir()
    (junk_dir / "a.tmp").write_bytes(b"x" * 1024)
    sub = junk_dir / "nested"
    sub.mkdir()
    (sub / "b.log").write_bytes(b"y" * 2048)

    cats = [{"key": "mock_temp", "label": "Mock Temp", "description": "Test", "paths": [str(junk_dir)]}]
    stats = scan_junk(categories_override=cats)
    assert len(stats) == 1
    assert stats[0].file_count == 2
    assert stats[0].size_bytes == 3072

    dry_sum = clean_junk(["mock_temp"], categories_override=cats, dry_run=True)
    assert dry_sum.files_deleted == 2
    assert (junk_dir / "a.tmp").exists()

    live_sum = clean_junk(["mock_temp"], categories_override=cats, dry_run=False)
    assert live_sum.files_deleted == 2
    assert live_sum.bytes_freed == 3072
    assert not (junk_dir / "a.tmp").exists()


def test_system_snapshot_and_processes() -> None:
    snap = get_system_snapshot()
    assert "os" in snap and "name" in snap["os"]
    assert "is_laptop" in snap and "battery" in snap
    assert snap["cpu"]["logical_cores"] >= 1
    assert snap["ram"]["total_gb"] > 0
    assert snap["disk_c"]["total_gb"] > 0
    assert snap["python_version"].startswith("3.11")

    procs = get_top_processes(limit=5)
    assert len(procs) > 0
    ok_kill, _ = terminate_process(4, dry_run=False)
    assert ok_kill is False  # Protected System PID 4


def test_rpc_full_startup_endpoints() -> None:
    from optimasi.rpc_server import handle_request

    snap = handle_request("get_snapshot", {})
    assert snap["version"] == APP_VERSION
    assert snap["cpu"]["logical_cores"] >= 1
    assert snap["ram"]["total_gb"] > 0

    health = handle_request("get_health_score", {})
    assert 0 <= health["score"] <= 100

    ram = handle_request("get_ram_details", {})
    assert ram["total_gb"] > 0

    gs = handle_request("get_game_status", {})
    assert "roblox_dirs" in gs and "detected_exes" in gs


def test_ram_optimizer_deep_clean_and_details() -> None:
    import os
    from optimasi.core.ram_optimizer import clean_ram_deep, get_memory_details, trim_single_process

    mem = get_memory_details()
    assert mem["total_gb"] > 0
    assert 0 <= mem["percent"] <= 100
    assert mem["available_gb"] > 0

    dry_res = clean_ram_deep(dry_run=True)
    assert "[DRY-RUN]" in dry_res["summary"]
    assert dry_res["processes_trimmed"] > 0

    ok_trim, msg_trim = trim_single_process(os.getpid(), dry_run=True)
    assert ok_trim and "[DRY-RUN]" in msg_trim


def test_admin_relaunch_helper_callable() -> None:
    from optimasi.core.admin import is_admin, relaunch_as_admin

    assert isinstance(is_admin(), bool)
    assert callable(relaunch_as_admin)


def test_game_profiles_and_roblox_fflags(tmp_path: Path) -> None:
    from optimasi.core.game_profiles import (
        RECOMMENDED_GAMES_660M,
        apply_game_windows_boost,
        apply_roblox_fflags,
        revert_roblox_fflags,
    )

    assert len(RECOMMENDED_GAMES_660M) >= 8
    assert any(g["profile_id"] == "roblox" for g in RECOMMENDED_GAMES_660M)

    mock_rbx = tmp_path / "version-mock"
    mock_rbx.mkdir()

    ok, _ = apply_roblox_fflags("smooth_660m", target_dirs=[mock_rbx], dry_run=False)
    assert ok
    cfg = mock_rbx / "ClientSettings" / "ClientAppSettings.json"
    assert cfg.exists()
    data = json.loads(cfg.read_text(encoding="utf-8"))
    assert data["DFIntTaskSchedulerTargetFps"] == 120
    assert data["FFlagDebugGraphicsPreferD3D11"] is True

    ok_rev, _ = revert_roblox_fflags(target_dirs=[mock_rbx], dry_run=False)
    assert ok_rev
    assert not cfg.exists()

    ok_b, _ = apply_game_windows_boost("roblox", dry_run=True)
    assert ok_b

    from optimasi.core.game_profiles import build_custom_roblox_fflags, inject_custom_roblox_fflags

    built = build_custom_roblox_fflags({
        "renderer": "d3d11",
        "render_kilopixels": 921,
        "texture_quality": 0,
        "msaa_off": True,
        "low_mesh_lod": True,
        "alt_enter_fullscreen": True,
        "custom_json": '{"FIntGrassMovementReducedMotionFactor": 0}',
    })
    assert built["FFlagDebugGraphicsPreferD3D11"] is True
    assert built["DFIntDebugDynamicRenderKiloPixels"] == 921
    assert built["FIntDebugForceMSAASamples"] == 0
    assert built["DFIntCSGLevelOfDetailSwitchingDistance"] == 0
    assert built["FFlagHandleAltEnterFullscreenManually"] is True
    assert built["FIntGrassMovementReducedMotionFactor"] == 0

    ok_inj, msg_inj, _ = inject_custom_roblox_fflags(
        {"fps_cap": 240, "renderer": "d3d11"},
        target_dirs=[mock_rbx],
        dry_run=True,
    )
    assert ok_inj and "[DRY-RUN]" in msg_inj


def test_winget_timer_sensors_and_new_tweaks() -> None:
    from optimasi.core.sensors import get_all_sensors
    from optimasi.core.timer_resolution import get_timer_resolution, set_high_resolution_timer
    from optimasi.core.winget_manager import CURATED_WINGET_APPS, install_winget_apps, upgrade_all_winget

    tweak_ids = {t.id for t in ALL_TWEAKS}
    for tid in ("sys_taskbar_end_task", "sys_disable_lockscreen_ads", "sys_disable_fast_startup"):
        assert tid in tweak_ids

    assert len(CURATED_WINGET_APPS) >= 12
    dry_inst = install_winget_apps(["Discord.Discord", "Valve.Steam"], dry_run=True)
    assert dry_inst["installed"] == 2
    ok_up, msg_up = upgrade_all_winget(dry_run=True)
    assert ok_up and "[DRY-RUN]" in msg_up

    tr = get_timer_resolution()
    assert tr["current_ms"] > 0
    tr_dry = set_high_resolution_timer(True, target_ms=0.5, dry_run=True)
    assert tr_dry["supported"] is True
    assert "[DRY-RUN]" in tr_dry["message"]

    sensors = get_all_sensors()
    assert "battery" in sensors and "disks" in sensors and "thermal" in sensors


def test_rpc_server_dispatch() -> None:
    from optimasi.rpc_server import handle_request

    ping = handle_request("ping", {})
    assert ping["version"] == APP_VERSION
    assert isinstance(ping["is_admin"], bool)

    cat = handle_request("get_catalog", {})
    assert len(cat["tweaks"]) == len(ALL_TWEAKS)
    assert len(cat["winget_apps"]) >= 12
    assert len(cat["recommended_games"]) >= 8

    tick = handle_request("get_telemetry_tick", {})
    assert tick["ram_total_gb"] > 0

    dry_preset = handle_request("run_preset", {"preset_id": "advan_roblox_gaming", "dry_run": True})
    assert dry_preset["failed"] == 0
    assert dry_preset["succeeded"] >= 10

    dry_brutal = handle_request("run_preset", {"preset_id": "advan_1701_brutal", "dry_run": True})
    assert dry_brutal["failed"] == 0
    assert dry_brutal["succeeded"] >= 35

    mem_modes = cat["memory_modes"]
    assert len(mem_modes) == 4
    set_mm = handle_request("set_memory_mode", {"mode": "memreduct_brutal", "dry_run": True})
    assert set_mm["mode"] == "memreduct_brutal"
    assert "[DRY-RUN]" in set_mm["message"]

    wd = handle_request("get_watchdog_status", {})
    assert wd["cpu_count"] >= 2
    assert "obs64.exe" in wd["protected_recording"]
    assert "discord.exe" in wd["protected_chat"]
    assert wd["protected_services_count"] >= 20



