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
  Palette,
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
import { UpdateModal } from "./components/UpdateModal";
import { checkNativeUpdate, type AppUpdateInfo } from "./api/updates";
import { AppearancePage } from "./appearance/AppearancePage";
import { useAppearance } from "./appearance/useAppearance";
import { WindowsQuickTweaks } from "./pages/WindowsQuickTweaks";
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
      { id: "quick" as const, label: "Quick Tweaks", icon: Zap },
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
      { id: "appearance" as const, label: "Tampilan", icon: Palette },
    ],
  },
];

const CAT_SUBTITLES: Record<string, string> = {
  "CPU & Power": "Processor, Windows power, and input settings",
  "GPU & Gaming": "Graphics and gaming settings, with device-specific options",
  "Network & DNS": "Network adapter settings, DNS profiles, and latency checks",
  "Privacy & Debloat": "Windows privacy options and optional component settings",
  "RAM & Storage": "Memory management and drive maintenance settings",
  "Services & System": "Windows interface options and system services",
};

type EngineHealth = {
  score: number;
  grade: string;
  passed_count?: number;
  total_count?: number;
  passed?: number;
  total?: number;
  checks: { id: string; label?: string; name?: string; passed: boolean; weight?: number; hint?: string; detail?: string }[];
};

function normalizeHealth(raw: EngineHealth): HealthScoreData {
  const checks = (raw.checks ?? []).map((check) => ({
    id: check.id,
    label: check.label ?? check.name ?? check.id,
    passed: check.passed,
    weight: check.weight ?? 0,
    detail: check.detail ?? check.hint,
  }));
  return {
    score: raw.score, grade: raw.grade, checks,
    passed: raw.passed ?? raw.passed_count ?? checks.filter((check) => check.passed).length,
    total: raw.total ?? raw.total_count ?? checks.length,
  };
}

export function App() {
  const appearance = useAppearance();
  if (typeof window !== "undefined" && window.location.hash === "#hud") {
    return <div className="op-mini-theme"><MiniHud /></div>;
  }
  return <MainApp appearance={appearance} />;
}

