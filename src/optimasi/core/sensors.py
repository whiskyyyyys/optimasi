"""Hardware Sensors: Battery Health (mWh/Wear/Cycles), Disk SMART/NVMe Health & ACPI Thermal."""

from __future__ import annotations

import json
import subprocess
from typing import Any

import psutil

_CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)


def _run_ps_json(script: str, timeout: int = 12) -> Any:
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
            capture_output=True,
            text=True,
            timeout=timeout,
            creationflags=_CREATE_NO_WINDOW,
        )
        out = (res.stdout or "").strip()
        if not out:
            return None
        return json.loads(out)
    except Exception:
        return None


def get_battery_health() -> dict[str, Any]:
    """Query laptop battery charge, design vs full-charge capacity (mWh), health %, and cycles."""
    bat = None
    try:
        bat = psutil.sensors_battery()
    except Exception:
        pass

    result: dict[str, Any] = {
        "has_battery": bat is not None,
        "percent": int(round(bat.percent)) if bat else None,
        "plugged": bool(bat.power_plugged) if bat else True,
        "design_mwh": None,
        "full_charge_mwh": None,
        "health_percent": None,
        "cycle_count": None,
    }
    if not bat:
        return result

    ps = (
        "$d = Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData -ErrorAction SilentlyContinue | Select-Object -First 1; "
        "$f = Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity -ErrorAction SilentlyContinue | Select-Object -First 1; "
        "$c = Get-CimInstance -Namespace root/wmi -ClassName BatteryCycleCount -ErrorAction SilentlyContinue | Select-Object -First 1; "
        "@{ design = if($d){$d.DesignedCapacity}else{$null}; full = if($f){$f.FullChargedCapacity}else{$null}; cycles = if($c){$c.CycleCount}else{$null} } | ConvertTo-Json -Compress"
    )
    data = _run_ps_json(ps, timeout=8)
    if isinstance(data, dict):
        design = data.get("design")
        full = data.get("full")
        cycles = data.get("cycles")
        if design and full and design > 0:
            result["design_mwh"] = int(design)
            result["full_charge_mwh"] = int(full)
            result["health_percent"] = round(min(100.0, (float(full) / float(design)) * 100.0), 1)
        if cycles is not None:
            result["cycle_count"] = int(cycles)
    return result


def get_disk_health() -> list[dict[str, Any]]:
    """Query physical disks (NVMe/SSD/HDD) health status, temperature, wear %, and power-on hours."""
    ps = (
        "$disks = @(Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { "
        "  $rel = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue; "
        "  [PSCustomObject]@{ "
        "    model = $_.FriendlyName; "
        "    media_type = [string]$_.MediaType; "
        "    bus_type = [string]$_.BusType; "
        "    size_gb = [math]::Round($_.Size / 1GB, 1); "
        "    health_status = [string]$_.HealthStatus; "
        "    temperature_c = if($rel -and $rel.Temperature -gt 0){[int]$rel.Temperature}else{$null}; "
        "    wear_percent = if($rel -and $rel.Wear -ne $null){[int]$rel.Wear}else{$null}; "
        "    power_on_hours = if($rel -and $rel.PowerOnHours -ne $null){[int]$rel.PowerOnHours}else{$null}; "
        "    read_errors = if($rel -and $rel.ReadErrorsTotal -ne $null){[int]$rel.ReadErrorsTotal}else{0} "
        "  } "
        "}); "
        "$disks | ConvertTo-Json -Compress"
    )
    raw = _run_ps_json(ps, timeout=12)
    if raw is None:
        return []
    if isinstance(raw, dict):
        return [raw]
    return [d for d in raw if isinstance(d, dict)]


def get_thermal_info() -> dict[str, Any]:
    """Read ACPI thermal zones if exposed by system BIOS/ACPI."""
    ps = (
        "$zones = @(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | ForEach-Object { "
        "  [math]::Round(($_.CurrentTemperature / 10.0) - 273.15, 1) "
        "}); "
        "@{ temps_c = $zones } | ConvertTo-Json -Compress"
    )
    data = _run_ps_json(ps, timeout=6)
    temps = []
    if isinstance(data, dict) and isinstance(data.get("temps_c"), list):
        temps = [t for t in data["temps_c"] if isinstance(t, (int, float)) and 10 < t < 115]
    elif isinstance(data, dict) and isinstance(data.get("temps_c"), (int, float)):
        t = data["temps_c"]
        if 10 < t < 115:
            temps = [t]
    return {
        "cpu_temp_c": max(temps) if temps else None,
        "zones_c": temps,
    }


def get_all_sensors() -> dict[str, Any]:
    return {
        "battery": get_battery_health(),
        "disks": get_disk_health(),
        "thermal": get_thermal_info(),
    }
