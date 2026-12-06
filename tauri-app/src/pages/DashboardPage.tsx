import { useState } from "react";
import {
  Activity,
  Cpu,
  Gamepad2,
  HardDrive,
  Laptop,
  MemoryStick,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { HealthScoreData, PageId, PresetItem, SystemSnapshot, TelemetryTick } from "../types";

interface DashboardPageProps {
  snapshot: SystemSnapshot | null;
  tick: TelemetryTick | null;
  cpuHistory: number[];
  ramHistory: number[];
  health: HealthScoreData | null;
  presets: PresetItem[];
  dryRun: boolean;
  onRefreshHealth: () => void;
  onNavigate: (page: PageId) => void;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null;
  const max = 100;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * 100;
      const y = 28 - (Math.min(max, Math.max(0, v)) / max) * 26;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" className="w-full h-7 overflow-visible" preserveAspectRatio="none">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={pts}
      />
    </svg>
  );
}

export function DashboardPage({
  snapshot,
  tick,
  cpuHistory,
  ramHistory,
  health,
  presets,
  dryRun,
  onRefreshHealth,
  onNavigate,
  onNotify,
}: DashboardPageProps) {
  const [runningPreset, setRunningPreset] = useState<string | null>(null);
  const [cleaningRam, setCleaningRam] = useState(false);

  const handleRunPreset = async (preset: PresetItem) => {
    setRunningPreset(preset.id);
    try {
      const res = await rpcCall<{ succeeded: number; failed: number; roblox_note?: string }>("run_preset", {
        preset_id: preset.id,
        dry_run: dryRun,
      });
      onNotify(
        res.failed > 0 ? "warning" : "success",
        `Preset Applied: ${preset.name}`,
        `${res.succeeded} tweaks succeeded${res.failed ? `, ${res.failed} failed` : ""}${dryRun ? " (Dry-Run)" : ""}.`
      );
      onRefreshHealth();
    } catch (e) {
      onNotify("error", "Preset failed", String(e));
    } finally {
      setRunningPreset(null);
    }
  };

  const handleQuickRamClean = async () => {
    setCleaningRam(true);
    try {
      const res = await rpcCall<{ freed_mb: number; summary: string }>("clean_ram_deep", {
        dry_run: dryRun,
      });
      onNotify("success", "RAM Deep Clean Complete", res.summary);
    } catch (e) {
      onNotify("error", "RAM Clean failed", String(e));
    } finally {
      setCleaningRam(false);
    }
  };

  const gpuName = snapshot?.gpus?.[0]?.name || "Integrated GPU";

  return (
    <div className="space-y-5">
      {/* Device Hardware Header Strip */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#0F1115] border border-[#262C38] flex items-center justify-center shrink-0">
            <Laptop className="w-5 h-5 text-[#38BDF8]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[16px] font-semibold text-[#F8FAFC] truncate">
                {snapshot ? `${snapshot.manufacturer} ${snapshot.model}` : "Detecting Hardware..."}
              </h1>
              {snapshot?.is_laptop && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-[#38BDF8]">
                  LAPTOP
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#94A3B8] truncate mt-0.5">
              {snapshot
                ? `${snapshot.cpu.name} (${snapshot.cpu.physical_cores}C/${snapshot.cpu.logical_cores}T) · ${gpuName} · ${snapshot.os.name} ${snapshot.os.display_version}`
                : "Loading system telemetry..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleQuickRamClean}
            disabled={cleaningRam}
            className="h-8 px-3 rounded bg-[#1B202A] border border-[#2A3140] hover:border-[#22C55E]/50 text-[12px] font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MemoryStick className="w-3.5 h-3.5 text-[#22C55E]" />
            {cleaningRam ? "Cleaning RAM..." : "Quick Clean RAM"}
          </button>
          <button
            onClick={() => onNavigate("games")}
            className="h-8 px-3 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            Roblox & Game Boost
          </button>
        </div>
      </div>

      {/* Live Telemetry Metric Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
            <span className="uppercase tracking-wider font-medium">CPU Load</span>
            <Cpu className="w-3.5 h-3.5 text-[#38BDF8]" />
          </div>
          <div className="mono-num text-[24px] font-semibold text-[#F8FAFC] my-1">
            {tick ? `${tick.cpu_percent.toFixed(1)}%` : "--"}
          </div>
          <Sparkline data={cpuHistory} color="#38BDF8" />
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
            <span className="uppercase tracking-wider font-medium">Memory (RAM)</span>
            <MemoryStick className="w-3.5 h-3.5 text-[#22C55E]" />
          </div>
          <div className="flex items-baseline gap-2 my-1">
            <span className="mono-num text-[24px] font-semibold text-[#F8FAFC]">
              {tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}
            </span>
            <span className="mono-num text-[11px] text-[#64748B]">
              {tick ? `${tick.ram_used_gb.toFixed(1)} / ${tick.ram_total_gb.toFixed(1)} GB` : ""}
            </span>
          </div>
          <Sparkline data={ramHistory} color="#22C55E" />
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
            <span className="uppercase tracking-wider font-medium">System Disk C:</span>
            <HardDrive className="w-3.5 h-3.5 text-[#94A3B8]" />
          </div>
          <div className="flex items-baseline gap-2 my-1">
            <span className="mono-num text-[24px] font-semibold text-[#F8FAFC]">
              {tick ? `${tick.disk_percent.toFixed(0)}%` : "--"}
            </span>
            <span className="mono-num text-[11px] text-[#64748B]">
              {snapshot ? `${snapshot.disk_c.free_gb.toFixed(0)} GB free` : ""}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#0F1115] overflow-hidden mt-2">
            <div
              className="h-full bg-[#38BDF8] transition-all duration-300"
              style={{ width: `${Math.min(100, tick?.disk_percent ?? 0)}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
            <span className="uppercase tracking-wider font-medium">Timer & Network</span>
            <Activity className="w-3.5 h-3.5 text-[#F59E0B]" />
          </div>
          <div className="mono-num text-[20px] font-semibold text-[#F8FAFC] my-1">
            {tick ? `${tick.timer_current_ms.toFixed(2)} ms` : "--"}
          </div>
          <div className="mono-num text-[11px] text-[#94A3B8] flex items-center justify-between">
            <span>RX {tick ? `${tick.net_rx_kbps.toFixed(0)} KB/s` : "--"}</span>
            <span>TX {tick ? `${tick.net_tx_kbps.toFixed(0)} KB/s` : "--"}</span>
          </div>
        </div>
      </div>

      {/* Health Score & Recommended Presets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Health Score Card */}
        <div className="lg:col-span-4 rounded-lg bg-[#14171D] border border-[#1E222B] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
                <span className="text-[13px] font-semibold text-[#F8FAFC]">Optimization Score</span>
              </div>
              <button
                onClick={onRefreshHealth}
                className="text-[#64748B] hover:text-[#E2E8F0] cursor-pointer"
                title="Re-evaluate score"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-baseline gap-3 mt-4">
              <span className="mono-num text-[42px] font-bold leading-none text-[#F8FAFC]">
                {health ? health.score : "--"}
              </span>
              <span className="text-[13px] text-[#64748B]">/ 100</span>
              {health && (
                <span className="ml-auto px-2 py-0.5 rounded bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#4ADE80] text-[12px] font-semibold">
                  Grade {health.grade}
                </span>
              )}
            </div>

            <div className="mt-4 space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {health?.checks.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between text-[11px] py-1 border-b border-[#1A1E26] last:border-0"
                >
                  <span className={c.passed ? "text-[#CBD5E1]" : "text-[#64748B]"}>{c.label}</span>
                  <span
                    className={`mono-num font-medium ${c.passed ? "text-[#4ADE80]" : "text-[#F59E0B]"}`}
                  >
                    {c.passed ? "OK" : "PENDING"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* One-Click Presets */}
        <div className="lg:col-span-8 rounded-lg bg-[#14171D] border border-[#1E222B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#38BDF8]" />
              <span className="text-[13px] font-semibold text-[#F8FAFC]">One-Click Optimization Presets</span>
            </div>
            <span className="text-[11px] text-[#64748B]">Auto-creates undo session before applying</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {presets.map((preset) => {
              const isFeatured = preset.id === "advan_roblox_gaming";
              const isBusy = runningPreset === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`p-3 rounded-lg border flex flex-col justify-between gap-2.5 ${
                    isFeatured
                      ? "bg-[#151D27] border-[#38BDF8]/45 md:col-span-2"
                      : "bg-[#0F1115] border-[#232834]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                        {isFeatured && <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />}
                        {preset.name}
                      </span>
                      <span className="mono-num text-[10px] text-[#64748B] shrink-0">
                        {preset.tweak_ids.length} tweaks
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A3B8] mt-1 leading-relaxed">{preset.subtitle}</p>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-[#64748B]">
                      {preset.recommended_for || "Windows 10/11"}
                    </span>
                    <button
                      onClick={() => handleRunPreset(preset)}
                      disabled={runningPreset !== null}
                      className={`h-7 px-3 rounded text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        isFeatured
                          ? "bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018]"
                          : "bg-[#1B202A] hover:bg-[#252C3A] text-[#F1F5F9] border border-[#2E3647]"
                      }`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      {isBusy ? "Applying..." : "Apply Preset"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
