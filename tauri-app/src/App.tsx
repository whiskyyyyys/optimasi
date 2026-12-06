import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Cpu,
  Database,
  Gamepad2,
  Gauge,
  Globe,
  HardDrive,
  History,
  LayoutDashboard,
  MemoryStick,
  Package,
  Shield,
  Sliders,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { onBackendLog, rpcCall, toggleHudWindow } from "./api/rpc";
import { MiniHud } from "./components/MiniHud";
import { Titlebar } from "./components/Titlebar";
import { TweakCategoryView } from "./components/TweakCategoryView";
import { BackupUpdatesPage } from "./pages/BackupUpdatesPage";
import { BoosterTimerPage } from "./pages/BoosterTimerPage";
import { CleanerRepairPage } from "./pages/CleanerRepairPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GameProfilesPage } from "./pages/GameProfilesPage";
import { RamPage } from "./pages/RamPage";
import { SensorsPage } from "./pages/SensorsPage";
import { WingetPage } from "./pages/WingetPage";
import type {
  CatalogData,
  HealthScoreData,
  PageId,
  PresetItem,
  SystemSnapshot,
  TelemetryTick,
  ToastMessage,
} from "./types";

const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { id: "dashboard" as PageId, label: "Dashboard", icon: LayoutDashboard },
      { id: "ram" as PageId, label: "RAM Optimizer", icon: MemoryStick },
      { id: "games" as PageId, label: "Game & Roblox", icon: Gamepad2 },
      { id: "booster" as PageId, label: "Booster & Timer", icon: Zap },
    ],
  },
  {
    label: "System Tweaks",
    items: [
      { id: "cat_cpu" as PageId, label: "CPU & Power", icon: Cpu, cat: "CPU & Power" },
      { id: "cat_gpu" as PageId, label: "GPU & Gaming", icon: Gauge, cat: "GPU & Gaming" },
      { id: "cat_network" as PageId, label: "Network & DNS", icon: Globe, cat: "Network & DNS" },
      { id: "cat_privacy" as PageId, label: "Privacy & Debloat", icon: Shield, cat: "Privacy & Debloat" },
      { id: "cat_ram_storage" as PageId, label: "RAM & Storage", icon: HardDrive, cat: "RAM & Storage" },
      { id: "cat_services" as PageId, label: "Services & System", icon: Sliders, cat: "Services & System" },
    ],
  },
  {
    label: "Utilities",
    items: [
      { id: "winget" as PageId, label: "Winget Apps", icon: Package },
      { id: "sensors" as PageId, label: "Hardware Sensors", icon: Activity },
      { id: "cleaner" as PageId, label: "Cleaner & Repair", icon: Trash2 },
      { id: "backup" as PageId, label: "Backup & Updates", icon: History },
    ],
  },
];

const CAT_SUBTITLES: Record<string, string> = {
  "CPU & Power": "AMD Ryzen / Intel scheduler, Ultimate Performance power plan, core parking & laptop battery tweaks",
  "GPU & Gaming": "HAGS, MPO, DirectX shader cache, Game Mode, AMD Radeon 660M & NVIDIA/Intel low-latency tuning",
  "Network & DNS": "TCP/IP stack, Nagle's algorithm, NIC power saving, Gaming DNS switcher & latency tester",
  "Privacy & Debloat": "Telemetry opt-out, Copilot/Recall removal, hosts ad/telemetry blocker & UWP AppX debloater",
  "RAM & Storage": "Memory compression, NTFS last-access, NVMe/SSD TRIM & pagefile responsiveness",
  "Services & System": "Win11Debloat & Sophia Script UI polish, Taskbar End Task, Lock Screen Ads off & safe service tuning",
};

