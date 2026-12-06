import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Cpu, MemoryStick, Timer, Trash2, X } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { TelemetryTick } from "../types";

export function MiniHud() {
  const [tick, setTick] = useState<TelemetryTick | null>(null);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    document.body.classList.add("hud-mode");
    let alive = true;
    const poll = async () => {
      try {
        const res = await rpcCall<TelemetryTick>("get_telemetry_tick");
        if (alive) setTick(res);
      } catch {
        // ignore transient poll errors
      }
    };
    poll();
    const timer = setInterval(poll, 1200);
    return () => {
      alive = false;
      clearInterval(timer);
      document.body.classList.remove("hud-mode");
    };
  }, []);

  const handleQuickClean = async () => {
    if (cleaning) return;
    setCleaning(true);
    try {
      await rpcCall("clean_ram_memreduct", { dry_run: false });
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div
      data-tauri-drag-region
      className="w-full h-full p-2.5 rounded-xl bg-[#09090B]/94 border border-white/[0.12] flex flex-col justify-between select-none"
    >
      <div data-tauri-drag-region className="flex items-center justify-between">
        <div data-tauri-drag-region className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span
            data-tauri-drag-region
            className="text-[10px] font-semibold tracking-wider uppercase text-zinc-400"
          >
            OPTIMASI HUD
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleQuickClean}
            disabled={cleaning}
            title="MemReduct 6-Stage Clean"
            className="px-2 py-0.5 rounded bg-white text-[#09090B] hover:bg-zinc-200 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-2.5 h-2.5" />
            {cleaning ? "..." : "Purge"}
          </button>
          <button
            onClick={() => getCurrentWindow().close()}
            className="w-4 h-4 rounded flex items-center justify-center text-zinc-500 hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-white/[0.08] bg-white/[0.03] rounded-lg border border-white/[0.06] py-1.5">
        <div className="px-2">
          <div className="flex items-center gap-1 text-[9px] text-zinc-500 uppercase">
            <Cpu className="w-2.5 h-2.5 text-zinc-300" />
            CPU
          </div>
          <div className="mono-num text-[14px] font-semibold text-white">
            {tick ? `${tick.cpu_percent.toFixed(0)}%` : "--"}
          </div>
        </div>

        <div className="px-2">
          <div className="flex items-center gap-1 text-[9px] text-zinc-500 uppercase">
            <MemoryStick className="w-2.5 h-2.5 text-emerald-400" />
            RAM
          </div>
          <div className="mono-num text-[14px] font-semibold text-white">
            {tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}
          </div>
        </div>

        <div className="px-2">
          <div className="flex items-center gap-1 text-[9px] text-zinc-500 uppercase">
            <Timer className="w-2.5 h-2.5 text-amber-400" />
            TMR
          </div>
          <div className="mono-num text-[13px] font-semibold text-white">
            {tick ? `${tick.timer_current_ms.toFixed(1)}ms` : "--"}
          </div>
        </div>
      </div>
    </div>
  );
}
