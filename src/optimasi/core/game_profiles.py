"""Dedicated Game Profiles, Roblox FFlags Optimizer, and ADVAN 1701 (Ryzen 5 6600H + Radeon 660M) recommendations."""

from __future__ import annotations

import json
import os
import stat
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable

# Roblox's published list can change. These are the only keys this tool owns:
# https://devforum.roblox.com/t/allowlist-for-local-client-configuration-via-fast-flags/3966569
_ENABLED = "DFFlagTextureQualityOverrideEnabled"
_QUALITY = "DFIntTextureQualityOverride"
_KEYS = (_ENABLED, _QUALITY)
_LOCK = threading.RLock()
ROBLOX_FFLAGS_PROFILES = {
    "smooth_660m": {"label": "Tekstur 1", "fflags": {_ENABLED: True, _QUALITY: 1}},
    "ultra_fps": {"label": "Tekstur 0", "fflags": {_ENABLED: True, _QUALITY: 0}},
}


def _profile(key: str) -> dict[str, Any]:
    key = "smooth_660m" if key == "competitive_pvp" else key
    if key not in ROBLOX_FFLAGS_PROFILES:
        raise ValueError("Profil tekstur tidak dikenal.")
    return dict(ROBLOX_FFLAGS_PROFILES[key]["fflags"])


def _plain(path: Path) -> bool:
    # Reject symlinks and Windows junctions, including dangling links.
    try:
        info = path.lstat()
    except FileNotFoundError:
        return True
    return not (stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400)


def _player(root: Path) -> bool:
    player = root / "RobloxPlayerBeta.exe"
    return (root.name.lower().startswith("version-") and _plain(root)
            and _plain(player) and player.is_file())


def find_roblox_version_dirs() -> list[Path]:
    """List Player candidates newest executable first. Never infer the running version."""
    local = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    bases = [local, Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")),
             Path(os.environ.get("ProgramFiles", r"C:\Program Files"))]
    found = {}
    for base in bases:
        versions = base / "Roblox" / "Versions"
        try:
            if not all(_plain(p) for p in (base, versions.parent, versions)):
                continue
            for root in versions.glob("version-*"):
                if _player(root):
                    found[root] = (root / "RobloxPlayerBeta.exe").stat().st_mtime_ns
        except OSError:
            continue
    return sorted(found, key=found.get, reverse=True)


def _targets(target_dirs: list[Path] | None) -> list[Path]:
    # One candidate, not every stale installation. Explicit paths are for unit tests.
    candidates = find_roblox_version_dirs() if target_dirs is None else target_dirs
    return [d for d in candidates if _player(d)][:1]


def _unique(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError("Kunci JSON ganda.")
        out[key] = value
    return out


def _read(path: Path) -> dict | None:
    if not _plain(path.parent) or not _plain(path):
        raise ValueError("Tautan folder atau berkas tidak didukung.")
    if not path.exists():
        return None
    if not path.is_file() or path.stat().st_size > 2_000_000:
        raise ValueError("Ukuran atau tipe berkas tidak didukung.")
    data = json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=_unique)
    if not isinstance(data, dict):
        raise ValueError("Isi konfigurasi harus berupa objek JSON.")
    json.dumps(data, allow_nan=False)
    return data


def _write(path: Path, content: dict, previous: dict | None) -> None:
    data = json.dumps(content, indent=2, ensure_ascii=False, allow_nan=False).encode()
    if len(data) > 2_000_000:
        raise ValueError("Konfigurasi terlalu besar.")
    path.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            f.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        if json.dumps(_read(path)) != json.dumps(previous):
            raise ValueError("Berkas berubah, periksa ulang.")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
    if json.dumps(_read(path)) != json.dumps(content):
        raise ValueError("Verifikasi baca ulang gagal.")


def _managed(data: dict) -> dict:
    return {k: data[k] for k in _KEYS if k in data}


def _files(root: Path):
    folder = root / "ClientSettings"
    cfg = folder / "ClientAppSettings.json"
    bak = folder / "Optimasi.TextureBackup.json"
    current, backup = _read(cfg), _read(bak)
    if backup is not None:
        original = backup.get("original")
        if (backup.get("format") != "Optimasi.Texture.v1" or type(backup.get("existed")) is not bool
                or not isinstance(original, dict) or not original.keys() <= set(_KEYS)
                or (not backup["existed"] and original)):
            raise ValueError("Cadangan tekstur tidak valid.")
    return cfg, bak, current, backup