function MainApp({ appearance }: { appearance: ReturnType<typeof useAppearance> }) {
  const [page, setPage] = useState<PageId | "appearance" | "quick">("dashboard");
  const [dryRun, setDryRun] = useState(true);
  const [connected, setConnected] = useState(false);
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
      const h = await rpcCall<EngineHealth>("get_health_score");
      setHealth(normalizeHealth(h));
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
        if (!dryRun) setActiveMemoryMode(res.mode);
        notify("success", dryRun ? "Memory mode preview" : `Memory mode: ${modeId.replaceAll("_", " ")}`, res.message);
      } catch (e) {
        notify("error", "Memory mode switch failed", String(e));
      }
    },
    [dryRun, notify]
  );

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    onBackendLog((line) => {
      setLogs((prev) => [...prev.slice(-240), line]);
    }).then((u) => {
      if (disposed) u();
      else unlisten = u;
    }).catch(() => { /* no listener in browser preview */ });

    (async () => {
      try {
        const [snap, cat, hlth, mm] = await Promise.all([
          rpcCall<SystemSnapshot>("get_snapshot"),
          rpcCall<CatalogData>("get_catalog"),
          rpcCall<EngineHealth>("get_health_score"),
          rpcCall<MemoryModeState>("get_memory_mode"),
        ]);
        setSnapshot(snap);
        setCatalog(cat);
        setHealth(normalizeHealth(hlth));
        if (mm?.mode) setActiveMemoryMode(mm.mode);
      } catch (e) {
        notify("error", "Backend connection failed", String(e));
      }

      try {
        const settings = await rpcCall<{ auto_check_updates?: boolean; last_skipped_version?: string }>("get_settings");
        if (disposed || settings.auto_check_updates === false) return;
        const update = await checkNativeUpdate();
        if (!disposed && update) {
          setUpdateInfo(update);
          if (settings.last_skipped_version !== update.latest_version) {
            setShowUpdateModal(true);
            notify(
              "info",
              `Update v${update.latest_version} Tersedia`,
              "Pembaruan bisa dipasang langsung dari Optimasi."
            );
          }
        }
      } catch {
        // offline
      }
    })();

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [notify]);

  useEffect(() => {
    let alive = true;
    let busy = false;
    const poll = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const t = await rpcCall<TelemetryTick>("get_telemetry_tick");
        if (!alive) return;
        setConnected(true);
        setTick(t);
        if (t.memory_mode) setActiveMemoryMode(t.memory_mode);
        setCpuHistory((prev) => [...prev.slice(-29), t.cpu_percent]);
        setRamHistory((prev) => [...prev.slice(-29), t.ram_percent]);
      } catch {
        if (alive) setConnected(false);
      } finally {
        busy = false;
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
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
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
    <div className="op-shell h-screen w-screen flex flex-col overflow-hidden">
      <Titlebar
        version={snapshot?.version ?? ""}
        isAdmin={snapshot?.is_admin}
        dryRun={dryRun}
        onToggleDryRun={() => {
          if (dryRun && !window.confirm("Switch to live mode? Applying an action can change Windows settings. Start with a preview if you are unsure.")) return;
          setDryRun(!dryRun);
          notify("info", dryRun ? "Live mode enabled" : "Preview mode enabled");
        }}
        hudActive={hudActive}
        onToggleHud={handleToggleHud}
        consoleOpen={consoleOpen}
        onToggleConsole={() => setConsoleOpen((c) => !c)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenAppearance={() => { setSearchQuery(""); setPage("appearance"); }}
        updateAvailable={updateInfo?.latest_version || null}
        onOpenUpdates={() => {
          if (updateInfo) setShowUpdateModal(true);
          else setPage("backup");
        }}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Refined Monochrome Sidebar */}
        <aside className="op-sidebar shrink-0 flex flex-col justify-between overflow-y-auto">
          <nav className="space-y-4" aria-label="Tools and settings">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="op-nav-caption">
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
                        className={`op-nav-btn ${active ? "op-nav-btn--active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        aria-label={item.label}
                        title={item.label}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="op-nav-text truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Compact Footer Telemetry */}
          <div className="op-sidebar-foot mono-num space-y-1" aria-label="Quick telemetry">
            <div className="flex items-center justify-between">
              <span>CPU</span>
              <strong>{tick ? `${tick.cpu_percent.toFixed(0)}%` : "--"}</strong>
            </div>
            <div className="flex items-center justify-between">
              <span>RAM</span>
              <strong>{tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}</strong>
            </div>
            <div className="flex items-center justify-between">
              <span>MEM</span>
              <span className="text-zinc-300 uppercase text-[10px]">{activeMemoryMode.replace("_", " ")}</span>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="op-workspace flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="op-scroll flex-1 overflow-y-auto" key={searchQuery.trim() ? "search" : page}>
            <div className="op-route">
            {searchQuery.trim() ? (
              <TweakCategoryView
                category={`Search: "${searchQuery}"`}
                subtitle={`Found ${searchResults.length} matching tweaks across all categories`}
                tweaks={searchResults}
                dryRun={dryRun}
                onNotify={notify}
              />
            ) : page === "appearance" ? (
              <AppearancePage {...appearance} />
            ) : page === "quick" ? (
              <WindowsQuickTweaks />
            ) : page === "dashboard" ? (
              <DashboardPage
                snapshot={snapshot}
                tick={tick}
                cpuHistory={cpuHistory}
                ramHistory={ramHistory}
                health={health}
                presets={presetsList}
                tweaks={catalog?.tweaks ?? []}
                connected={connected}
                memoryModes={catalog?.memory_modes || []}
                activeMemoryMode={activeMemoryMode}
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
                version={snapshot?.version}
                onChecked={(info) => setUpdateInfo(info)}
                onShowUpdate={(info) => {
                  setUpdateInfo(info);
                  setShowUpdateModal(true);
                }}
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
          </div>

          {/* Collapsible Live Log Drawer */}
          {consoleOpen && (
            <div className="op-log h-44 shrink-0 border-t flex flex-col">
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
