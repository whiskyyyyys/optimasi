import { useCallback, useEffect, useState } from "react";
import { Flame, Layers, MemoryStick, RefreshCw, Scissors, Trash2, XCircle } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { MemoryModeItem, MemoryModeState } from "../types";

interface RamDetails {
  total_gb: number;
  used_gb: number;
  available_gb: number;
  percent: number;
  standby_gb?: number;
  cached_gb?: number;
  commit_used_gb?: number;
  commit_total_gb?: number;
}

interface TopProc {
  pid: number;
  name: string;
  ram_mb: number;
  cpu_percent: number;
}

interface RamPageProps {
  memoryModes: MemoryModeItem[];
  activeMemoryMode: string;
  onSelectMemoryMode: (modeId: string) => void;
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

export function RamPage({
  memoryModes,
  activeMemoryMode,
  onSelectMemoryMode,
  dryRun,
  onNotify,
}: RamPageProps) {
  const [ram, setRam] = useState<RamDetails | null>(null);
  const [procs, setProcs] = useState<TopProc[]>([]);
  const [modeState, setModeState] = useState<MemoryModeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [m, p, ms] = await Promise.all([
        rpcCall<RamDetails>("get_ram_details"),
        rpcCall<TopProc[]>("get_top_processes", { limit: 25 }),
        rpcCall<MemoryModeState>("get_memory_mode"),
      ]);
      setRam(m);
      setProcs(p);
      setModeState(ms);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  const handleMemReduct = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ summary: string }>("clean_ram_memreduct", { dry_run: dryRun });
      setLastResult(res.summary);
      onNotify("success", "MemReduct 6-Stage Clean", res.summary);
      await refresh();
    } catch (e) {
      onNotify("error", "MemReduct Clean Failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleDeepClean = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ summary: string }>("clean_ram_deep", {
        purge_standby: true,
        trim_working_sets: true,
        flush_file_cache: true,
        dry_run: dryRun,
      });
      setLastResult(res.summary);
      onNotify("success", "Deep RAM Clean Complete", res.summary);
      await refresh();
    } catch (e) {
      onNotify("error", "RAM Clean Failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeStandby = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("purge_standby", {
        low_priority_only: false,
        dry_run: dryRun,
      });
      setLastResult(res.message);
      onNotify(res.ok ? "success" : "warning", "Standby List Purge", res.message);
      await refresh();
    } catch (e) {
      onNotify("error", "Standby Purge Failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleTrimProc = async (pid: number, name: string) => {
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("trim_process", {
        pid,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", `Trim ${name}`, res.message);
      await refresh();
    } catch (e) {
      onNotify("error", "Trim failed", String(e));
    }
  };

  const handleKillProc = async (pid: number, name: string) => {
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("kill_process", {
        pid,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", `Terminate ${name}`, res.message);
      await refresh();
    } catch (e) {
      onNotify("error", "Kill failed", String(e));
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-white">
            RAM Optimizer &amp; Memory Modes
          </h1>
          <p className="text-[12px] text-zinc-400 mt-0.5">
            GitHub-inspired ISLC Auto-Purge &amp; MemReduct 6-stage kernel memory engine
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handlePurgeStandby}
            disabled={busy}
            className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[12px] font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-zinc-400" />
            Purge Standby
          </button>
          <button
            onClick={handleDeepClean}
            disabled={busy}
            className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-emerald-400" />
            Deep Clean
          </button>
          <button
            onClick={handleMemReduct}
            disabled={busy}
            className="h-8 px-3.5 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
            {busy ? "Purging..." : "MemReduct Brutal"}
          </button>
        </div>
      </div>

      {lastResult && (
        <div className="px-3.5 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[12px] text-emerald-300">
          {lastResult}
        </div>
      )}

      {/* Unified RAM Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.07] rounded-xl bg-[#111114] border border-white/[0.07]">
        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">In Use</div>
          <div className="mono-num text-[24px] font-semibold text-white mt-1">
            {ram ? `${ram.used_gb.toFixed(2)} GB` : "--"}
          </div>
          <div className="mono-num text-[11px] text-zinc-500 mt-0.5">
            {ram ? `${ram.percent.toFixed(1)}% of ${ram.total_gb.toFixed(2)} GB` : ""}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Available Free</div>
          <div className="mono-num text-[24px] font-semibold text-emerald-400 mt-1">
            {ram ? `${ram.available_gb.toFixed(2)} GB` : "--"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Ready for games &amp; apps</div>
        </div>

        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Standby Cache</div>
          <div className="mono-num text-[24px] font-semibold text-white mt-1">
            {ram && ram.standby_gb !== undefined ? `${ram.standby_gb.toFixed(2)} GB` : "--"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Reclaimable cache</div>
        </div>

        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Auto-Clean Stats</div>
          <div className="mono-num text-[24px] font-semibold text-white mt-1">
            {modeState ? `+${modeState.total_freed_mb.toFixed(0)} MB` : "0 MB"}
          </div>
          <div className="mono-num text-[11px] text-zinc-500 mt-0.5">
            {modeState ? `${modeState.auto_clean_count} auto cycles` : "Daemon idle"}
          </div>
        </div>
      </div>

      {/* 4 Selectable GitHub Memory Modes */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            Memory Management Modes
          </span>
          <span className="text-[11px] text-zinc-500">
            Persisted automatically · runs silently in background daemon
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {memoryModes.map((m) => {
            const active = activeMemoryMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onSelectMemoryMode(m.id)}
                className={`text-left p-4 rounded-xl border cursor-pointer flex flex-col justify-between gap-2 ${
                  active
                    ? "bg-white text-[#09090B] border-white"
                    : "bg-[#111114] border-white/[0.07] hover:border-white/20 text-zinc-100"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold">{m.name}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                        active
                          ? "bg-[#09090B] text-white"
                          : m.badge === "BRUTAL"
                          ? "bg-rose-500/15 text-rose-400"
                          : "bg-white/[0.06] text-zinc-400"
                      }`}
                    >
                      {m.badge}
                    </span>
                  </div>
                  <span className={`text-[10px] mono-num ${active ? "text-zinc-600" : "text-zinc-500"}`}>
                    {m.source}
                  </span>
                </div>
                <p className={`text-[12px] leading-relaxed ${active ? "text-zinc-700" : "text-zinc-400"}`}>
                  {m.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Processes Table */}
      <div className="rounded-xl bg-[#111114] border border-white/[0.07] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MemoryStick className="w-4 h-4 text-zinc-400" />
            <span className="text-[13px] font-semibold text-white">Top Memory Consumers</span>
          </div>
          <button
            onClick={refresh}
            className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0D0D10] sticky top-0 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-2.5 px-4">Process</th>
                <th className="py-2.5 px-3">PID</th>
                <th className="py-2.5 px-3 text-right">RAM</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[12px]">
              {procs.map((p) => (
                <tr key={p.pid} className="hover:bg-white/[0.025]">
                  <td className="py-2 px-4 font-medium text-zinc-200">{p.name}</td>
                  <td className="py-2 px-3 mono-num text-zinc-500">{p.pid}</td>
                  <td className="py-2 px-3 mono-num text-right text-white font-medium">
                    {p.ram_mb.toFixed(1)} MB
                  </td>
                  <td className="py-2 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => handleTrimProc(p.pid, p.name)}
                        className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Scissors className="w-3 h-3 text-emerald-400" />
                        Trim
                      </button>
                      <button
                        onClick={() => handleKillProc(p.pid, p.name)}
                        className="px-2 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-[11px] text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        Kill
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