def get_roblox_fflag_status(profile_key: str = "smooth_660m", target_dirs=None) -> dict[str, Any]:
    expected = _profile(profile_key)
    dirs = _targets(target_dirs)
    rows = []
    with _LOCK:
        for root in dirs:
            row = {"path": str(root / "ClientSettings" / "ClientAppSettings.json"),
                   "state": "invalid", "managed_flags": {}, "other_count": 0, "backup": False}
            try:
                _, _, data, backup = _files(root)
                managed = _managed(data or {})
                matches = all(type(managed.get(k)) is type(v) and managed[k] == v
                              for k, v in expected.items())
                row.update(state="missing" if data is None else "match" if matches else "different",
                           managed_flags={k: v for k, v in managed.items() if type(v) in (bool, int)},
                           other_count=len(data or {}) - len(managed), backup=backup is not None)
            except (OSError, ValueError, RecursionError) as exc:
                row["error"] = str(exc)
            rows.append(row)
    return {"roblox_dirs": [str(d) for d in dirs], "targets": rows, "profile_key": profile_key,
            "expected_flags": expected, "supported_keys": list(_KEYS), "game_effect_verified": False,
            "message": ("Kandidat Player berdasarkan tanggal berkas terbaru. Versi aktif dan efek di game belum terverifikasi."
                        if dirs else "Roblox Player tidak ditemukan di folder instalasi standar.")}


def _change(flags: dict | None, target_dirs, dry_run: bool) -> tuple[bool, str]:
    with _LOCK:
        try:
            dirs = _targets(target_dirs)
            if not dirs:
                return False, "Roblox Player tidak ditemukan."
            cfg, bak, current, backup = _files(dirs[0])
            data = dict(current or {})
            if flags is None:
                if not backup:
                    return False, "Tidak ada cadangan Optimasi untuk versi Player ini."
                for key in _KEYS:
                    data.pop(key, None)
                data.update(backup["original"])
                action = "Pulihkan"
            else:
                action = "Atur"
                data.update(flags)
            if dry_run:
                return True, f"[DRY-RUN] {action} dua pengaturan tekstur di {cfg}. Tidak ada penulisan."
            if flags is not None and backup is None:
                _write(bak, {"format": "Optimasi.Texture.v1", "existed": current is not None,
                             "original": _managed(current or {})}, None)
            if flags is None and not data and not backup["existed"]:
                if json.dumps(_read(cfg)) != json.dumps(current):
                    raise ValueError("Berkas berubah, periksa ulang.")
                cfg.unlink(missing_ok=True)
                if cfg.exists():
                    raise ValueError("Pemulihan gagal.")
            else:
                _write(cfg, data, current)
            if flags is None:
                bak.unlink()
            result = "dipulihkan" if flags is None else "ditulis"
            return True, (f"Konfigurasi {result} dan diverifikasi di disk. Mulai ulang Roblox Player. "
                          "Efek di game belum terverifikasi.")
        except (OSError, ValueError, RecursionError) as exc:
            return False, f"Periksa konfigurasi Player dan cadangan: {exc}"


def apply_roblox_fflags(profile_key="smooth_660m", target_dirs=None, dry_run=False):
    try:
        flags = _profile(profile_key)
    except ValueError as exc:
        return False, str(exc)
    return _change(flags, target_dirs, dry_run)


def revert_roblox_fflags(target_dirs=None, dry_run=False):
    return _change(None, target_dirs, dry_run)


def build_custom_roblox_fflags(options: dict[str, Any]) -> dict[str, Any]:
    quality = options.get("texture_quality")
    if set(options) != {"texture_quality"} or type(quality) is not int or quality not in (0, 1):
        raise ValueError("Gunakan hanya texture_quality 0 atau 1. Opsi lama tidak diterapkan.")
    return {_ENABLED: True, _QUALITY: quality}


def inject_custom_roblox_fflags(options, target_dirs=None, dry_run=False):
    """Compatibility route, not an injector. Only two allowlisted JSON keys."""
    try:
        flags = build_custom_roblox_fflags(options)
    except ValueError as exc:
        return False, str(exc), {}
    ok, msg = _change(flags, target_dirs, dry_run)
    return ok, msg, flags if ok else {}


def get_injected_roblox_status(target_dirs=None):
    report = get_roblox_fflag_status(target_dirs=target_dirs)
    rows = report["targets"]
    keys = rows[0]["managed_flags"] if rows else {}
    return {**report, "options": {"texture_quality": keys.get(_QUALITY, 1)},
            "injected_paths": [r["path"] for r in rows if r["managed_flags"]],
            "injected_count": len(keys), "active_fflags": keys,
            "log_verification": {"verified": False, "message": report["message"]}}


def auto_reinject_roblox_if_needed():
    """Compatibility no-op. Never write automatically after updates."""
    return None


