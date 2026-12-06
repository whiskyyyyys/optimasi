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
      await rpcCall("clean_ram_deep", { dry_run: false });
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div
      data-tauri-drag-region
      className="w-full h-full p-2.5 rounded-lg bg-[#0B0C0E]/92 border border-[#262C38] flex flex-col justify-between select-none"
    >
      <div data-tauri-drag-region className="flex items-center justify-between">
        <div data-tauri-drag-region className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8]" />
          <span data-tauri-drag-region className="text-[10px] font-semibold tracking-wider uppercase text-[#94A3B8]">
            OPTIMASI HUD
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleQuickClean}
            disabled={cleaning}
            title="Deep Clean RAM"
            className="px-1.5 py-0.5 rounded bg-[#14171D] border border-[#262C38] hover:border-[#38BDF8]/50 text-[10px] text-[#38BDF8] inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-2.5 h-2.5" />
            {cleaning ? "..." : "RAM"}
          </button>
          <button
            onClick={() => getCurrentWindow().close()}
            className="w-4 h-4 rounded flex items-center justify-center text-[#64748B] hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-1">
        <div className="bg-[#14171D] border border-[#1E222B] rounded px-2 py-1.5">
          <div className="flex items-center gap-1 text-[9px] text-[#64748B] uppercase">
            <Cpu className="w-2.5 h-2.5 text-[#38BDF8]" />
            CPU
          </div>
          <div className="mono-num text-[14px] font-semibold text-[#F8FAFC]">
            {tick ? `${tick.cpu_percent.toFixed(0)}%` : "--"}
          </div>
        </div>

        <div className="bg-[#14171D] border border-[#1E222B] rounded px-2 py-1.5">
          <div className="flex items-center gap-1 text-[9px] text-[#64748B] uppercase">
            <MemoryStick className="w-2.5 h-2.5 text-[#22C55E]" />
            RAM
          </div>
          <div className="mono-num text-[14px] font-semibold text-[#F8FAFC]">
            {tick ? `${tick.ram_percent.toFixed(0)}%` : "--"}
          </div>
        </div>

        <div className="bg-[#14171D] border border-[#1E222B] rounded px-2 py-1.5">
          <div className="flex items-center gap-1 text-[9px] text-[#64748B] uppercase">
            <Timer className="w-2.5 h-2.5 text-[#F59E0B]" />
            TIMER
          </div>
          <div className="mono-num text-[13px] font-semibold text-[#F8FAFC]">
            {tick ? `${tick.timer_current_ms.toFixed(1)}ms` : "--"}
          </div>
        </div>
      </div>
    </div>
  );
}
