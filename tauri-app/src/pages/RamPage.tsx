import { useCallback, useEffect, useState } from "react";
import { Layers, MemoryStick, RefreshCw, Scissors, Trash2, XCircle } from "lucide-react";
import { rpcCall } from "../api/rpc";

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
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

export function RamPage({ dryRun, onNotify }: RamPageProps) {
  const [ram, setRam] = useState<RamDetails | null>(null);
  const [procs, setProcs] = useState<TopProc[]>([]);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [m, p] = await Promise.all([
        rpcCall<RamDetails>("get_ram_details"),
        rpcCall<TopProc[]>("get_top_processes", { limit: 25 }),
      ]);
      setRam(m);
      setProcs(p);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  const handleDeepClean = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ summary: string; freed_mb: number }>("clean_ram_deep", {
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E222B]">
        <div>
          <h1 className="text-[18px] font-semibold text-[#F8FAFC]">RAM Optimizer</h1>
          <p className="text-[12px] text-[#94A3B8] mt-0.5">
            ISLC-style Standby List purge, working-set trimmer & system file cache flush
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handlePurgeStandby}
            disabled={busy}
            className="h-8 px-3 rounded bg-[#14171D] border border-[#262C38] hover:border-[#38BDF8]/50 text-[12px] font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
            Purge Standby List
          </button>
          <button
            onClick={handleDeepClean}
            disabled={busy}
            className="h-8 px-3.5 rounded bg-[#22C55E] hover:bg-[#16A34A] text-[#05180B] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {busy ? "Cleaning..." : "Deep Clean RAM"}
          </button>
        </div>
      </div>

      {lastResult && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-[12px] text-[#86EFAC]">
          {lastResult}
        </div>
      )}

      {/* RAM Breakdown Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">In Use</div>
          <div className="mono-num text-[22px] font-semibold text-[#F8FAFC] mt-1">
            {ram ? `${ram.used_gb.toFixed(2)} GB` : "--"}
          </div>
          <div className="mono-num text-[11px] text-[#94A3B8] mt-0.5">
            {ram ? `${ram.percent.toFixed(1)}% of ${ram.total_gb.toFixed(2)} GB` : ""}
          </div>
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">Available Free</div>
          <div className="mono-num text-[22px] font-semibold text-[#4ADE80] mt-1">
            {ram ? `${ram.available_gb.toFixed(2)} GB` : "--"}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Ready for games & apps</div>
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">Standby / Cached</div>
          <div className="mono-num text-[22px] font-semibold text-[#38BDF8] mt-1">
            {ram && ram.standby_gb !== undefined ? `${ram.standby_gb.toFixed(2)} GB` : "--"}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Reclaimable cache</div>
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-[#64748B]">Committed Memory</div>
          <div className="mono-num text-[22px] font-semibold text-[#F8FAFC] mt-1">
            {ram && ram.commit_used_gb !== undefined ? `${ram.commit_used_gb.toFixed(1)} GB` : "--"}
          </div>
          <div className="mono-num text-[11px] text-[#64748B] mt-0.5">
            {ram && ram.commit_total_gb ? `Limit ${ram.commit_total_gb.toFixed(1)} GB` : "Virtual commit"}
          </div>
        </div>
      </div>

      {/* Top Processes Table */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1E222B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MemoryStick className="w-4 h-4 text-[#38BDF8]" />
            <span className="text-[13px] font-semibold text-[#F8FAFC]">Top Memory Consumers</span>
          </div>
          <button
            onClick={refresh}
            className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0F1115] sticky top-0 text-[10px] uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="py-2 px-4">Process</th>
                <th className="py-2 px-3">PID</th>
                <th className="py-2 px-3 text-right">RAM</th>
                <th className="py-2 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1E26] text-[12px]">
              {procs.map((p) => (
                <tr key={p.pid} className="hover:bg-[#191D26]">
                  <td className="py-2 px-4 font-medium text-[#E2E8F0]">{p.name}</td>
                  <td className="py-2 px-3 mono-num text-[#64748B]">{p.pid}</td>
                  <td className="py-2 px-3 mono-num text-right text-[#38BDF8] font-medium">
                    {p.ram_mb.toFixed(1)} MB
                  </td>
                  <td className="py-2 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => handleTrimProc(p.pid, p.name)}
                        className="px-2 py-0.5 rounded bg-[#1B202A] hover:bg-[#252C3A] border border-[#2B3345] text-[11px] text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Scissors className="w-3 h-3 text-[#38BDF8]" />
                        Trim
                      </button>
                      <button
                        onClick={() => handleKillProc(p.pid, p.name)}
                        className="px-2 py-0.5 rounded bg-[#EF4444]/10 hover:bg-[#EF4444]/20 border border-[#EF4444]/30 text-[11px] text-[#F87171] inline-flex items-center gap-1 cursor-pointer"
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
