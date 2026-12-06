import { useMemo, useState } from "react";
import { ArrowUpCircle, Check, Download, Package, RefreshCw } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { WingetApp } from "../types";

interface WingetPageProps {
  apps: WingetApp[];
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

interface UpgradableApp {
  name: string;
  id: string;
  version: string;
  available: string;
}

export function WingetPage({ apps, dryRun, onNotify }: WingetPageProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [upgrades, setUpgrades] = useState<UpgradableApp[]>([]);
  const [scanningUpgrades, setScanningUpgrades] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, WingetApp[]>();
    for (const a of apps) {
      const list = map.get(a.category) || [];
      list.push(a);
      map.set(a.category, list);
    }
    return Array.from(map.entries());
  }, [apps]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const handleInstall = async () => {
    const appIds = Array.from(selected);
    if (appIds.length === 0) return;
    setBusy(true);
    try {
      const res = await rpcCall<{ installed: number; failed: number }>("install_winget", {
        app_ids: appIds,
        dry_run: dryRun,
      });
      onNotify(
        res.failed > 0 ? "warning" : "success",
        "Winget Batch Install Done",
        `${res.installed} installed, ${res.failed} failed${dryRun ? " (Dry-Run)" : ""}.`
      );
    } catch (e) {
      onNotify("error", "Winget install failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleScanUpgrades = async () => {
    setScanningUpgrades(true);
    try {
      const res = await rpcCall<UpgradableApp[]>("list_winget_upgrades");
      setUpgrades(res);
      onNotify("info", "Winget Upgrade Scan", `Found ${res.length} app(s) with updates available.`);
    } catch (e) {
      onNotify("error", "Upgrade scan failed", String(e));
    } finally {
      setScanningUpgrades(false);
    }
  };

  const handleUpgradeAll = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("upgrade_all_winget", {
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", "Winget Upgrade All", res.message);
    } catch (e) {
      onNotify("error", "Upgrade All failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E222B]">
        <div>
          <h1 className="text-[18px] font-semibold text-[#F8FAFC]">Winget App Installer & Updater</h1>
          <p className="text-[12px] text-[#94A3B8] mt-0.5">
            WinUtil-style silent batch installer & one-click app updater powered by Microsoft Winget
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleScanUpgrades}
            disabled={scanningUpgrades || busy}
            className="h-8 px-3 rounded bg-[#14171D] border border-[#262C38] hover:border-[#38BDF8]/50 text-[12px] font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanningUpgrades ? "animate-spin" : ""}`} />
            Check App Updates
          </button>
          <button
            onClick={handleUpgradeAll}
            disabled={busy}
            className="h-8 px-3 rounded bg-[#1B202A] border border-[#2A3140] hover:border-[#22C55E]/50 text-[12px] font-medium text-[#4ADE80] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUpCircle className="w-3.5 h-3.5" />
            Upgrade All
          </button>
          <button
            onClick={handleInstall}
            disabled={busy || selected.size === 0}
            className="h-8 px-3.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Install Selected ({selected.size})
          </button>
        </div>
      </div>

      {/* Outdated Apps List */}
      {upgrades.length > 0 && (
        <div className="rounded-lg bg-[#14171D] border border-[#38BDF8]/35 p-3.5 space-y-2">
          <div className="text-[13px] font-semibold text-[#F8FAFC]">
            Available App Updates ({upgrades.length})
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-[#1E222B] text-[12px]">
            {upgrades.map((u) => (
              <div key={u.id} className="py-1.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[#F1F5F9] font-medium">{u.name}</span>
                  <span className="mono-num text-[11px] text-[#64748B] ml-2">{u.id}</span>
                </div>
                <div className="mono-num text-[11px] shrink-0">
                  <span className="text-[#94A3B8]">{u.version}</span>
                  <span className="text-[#64748B] mx-1.5">→</span>
                  <span className="text-[#4ADE80] font-semibold">{u.available}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Curated App Catalog */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {grouped.map(([cat, list]) => (
          <div key={cat} className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <Package className="w-3.5 h-3.5 text-[#38BDF8]" />
              {cat}
            </div>
            <div className="space-y-1.5">
              {list.map((a) => {
                const checked = selected.has(a.id);
                return (
                  <div
                    key={a.id}
                    onClick={() => toggle(a.id)}
                    className={`p-2.5 rounded border flex items-start gap-2.5 cursor-pointer transition-colors ${
                      checked
                        ? "bg-[#151D27] border-[#38BDF8]/45"
                        : "bg-[#0F1115] border-[#1E222B] hover:border-[#2B3140]"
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
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-[#F1F5F9]">{a.name}</div>
                      <div className="text-[11px] text-[#64748B] truncate">{a.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
