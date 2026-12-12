import { useEffect, useRef, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, Clock3,
  Cpu, Database, Gauge, HardDrive, MemoryStick, Play, RefreshCw, ShieldCheck, X,
} from "lucide-react";
import { rpcCall } from "../api/rpc";
import { ActivityJournal } from "../journal/ActivityJournal";
import { SystemComparison } from "../compare/SystemComparison";
import type { HealthScoreData, MemoryModeItem, PageId, PresetItem, SystemSnapshot, TelemetryTick, TweakItem } from "../types";

interface DashboardPageProps {
  snapshot: SystemSnapshot | null;
  tick: TelemetryTick | null;
  cpuHistory: number[];
  ramHistory: number[];
  health: HealthScoreData | null;
  presets: PresetItem[];
  tweaks: TweakItem[];
  memoryModes: MemoryModeItem[];
  activeMemoryMode: string;
  dryRun: boolean;
  onRefreshHealth: () => void;
  onNavigate: (page: PageId) => void;
  connected: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

function MetricTrack({ value }: { value?: number }) {
  const width = typeof value === "number" && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  return <div className="op-metric-track" aria-hidden="true"><i style={{ width: width + "%" }} /></div>;
}

const fmt = (v: number | undefined, digits = 0, unit = "") =>
  typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(digits)}${unit}` : "—";

function trace(series: number[]) {
  if (series.length < 2 || !series.every(Number.isFinite)) return "";
  return series.map((v, i) => {
    // Leave truthful blank history on the left until the buffer fills.
    const x = 2 + (30 - series.length + i) * 15.71;
    const y = 12 + (100 - Math.min(100, Math.max(0, v))) * 1.09;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function Trend({ cpu, ram }: { cpu: number[]; ram: number[] }) {
  const c = trace(cpu);
  const r = trace(ram);
  return (
    <div className="op-trend">
      <div className="op-scale" aria-hidden="true"><span>100</span><span>50</span><span>0%</span></div>
      <div className="op-plot">
        <svg viewBox="0 0 460 134" preserveAspectRatio="none" role="img" aria-label="Recent CPU and RAM usage history">
          {[12, 66.5, 121].map((y) => <line key={y} x1="0" x2="460" y1={y} y2={y} vectorEffect="non-scaling-stroke" className="op-gridline" />)}
          {c && <polyline points={c} vectorEffect="non-scaling-stroke" className="op-trace op-trace--cpu" />}
          {r && <polyline points={r} vectorEffect="non-scaling-stroke" className="op-trace op-trace--ram" />}
        </svg>
        {!c && !r && <span className="op-plot-empty">Waiting for at least two samples…</span>}
        <div className="op-axis"><span>45 sec ago</span><span>Latest sample</span></div>
      </div>
    </div>
  );
}

export function DashboardPage({
  snapshot, tick, cpuHistory, ramHistory, health, presets, tweaks, memoryModes,
  activeMemoryMode, dryRun, onRefreshHealth, onNavigate, connected, onNotify,
}: DashboardPageProps) {
  const [pending, setPending] = useState<PresetItem | null>(null);
  const [running, setRunning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [auditPending, setAuditPending] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const journalRef = useRef<HTMLElement>(null);

  const selected = pending?.tweak_ids.map((id) => tweaks.find((t) => t.id === id)) ?? [];
  const extraActions = pending?.id === "advan_roblox_gaming" || pending?.id === "advan_1701_brutal";
  const restricted = extraActions || !selected.length || selected.some((t) => t?.risk !== "safe" && t?.risk !== "moderate");
  const demo = presets.find((p) => p.tweak_ids.length &&
    p.tweak_ids.every((id) => tweaks.find((t) => t.id === id)?.risk === "safe"));
  const shortcut = demo ?? presets[0];
  const gpu = snapshot?.gpus?.[0]?.name;
  const mem = memoryModes.find((m) => m.id === activeMemoryMode);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (pending && dialog && !dialog.open) dialog.showModal();
    else if (!pending && dialog?.open) dialog.close();
  }, [pending]);

  async function runPreset(simulate: boolean) {
    if (!pending || running || (!simulate && (dryRun || restricted))) return;
    const item = pending;
    setRunning(true);
    try {
      const r = await rpcCall<{ ok?: boolean; message?: string; succeeded: number; failed: number; skipped?: number }>("run_preset", {
        preset_id: item.id, dry_run: simulate,
      });
      if (r.ok === false) throw new Error(r.message ?? "Preset was not found.");
      if (!Number.isFinite(r.succeeded) || !Number.isFinite(r.failed)) throw new Error("The engine did not return a valid action summary.");
      onNotify(r.failed ? "warning" : "success", simulate ? "Preview finished" : "Preset finished",
        `${item.name}: ${r.succeeded} actions ${simulate ? "simulated" : "applied"}, ${r.failed} failed${r.skipped ? `, ${r.skipped} skipped` : ""}.`);
      if (!simulate) onRefreshHealth();
      setPending(null);
    } catch (e) {
      onNotify("error", simulate ? "Preview failed" : "Preset failed", String(e));
    } finally {
      setRunning(false);
    }
  }

  async function cleanMemory() {
    if (cleaning) return;
    if (!dryRun && !window.confirm("Clean memory now? This can briefly slow open apps.")) return;
    setCleaning(true);
    try {
      const r = await rpcCall<{ summary: string }>("clean_ram_memreduct", { dry_run: dryRun });
      onNotify("success", dryRun ? "Memory clean preview" : "Memory clean finished", r.summary);
    } catch (e) {
      onNotify("error", "Memory clean failed", String(e));
    } finally {
      setCleaning(false);
    }
  }

  async function refreshAudit() {
    if (auditPending) return;
    setAuditPending(true);
    try { await onRefreshHealth(); } finally { setAuditPending(false); }
  }

  function viewJournal() {
    const target = journalRef.current;
    if (!target) return;
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }

  return (
    <div className="op-overview">
      <header className="op-overview-head">
        <div>
          <div className="op-kicker"><span /> 01 / SYSTEM CONTROL</div>
          <h1>Control Center</h1>
          <p className="op-subtitle">
            {snapshot ? [snapshot.cpu.name, gpu, `${fmt(snapshot.ram.total_gb, 1)} GB RAM`].filter(Boolean).join(" · ")
              : "Hardware details appear when the local engine connects."}
          </p>
        </div>
        <div className="op-head-actions">
          <span className={`op-engine ${connected ? "op-engine--connected" : ""}`}><i />{connected ? "Engine connected" : tick ? "Telemetry interrupted" : "Waiting for engine"}</span>
          <button type="button" className="op-btn" onClick={() => onNavigate("games")}>Roblox <ArrowUpRight size={13} /></button>
          <button type="button" className="op-btn" onClick={viewJournal}><Clock3 size={14} /> Activity <ArrowDownRight size={13} /></button>
        </div>
      </header>

      <section className="op-metrics" aria-label="System telemetry">
        <article><div className="op-metric-title"><Cpu size={15} /> Processor</div><div className="op-metric-val">{fmt(tick?.cpu_percent, 1, "%")}</div><small>{snapshot ? `${snapshot.cpu.physical_cores} cores · ${snapshot.cpu.logical_cores} threads` : "Usage"}</small><MetricTrack value={tick?.cpu_percent} /></article>
        <article><div className="op-metric-title"><MemoryStick size={15} /> Memory</div><div className="op-metric-val">{fmt(tick?.ram_percent, 0, "%")}</div><small>{tick ? `${fmt(tick.ram_available_gb, 1)} GB available` : "RAM in use"}</small><MetricTrack value={tick?.ram_percent} /></article>
        <article><div className="op-metric-title"><HardDrive size={15} /> System drive</div><div className="op-metric-val">{fmt(tick?.disk_percent ?? snapshot?.disk_c.percent, 0, "%")}</div><small>{snapshot ? `${fmt(snapshot.disk_c.free_gb)} GB free on C:` : "Storage in use"}</small><MetricTrack value={tick?.disk_percent ?? snapshot?.disk_c.percent} /></article>
        <article><div className="op-metric-title"><Gauge size={15} /> Kernel timer</div><div className="op-metric-val">{fmt(tick?.timer_current_ms, 2)}<span> ms</span></div><small>{tick ? (tick.timer_active ? "Timer lock active" : "Windows managed") : "Waiting for telemetry"}</small></article>
      </section>

      <div className="op-board">
        <section className="op-surface op-board-chart">
          <header className="op-panel-head"><div><h2>Resource trend</h2><p>Last 30 readings, sampled every 1.5 seconds</p></div><Activity size={17} className="op-panel-icon" /></header>
          <Trend cpu={cpuHistory} ram={ramHistory} />
          <div className="op-legend"><span><i className="op-key--cpu" /> CPU</span><span><i className="op-key--ram" /> Memory</span>
            <span className="op-network">↓ {fmt(tick?.net_rx_kbps)} · ↑ {fmt(tick?.net_tx_kbps)} KB/s</span>
          </div>
        </section>

        <section className={`op-surface op-action-card ${dryRun ? "" : "op-action-card--live"}`}>
          <header className="op-panel-head"><div><span className="op-action-label">{dryRun ? "PREVIEW MODE" : "LIVE MODE"}</span><h2>{dryRun ? "Review before applying" : "Changes affect Windows"}</h2></div><ShieldCheck size={20} className="op-panel-icon" /></header>
          <p>{dryRun ? "Inspect and simulate supported presets without applying tweaks. Running background tools are not paused." : "Review the actions and keep a recovery option handy before you apply a preset."}</p>
          <div className="op-action-row">
            <button type="button" className="op-btn op-btn--primary" onClick={() => shortcut && setPending(shortcut)} disabled={!shortcut}><Play size={14} /> Review a preset <ArrowRight size={14} /></button>
            <button type="button" className="op-btn" onClick={() => onNavigate("backup")}>Recovery <ArrowUpRight size={13} /></button>
          </div>
        </section>
      </div>

      <div className="op-board op-board--lower">
        <section className="op-surface">
          <header className="op-panel-head"><div><h2>Optimization presets</h2><p>Check the action list and risk before you run a preset</p></div><Database size={17} className="op-panel-icon" /></header>
          <div className="op-preset-list">
            {!presets.length && <p className="op-note">Presets appear after the catalog connects.</p>}
            {presets.map((p) => <button key={p.id} type="button" className="op-preset" onClick={() => setPending(p)}>
              <span><strong>{p.name}</strong><small>{p.description || p.subtitle || "Inspect this preset"}</small></span>
              <span className="op-preset-meta">{p.tweak_ids.length} {p.tweak_ids.length === 1 ? "tweak" : "tweaks"} <ChevronRight size={14} /></span>
            </button>)}
          </div>
        </section>

        <section className="op-surface">
          <header className="op-panel-head"><div><h2>System check</h2><p>{health ? `${health.passed} of ${health.total} checks passed` : "Run a read-only system check"}</p></div>
            <button type="button" className="op-btn op-btn--icon" onClick={() => void refreshAudit()} disabled={auditPending} aria-label="Refresh system check"><RefreshCw size={15} /></button>
          </header>
          <div className="op-score"><strong>{fmt(health?.score)}</strong><span>/100 {health ? ` · Grade ${health.grade}` : ""}</span></div>
          <div className="op-audit">
            {health?.checks.map((c) => <div key={c.id}><span>{c.label}</span><span className={c.passed ? "op-ok" : "op-warning"}>{c.passed ? "Pass" : "Review"}</span></div>)}
          </div>
        </section>
      </div>

      <section className="op-surface op-memory">
        <header className="op-panel-head"><div><h2>Memory tools</h2><p>{mem ? `Active mode: ${mem.name}` : "Active mode is not reported yet."}</p></div><MemoryStick size={17} className="op-panel-icon" /></header>
        <div className="op-action-row">
          <button type="button" className="op-btn" onClick={() => void cleanMemory()} disabled={cleaning}>
            {cleaning ? "Working…" : dryRun ? "Preview memory clean" : "Clean memory"}
          </button>
          <button type="button" className="op-btn" onClick={() => onNavigate("ram")}>Open memory modes <ArrowUpRight size={13} /></button>
        </div>
      </section>

      <SystemComparison tick={tick} connected={connected} />

      <section ref={journalRef} tabIndex={-1} className="op-journal-host" aria-label="Activity journal"><ActivityJournal /></section>

      <dialog ref={dialogRef} className="op-dialog" aria-labelledby="op-review-title"
        onCancel={(e) => { e.preventDefault(); if (!running) setPending(null); }}>
        {pending && (
          <>
            <header className="op-panel-head">
              <div><span className="op-kicker">PRESET REVIEW</span><h2 id="op-review-title">{pending.name}</h2><p>{pending.description || "Inspect the actions before running this preset."}</p></div>
              <button type="button" className="op-btn op-btn--icon" aria-label="Close preset review" disabled={running} onClick={() => setPending(null)}><X size={16} /></button>
            </header>
            <div className="op-review-items">
              {selected.length ? selected.map((t, i) => <div key={`${pending.tweak_ids[i]}-${i}`}><span>{t?.name ?? "An action is missing from the catalog"}</span><span className={t?.risk === "safe" ? "op-ok" : "op-warning"}>{t?.risk ?? "unknown"}</span></div>)
                : <p>No action details were returned for this preset.</p>}
            </div>
            <p className="op-note">{restricted ? "Contains advanced, extra, or unknown actions. Live apply is not offered here." : dryRun ? "Preview mode is on. No Windows changes will be applied." : "Live apply writes to Windows. Preview first if you are unsure."}</p>
            <footer className="op-action-row">
              <button type="button" className="op-btn op-btn--primary" autoFocus onClick={() => void runPreset(true)} disabled={running}>{running ? "Working…" : "Preview changes"}</button>
              {!dryRun && !restricted && <button type="button" className="op-btn op-btn--danger" onClick={() => void runPreset(false)} disabled={running}>Apply to Windows</button>}
            </footer>
          </>
        )}
      </dialog>
    </div>
  );
}