RECOMMENDED_GAMES_660M: list[dict[str, str]] = [
    {
        "name": "Roblox (Blox Fruits / Anime Defenders / Brookhaven)",
        "genre": "Sandbox / Online Multiplayer",
        "expected_fps": "Bergantung perangkat dan game",
        "best_settings": "Atur batas FPS lewat menu Roblox. Profil ini hanya mengatur tekstur.",
        "profile_id": "roblox",
        "note": "Sangat ringan dan mulus di Radeon 660M dengan FFlags Smooth 120 FPS.",
    },
    {
        "name": "Valorant",
        "genre": "Competitive Tactical FPS",
        "expected_fps": "130–180 FPS",
        "best_settings": "1920x1200 / 1080p Low, Multithreaded Rendering ON, VSync OFF, Raw Mouse 1:1",
        "profile_id": "valorant",
        "note": "Ryzen 5 6600H (6C/12T) sangat kuat untuk game CPU-bound seperti Valorant.",
    },
    {
        "name": "Minecraft (Java + Sodium / Bedrock)",
        "genre": "Sandbox / Survival",
        "expected_fps": "180–300+ FPS",
        "best_settings": "Render Distance 12–16 Chunks, Sodium/Iris Mod, Allocate 4 GB RAM",
        "profile_id": "minecraft",
        "note": "Pakai modpack Fabulously Optimized / Sodium di Java Edition untuk FPS maksimal.",
    },
    {
        "name": "MuMuPlayer (Mobile Legends / PUBG / Free Fire)",
        "genre": "Android Emulator Gaming",
        "expected_fps": "60–120 FPS",
        "best_settings": "Graphics DirectX/Vulkan, 4 CPU Cores, 4 GB RAM, High Performance GPU",
        "profile_id": "mumuplayer",
        "note": "Sudah terdeteksi di C:\\Program Files\\Netease\\MuMuPlayer — wajib set High Perf GPU.",
    },
    {
        "name": "GTA V / FiveM Roleplay",
        "genre": "Open World Action",
        "expected_fps": "60–75 FPS",
        "best_settings": "1080p Normal–High, Grass Quality Normal, MSAA Off, Texture High",
        "profile_id": "gtav",
        "note": "Jangan set Grass ke High/Ultra karena memakan iGPU; Normal sudah sangat stabil 60+ FPS.",
    },
    {
        "name": "Genshin Impact / Honkai: Star Rail",
        "genre": "Action RPG / Gacha",
        "expected_fps": "55–60 FPS",
        "best_settings": "1080p Medium, Render Resolution 1.0, Shadows Low, Motion Blur Off",
        "profile_id": "genshin",
        "note": "Stabil di 60 FPS pada resolusi 1080p Medium dengan suhu laptop tetap terjaga.",
    },
    {
        "name": "Counter-Strike 2 (CS2)",
        "genre": "Competitive FPS",
        "expected_fps": "75–105 FPS",
        "best_settings": "1600x900 atau 1920x1080 Low, FidelityFX Super Resolution (FSR) Quality",
        "profile_id": "cs2",
        "note": "Aktifkan FSR Quality agar tajam sekaligus tembus 80+ FPS di match 5v5.",
    },
    {
        "name": "Hades / Hollow Knight / Left 4 Dead 2 / Stardew Valley",
        "genre": "Indie / Co-op Classics",
        "expected_fps": "120–240 FPS",
        "best_settings": "1920x1200 High/Ultra, VSync Off",
        "profile_id": "indie",
        "note": "Super adem, baterai awet, dan nyaman dimainkan di layar 1200p ADVAN 1701.",
    },
]


def clean_roblox_cache(
    dry_run: bool = False,
    log_cb: Callable[[str], None] | None = None,
) -> tuple[int, float]:
    """Clean Roblox logs, temp downloads, and stale crash files without touching login cookies."""
    local = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    temp = Path(os.environ.get("TEMP", local / "Temp"))
    targets = [
        local / "Roblox" / "logs",
        local / "Roblox" / "Downloads",
        temp / "Roblox",
    ]

    deleted = 0
    freed_bytes = 0
    for folder in targets:
        if not folder.exists():
            continue
        for root, _, files in os.walk(folder, onerror=lambda _e: None):
            for fname in files:
                fpath = Path(root) / fname
                try:
                    sz = fpath.stat().st_size
                    if not dry_run:
                        fpath.unlink()
                    deleted += 1
                    freed_bytes += sz
                except OSError:
                    continue

    mb = round(freed_bytes / (1024 * 1024), 2)
    msg = (
        f"[DRY-RUN] Would clean {deleted} Roblox cache/log files (~{mb} MB)."
        if dry_run
        else f"Cache Roblox dibersihkan: {deleted} file (~{mb} MB lega)."
    )
    if log_cb:
        log_cb(msg)
    return deleted, mb


