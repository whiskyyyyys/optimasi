"""Priority Watchdog — Real-time Foreground Game Booster & Background Process Governor.

Inspired by Kentang Optimizer VIP Priority Watchdog & Process Lasso:
- Detects the active foreground window/game in real time (GetForegroundWindow).
- Elevates active foreground games/apps to HIGH CPU Priority, ALL CPU Cores unlocked,
  High I/O Priority, and disables EcoQoS power throttling.
- Automatically throttles idle background user apps to LOW (Idle/Below Normal) CPU Priority,
  pins them to 1-2 background cores (disabling primary cores for background apps), enables
  Windows EcoQoS power throttling, lowers I/O priority to Very Low, and trims idle RAM.
- Instantly restores full CPU cores, normal priority, I/O priority, and disables EcoQoS
  the moment the user switches back to that application.
- Protects Recording/Streaming, Chat/Voice, Audio, Anti-Cheat, and Windows System Services.
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import os
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable

import psutil

# Win32 Process Access & Priority Constants
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
PROCESS_SET_INFORMATION = 0x0200
PROCESS_SET_QUOTA = 0x0100

IDLE_PRIORITY_CLASS = 0x00000040
BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
NORMAL_PRIORITY_CLASS = 0x00000020
ABOVE_NORMAL_PRIORITY_CLASS = 0x00008000
HIGH_PRIORITY_CLASS = 0x00000080

# SetProcessInformation -> ProcessPowerThrottling (4)
PROCESS_POWER_THROTTLING_CURRENT_VERSION = 1
PROCESS_POWER_THROTTLING_EXECUTION_SPEED = 0x1
PROCESS_INFORMATION_POWER_THROTTLING = 4

# NtSetInformationProcess -> ProcessIoPriority (33)
PROCESS_IO_PRIORITY = 33
IO_PRIORITY_VERY_LOW = 0
IO_PRIORITY_LOW = 1
IO_PRIORITY_NORMAL = 2
IO_PRIORITY_HIGH = 3


class _ProcessPowerThrottlingState(ctypes.Structure):
    _fields_ = [
        ("Version", ctypes.c_ulong),
        ("ControlMask", ctypes.c_ulong),
        ("StateMask", ctypes.c_ulong),
    ]


PROTECTED_CATEGORIES: dict[str, set[str]] = {
    "recording": {
        "obs64.exe",
        "obs32.exe",
        "streamlabs obs.exe",
        "bandicam.exe",
        "bdcam.exe",
        "action.exe",
        "medal.exe",
        "medalencoder.exe",
        "radeonsoftware.exe",
        "amdrsserv.exe",
        "nvcontainer.exe",
        "nvidia share.exe",
        "ffmpeg.exe",
        "gamebar.exe",
        "sharex.exe",
        "capcut.exe",
    },
    "chat": {
        "discord.exe",
        "discordptb.exe",
        "discordcanary.exe",
        "vesktop.exe",
        "ts3client_win64.exe",
        "whatsapp.exe",
        "telegram.exe",
        "line.exe",
        "zoom.exe",
        "ms-teams.exe",
        "slack.exe",
    },
    "system_services": {
        "system",
        "system idle process",
        "registry",
        "smss.exe",
        "csrss.exe",
        "wininit.exe",
        "winlogon.exe",
        "services.exe",
        "lsass.exe",
        "svchost.exe",
        "dwm.exe",
        "explorer.exe",
        "audiodg.exe",
        "taskmgr.exe",
        "ctfmon.exe",
        "sihost.exe",
        "conhost.exe",
        "fontdrvhost.exe",
        "spoolsv.exe",
        "runtimebroker.exe",
        "searchhost.exe",
        "startmenuexperiencehost.exe",
        "shellexperiencehost.exe",
        "textinputhost.exe",
        "applicationframehost.exe",
        "securityhealthservice.exe",
        "msmpeng.exe",
        "optimasi-windows.exe",
        "optimasi-core.exe",
        "vgc.exe",
        "vgtray.exe",
        "easyanticheat.exe",
        "easyanticheat_eos.exe",
        "beservice.exe",
        "steamservice.exe",
    },
}

ALL_DEFAULT_PROTECTED: set[str] = set().union(*PROTECTED_CATEGORIES.values())

KNOWN_GAMES: set[str] = {
    "robloxplayerbeta.exe",
    "valorant-win64-shipping.exe",
    "valorant.exe",
    "cs2.exe",
    "gta5.exe",
    "fivem.exe",
    "genshinimpact.exe",
    "starrail.exe",
    "javaw.exe",
    "minecraft.windows.exe",
    "mumuplayer.exe",
    "mumunxmain.exe",
    "mumunxdevice.exe",
    "mumuvmmheadless.exe",
    "hd-player.exe",
    "dnplayer.exe",
    "fortniteclient-win64-shipping.exe",
    "r5apex.exe",
    "dota2.exe",
    "league of legends.exe",
    "pubg.exe",
    "tslgame.exe",
}


def _open_proc(pid: int, rights: int) -> int:
    k32 = ctypes.windll.kernel32
    k32.OpenProcess.restype = ctypes.c_void_p
    handle = k32.OpenProcess(rights, False, int(pid))
    return int(handle or 0)


def _close_proc(handle: int) -> None:
    if handle:
        try:
            ctypes.windll.kernel32.CloseHandle(ctypes.c_void_p(handle))
        except Exception:
            pass


def _set_eco_qos(pid: int, enable_throttle: bool) -> bool:
    """Enable or disable Windows EcoQoS (ProcessPowerThrottling) on a process."""
    handle = _open_proc(pid, PROCESS_SET_INFORMATION)
    if not handle:
        return False
    try:
        state = _ProcessPowerThrottlingState(
            Version=PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask=PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask=PROCESS_POWER_THROTTLING_EXECUTION_SPEED if enable_throttle else 0,
        )
        k32 = ctypes.windll.kernel32
        k32.SetProcessInformation.argtypes = [
            ctypes.c_void_p,
            ctypes.c_int,
            ctypes.c_void_p,
            ctypes.c_ulong,
        ]
        k32.SetProcessInformation.restype = ctypes.c_int
        ok = k32.SetProcessInformation(
            ctypes.c_void_p(handle),
            PROCESS_INFORMATION_POWER_THROTTLING,
            ctypes.byref(state),
            ctypes.sizeof(state),
        )
        return bool(ok)
    except Exception:
        return False
    finally:
        _close_proc(handle)


def _set_io_priority(pid: int, io_prio: int) -> bool:
    """Set Windows Process I/O Priority via NtSetInformationProcess(ProcessIoPriority=33)."""
    handle = _open_proc(pid, PROCESS_SET_INFORMATION)
    if not handle:
        return False
    try:
        val = ctypes.c_ulong(int(io_prio))
        ntdll = ctypes.windll.ntdll
        ntdll.NtSetInformationProcess.argtypes = [
            ctypes.c_void_p,
            ctypes.c_int,
            ctypes.c_void_p,
            ctypes.c_ulong,
        ]
        ntdll.NtSetInformationProcess.restype = ctypes.c_long
        status = ntdll.NtSetInformationProcess(
            ctypes.c_void_p(handle),
            PROCESS_IO_PRIORITY,
            ctypes.byref(val),
            ctypes.sizeof(val),
        )
        return status == 0
    except Exception:
        return False
    finally:
        _close_proc(handle)


def _trim_proc_ram(pid: int) -> bool:
    handle = _open_proc(pid, PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION)
    if not handle:
        return False
    try:
        k32 = ctypes.windll.kernel32
        k32.SetProcessWorkingSetSize.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_size_t]
        k32.SetProcessWorkingSetSize.restype = ctypes.c_int
        return bool(k32.SetProcessWorkingSetSize(ctypes.c_void_p(handle), ctypes.c_size_t(-1), ctypes.c_size_t(-1)))
    except Exception:
        return False
    finally:
        _close_proc(handle)


def get_foreground_pid() -> int | None:
    """Return PID of the currently focused foreground Windows window."""
    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return None
        pid = ctypes.wintypes.DWORD(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        return int(pid.value) if pid.value > 0 else None
    except Exception:
        return None


@dataclass
class ManagedProcRecord:
    pid: int
    name: str
    orig_nice: int
    orig_affinity: list[int]
    state: str  # "boosted" | "throttled"
    last_seen_fg: float
    cores_assigned: int
    ram_mb: float = 0.0


class PriorityWatchdog:
    """Real-time background CPU/Core/IO/EcoQoS process governor."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.enabled: bool = False
        self.park_bg_cores: bool = True
        self.enable_eco_qos: bool = True
        self.trim_bg_ram: bool = True
        self.aggressive_low: bool = True  # True=IDLE_PRIORITY_CLASS, False=BELOW_NORMAL
        self.idle_delay_sec: float = 4.0
        self.custom_protected: set[str] = set()

        self._cpu_count: int = max(2, os.cpu_count() or 4)
        self._all_cores: list[int] = list(range(self._cpu_count))
        # Reserve the last 1-2 logical cores for throttled background apps so primary cores stay clean for games
        bg_core_count = 2 if self._cpu_count >= 8 else 1
        self._bg_cores: list[int] = self._all_cores[-bg_core_count:]

        self._managed: dict[int, ManagedProcRecord] = {}
        self._fg_pid: int | None = None
        self._fg_name: str = ""
        self._fg_is_game: bool = False
        self._total_boosts: int = 0
        self._total_throttles: int = 0
        self._my_pid: int = os.getpid()

    def is_protected(self, proc_name: str) -> bool:
        low = proc_name.strip().lower()
        return low in ALL_DEFAULT_PROTECTED or low in self.custom_protected

    def configure(self, opts: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            was_enabled = self.enabled
            if "enabled" in opts:
                self.enabled = bool(opts["enabled"])
            if "park_bg_cores" in opts:
                self.park_bg_cores = bool(opts["park_bg_cores"])
            if "enable_eco_qos" in opts:
                self.enable_eco_qos = bool(opts["enable_eco_qos"])
            if "trim_bg_ram" in opts:
                self.trim_bg_ram = bool(opts["trim_bg_ram"])
            if "aggressive_low" in opts:
                self.aggressive_low = bool(opts["aggressive_low"])
            if "custom_protected" in opts and isinstance(opts["custom_protected"], list):
                self.custom_protected = {str(x).strip().lower() for x in opts["custom_protected"] if str(x).strip()}

            disable_now = was_enabled and not self.enabled

        if disable_now:
            self.restore_all()
        return self.get_status()

    def add_protected(self, exe_name: str) -> dict[str, Any]:
        clean = exe_name.strip().lower()
        if clean and not clean.endswith(".exe"):
            clean += ".exe"
        with self._lock:
            if clean:
                self.custom_protected.add(clean)
        # Restore any currently managed instances of this exe immediately
        for pid, rec in list(self._managed.items()):
            if rec.name.lower() == clean:
                self._restore_pid(pid)
        return self.get_status()

    def remove_protected(self, exe_name: str) -> dict[str, Any]:
        clean = exe_name.strip().lower()
        with self._lock:
            self.custom_protected.discard(clean)
        return self.get_status()

    def _restore_pid(self, pid: int) -> None:
        with self._lock:
            rec = self._managed.pop(pid, None)
        if not rec:
            return
        try:
            proc = psutil.Process(pid)
            proc.nice(rec.orig_nice)
            if rec.orig_affinity:
                proc.cpu_affinity(rec.orig_affinity)
            _set_eco_qos(pid, False)
            _set_io_priority(pid, IO_PRIORITY_NORMAL)
        except Exception:
            pass

    def restore_all(self) -> int:
        pids = list(self._managed.keys())
        for pid in pids:
            self._restore_pid(pid)
        return len(pids)

    def tick(self, log_cb: Callable[[str], None] | None = None) -> None:
        """Execute one Priority Watchdog scan & adjustment cycle."""
        with self._lock:
            if not self.enabled:
                return
            park_cores = self.park_bg_cores
            use_eco = self.enable_eco_qos
            trim_ram = self.trim_bg_ram
            low_class = IDLE_PRIORITY_CLASS if self.aggressive_low else BELOW_NORMAL_PRIORITY_CLASS
            idle_delay = self.idle_delay_sec

        now = time.monotonic()
        fg_pid = get_foreground_pid()
        fg_name = ""
        if fg_pid:
            try:
                fg_name = psutil.Process(fg_pid).name()
            except Exception:
                fg_name = ""

        fg_name_low = fg_name.lower()
        with self._lock:
            self._fg_pid = fg_pid
            self._fg_name = fg_name
            self._fg_is_game = fg_name_low in KNOWN_GAMES

        # Prune exited processes
        for pid in list(self._managed.keys()):
            if not psutil.pid_exists(pid):
                with self._lock:
                    self._managed.pop(pid, None)

        # Inspect user processes with non-trivial memory (> 35 MB) or foreground process
        for proc in psutil.process_iter(["pid", "name", "memory_info"]):
            try:
                pid = int(proc.info["pid"])
                name = str(proc.info["name"] or "")
                if pid <= 4 or pid == self._my_pid or not name:
                    continue
                if self.is_protected(name):
                    continue

                mem = proc.info.get("memory_info")
                ram_mb = round((mem.rss / (1024 * 1024)), 1) if mem else 0.0
                name_low = name.lower()
                is_fg = (pid == fg_pid) or (bool(fg_name_low) and name_low == fg_name_low)

                if is_fg:
                    # Boost foreground app/game (and restore immediately if it was throttled!)
                    rec = self._managed.get(pid)
                    if rec is None:
                        orig_nice = proc.nice()
                        orig_aff = proc.cpu_affinity()
                        rec = ManagedProcRecord(
                            pid=pid,
                            name=name,
                            orig_nice=orig_nice,
                            orig_affinity=orig_aff,
                            state="boosted",
                            last_seen_fg=now,
                            cores_assigned=len(self._all_cores),
                            ram_mb=ram_mb,
                        )
                        proc.nice(HIGH_PRIORITY_CLASS)
                        proc.cpu_affinity(self._all_cores)
                        _set_eco_qos(pid, False)
                        _set_io_priority(pid, IO_PRIORITY_HIGH)
                        with self._lock:
                            self._managed[pid] = rec
                            self._total_boosts += 1
                        if log_cb:
                            log_cb(f"[Watchdog] BOOSTED {name} (PID {pid}) -> HIGH CPU · ALL {self._cpu_count} Cores · HIGH IO")
                    else:
                        rec.last_seen_fg = now
                        rec.ram_mb = ram_mb
                        if rec.state != "boosted":
                            proc.nice(HIGH_PRIORITY_CLASS)
                            proc.cpu_affinity(self._all_cores)
                            _set_eco_qos(pid, False)
                            _set_io_priority(pid, IO_PRIORITY_HIGH)
                            rec.state = "boosted"
                            rec.cores_assigned = len(self._all_cores)
                            with self._lock:
                                self._total_boosts += 1
                            if log_cb:
                                log_cb(f"[Watchdog] RESTORED & BOOSTED {name} (PID {pid}) -> Foreground Active")
                else:
                    # Skip tiny system helpers (< 45 MB) so we only govern real background apps
                    if ram_mb < 45.0 and pid not in self._managed:
                        continue
                    rec = self._managed.get(pid)
                    if rec is None:
                        orig_nice = proc.nice()
                        orig_aff = proc.cpu_affinity()
                        rec = ManagedProcRecord(
                            pid=pid,
                            name=name,
                            orig_nice=orig_nice,
                            orig_affinity=orig_aff,
                            state="boosted",
                            last_seen_fg=now - idle_delay,  # eligible to throttle
                            cores_assigned=len(orig_aff),
                            ram_mb=ram_mb,
                        )
                        with self._lock:
                            self._managed[pid] = rec

                    rec.ram_mb = ram_mb
                    if rec.state != "throttled" and (now - rec.last_seen_fg) >= idle_delay:
                        proc.nice(low_class)
                        if park_cores:
                            proc.cpu_affinity(self._bg_cores)
                            rec.cores_assigned = len(self._bg_cores)
                        if use_eco:
                            _set_eco_qos(pid, True)
                        _set_io_priority(pid, IO_PRIORITY_VERY_LOW)
                        if trim_ram:
                            _trim_proc_ram(pid)
                        rec.state = "throttled"
                        with self._lock:
                            self._total_throttles += 1
                        if log_cb:
                            log_cb(
                                f"[Watchdog] THROTTLED {name} (PID {pid}) -> LOW CPU · {rec.cores_assigned}/{self._cpu_count} Cores · EcoQoS"
                            )
            except (psutil.NoSuchProcess, psutil.AccessDenied, OSError):
                continue

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            managed_list = [
                {
                    "pid": r.pid,
                    "name": r.name,
                    "state": r.state,
                    "cores_assigned": r.cores_assigned,
                    "total_cores": self._cpu_count,
                    "ram_mb": r.ram_mb,
                }
                for r in sorted(
                    self._managed.values(),
                    key=lambda x: (0 if x.state == "boosted" else 1, -x.ram_mb),
                )[:30]
            ]
            throttled_count = sum(1 for r in self._managed.values() if r.state == "throttled")
            boosted_count = sum(1 for r in self._managed.values() if r.state == "boosted")
            return {
                "enabled": self.enabled,
                "park_bg_cores": self.park_bg_cores,
                "enable_eco_qos": self.enable_eco_qos,
                "trim_bg_ram": self.trim_bg_ram,
                "aggressive_low": self.aggressive_low,
                "cpu_count": self._cpu_count,
                "bg_cores_count": len(self._bg_cores),
                "foreground_pid": self._fg_pid,
                "foreground_name": self._fg_name,
                "foreground_is_game": self._fg_is_game,
                "boosted_count": boosted_count,
                "throttled_count": throttled_count,
                "total_boosts": self._total_boosts,
                "total_throttles": self._total_throttles,
                "managed_processes": managed_list,
                "protected_recording": sorted(PROTECTED_CATEGORIES["recording"]),
                "protected_chat": sorted(PROTECTED_CATEGORIES["chat"]),
                "protected_services_count": len(PROTECTED_CATEGORIES["system_services"]),
                "custom_protected": sorted(self.custom_protected),
            }
