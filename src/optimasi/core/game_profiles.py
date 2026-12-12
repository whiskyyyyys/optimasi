"""Dedicated Game Profiles, Roblox FFlags Optimizer, and ADVAN 1701 (Ryzen 5 6600H + Radeon 660M) recommendations."""

from __future__ import annotations

import hashlib
import json
import os
import re
import stat
import tempfile
import threading
from pathlib import Path
from dataclasses import dataclass
from typing import Any, Callable

# Roblox's published list can change. These are the only keys this tool owns:
# https://devforum.roblox.com/t/allowlist-for-local-client-configuration-via-fast-flags/3966569
_ENABLED = "DFFlagTextureQualityOverrideEnabled"
_QUALITY = "DFIntTextureQualityOverride"
_KEYS = (_ENABLED, _QUALITY)
# Match the string-valued ClientAppSettings example shared by Roblox staff.
# https://devforum.roblox.com/t/help-with-rendering/2817011/3
_LOCK = threading.RLock()
ROBLOX_FFLAGS_PROFILES = {
    "smooth_660m": {"label": "Tekstur 1", "fflags": {_ENABLED: "True", _QUALITY: "1"}},
    "ultra_fps": {"label": "Tekstur 0", "fflags": {_ENABLED: "True", _QUALITY: "0"}},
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


@dataclass(frozen=True)
class _PlayerSelection:
    root: Path | None
    source: str
    variant: str
    running: bool
    candidate_count: int
    message: str


def _registered_launch_exe() -> Path | None:
    """Read the effective Windows URL handler, never invoke it or return its arguments."""
    if os.name != "nt":
        return None
    import winreg
    command = r"roblox-player\shell\open\command"
    try:
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, command) as key:
            value, kind = winreg.QueryValueEx(key, "")
    except OSError:
        return None
    if kind not in (winreg.REG_SZ, winreg.REG_EXPAND_SZ) or not isinstance(value, str):
        return None
    if kind == winreg.REG_EXPAND_SZ:
        value = os.path.expandvars(value)
    match = re.match(r'^\s*(?:"([^"]+\.exe)"|(.+?\.exe))(?=\s|$)', value, re.IGNORECASE)
    # An existing but unrecognized handler must not silently fall back to an old Player.
    return Path(match[1] or match[2]) if match else Path("unrecognized-launcher")


def _running_players() -> tuple[list[Path | None], bool]:
    """Only process image names and paths, not command lines or Roblox logs."""
    if os.name != "nt":
        return [], False
    import psutil
    players: list[Path | None] = []
    store = False
    for proc in psutil.process_iter(["name"], ad_value=None):
        try:
            info = proc.info
            name = (info.get("name") or "").casefold()
            if name not in {"windows10universal.exe", "robloxplayerbeta.exe"}:
                continue
            try:
                exe = proc.exe()
            except psutil.AccessDenied:
                # Don't treat an unidentified live RobloxPlayerBeta as safe to change.
                exe = None
            if name == "windows10universal.exe":
                store |= "roblox" in str(exe or "").casefold()
            else:
                players.append(Path(exe) if exe else None)
        except psutil.NoSuchProcess:
            continue
    return players, store


def _store_installed() -> bool:
    local = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    try:
        return any(p.name.casefold().startswith(("robloxcorporation.roblox_", "robloxcorporation.robloxplayer_"))
                   for p in (local / "Packages").iterdir())
    except OSError:
        return False


def _is_packaged(exe: Path) -> bool:
    return ("windowsapps" in (p.casefold() for p in exe.parts)
            or exe.name.casefold() == "windows10universal.exe")