def discover_game_profile_exes(profile_id: str) -> list[str]:
    """Locate executables for a specific game or emulator profile."""
    local = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    roaming = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))
    found: list[str] = []

    if profile_id == "roblox":
        for d in find_roblox_version_dirs():
            for exe_name in ("RobloxPlayerBeta.exe",):
                p = d / exe_name
                if p.exists():
                    found.append(str(p))
    elif profile_id == "mumuplayer":
        for base in [
            Path(r"C:\Program Files\Netease\MuMuPlayer"),
            Path(r"C:\Program Files\Netease\MuMuPlayerGlobal-12.0"),
            Path(r"C:\Program Files\Netease\MuMu Player 12"),
            Path(r"C:\Program Files\BlueStacks_nxt"),
            Path(r"C:\LDPlayer\LDPlayer9"),
        ]:
            if base.exists():
                for exe_name in ("MuMuPlayer.exe", "MuMuNxMain.exe", "MuMuNxDevice.exe", "MuMuVMMHeadless.exe", "HD-Player.exe", "dnplayer.exe"):
                    for match in base.rglob(exe_name):
                        found.append(str(match))
    elif profile_id == "valorant":
        for p in [
            Path(r"C:\Riot Games\VALORANT\live\VALORANT.exe"),
            Path(r"C:\Riot Games\VALORANT\live\ShooterGame\Binaries\Win64\VALORANT-Win64-Shipping.exe"),
            Path(r"C:\Program Files\Epic Games\VALORANT\VALORANT.exe"),
        ]:
            if p.exists():
                found.append(str(p))
    elif profile_id == "minecraft":
        for base in [
            roaming / ".minecraft" / "runtime",
            Path(r"C:\Program Files\Java"),
            Path(r"C:\Program Files\Eclipse Adoptium"),
            Path(r"C:\XboxGames\Minecraft Launcher\Content"),
        ]:
            if base.exists():
                for match in base.rglob("javaw.exe"):
                    found.append(str(match))
    elif profile_id == "gtav":
        for p in [
            Path(r"C:\Program Files (x86)\Steam\steamapps\common\Grand Theft Auto V\GTA5.exe"),
            Path(r"C:\Program Files\Epic Games\GTAV\GTAV.exe"),
            Path(r"C:\Program Files\Rockstar Games\Grand Theft Auto V\GTA5.exe"),
            local / "FiveM" / "FiveM.exe",
        ]:
            if p.exists():
                found.append(str(p))
    elif profile_id == "genshin":
        for p in [
            Path(r"C:\Program Files\Genshin Impact\Genshin Impact Game\GenshinImpact.exe"),
            Path(r"C:\Program Files\Epic Games\Genshin Impact\Genshin Impact Game\GenshinImpact.exe"),
            Path(r"C:\Program Files\Star Rail\Games\StarRail.exe"),
        ]:
            if p.exists():
                found.append(str(p))
    elif profile_id == "cs2":
        p = Path(r"C:\Program Files (x86)\Steam\steamapps\common\Counter-Strike Global Offensive\game\bin\win64\cs2.exe")
        if p.exists():
            found.append(str(p))

    return list(dict.fromkeys(found))


def apply_game_windows_boost(profile_id: str, dry_run: bool = False) -> tuple[bool, str]:
    """Apply High-Performance GPU, High CPU Priority, and Fullscreen Opt flags to a game profile."""
    import winreg
    exes = discover_game_profile_exes(profile_id)
    if not exes:
        return True, f"Executable untuk '{profile_id}' belum ditemukan di path standar (optimasi sistem global tetap aman)."

    if dry_run:
        return True, f"[DRY-RUN] Would boost {len(exes)} executable(s) for '{profile_id}'."

    gpu_pref_key = r"Software\Microsoft\DirectX\UserGpuPreferences"
    layers_key = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers"
    for exe_path in exes:
        exe_name = Path(exe_path).name
        with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, gpu_pref_key, 0, winreg.KEY_SET_VALUE) as k:
            winreg.SetValueEx(k, exe_path, 0, winreg.REG_SZ, "GpuPreference=2;")
        with winreg.CreateKeyEx(
            winreg.HKEY_LOCAL_MACHINE,
            rf"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\{exe_name}\PerfOptions",
            0,
            winreg.KEY_SET_VALUE,
        ) as k:
            winreg.SetValueEx(k, "CpuPriorityClass", 0, winreg.REG_DWORD, 3)
        with winreg.CreateKeyEx(winreg.HKEY_LOCAL_MACHINE, layers_key, 0, winreg.KEY_SET_VALUE) as k:
            winreg.SetValueEx(k, exe_path, 0, winreg.REG_SZ, "~ DISABLEDXMAXIMIZEDWINDOWEDMODE HIGHDPIAWARE")

    return True, f"Optimasi Windows diterapkan ke {len(exes)} executable '{profile_id}' (High Perf GPU + High CPU Priority)."
