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
      className="h-10 shrink-0 bg-[#0F1115] border-b border-[#1E222B] flex items-center justify-between px-3 gap-3 select-none"
    >
      {/* Brand & Status */}
      <div data-tauri-drag-region className="flex items-center gap-2.5 min-w-0">
        <div className="w-5 h-5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center">
          <div className="w-2 h-2 rounded-xs bg-[#38BDF8]" />
        </div>
        <span data-tauri-drag-region className="text-[13px] font-semibold tracking-tight text-[#F8FAFC]">
          Optimasi Windows
        </span>
        <span className="mono-num text-[10px] px-1.5 py-0.5 rounded bg-[#181C24] border border-[#262C38] text-[#94A3B8]">
          v{version}
        </span>
        {isAdmin ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#4ADE80]">
            <ShieldCheck className="w-3 h-3" />
            ADMIN
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-[#FBBF24]">
            <ShieldAlert className="w-3 h-3" />
            STANDARD
          </span>
        )}
        {updateAvailable && (
          <button
            onClick={onOpenUpdates}
            className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] hover:bg-[#38BDF8]/25 transition-colors cursor-pointer"
          >
            Update v{updateAvailable} available
          </button>
        )}
      </div>

      {/* Global Search */}
      <div className="flex-1 max-w-xs relative">
        <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search 60+ tweaks..."
          className="w-full h-7 pl-8 pr-2.5 rounded bg-[#14171D] border border-[#232834] text-[12px] text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]/60 transition-colors"
        />
      </div>

      {/* Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={onToggleDryRun}
          title="When enabled, simulates changes without modifying Windows"
          className={`h-7 px-2.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
            dryRun
              ? "bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FBBF24]"
              : "bg-[#14171D] border-[#232834] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#333B4D]"
          }`}
        >
          {dryRun ? "DRY-RUN ON" : "LIVE MODE"}
        </button>

        <button
          onClick={onToggleHud}
          title="Toggle Always-On-Top Mini Telemetry HUD"
          className={`h-7 px-2 rounded text-[11px] font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            hudActive
              ? "bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#38BDF8]"
              : "bg-[#14171D] border-[#232834] text-[#94A3B8] hover:text-[#E2E8F0]"
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          HUD
        </button>

        <button
          onClick={onToggleConsole}
          title="Toggle Output Log Console"
          className={`h-7 px-2 rounded text-[11px] font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            consoleOpen
              ? "bg-[#1E2430] border-[#38BDF8]/40 text-[#E2E8F0]"
              : "bg-[#14171D] border-[#232834] text-[#94A3B8] hover:text-[#E2E8F0]"
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          Log
        </button>

        <div className="w-px h-4 bg-[#1E222B] mx-1" />

        <button
          onClick={() => win.minimize()}
          className="w-7 h-7 rounded flex items-center justify-center text-[#94A3B8] hover:bg-[#1C2029] hover:text-[#F8FAFC] transition-colors cursor-pointer"
          title="Minimize"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          className="w-7 h-7 rounded flex items-center justify-center text-[#94A3B8] hover:bg-[#1C2029] hover:text-[#F8FAFC] transition-colors cursor-pointer"
          title="Maximize"
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => win.close()}
          className="w-7 h-7 rounded flex items-center justify-center text-[#94A3B8] hover:bg-[#EF4444]/80 hover:text-white transition-colors cursor-pointer"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