export function App() {
  // Separate ultra-lightweight HUD mode when loaded via #hud window
  if (typeof window !== "undefined" && window.location.hash === "#hud") {
    return <MiniHud />;
  }

  const [page, setPage] = useState<PageId>("dashboard");
  const [dryRun, setDryRun] = useState(false);
  const [hudActive, setHudActive] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [health, setHealth] = useState<HealthScoreData | null>(null);
  const [tick, setTick] = useState<TelemetryTick | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [ramHistory, setRamHistory] = useState<number[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);

  const toastIdRef = useRef(1);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const notify = useCallback(
    (type: ToastMessage["type"], title: string, detail?: string) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshHealth = useCallback(async () => {
    try {
      const h = await rpcCall<HealthScoreData>("get_health_score");
      setHealth(h);
    } catch {
      // ignore
    }
  }, []);

  // Initial bootstrap + backend log listener + background update check
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    onBackendLog((line) => {
      setLogs((prev) => [...prev.slice(-240), line]);
    }).then((u) => {
      unlisten = u;
    });

    (async () => {
      try {
        const [snap, cat, hlth] = await Promise.all([
          rpcCall<SystemSnapshot>("get_snapshot"),
          rpcCall<CatalogData>("get_catalog"),
          rpcCall<HealthScoreData>("get_health_score"),
        ]);
        setSnapshot(snap);
        setCatalog(cat);
        setHealth(hlth);
      } catch (e) {
        notify("error", "Backend connection failed", String(e));
      }

      // Silent background update check
      try {
        const upd = await rpcCall<{ update: { latest_version: string } | null }>("check_update");
        if (upd?.update?.latest_version) {
          setUpdateAvailable(upd.update.latest_version);
        }
      } catch {
        // offline or rate limited
      }
    })();

    return () => {
      if (unlisten) unlisten();
    };
  }, [notify]);

  // 1.5s live telemetry polling
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const t = await rpcCall<TelemetryTick>("get_telemetry_tick");
        if (!alive) return;
        setTick(t);
        setCpuHistory((prev) => [...prev.slice(-29), t.cpu_percent]);
        setRamHistory((prev) => [...prev.slice(-29), t.ram_percent]);
      } catch {
        // ignore transient poll errors
      }
    };
    poll();
    const id = setInterval(poll, 1500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (consoleOpen && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, consoleOpen]);

  const presetsList: PresetItem[] = useMemo(() => {
    if (!catalog?.presets) return [];
    if (Array.isArray(catalog.presets)) return catalog.presets;
    return Object.entries(catalog.presets).map(([id, p]) => ({ ...p, id: p.id || id }));
  }, [catalog]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !catalog) return [];
    return catalog.tweaks.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [searchQuery, catalog]);

  const handleToggleHud = async () => {
    try {
      const opened = await toggleHudWindow();
      setHudActive(opened);
    } catch (e) {
      notify("error", "HUD failed", String(e));
    }
  };

  const activeCategoryName = useMemo(() => {
    for (const g of NAV_GROUPS) {
      for (const item of g.items) {
        if (item.id === page && "cat" in item) return item.cat;
      }
    }
    return null;
  }, [page]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0C0E] text-[#F1F5F9] overflow-hidden">
      <Titlebar
        version={snapshot?.version || "3.0.0"}
        isAdmin={snapshot?.is_admin ?? true}
        dryRun={dryRun}
        onToggleDryRun={() => {
          setDryRun((d) => !d);
          notify("info", !dryRun ? "Dry-Run Enabled" : "Live Mode Enabled");
        }}
        hudActive={hudActive}
        onToggleHud={handleToggleHud}
        consoleOpen={consoleOpen}
        onToggleConsole={() => setConsoleOpen((c) => !c)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        updateAvailable={updateAvailable}
        onOpenUpdates={() => setPage("backup")}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-[224px] shrink-0 bg-[#0F1115] border-r border-[#1E222B] flex flex-col justify-between overflow-y-auto py-3 px-2.5">
          <nav className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = page === item.id && !searchQuery.trim();
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setSearchQuery("");
                          setPage(item.id);
                        }}
                        className={`w-full h-8 px-2.5 rounded-md flex items-center gap-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? "bg-[#19202C] text-[#F8FAFC] border border-[#38BDF8]/30"
                            : "text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#151820] border border-transparent"
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? "text-[#38BDF8]" : "text-[#64748B]"}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Compact Footer Telemetry */}
          <div className="mt-4 pt-3 border-t border-[#1E222B] px-2 space-y-1 text-[11px] mono-num text-[#64748B]">
            <div className="flex items-center justify-between">
              <span>CPU</span>
              <span className="text-[#CBD5E1]">{tick ? `${tick.cpu_percent.toFixed(0)}%` : "--"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>RAM</span>
              <span className="text-[#4ADE80]">{tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>ENGINE</span>
              <span className="text-[#38BDF8] inline-flex items-center gap-1">
                <Database className="w-2.5 h-2.5" />
                Nuitka 3.11
              </span>
            </div>
          </div>
        </aside>

        {/* Workspace */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5">
            {searchQuery.trim() ? (
              <TweakCategoryView
                category={`Search: "${searchQuery}"`}
                subtitle={`Found ${searchResults.length} matching tweaks across all categories`}
                tweaks={searchResults}
                dryRun={dryRun}
                onNotify={notify}
              />
            ) : page === "dashboard" ? (
              <DashboardPage
                snapshot={snapshot}
                tick={tick}
                cpuHistory={cpuHistory}
                ramHistory={ramHistory}
                health={health}
                presets={presetsList}
                dryRun={dryRun}
                onRefreshHealth={refreshHealth}
                onNavigate={setPage}
                onNotify={notify}
              />
            ) : page === "ram" ? (
              <RamPage dryRun={dryRun} onNotify={notify} />
            ) : page === "games" ? (
              <GameProfilesPage
                robloxProfiles={catalog?.roblox_profiles || []}
                recommendedGames={catalog?.recommended_games || []}
                dryRun={dryRun}
                onNotify={notify}
              />
            ) : page === "booster" ? (
              <BoosterTimerPage
                boostActive={tick?.boost_active ?? false}
                dryRun={dryRun}
                onNotify={notify}
              />
            ) : page === "winget" ? (
              <WingetPage apps={catalog?.winget_apps || []} dryRun={dryRun} onNotify={notify} />
            ) : page === "sensors" ? (
              <SensorsPage />
            ) : page === "cleaner" ? (
              <CleanerRepairPage
                junkCategories={catalog?.junk_categories || []}
                dryRun={dryRun}
                onNotify={notify}
              />
            ) : page === "backup" ? (
              <BackupUpdatesPage
                version={snapshot?.version || "3.0.0"}
                dryRun={dryRun}
                onNotify={notify}
              />
            ) : activeCategoryName && catalog ? (
              <TweakCategoryView
                category={activeCategoryName}
                subtitle={CAT_SUBTITLES[activeCategoryName] || "System optimization tweaks"}
                tweaks={catalog.tweaks.filter((t) => t.category === activeCategoryName)}
                dryRun={dryRun}
                dnsPresets={activeCategoryName === "Network & DNS" ? catalog.dns_presets : undefined}
                onNotify={notify}
              />
            ) : null}
          </div>

          {/* Collapsible Live Log Drawer */}
          {consoleOpen && (
            <div className="h-44 shrink-0 border-t border-[#1E222B] bg-[#090A0C] flex flex-col">
              <div className="h-7 px-3 border-b border-[#1A1E26] flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#94A3B8]">Live Engine Output ({logs.length})</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setLogs([])}
                    className="text-[#64748B] hover:text-[#E2E8F0] cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    onClick={() => setConsoleOpen(false)}
                    className="text-[#64748B] hover:text-[#E2E8F0] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2.5 mono-num text-[11px] text-[#94A3B8] space-y-0.5 selectable">
                {logs.length === 0 ? (
                  <div className="text-[#475569]">Waiting for backend operations...</div>
                ) : (
                  logs.map((line, i) => (
                    <div key={i} className="leading-snug break-all">
                      {line}
                    </div>
                  ))
                )}
                <div ref={logEndRef} />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating Toasts */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm pointer-events-none">
        {toasts.map((t) => {
          const border =
            t.type === "success"
              ? "border-[#22C55E]/40"
              : t.type === "error"
              ? "border-[#EF4444]/40"
              : t.type === "warning"
              ? "border-[#F59E0B]/40"
              : "border-[#38BDF8]/40";
          return (
            <div
              key={t.id}
              className={`pointer-events-auto px-3.5 py-2.5 rounded-lg bg-[#14171D]/95 border ${border} shadow-lg`}
            >
              <div className="text-[12px] font-semibold text-[#F8FAFC]">{t.title}</div>
              {t.detail && <div className="text-[11px] text-[#94A3B8] mt-0.5">{t.detail}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default App;
