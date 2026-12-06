import { useState } from "react";
import {
  ArrowUpRight,
  Cpu,
  Flame,
  Gamepad2,
  MemoryStick,
  Play,
  RefreshCw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { rpcCall } from "../api/rpc";
import type {
  HealthScoreData,
  MemoryModeItem,
  PageId,
  PresetItem,
  SystemSnapshot,
  TelemetryTick,
} from "../types";

interface DashboardPageProps {
  snapshot: SystemSnapshot | null;
  tick: TelemetryTick | null;
  cpuHistory: number[];
  ramHistory: number[];
  health: HealthScoreData | null;
  presets: PresetItem[];
  memoryModes: MemoryModeItem[];
  activeMemoryMode: string;
  onSelectMemoryMode: (modeId: string) => void;
  dryRun: boolean;
  onRefreshHealth: () => void;
  onNavigate: (page: PageId) => void;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return <div className="h-6" />;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * 100;
      const y = 22 - (Math.min(100, Math.max(0, v)) / 100) * 20;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 100 24" className="w-full h-6 overflow-visible" preserveAspectRatio="none">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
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
  memoryModes,
  activeMemoryMode,
  onSelectMemoryMode,
  dryRun,
  onRefreshHealth,
  onNavigate,
  onNotify,
}: DashboardPageProps) {
  const [runningPreset, setRunningPreset] = useState<string | null>(null);
  const [cleaningRam, setCleaningRam] = useState(false);

  const brutalPreset = presets.find((p) => p.id === "advan_1701_brutal") || presets[0];

  const handleRunPreset = async (preset: PresetItem) => {
    setRunningPreset(preset.id);
    try {
      const res = await rpcCall<{
        succeeded: number;
        failed: number;
        ram_freed_mb?: number;
      }>("run_preset", {
        preset_id: preset.id,
        dry_run: dryRun,
      });
      const extra =
        res.ram_freed_mb && res.ram_freed_mb > 0 ? ` · +${res.ram_freed_mb.toFixed(0)} MB RAM freed` : "";
      onNotify(
        res.failed > 0 ? "warning" : "success",
        preset.name,
        `${res.succeeded} tweaks applied${res.failed ? `, ${res.failed} failed` : ""}${extra}${
          dryRun ? " (Dry-Run)" : ""
        }.`
      );
      onRefreshHealth();
    } catch (e) {
      onNotify("error", "Preset failed", String(e));
    } finally {
      setRunningPreset(null);
    }
  };

  const handleBrutalRamClean = async () => {
    setCleaningRam(true);
    try {
      const res = await rpcCall<{ summary: string }>("clean_ram_memreduct", { dry_run: dryRun });
      onNotify("success", "MemReduct 6-Stage Clean", res.summary);
    } catch (e) {
      onNotify("error", "RAM Clean failed", String(e));
    } finally {
      setCleaningRam(false);
    }
  };

  const gpuName = snapshot?.gpus?.[0]?.name || "AMD Radeon 660M";

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Editorial Hero Command Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-white/[0.08]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
            <span>{snapshot?.is_laptop ? "Mobile Workstation" : "Desktop System"}</span>
            <span>/</span>
            <span className="text-zinc-300">{snapshot?.os.name || "Windows 11"}</span>
            {snapshot?.os.display_version && <span>{snapshot.os.display_version}</span>}
          </div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-white leading-tight">
            {snapshot ? `${snapshot.manufacturer} ${snapshot.model}` : "Optimasi Windows"}
          </h1>
          <p className="text-[13px] text-zinc-400 truncate">
            {snapshot
              ? `${snapshot.cpu.name} (${snapshot.cpu.physical_cores}C/${snapshot.cpu.logical_cores}T) · ${gpuName} · ${snapshot.ram.total_gb.toFixed(1)} GB Usable RAM`
              : "Loading live hardware telemetry..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={handleBrutalRamClean}
            disabled={cleaningRam}
            className="h-9 px-3.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-[12px] font-medium text-zinc-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <MemoryStick className="w-3.5 h-3.5 text-emerald-400" />
            {cleaningRam ? "Purging..." : "MemReduct Clean"}
          </button>

          {brutalPreset && (
            <button
              onClick={() => handleRunPreset(brutalPreset)}
              disabled={runningPreset !== null}
              className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[12px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
              {runningPreset === brutalPreset.id
                ? "Applying Brutal Profile..."
                : "1-Click Brutal ADVAN 1701"}
            </button>
          )}
        </div>
      </section>

      {/* Unified Precision Telemetry Strip (Zero boxed-card clutter) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.07] rounded-xl bg-[#111114] border border-white/[0.07]">
        <div className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 uppercase tracking-wider">
            <span>Processor</span>
            <Cpu className="w-3.5 h-3.5 text-zinc-400" />
          </div>
          <div className="mono-num text-[26px] font-semibold tracking-tight text-white leading-none">
            {tick ? `${tick.cpu_percent.toFixed(1)}%` : "--"}
          </div>
          <Sparkline data={cpuHistory} color="#FAFAFA" />
        </div>

        <div className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 uppercase tracking-wider">
            <span>Memory</span>
            <span className="text-[10px] font-medium text-emerald-400 normal-case tracking-normal">
              {memoryModes.find((m) => m.id === activeMemoryMode)?.badge || "SAFE"}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="mono-num text-[26px] font-semibold tracking-tight text-white leading-none">
              {tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}
            </span>
            <span className="mono-num text-[11px] text-zinc-500">
              {tick ? `${tick.ram_available_gb.toFixed(1)} GB free` : ""}
            </span>
          </div>
          <Sparkline data={ramHistory} color="#10B981" />
        </div>

        <div className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 uppercase tracking-wider">
            <span>System Drive C:</span>
            <span className="mono-num text-zinc-400">
              {snapshot ? `${snapshot.disk_c.free_gb.toFixed(0)} GB free` : ""}
            </span>
          </div>
          <div className="mono-num text-[26px] font-semibold tracking-tight text-white leading-none">
            {tick ? `${tick.disk_percent.toFixed(0)}%` : "--"}
          </div>
          <div className="w-full h-1 rounded-full bg-white/[0.06] overflow-hidden mt-2">
            <div
              className="h-full bg-white transition-all duration-300"
              style={{ width: `${Math.min(100, tick?.disk_percent ?? 0)}%` }}
            />
          </div>
        </div>

        <div className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 uppercase tracking-wider">
            <span>Kernel Timer</span>
            <span
              className={`text-[10px] font-medium normal-case ${
                tick?.timer_active ? "text-emerald-400" : "text-zinc-500"
              }`}
            >
              {tick?.timer_active ? "0.50ms Lock" : "Default"}
            </span>
          </div>
          <div className="mono-num text-[26px] font-semibold tracking-tight text-white leading-none">
            {tick ? `${tick.timer_current_ms.toFixed(2)}ms` : "--"}
          </div>
          <div className="mono-num text-[11px] text-zinc-500 flex items-center justify-between">
            <span>↓ {tick ? `${tick.net_rx_kbps.toFixed(0)} KB/s` : "--"}</span>
            <span>↑ {tick ? `${tick.net_tx_kbps.toFixed(0)} KB/s` : "--"}</span>
          </div>
        </div>
      </section>

      {/* Quick Memory Mode Switcher Strip */}
      {memoryModes.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
                Active Memory Mode
              </span>
              <span className="text-[11px] text-zinc-500">· GitHub ISLC &amp; MemReduct Engine</span>
            </div>
            <button
              onClick={() => onNavigate("ram")}
              className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              Open RAM Optimizer
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {memoryModes.map((m) => {
              const isActive = activeMemoryMode === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => onSelectMemoryMode(m.id)}
                  className={`text-left p-3 rounded-lg border cursor-pointer ${
                    isActive
                      ? "bg-white text-[#09090B] border-white"
                      : "bg-[#111114] border-white/[0.07] hover:border-white/20 text-zinc-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold truncate">{m.name}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                        isActive
                          ? "bg-[#09090B] text-white"
                          : m.badge === "BRUTAL"
                          ? "bg-rose-500/15 text-rose-400"
                          : "bg-white/[0.06] text-zinc-400"
                      }`}
                    >
                      {m.badge}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] mt-1 line-clamp-1 ${
                      isActive ? "text-zinc-700" : "text-zinc-500"
                    }`}
                  >
                    {m.source}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Presets List + Health Score Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* One-Click Presets (Clean Hairline Rows) */}
        <div className="lg:col-span-8 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
              One-Click Presets
            </span>
            <button
              onClick={() => onNavigate("games")}
              className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Gamepad2 className="w-3 h-3" />
              Roblox &amp; 660M Game Profiles
            </button>
          </div>

          <div className="rounded-xl bg-[#111114] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
            {presets.map((preset) => {
              const isBrutal = preset.id === "advan_1701_brutal";
              const isDevice = preset.id === "advan_roblox_gaming";
              const isBusy = runningPreset === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-colors hover:bg-white/[0.025] ${
                    isBrutal ? "bg-rose-500/[0.035]" : ""
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-white">{preset.name}</span>
                      {preset.badge && (
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                            isBrutal
                              ? "bg-rose-500/20 text-rose-300"
                              : isDevice
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-white/[0.06] text-zinc-400"
                          }`}
                        >
                          {preset.badge}
                        </span>
                      )}
                      <span className="mono-num text-[10px] text-zinc-500">
                        {preset.tweak_ids.length} tweaks
                      </span>
                    </div>
                    <p className="text-[12px] text-zinc-400 leading-relaxed">
                      {preset.description || preset.subtitle}
                    </p>
                  </div>

                  <button
                    onClick={() => handleRunPreset(preset)}
                    disabled={runningPreset !== null}
                    className={`h-8 px-3.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 ${
                      isBrutal
                        ? "bg-white hover:bg-zinc-200 text-[#09090B]"
                        : "bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white"
                    }`}
                  >
                    {isBrutal ? (
                      <Zap className="w-3 h-3 fill-current" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                    {isBusy ? "Running..." : "Apply"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Health Audit Column */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
              System Audit
            </span>
            <button
              onClick={onRefreshHealth}
              className="text-zinc-500 hover:text-white cursor-pointer"
              title="Re-scan system health"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded-xl bg-[#111114] border border-white/[0.07] p-4 space-y-4">
            <div className="flex items-end justify-between pb-3 border-b border-white/[0.06]">
              <div>
                <div className="text-[11px] text-zinc-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Optimization Score
                </div>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="mono-num text-[38px] font-semibold tracking-tight text-white leading-none">
                    {health ? health.score : "--"}
                  </span>
                  <span className="text-[12px] text-zinc-500">/ 100</span>
                </div>
              </div>
              {health && (
                <span className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 text-[12px] font-semibold">
                  Grade {health.grade}
                </span>
              )}
            </div>

            <div className="space-y-1.5 max-h-[310px] overflow-y-auto pr-1">
              {health?.checks.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between text-[11px] py-1.5 border-b border-white/[0.04] last:border-0"
                >
                  <span className={c.passed ? "text-zinc-300" : "text-zinc-500"}>{c.label}</span>
                  <span
                    className={`mono-num font-medium ${
                      c.passed ? "text-emerald-400" : "text-amber-400"
                    }`}
                  >
                    {c.passed ? "OK" : "OFF"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
