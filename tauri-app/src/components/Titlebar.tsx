import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  Minus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  X,
} from "lucide-react";

interface TitlebarProps {
  version: string;
  isAdmin: boolean;
  dryRun: boolean;
  onToggleDryRun: () => void;
  hudActive: boolean;
  onToggleHud: () => void;
  consoleOpen: boolean;
  onToggleConsole: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  updateAvailable: string | null;
  onOpenUpdates: () => void;
}

export function Titlebar({
  version,
  isAdmin,
  dryRun,
  onToggleDryRun,
  hudActive,
  onToggleHud,
  consoleOpen,
  onToggleConsole,
  searchQuery,
  onSearchChange,
  updateAvailable,
  onOpenUpdates,
}: TitlebarProps) {
  const win = getCurrentWindow();

  return (
    <header
      data-tauri-drag-region
      className="h-11 shrink-0 bg-[#09090B] border-b border-white/[0.07] flex items-center justify-between px-3.5 gap-3 select-none"
    >
      {/* Brand */}
      <div data-tauri-drag-region className="flex items-center gap-2.5 min-w-0">
        <div className="w-5 h-5 rounded-md bg-white text-[#09090B] flex items-center justify-center font-bold text-[11px] tracking-tighter">
          O
        </div>
        <span
          data-tauri-drag-region
          className="text-[13px] font-semibold tracking-[-0.02em] text-[#FAFAFA]"
        >
          Optimasi
        </span>
        <span className="mono-num text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-[#A1A1AA]">
          {version}
        </span>
        {isAdmin ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
            <ShieldCheck className="w-3 h-3" />
            Admin
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400">
            <ShieldAlert className="w-3 h-3" />
            Standard
          </span>
        )}
        {updateAvailable && (
          <button
            onClick={onOpenUpdates}
            className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white text-[#09090B] hover:bg-zinc-200 cursor-pointer"
          >
            Update v{updateAvailable}
          </button>
        )}
      </div>

      {/* Command Search */}
      <div className="flex-1 max-w-sm relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search 71 tweaks, brutal, roblox, ram..."
          className="w-full h-7 pl-8.5 pr-3 rounded-md bg-white/[0.04] border border-white/[0.07] text-[12px] text-[#FAFAFA] placeholder:text-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/[0.06]"
        />
      </div>

      {/* Utility Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={onToggleDryRun}
          title="Simulate tweaks safely without modifying Windows"
          className={`h-7 px-2.5 rounded-md text-[11px] font-medium border cursor-pointer ${
            dryRun
              ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
              : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-100 hover:border-white/15"
          }`}
        >
          {dryRun ? "Dry-Run" : "Live"}
        </button>

        <button
          onClick={onToggleHud}
          title="Always-On-Top Mini Telemetry HUD"
          className={`h-7 px-2.5 rounded-md text-[11px] font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
            hudActive
              ? "bg-white text-[#09090B] border-white"
              : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-100 hover:border-white/15"
          }`}
        >
          <Activity className="w-3 h-3" />
          HUD
        </button>

        <button
          onClick={onToggleConsole}
          title="Toggle Output Log"
          className={`h-7 px-2.5 rounded-md text-[11px] font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
            consoleOpen
              ? "bg-white/[0.12] border-white/20 text-white"
              : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-zinc-100 hover:border-white/15"
          }`}
        >
          <Terminal className="w-3 h-3" />
          Log
        </button>

        <div className="w-px h-4 bg-white/[0.08] mx-1" />

        <button
          onClick={() => win.minimize()}
          className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          title="Minimize"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          title="Maximize"
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => win.close()}
          className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:bg-rose-500/85 hover:text-white cursor-pointer"
          title="Minimize to Background Tray (Ultra-Low RAM Mode)"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
