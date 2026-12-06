import { useCallback, useEffect, useState } from "react";
import { BatteryCharging, HardDrive, RefreshCw, Thermometer } from "lucide-react";
import { rpcCall } from "../api/rpc";

interface SensorsData {
  battery: {
    has_battery: boolean;
    percent: number | null;
    plugged: boolean | null;
    design_mwh: number | null;
    full_charge_mwh: number | null;
    health_percent: number | null;
    cycle_count: number | null;
  };
  disks: {
    model: string;
    media_type: string;
    bus_type: string;
    size_gb: number;
    health_status: string;
    temperature_c: number | null;
    wear_percent: number | null;
    power_on_hours: number | null;
  }[];
  thermal: {
    cpu_temp_c: number | null;
    zones_c: number[];
  };
}

export function SensorsPage() {
  const [data, setData] = useState<SensorsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await rpcCall<SensorsData>("get_sensors");
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
        <div>
          <h1 className="text-[18px] font-semibold text-white">Hardware Sensors & Health</h1>
          <p className="text-[12px] text-zinc-400 mt-0.5">
            Live Battery Wear (mWh / cycles), NVMe/SSD SMART Telemetry, and ACPI Thermal Zones
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="h-8 px-3 rounded bg-[#111114] border border-white/[0.09] hover:border-white/25 text-[12px] font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Sensors
        </button>
      </div>

      {/* Battery Health */}
      <div className="rounded-lg bg-[#111114] border border-white/[0.07] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <BatteryCharging className="w-4 h-4 text-[#22C55E]" />
          <h2 className="text-[14px] font-semibold text-white">Laptop Battery Health</h2>
        </div>

        {data?.battery.has_battery ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3 rounded bg-white/[0.025] border border-white/[0.07]">
              <div className="text-[10px] uppercase text-zinc-500">Charge Level</div>
              <div className="mono-num text-[20px] font-semibold text-white mt-0.5">
                {data.battery.percent ?? "--"}%
              </div>
              <div className="text-[11px] text-zinc-400">
                {data.battery.plugged ? "AC Plugged In" : "On Battery"}
              </div>
            </div>
            <div className="p-3 rounded bg-white/[0.025] border border-white/[0.07]">
              <div className="text-[10px] uppercase text-zinc-500">Battery Health</div>
              <div className="mono-num text-[20px] font-semibold text-[#4ADE80] mt-0.5">
                {data.battery.health_percent !== null ? `${data.battery.health_percent}%` : "N/A"}
              </div>
              <div className="text-[11px] text-zinc-500">Full vs Design capacity</div>
            </div>
            <div className="p-3 rounded bg-white/[0.025] border border-white/[0.07]">
              <div className="text-[10px] uppercase text-zinc-500">Capacity (mWh)</div>
              <div className="mono-num text-[15px] font-semibold text-white mt-1">
                {data.battery.full_charge_mwh ?? "--"} / {data.battery.design_mwh ?? "--"}
              </div>
              <div className="text-[11px] text-zinc-500">Current Full / Design</div>
            </div>
            <div className="p-3 rounded bg-white/[0.025] border border-white/[0.07]">
              <div className="text-[10px] uppercase text-zinc-500">Cycle Count</div>
              <div className="mono-num text-[20px] font-semibold text-white mt-0.5">
                {data.battery.cycle_count !== null ? data.battery.cycle_count : "N/A"}
              </div>
              <div className="text-[11px] text-zinc-500">Charge cycles</div>
            </div>
          </div>
        ) : (
          <p className="text-[12px] text-zinc-500">No battery detected (Desktop or WMI unavailable).</p>
        )}
      </div>

      {/* Disk SMART / NVMe Health */}
      <div className="rounded-lg bg-[#111114] border border-white/[0.07] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-white" />
          <h2 className="text-[14px] font-semibold text-white">Storage & NVMe SMART Health</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data?.disks?.map((d, idx) => (
            <div key={idx} className="p-3.5 rounded bg-white/[0.025] border border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-white">{d.model}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#4ADE80]">
                  {d.health_status}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-zinc-500 block">Bus / Size</span>
                  <span className="mono-num text-zinc-200">
                    {d.bus_type} · {d.size_gb} GB
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block">Temp</span>
                  <span className="mono-num text-white">
                    {d.temperature_c !== null ? `${d.temperature_c} °C` : "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block">Wear / Hours</span>
                  <span className="mono-num text-zinc-200">
                    {d.wear_percent !== null ? `${d.wear_percent}%` : "--"} /{" "}
                    {d.power_on_hours !== null ? `${d.power_on_hours}h` : "--"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ACPI Thermal */}
      <div className="rounded-lg bg-[#111114] border border-white/[0.07] p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Thermometer className="w-4 h-4 text-[#F59E0B]" />
          <h2 className="text-[14px] font-semibold text-white">ACPI Thermal Zones</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {data?.thermal?.zones_c?.length ? (
            data.thermal.zones_c.map((z, i) => (
              <div
                key={i}
                className="px-3 py-1.5 rounded bg-white/[0.025] border border-white/[0.07] mono-num text-[12px] text-white"
              >
                Zone {i + 1}: <span className="text-[#F59E0B] font-semibold">{z} °C</span>
              </div>
            ))
          ) : (
            <span className="text-[12px] text-zinc-500">
              ACPI thermal sensors require Administrator elevation or vendor EC driver.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
