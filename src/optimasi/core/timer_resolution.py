"""Windows Kernel Timer Resolution Controller (inspired by ISLC / SetTimerResolution)."""

from __future__ import annotations

import ctypes
from typing import Any

_HIGH_RES_ACTIVE = False
_TARGET_100NS = 5000  # 0.5 ms in 100-nanosecond units


def get_timer_resolution() -> dict[str, Any]:
    """Query Windows min, max, and current timer resolution via NtQueryTimerResolution."""
    min_res = ctypes.c_ulong(0)
    max_res = ctypes.c_ulong(0)
    cur_res = ctypes.c_ulong(0)
    try:
        ntstatus = ctypes.windll.ntdll.NtQueryTimerResolution(
            ctypes.byref(min_res),
            ctypes.byref(max_res),
            ctypes.byref(cur_res),
        )
        if ntstatus == 0:
            # Windows returns values in 100-ns units; min_res is coarsest (e.g. 156250 = 15.625ms), max_res is finest (e.g. 5000 = 0.5ms)
            return {
                "coarsest_ms": round(min_res.value / 10000.0, 3),
                "finest_ms": round(max_res.value / 10000.0, 3),
                "current_ms": round(cur_res.value / 10000.0, 3),
                "high_res_active": _HIGH_RES_ACTIVE,
                "supported": True,
            }
    except Exception:
        pass
    return {
        "coarsest_ms": 15.625,
        "finest_ms": 0.5,
        "current_ms": 15.625,
        "high_res_active": False,
        "supported": False,
    }


def set_high_resolution_timer(
    enable: bool,
    target_ms: float = 0.5,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Enable or release high-resolution Windows timer (e.g. 0.5ms) via NtSetTimerResolution."""
    global _HIGH_RES_ACTIVE, _TARGET_100NS

    desired_100ns = max(5000, int(round(target_ms * 10000)))
    if dry_run:
        info = get_timer_resolution()
        info["message"] = f"[DRY-RUN] Would {'enable' if enable else 'release'} {target_ms:.2f} ms timer resolution."
        return info

    actual = ctypes.c_ulong(0)
    try:
        ntstatus = ctypes.windll.ntdll.NtSetTimerResolution(
            ctypes.c_ulong(desired_100ns),
            ctypes.c_bool(enable),
            ctypes.byref(actual),
        )
        if ntstatus == 0:
            _HIGH_RES_ACTIVE = bool(enable)
            _TARGET_100NS = desired_100ns
            info = get_timer_resolution()
            info["message"] = (
                f"Low-Latency Timer aktif: {actual.value / 10000.0:.3f} ms"
                if enable
                else f"Timer Resolution dikembalikan ke default ({actual.value / 10000.0:.3f} ms)"
            )
            return info
        info = get_timer_resolution()
        info["message"] = f"NtSetTimerResolution returned 0x{ntstatus & 0xFFFFFFFF:08X}"
        return info
    except Exception as exc:
        info = get_timer_resolution()
        info["message"] = f"Timer resolution error: {exc}"
        return info
