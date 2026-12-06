import { useEffect, useMemo, useState } from "react";
import { Check, Globe, Play, RotateCcw, Shield, Trash2, Wifi } from "lucide-react";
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

  // Network DNS + Ping extras
  const [pingResults, setPingResults] = useState<{ label: string; host: string; latency: string }[]>([]);
  const [pinging, setPinging] = useState(false);

  // Privacy AppX extras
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
      onNotify("warning", "No tweaks selected", "Select at least one tweak first.");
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
    if (risk === "safe")
      return "bg-[#22C55E]/10 text-[#4ADE80] border-[#22C55E]/25";
    if (risk === "moderate")
      return "bg-[#F59E0B]/10 text-[#FBBF24] border-[#F59E0B]/25";
    return "bg-[#EF4444]/10 text-[#F87171] border-[#EF4444]/25";
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E222B]">
        <div>
          <h1 className="text-[18px] font-semibold tracking-tight text-[#F8FAFC]">{category}</h1>
          <p className="text-[12px] text-[#94A3B8] mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => runAction(true)}
            disabled={busy || selected.size === 0}
            className="h-8 px-3 rounded bg-[#14171D] border border-[#262C38] hover:border-[#3B4458] text-[12px] font-medium text-[#CBD5E1] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Revert ({selected.size})
          </button>
          <button
            onClick={() => runAction(false)}
            disabled={busy || selected.size === 0}
            className="h-8 px-3.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Apply Selected ({selected.size})
          </button>
        </div>
      </div>

      {/* DNS Switcher Bar (Network & DNS only) */}
      {category === "Network & DNS" && dnsPresets && dnsPresets.length > 0 && (
        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#38BDF8]" />
              <span className="text-[13px] font-medium text-[#F1F5F9]">One-Click Gaming DNS Switcher</span>
            </div>
            <button
              onClick={handleRunPing}
              disabled={pinging}
              className="h-7 px-2.5 rounded bg-[#1B202A] border border-[#2A3140] text-[11px] font-medium text-[#CBD5E1] hover:border-[#38BDF8]/50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wifi className="w-3 h-3 text-[#38BDF8]" />
              {pinging ? "Testing Ping..." : "Test Latency"}
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {dnsPresets.map((d) => (
              <button
                key={d.key}
                disabled={busy}
                onClick={() => handleApplyDns(d.key, d.name)}
                className="text-left p-2.5 rounded bg-[#0F1115] border border-[#232834] hover:border-[#38BDF8]/50 transition-colors cursor-pointer"
              >
                <div className="text-[12px] font-medium text-[#F1F5F9] truncate">{d.name}</div>
                <div className="mono-num text-[11px] text-[#64748B] mt-0.5">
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
                  className="px-2.5 py-1 rounded bg-[#0F1115] border border-[#1E222B] text-[11px] flex items-center gap-2"
                >
                  <span className="text-[#94A3B8]">{p.label}</span>
                  <span className="mono-num font-semibold text-[#38BDF8]">{p.latency}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AppX Bloatware Remover (Privacy & Debloat only) */}
      {category === "Privacy & Debloat" && (
        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#38BDF8]" />
              <span className="text-[13px] font-medium text-[#F1F5F9]">UWP / AppX Bloatware Remover</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDetectAppx}
                disabled={loadingAppx}
                className="h-7 px-2.5 rounded bg-[#1B202A] border border-[#2A3140] text-[11px] font-medium text-[#CBD5E1] hover:border-[#38BDF8]/50 cursor-pointer"
              >
                {loadingAppx ? "Scanning..." : "Scan Installed Bloatware"}
              </button>
              {appxList.length > 0 && (
                <button
                  onClick={handleRemoveAppx}
                  disabled={busy || selectedAppx.size === 0}
                  className="h-7 px-2.5 rounded bg-[#EF4444]/15 border border-[#EF4444]/40 text-[11px] font-medium text-[#F87171] hover:bg-[#EF4444]/25 inline-flex items-center gap-1 cursor-pointer"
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
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded text-left text-[11px] border cursor-pointer ${
                      checked
                        ? "bg-[#38BDF8]/10 border-[#38BDF8]/40 text-[#F1F5F9]"
                        : "bg-[#0F1115] border-[#1E222B] text-[#94A3B8]"
                    }`}
                  >
                    <span className="truncate">{a.label}</span>
                    <span className={`text-[9px] ml-2 ${a.installed ? "text-[#FBBF24]" : "text-[#475569]"}`}>
                      {a.installed ? "INSTALLED" : "ABSENT"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filter & Bulk Select Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {(["all", "safe", "moderate", "advanced"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRiskFilter(r)}
              className={`h-7 px-2.5 rounded text-[11px] font-medium capitalize border transition-colors cursor-pointer ${
                riskFilter === r
                  ? "bg-[#1C2230] border-[#38BDF8]/50 text-[#F8FAFC]"
                  : "bg-[#111318] border-[#1E222B] text-[#94A3B8] hover:text-[#E2E8F0]"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <button
            onClick={() => setSelected(new Set(tweaks.filter((t) => t.risk === "safe").map((t) => t.id)))}
            className="text-[#94A3B8] hover:text-[#38BDF8] cursor-pointer"
          >
            Select Safe
          </button>
          <span className="text-[#334155]">/</span>
          <button
            onClick={() => setSelected(new Set(tweaks.map((t) => t.id)))}
            className="text-[#94A3B8] hover:text-[#38BDF8] cursor-pointer"
          >
            Select All
          </button>
          <span className="text-[#334155]">/</span>
          <button
            onClick={() => setSelected(new Set())}
            className="text-[#94A3B8] hover:text-[#F87171] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Tweak List */}
      <div className="space-y-1.5">
        {filtered.map((t) => {
          const isChecked = selected.has(t.id);
          return (
            <div
              key={t.id}
              onClick={() => toggleId(t.id)}
              className={`p-3 rounded-lg border transition-colors cursor-pointer flex items-start gap-3 ${
                isChecked
                  ? "bg-[#151922] border-[#38BDF8]/40"
                  : "bg-[#111318] border-[#1E222B] hover:border-[#2B3140]"
              }`}
            >
              <div
                className={`w-4 h-4 mt-0.5 rounded-xs border flex items-center justify-center shrink-0 transition-colors ${
                  isChecked
                    ? "bg-[#38BDF8] border-[#38BDF8] text-[#081018]"
                    : "bg-[#0B0C0E] border-[#333B4D]"
                }`}
              >
                {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-[#F1F5F9]">{t.name}</span>
                  <span
                    className={`text-[10px] font-medium uppercase px-1.5 py-0.5 rounded border ${riskBadge(t.risk)}`}
                  >
                    {t.risk}
                  </span>
                  {t.source && (
                    <span className="text-[10px] text-[#64748B] bg-[#0F1115] border border-[#1E222B] px-1.5 py-0.5 rounded">
                      {t.source}
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[#94A3B8] mt-1 leading-relaxed">{t.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
