import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Activity, Aperture, Minus, Palette, Search, ShieldCheck, ShieldOff, Square, Terminal, X } from "lucide-react";

interface TitlebarProps {
  version: string;
  isAdmin?: boolean;
  dryRun: boolean;
  onToggleDryRun: () => void;
  hudActive: boolean;
  onToggleHud: () => void;
  consoleOpen: boolean;
  onToggleConsole: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenAppearance: () => void;
  updateAvailable: string | null;
  onOpenUpdates: () => void;
}

export function Titlebar({
  version, isAdmin, dryRun, onToggleDryRun, hudActive, onToggleHud, consoleOpen,
  onToggleConsole, searchQuery, onSearchChange, onOpenAppearance, updateAvailable, onOpenUpdates,
}: TitlebarProps) {
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault(); search.current?.focus(); search.current?.select();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <header data-tauri-drag-region className="op-titlebar">
      <div data-tauri-drag-region className="op-brand">
        <span className="op-brandmark" data-tauri-drag-region><Aperture size={17} /></span>
        <div data-tauri-drag-region><strong data-tauri-drag-region>Optimasi<span> Windows</span></strong><small data-tauri-drag-region>DESKTOP WORKSPACE</small></div>
        {version && <span className="op-version" data-tauri-drag-region>v{version}</span>}
      </div>
      <div className="op-searchwrap">
        <Search size={14} className="op-search-icon" />
        <input ref={search} type="search" aria-label="Search tweaks" value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { onSearchChange(""); e.currentTarget.blur(); } }}
          placeholder="Find a tweak…" />
        <kbd aria-hidden="true">Ctrl K</kbd>
      </div>
      <div className="op-title-actions">
        {updateAvailable && <button type="button" className="op-icon-accent" onClick={onOpenUpdates}>Update {updateAvailable}</button>}
        {typeof isAdmin === "boolean" && <span className="op-admin" title={isAdmin ? "Running as administrator" : "Running as a standard user"}>
          {isAdmin ? <ShieldCheck size={13} /> : <ShieldOff size={13} />} {isAdmin ? "Admin" : "Standard"}
        </span>}
        <button type="button" onClick={onToggleDryRun} className={`op-mode ${dryRun ? "" : "op-mode--live"}`}
          title={dryRun ? "Switch to live mode" : "Switch back to preview mode"} aria-label={dryRun ? "Mode: Preview. Switch to Live" : "Mode: Live. Switch to Preview"}>
          <i /> {dryRun ? "Preview" : "Live"}
        </button>
        <button type="button" className="op-tool" onClick={onToggleHud} title="Toggle mini HUD" aria-label="Toggle mini HUD" aria-pressed={hudActive}><Activity size={15} /></button>
        <button type="button" className="op-tool" onClick={onToggleConsole} title="Toggle engine output" aria-label="Toggle engine output" aria-pressed={consoleOpen}><Terminal size={15} /></button>
        <button type="button" className="op-tool" onClick={onOpenAppearance} title="Tampilan" aria-label="Pengaturan tampilan"><Palette size={15} /></button>
        <div className="op-window-controls">
          <button type="button" className="op-tool" onClick={() => void getCurrentWindow().minimize()} aria-label="Minimize"><Minus size={14} /></button>
          <button type="button" className="op-tool" onClick={() => void getCurrentWindow().toggleMaximize()} aria-label="Maximize or restore"><Square size={12} /></button>
          <button type="button" className="op-tool op-win-close" onClick={() => void getCurrentWindow().close()} aria-label="Close window"><X size={15} /></button>
        </div>
      </div>
    </header>
  );
}
