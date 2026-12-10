import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Cpu,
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
import { UpdateModal, type AppUpdateInfo } from "./components/UpdateModal";
import { BackupUpdatesPage } from "./pages/BackupUpdatesPage";
import { BoosterTimerPage } from "./pages/BoosterTimerPage";
import { CleanerRepairPage } from "./pages/CleanerRepairPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GameProfilesPage } from "./pages/GameProfilesPage";
import { RamPage } from "./pages/RamPage";
import { SensorsPage } from "./pages/SensorsPage";
import { WatchdogPage } from "./pages/WatchdogPage";
import { WingetPage } from "./pages/WingetPage";
import type {
  CatalogData,
  HealthScoreData,
  MemoryModeState,
  PageId,
  PresetItem,
  SystemSnapshot,
  TelemetryTick,
  ToastMessage,
} from "./types";

const NAV_GROUPS = [
  {
    label: "Control",
    items: [
      { id: "dashboard" as PageId, label: "Overview", icon: LayoutDashboard },
      { id: "watchdog" as PageId, label: "Priority Watchdog", icon: Shield },
      { id: "ram" as PageId, label: "Memory Modes", icon: MemoryStick },
      { id: "games" as PageId, label: "Roblox & Games", icon: Gamepad2 },
      { id: "booster" as PageId, label: "Booster & 0.5ms", icon: Zap },
    ],
  },
  {
    label: "Tweaks",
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
    label: "Tools",
    items: [
      { id: "winget" as PageId, label: "Winget Apps", icon: Package },
      { id: "sensors" as PageId, label: "Hardware Sensors", icon: Activity },
      { id: "cleaner" as PageId, label: "Cleaner & Repair", icon: Trash2 },
      { id: "backup" as PageId, label: "Backup & Updates", icon: History },
    ],
  },
];

const CAT_SUBTITLES: Record<string, string> = {
  "CPU & Power": "Brutal BCDEdit latency, Spectre mitigations toggle, Ryzen 5 6600H power & 1000Hz HID queue",
  "GPU & Gaming": "Radeon 660M RDNA2 ULPS/ASPM/MPO fixes, HAGS, MMCSS Gaming & Roblox FFlags",
  "Network & DNS": "TCP/IP stack, Nagle's algorithm, NIC power saving, Gaming DNS switcher & latency tester",
  "Privacy & Debloat": "Telemetry opt-out, Copilot/Recall removal, hosts ad/telemetry blocker & UWP AppX debloater",
  "RAM & Storage": "Kernel RAM pinning, CSRSS IO priority, RAM compression toggle, NTFS & NVMe TRIM",
  "Services & System": "Win11Debloat & Sophia Script UI polish, Taskbar End Task, Lock Screen Ads off & services",
};

