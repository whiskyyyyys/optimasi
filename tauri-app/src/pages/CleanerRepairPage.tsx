import { useEffect, useState } from "react";
import { Check, Power, RefreshCw, Search, Trash2, Wrench } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { JunkCategoryMeta } from "../types";

interface JunkStat {
  key: string;
  label: string;
  file_count: number;
  size_bytes: number;
}

interface StartupItem {
  hive: string;
  name: string;
  command: string;
  enabled: boolean;
}

interface CleanerRepairPageProps {
  junkCategories: JunkCategoryMeta[];
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function CleanerRepairPage({ junkCategories, dryRun, onNotify }: CleanerRepairPageProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    () => new Set(junkCategories.map((c) => c.key))
  );
  const [stats, setStats] = useState<Record<string, JunkStat>>({});
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [repairing, setRepairing] = useState<string | null>(null);
  const [startupItems, setStartupItems] = useState<StartupItem[]>([]);

  const loadStartup = async () => {
    try {
      const res = await rpcCall<StartupItem[]>("list_startup");
      setStartupItems(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadStartup();
  }, []);

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await rpcCall<JunkStat[]>("scan_junk");
      const map: Record<string, JunkStat> = {};
      let total = 0;
      for (const s of res) {
        map[s.key] = s;
        total += s.size_bytes;
      }
      setStats(map);
      onNotify("info", "Junk Scan Complete", `Found ${fmtBytes(total)} across ${res.length} categories.`);
    } catch (e) {
      onNotify("error", "Scan failed", String(e));
    } finally {
      setScanning(false);
    }
  };

  const handleClean = async () => {
    const keys = Array.from(selectedKeys);
    if (keys.length === 0) return;
    setCleaning(true);
    try {
      const res = await rpcCall<{ files_deleted: number; bytes_freed: number }>("clean_junk", {
        keys,
        include_recycle_bin: false,
        dry_run: dryRun,
      });
      onNotify(
        "success",
        "Junk Cleaner Complete",
        `Deleted ${res.files_deleted} files (${fmtBytes(res.bytes_freed)} freed)${dryRun ? " [Dry-Run]" : ""}.`
      );
      await handleScan();
    } catch (e) {
      onNotify("error", "Clean failed", String(e));
    } finally {
      setCleaning(false);
    }
  };

  const handleRepair = async (mode: string, label: string) => {
    setRepairing(mode);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("run_repair", {
        mode,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", label, res.message);
    } catch (e) {
      onNotify("error", `${label} failed`, String(e));
    } finally {
      setRepairing(null);
    }
  };

  const handleToggleStartup = async (item: StartupItem) => {
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("toggle_startup", {
        hive: item.hive,
        name: item.name,
        enabled: !item.enabled,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", `Startup: ${item.name}`, res.message);
      await loadStartup();
    } catch (e) {
      onNotify("error", "Startup toggle failed", String(e));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E222B]">
        <div>
          <h1 className="text-[18px] font-semibold text-[#F8FAFC]">Junk Cleaner, Startup & Repair</h1>
          <p className="text-[12px] text-[#94A3B8] mt-0.5">
            Clean temp caches, manage Windows startup entries, and run SFC / DISM / Network repairs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleScan}
            disabled={scanning}
            className="h-8 px-3 rounded bg-[#14171D] border border-[#262C38] hover:border-[#38BDF8]/50 text-[12px] font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#38BDF8]" />
            {scanning ? "Scanning..." : "Scan Junk"}
          </button>
          <button
            onClick={handleClean}
            disabled={cleaning || selectedKeys.size === 0}
            className="h-8 px-3.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {cleaning ? "Cleaning..." : `Clean Selected (${selectedKeys.size})`}
          </button>
        </div>
      </div>

      {/* Junk Categories */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {junkCategories.map((c) => {
          const checked = selectedKeys.has(c.key);
          const st = stats[c.key];
          return (
            <div
              key={c.key}
              onClick={() =>
                setSelectedKeys((prev) => {
                  const n = new Set(prev);
                  if (n.has(c.key)) n.delete(c.key);
                  else n.add(c.key);
                  return n;
                })
              }
              className={`p-3 rounded-lg border cursor-pointer flex items-start gap-2.5 ${
                checked
                  ? "bg-[#151922] border-[#38BDF8]/40"
                  : "bg-[#111318] border-[#1E222B] hover:border-[#2B3140]"
              }`}
            >
              <div
                className={`w-4 h-4 mt-0.5 rounded-xs border flex items-center justify-center shrink-0 ${
                  checked
                    ? "bg-[#38BDF8] border-[#38BDF8] text-[#081018]"
                    : "bg-[#0B0C0E] border-[#333B4D]"
                }`}
              >
                {checked && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-[#F1F5F9]">{c.label}</div>
                {st ? (
                  <div className="mono-num text-[11px] text-[#38BDF8] mt-0.5">
                    {st.file_count} files · {fmtBytes(st.size_bytes)}
                  </div>
                ) : (
                  <div className="text-[11px] text-[#64748B] mt-0.5">Click Scan Junk to measure</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* System Repair Tools */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-[#38BDF8]" />
          <h2 className="text-[14px] font-semibold text-[#F8FAFC]">Windows System Repair</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {[
            { mode: "sfc", label: "SFC /scannow", desc: "Scan & repair corrupted Windows system files" },
            { mode: "dism", label: "DISM RestoreHealth", desc: "Repair Windows component store image" },
            { mode: "net_reset", label: "Flush DNS & Winsock", desc: "Reset network stack & DNS resolver cache" },
          ].map((r) => (
            <button
              key={r.mode}
              disabled={repairing !== null}
              onClick={() => handleRepair(r.mode, r.label)}
              className="text-left p-3 rounded bg-[#0F1115] border border-[#232834] hover:border-[#38BDF8]/50 transition-colors cursor-pointer"
            >
              <div className="text-[12px] font-semibold text-[#F8FAFC]">
                {repairing === r.mode ? `Running ${r.label}...` : r.label}
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">{r.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Startup Manager */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1E222B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Power className="w-4 h-4 text-[#22C55E]" />
            <span className="text-[13px] font-semibold text-[#F8FAFC]">Startup Programs ({startupItems.length})</span>
          </div>
          <button
            onClick={loadStartup}
            className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto divide-y divide-[#1A1E26]">
          {startupItems.map((item, idx) => (
            <div key={`${item.hive}-${item.name}-${idx}`} className="px-4 py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-medium text-[#E2E8F0]">{item.name}</span>
                  <span className="mono-num text-[10px] px-1.5 py-0.5 rounded bg-[#0F1115] border border-[#1E222B] text-[#64748B]">
                    {item.hive}
                  </span>
                </div>
                <div className="mono-num text-[11px] text-[#64748B] truncate">{item.command}</div>
              </div>
              <button
                onClick={() => handleToggleStartup(item)}
                className={`h-7 px-2.5 rounded text-[11px] font-medium border shrink-0 cursor-pointer ${
                  item.enabled
                    ? "bg-[#22C55E]/10 border-[#22C55E]/30 text-[#4ADE80]"
                    : "bg-[#181C24] border-[#262C38] text-[#94A3B8]"
                }`}
              >
                {item.enabled ? "Enabled" : "Disabled"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
