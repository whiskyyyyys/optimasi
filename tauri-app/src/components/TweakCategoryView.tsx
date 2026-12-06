import { useEffect, useMemo, useState } from "react";
import { Globe, Play, RotateCcw, Shield, Trash2, Wifi } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { DnsPreset, TweakItem } from "../types";

interface TweakCategoryViewProps {
  category: string;
  subtitle: string;
  tweaks: TweakItem[];
  dryRun: boolean;
  dnsPresets?: DnsPreset[];
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

interface AppxEntry {
  package: string;
  label: string;
  installed: boolean;
}

export function TweakCategoryView({
  category,
  subtitle,
  tweaks,
  dryRun,
  dnsPresets,
  onNotify,
}: TweakCategoryViewProps) {
  const [selected, setSelected] = useState<Set<string>>(() => {
    return new Set(tweaks.filter((t) => t.default_selected).map((t) => t.id));
  });
  const [riskFilter, setRiskFilter] = useState<"all" | "safe" | "moderate" | "advanced">("all");
  const [busy, setBusy] = useState(false);

  const [pingResults, setPingResults] = useState<{ label: string; host: string; latency: string }[]>([]);
  const [pinging, setPinging] = useState(false);

  const [appxList, setAppxList] = useState<AppxEntry[]>([]);
  const [selectedAppx, setSelectedAppx] = useState<Set<string>>(new Set());
  const [loadingAppx, setLoadingAppx] = useState(false);

  useEffect(() => {
    setSelected(new Set(tweaks.filter((t) => t.default_selected).map((t) => t.id)));
  }, [category, tweaks]);

  const filtered = useMemo(() => {
    if (riskFilter === "all") return tweaks;
    return tweaks.filter((t) => t.risk === riskFilter);
  }, [tweaks, riskFilter]);

  const toggleId = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runAction = async (revert: boolean) => {
    const ids = Array.from(selected);
    if (ids.length === 0) {
      onNotify("warning", "No tweaks selected", "Toggle at least one tweak first.");
      return;
    }
    setBusy(true);
    try {
      const res = await rpcCall<{ succeeded: number; failed: number }>("run_tweaks", {
        ids,
        revert,
        dry_run: dryRun,
      });
      onNotify(
        res.failed > 0 ? "warning" : "success",
        revert ? "Revert completed" : "Tweaks applied",
        `${res.succeeded} succeeded, ${res.failed} failed${dryRun ? " (Dry-Run)" : ""}.`
      );
    } catch (e) {
      onNotify("error", "Operation failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyDns = async (presetKey: string, label: string) => {
    setBusy(true);
    try {
      const res = await rpcCall<{ succeeded: number; failed: number }>("apply_dns", {
        preset: presetKey,
        dry_run: dryRun,
      });
      onNotify(
        res.failed === 0 ? "success" : "warning",
        `DNS: ${label}`,
        dryRun ? "Simulated DNS switch (Dry-Run)." : "DNS applied to active network adapters."
      );
    } catch (e) {
      onNotify("error", "DNS switch failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRunPing = async () => {
    setPinging(true);
    try {
      const res = await rpcCall<{ label: string; host: string; latency: string }[]>("run_ping");
      setPingResults(res);
    } catch (e) {
      onNotify("error", "Ping failed", String(e));
    } finally {
      setPinging(false);
    }
  };

  const handleDetectAppx = async () => {
    setLoadingAppx(true);
    try {
      const res = await rpcCall<AppxEntry[]>("detect_appx");
      setAppxList(res);
      setSelectedAppx(new Set(res.filter((a) => a.installed).map((a) => a.package)));
    } catch (e) {
      onNotify("error", "AppX scan failed", String(e));
    } finally {
      setLoadingAppx(false);
    }
  };

  const handleRemoveAppx = async () => {
    const packages = Array.from(selectedAppx);
    if (packages.length === 0) return;
    setBusy(true);
    try {
      await rpcCall("remove_appx", { packages, dry_run: dryRun });
      onNotify("success", "AppX removal finished", `Processed ${packages.length} bloatware package(s).`);
    } catch (e) {
      onNotify("error", "AppX removal failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const riskBadge = (risk: TweakItem["risk"]) => {
    if (risk === "safe") return "bg-emerald-500/10 text-emerald-400";
    if (risk === "moderate") return "bg-amber-500/10 text-amber-400";
    return "bg-rose-500/15 text-rose-400";
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-white">{category}</h1>
          <p className="text-[12px] text-zinc-400 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => runAction(true)}
            disabled={busy || selected.size === 0}
            className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[12px] font-medium text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Revert ({selected.size})
          </button>
          <button
            onClick={() => runAction(false)}
            disabled={busy || selected.size === 0}
            className="h-8 px-3.5 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[12px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Apply ({selected.size})
          </button>
        </div>
      </div>

      {/* DNS Switcher Bar */}
      {category === "Network & DNS" && dnsPresets && dnsPresets.length > 0 && (
        <div className="rounded-xl bg-[#111114] border border-white/[0.07] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-zinc-300" />
              <span className="text-[13px] font-semibold text-white">One-Click Gaming DNS</span>
            </div>
            <button
              onClick={handleRunPing}
              disabled={pinging}
              className="h-7 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wifi className="w-3 h-3 text-emerald-400" />
              {pinging ? "Testing..." : "Test Latency"}
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {dnsPresets.map((d) => (
              <button
                key={d.key}
                disabled={busy}
                onClick={() => handleApplyDns(d.key, d.name)}
                className="text-left p-2.5 rounded-lg bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.06] cursor-pointer"
              >
                <div className="text-[12px] font-medium text-white truncate">{d.name}</div>
                <div className="mono-num text-[11px] text-zinc-500 mt-0.5">
                  {d.primary} / {d.secondary}
                </div>
              </button>
            ))}
          </div>
          {pingResults.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {pingResults.map((p) => (
                <div
                  key={p.host}
                  className="px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06] text-[11px] flex items-center gap-2"
                >
                  <span className="text-zinc-400">{p.label}</span>
                  <span className="mono-num font-semibold text-emerald-400">{p.latency}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AppX Bloatware Remover */}
      {category === "Privacy & Debloat" && (
        <div className="rounded-xl bg-[#111114] border border-white/[0.07] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-zinc-300" />
              <span className="text-[13px] font-semibold text-white">UWP / AppX Bloatware Remover</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDetectAppx}
                disabled={loadingAppx}
                className="h-7 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                {loadingAppx ? "Scanning..." : "Scan Bloatware"}
              </button>
              {appxList.length > 0 && (
                <button
                  onClick={handleRemoveAppx}
                  disabled={busy || selectedAppx.size === 0}
                  className="h-7 px-2.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-[11px] font-medium text-rose-300 hover:bg-rose-500/25 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove ({selectedAppx.size})
                </button>
              )}
            </div>
          </div>
          {appxList.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-1">
              {appxList.map((a) => {
                const checked = selectedAppx.has(a.package);
                return (
                  <button
                    key={a.package}
                    onClick={() =>
                      setSelectedAppx((prev) => {
                        const n = new Set(prev);
                        if (n.has(a.package)) n.delete(a.package);
                        else n.add(a.package);
                        return n;
                      })
                    }
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-left text-[11px] border cursor-pointer ${
                      checked
                        ? "bg-white text-[#09090B] border-white font-medium"
                        : "bg-white/[0.02] border-white/[0.06] text-zinc-400"
                    }`}
                  >
                    <span className="truncate">{a.label}</span>
                    <span
                      className={`text-[9px] ml-2 ${
                        checked ? "text-zinc-700" : a.installed ? "text-amber-400" : "text-zinc-600"
                      }`}
                    >
                      {a.installed ? "INSTALLED" : "ABSENT"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Segmented Filter & Bulk Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-lg bg-[#111114] border border-white/[0.07]">
          {(["all", "safe", "moderate", "advanced"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRiskFilter(r)}
              className={`h-7 px-3 rounded-md text-[11px] font-medium capitalize cursor-pointer ${
                riskFilter === r
                  ? "bg-white text-[#09090B]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5 text-[11px]">
          <button
            onClick={() => setSelected(new Set(tweaks.filter((t) => t.risk === "safe").map((t) => t.id)))}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            Select Safe
          </button>
          <span className="text-zinc-700">/</span>
          <button
            onClick={() => setSelected(new Set(tweaks.map((t) => t.id)))}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            Select All
          </button>
          <span className="text-zinc-700">/</span>
          <button
            onClick={() => setSelected(new Set())}
            className="text-zinc-400 hover:text-rose-400 cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Hairline-Divided Tweak Rows with Tactile Sliding Switches */}
      <div className="rounded-xl bg-[#111114] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
        {filtered.map((t) => {
          const isChecked = selected.has(t.id);
          const isBrutal = t.name.startsWith("BRUTAL:");
          return (
            <div
              key={t.id}
              onClick={() => toggleId(t.id)}
              className={`px-4 py-3.5 transition-colors cursor-pointer flex items-center justify-between gap-4 hover:bg-white/[0.025] ${
                isChecked ? "bg-white/[0.02]" : ""
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-white">{t.name}</span>
                  <span
                    className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${riskBadge(
                      t.risk
                    )}`}
                  >
                    {isBrutal ? "BRUTAL" : t.risk}
                  </span>
                  {t.source && (
                    <span className="text-[10px] text-zinc-500">{t.source}</span>
                  )}
                </div>
                <p className="text-[12px] text-zinc-400 leading-relaxed">{t.description}</p>
              </div>

              {/* Tactile Toggle Switch */}
              <div
                className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  isChecked ? "bg-white" : "bg-white/[0.12]"
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full transition-transform ${
                    isChecked ? "translate-x-4 bg-[#09090B]" : "translate-x-0 bg-zinc-400"
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