export function App() {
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
  const [activeMemoryMode, setActiveMemoryMode] = useState<string>("balanced");
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [ramHistory, setRamHistory] = useState<number[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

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

  const handleSelectMemoryMode = useCallback(
    async (modeId: string) => {
      try {
        const res = await rpcCall<MemoryModeState>("set_memory_mode", {
          mode: modeId,
          dry_run: dryRun,
        });
        setActiveMemoryMode(res.mode);
        notify("success", `Memory Mode: ${modeId.replace("_", " ").toUpperCase()}`, res.message);
      } catch (e) {
        notify("error", "Memory mode switch failed", String(e));
      }
    },
    [dryRun, notify]
  );

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    onBackendLog((line) => {
      setLogs((prev) => [...prev.slice(-240), line]);
    }).then((u) => {
      unlisten = u;
    });

    (async () => {
      try {
        const [snap, cat, hlth, mm] = await Promise.all([
          rpcCall<SystemSnapshot>("get_snapshot"),
          rpcCall<CatalogData>("get_catalog"),
          rpcCall<HealthScoreData>("get_health_score"),
          rpcCall<MemoryModeState>("get_memory_mode"),
        ]);
        setSnapshot(snap);
        setCatalog(cat);
        setHealth(hlth);
        if (mm?.mode) setActiveMemoryMode(mm.mode);
      } catch (e) {
        notify("error", "Backend connection failed", String(e));
      }

      try {
        const [upd, settings] = await Promise.all([
          rpcCall<{ update: AppUpdateInfo | null }>("check_update"),
          rpcCall<{ last_skipped_version?: string }>("get_settings"),
        ]);
        if (upd?.update?.latest_version) {
          setUpdateInfo(upd.update);
          if (settings?.last_skipped_version !== upd.update.latest_version) {
            setShowUpdateModal(true);
            notify(
              "info",
              `Update v${upd.update.latest_version} Tersedia`,
              "Klik 'Update Sekarang' untuk upgrade otomatis di dalam aplikasi."
            );
          }
        }
      } catch {
        // offline
      }
    })();

    return () => {
      if (unlisten) unlisten();
    };
  }, [notify]);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const t = await rpcCall<TelemetryTick>("get_telemetry_tick");
        if (!alive) return;
        setTick(t);
        if (t.memory_mode) setActiveMemoryMode(t.memory_mode);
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
    <div className="h-screen w-screen flex flex-col bg-[#09090B] text-[#FAFAFA] overflow-hidden">
      <Titlebar
        version={snapshot?.version || "3.1.0"}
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
        updateAvailable={updateInfo?.latest_version || null}
        onOpenUpdates={() => {
          if (updateInfo) setShowUpdateModal(true);
          else setPage("backup");
        }}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Refined Monochrome Sidebar */}
        <aside className="w-[216px] shrink-0 bg-[#0C0C0E] border-r border-white/[0.07] flex flex-col justify-between overflow-y-auto py-4 px-2.5">
          <nav className="space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-500">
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
                        className={`relative w-full h-8 px-2.5 rounded-md flex items-center gap-2.5 text-[12px] font-medium cursor-pointer ${
                          active
                            ? "bg-white/[0.08] text-white"
                            : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.035]"
                        }`}
                      >
                        {active && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-white" />
                        )}
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? "text-white" : "text-zinc-500"}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Compact Footer Telemetry */}
          <div className="mt-4 pt-3 border-t border-white/[0.07] px-2 space-y-1 text-[11px] mono-num text-zinc-500">
            <div className="flex items-center justify-between">
              <span>CPU</span>
              <span className="text-zinc-200">{tick ? `${tick.cpu_percent.toFixed(0)}%` : "--"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>RAM</span>
              <span className="text-emerald-400">{tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>MEM</span>
              <span className="text-zinc-300 uppercase text-[10px]">{activeMemoryMode.replace("_", " ")}</span>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#09090B]">
          <div className="flex-1 overflow-y-auto px-6 py-6">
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
                memoryModes={catalog?.memory_modes || []}
                activeMemoryMode={activeMemoryMode}
                onSelectMemoryMode={handleSelectMemoryMode}
                dryRun={dryRun}
                onRefreshHealth={refreshHealth}
                onNavigate={setPage}
                onNotify={notify}
              />
            ) : page === "watchdog" ? (
              <WatchdogPage onNotify={notify} />
            ) : page === "ram" ? (
              <RamPage
                memoryModes={catalog?.memory_modes || []}
                activeMemoryMode={activeMemoryMode}
                onSelectMemoryMode={handleSelectMemoryMode}
                dryRun={dryRun}
                onNotify={notify}
              />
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
                version={snapshot?.version || "3.1.0"}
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
            <div className="h-44 shrink-0 border-t border-white/[0.08] bg-[#060608] flex flex-col">
              <div className="h-7 px-3.5 border-b border-white/[0.06] flex items-center justify-between text-[11px]">
                <span className="font-medium text-zinc-400">Engine Output ({logs.length})</span>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => setLogs([])}
                    className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    onClick={() => setConsoleOpen(false)}
                    className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 mono-num text-[11px] text-zinc-400 space-y-0.5 selectable">
                {logs.length === 0 ? (
                  <div className="text-zinc-600">Waiting for engine events...</div>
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

      {/* In-App Auto-Update Notification Modal */}
      {showUpdateModal && updateInfo && (
        <UpdateModal
          update={updateInfo}
          dryRun={dryRun}
          onClose={() => setShowUpdateModal(false)}
          onSkipVersion={async (ver) => {
            try {
              await rpcCall("update_setting", { key: "last_skipped_version", value: ver });
            } catch {
              // ignore
            }
            setShowUpdateModal(false);
            notify("info", `Versi v${ver} dilewati`, "Kamu tetap bisa update kapan saja lewat tombol di atas.");
          }}
          onNotify={notify}
        />
      )}

      {/* Floating Toasts */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm pointer-events-none">
        {toasts.map((t) => {
          const dot =
            t.type === "success"
              ? "bg-emerald-400"
              : t.type === "error"
              ? "bg-rose-400"
              : t.type === "warning"
              ? "bg-amber-400"
              : "bg-white";
          return (
            <div
              key={t.id}
              className="pointer-events-auto px-3.5 py-2.5 rounded-lg bg-[#141417]/95 border border-white/[0.12] shadow-2xl flex items-start gap-2.5"
            >
              <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${dot}`} />
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-white">{t.title}</div>
                {t.detail && <div className="text-[11px] text-zinc-400 mt-0.5">{t.detail}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default App;