def _select(target_dirs: list[Path] | None) -> _PlayerSelection:
    if target_dirs is not None:  # explicit synthetic fixture paths; not exposed via RPC
        candidates = [d for d in target_dirs if _player(d)]
        return _PlayerSelection(candidates[0] if candidates else None, "fixture", "desktop",
                                False, len(candidates), "")
    candidates = find_roblox_version_dirs()
    folders = {os.path.normcase(os.path.normpath(str(d))): d for d in candidates}
    count = len(folders)

    def identify(exe: Path) -> str:
        # Only accept an executable directly inside a validated standard Player candidate.
        return os.path.normcase(os.path.normpath(str(exe.parent)))

    try:
        running, store_running = _running_players()
    except OSError:
        return _PlayerSelection(None, "unresolved", "unknown", False, count,
                                "Proses Roblox tidak dapat diperiksa. Coba cek ulang.")
    if store_running or any(exe is not None and _is_packaged(exe) for exe in running):
        return _PlayerSelection(None, "running", "store", True, count,
                                "Roblox Microsoft Store sedang berjalan. Profil file ini hanya untuk Player desktop dari situs Roblox.")
    if running:
        names = {identify(exe) for exe in running if exe is not None}
        if any(exe is None for exe in running) or len(names) != 1:
            return _PlayerSelection(None, "running", "unknown", True, count,
                                    "Versi proses Roblox tidak dapat dipastikan. Tutup semua Player dan cek ulang.")
        root = folders.get(next(iter(names)))
        if root is not None:
            return _PlayerSelection(root, "running", "desktop", True, count,
                                    "Folder ini milik Player yang sedang berjalan. Tutup Player sebelum menyimpan.")
        return _PlayerSelection(None, "running", "external", True, count,
                                "Player berjalan dari folder nonstandar. Optimasi tidak akan menulis ke folder launcher eksternal.")

    launcher = _registered_launch_exe()
    if launcher is not None:
        if _is_packaged(launcher):
            return _PlayerSelection(None, "registered", "store", False, count,
                                    "Handler Windows menunjuk ke Roblox Microsoft Store. Profil file ini hanya untuk Player desktop.")
        root = folders.get(identify(launcher))
        if root and launcher.name.casefold() in {"robloxplayerbeta.exe", "robloxplayerlauncher.exe"}:
            return _PlayerSelection(root, "registered", "desktop", False, count,
                                    "Folder dipilih dari handler roblox-player yang terdaftar di Windows.")
        if launcher.name.casefold() not in {"robloxplayerlauncher.exe", "robloxplayerinstaller.exe"} or not any(
            launcher.parent == d.parent.parent for d in candidates
        ):
            return _PlayerSelection(None, "registered", "external", False, count,
                                    "Handler roblox-player tidak menunjuk ke Player desktop yang bisa diverifikasi. Launcher luar tidak diubah.")
    elif _store_installed():
        return _PlayerSelection(None, "detected", "store", False, count,
                                "Paket Microsoft Store terdeteksi dan handler desktop belum diketahui. File tidak diubah agar tidak salah target.")

    if count == 1:
        return _PlayerSelection(candidates[0], "single_candidate", "desktop", False, count,
                                "Satu folder Player desktop ditemukan; belum dikonfirmasi oleh proses atau handler Windows.")
    if count > 1:
        return _PlayerSelection(None, "ambiguous", "unknown", False, count,
                                "Beberapa versi Player ditemukan tanpa target pasti. Buka Player desktop resmi, lalu cek versinya di sini.")
    return _PlayerSelection(None, "not_found", "unknown", False, 0,
                            "Player desktop tidak ditemukan. Roblox Studio bukan Roblox Player.")


def _target_token(root: Path) -> str:
    exe = (root / "RobloxPlayerBeta.exe").stat()
    # An optimistic concurrency token, NOT proof of installation provenance.
    return hashlib.sha256(f"{root}\0{exe.st_size}\0{exe.st_mtime_ns}".encode()).hexdigest()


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
    rows = []
    token = None
    with _LOCK:
        selection = _select(target_dirs)
        root = selection.root
        if root is not None:
            row = {"path": str(root / "ClientSettings" / "ClientAppSettings.json"),
                   "state": "invalid", "managed_flags": {}, "other_count": 0, "backup": False}
            try:
                token = _target_token(root)
                _, _, data, backup = _files(root)
                managed = _managed(data or {})
                matches = all(type(managed.get(k)) is str and managed[k] == v
                              for k, v in expected.items())
                legacy = managed.get(_ENABLED) is True and type(managed.get(_QUALITY)) is int
                row.update(state="missing" if data is None else "match" if matches else "legacy_format" if legacy else "different",
                           managed_flags={k: v for k, v in managed.items() if type(v) in (str, bool, int)},
                           other_count=len(data or {}) - len(managed), backup=backup is not None)
            except (OSError, ValueError, RecursionError) as exc:
                token = None
                row["error"] = str(exc)
            rows.append(row)
    return {"roblox_dirs": [str(root)] if root is not None else [], "targets": rows, "profile_key": profile_key,
            "expected_flags": expected, "supported_keys": list(_KEYS), "game_effect_verified": False,
            "target_token": token, "source": selection.source, "player_variant": selection.variant,
            "player_running": selection.running, "candidate_count": selection.candidate_count,
            "message": selection.message}


def _change(flags: dict | None, target_dirs, dry_run: bool, expected_target: str | None = None) -> tuple[bool, str]:
    with _LOCK:
        try:
            choice = _select(target_dirs)
            root = choice.root
            if root is None:
                return False, choice.message or "Roblox Player tidak ditemukan."
            if expected_target is not None and _target_token(root) != expected_target:
                return False, "Target Player berubah sejak pengecekan. Cek ulang sebelum menyimpan."
            if not dry_run and choice.running:
                return False, "Roblox Player sedang berjalan. Tutup Player lalu cek ulang sebelum menyimpan."
            cfg, bak, current, backup = _files(root)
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


def apply_roblox_fflags(profile_key="smooth_660m", target_dirs=None, dry_run=False, expected_target=None):
    try:
        flags = _profile(profile_key)
    except ValueError as exc:
        return False, str(exc)
    return _change(flags, target_dirs, dry_run, expected_target)


def revert_roblox_fflags(target_dirs=None, dry_run=False, expected_target=None):
    return _change(None, target_dirs, dry_run, expected_target)


def build_custom_roblox_fflags(options: dict[str, Any]) -> dict[str, Any]:
    quality = options.get("texture_quality")
    if set(options) != {"texture_quality"} or type(quality) is not int or quality not in (0, 1):
        raise ValueError("Gunakan hanya texture_quality 0 atau 1. Opsi lama tidak diterapkan.")
    return {_ENABLED: "True", _QUALITY: str(quality)}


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
    return {**report, "options": {"texture_quality": 0 if str(keys.get(_QUALITY)) == "0" else 1},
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
        "note": "Uji pada pengalaman Roblox yang sama; efek profil hanya pada tekstur, bukan batas FPS.",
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
