import { useEffect, useState } from "react";
import { Flame, Gauge, Leaf, Power, Timer, Zap } from "lucide-react";
import { rpcCall } from "../api/rpc";

interface TimerState {
  coarsest_ms: number;
  finest_ms: number;
  current_ms: number;
  high_res_active: boolean;
  supported: boolean;
  message?: string;
}

interface BoosterTimerPageProps {
  boostActive: boolean;
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

export function BoosterTimerPage({ boostActive, dryRun, onNotify }: BoosterTimerPageProps) {
  const [boosting, setBoosting] = useState(false);
  const [activeBoost, setActiveBoost] = useState(boostActive);
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [thermalBusy, setThermalBusy] = useState<string | null>(null);

  const loadTimer = async () => {
    try {
      const res = await rpcCall<TimerState>("get_timer_resolution");
      setTimer(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setActiveBoost(boostActive);
  }, [boostActive]);

  useEffect(() => {
    loadTimer();
  }, []);

  const handleToggleBoost = async () => {
    setBoosting(true);
    try {
      const res = await rpcCall<{ ok: boolean; active: boolean; message: string }>("toggle_boost", {
        enable: !activeBoost,
        dry_run: dryRun,
      });
      setActiveBoost(res.active);
      onNotify(res.ok ? "success" : "warning", res.active ? "Game Booster Active" : "Booster Restored", res.message);
    } catch (e) {
      onNotify("error", "Game Booster failed", String(e));
    } finally {
      setBoosting(false);
    }
  };

  const handleTimerToggle = async (enable: boolean) => {
    try {
      const res = await rpcCall<TimerState>("set_timer_resolution", {
        enable,
        target_ms: 0.5,
        dry_run: dryRun,
      });
      setTimer(res);
      onNotify("success", enable ? "0.50 ms Timer Enabled" : "Default Timer Restored", res.message);
    } catch (e) {
      onNotify("error", "Timer Resolution failed", String(e));
    }
  };

  const handleThermal = async (mode: "silent" | "balanced" | "performance") => {
    setThermalBusy(mode);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("set_thermal_mode", {
        mode,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", `Thermal Mode: ${mode.toUpperCase()}`, res.message);
    } catch (e) {
      onNotify("error", "Thermal mode failed", String(e));
    } finally {
      setThermalBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="pb-3 border-b border-[#1E222B]">
        <h1 className="text-[18px] font-semibold text-[#F8FAFC]">Game Booster, Thermal & Timer Resolution</h1>
        <p className="text-[12px] text-[#94A3B8] mt-0.5">
          Reversible session booster, laptop CPU thermal governor, and ISLC-style 0.50 ms kernel timer
        </p>
      </div>

      {/* Game Booster Card */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-[14px] font-semibold text-[#F8FAFC]">One-Click Game Booster</h2>
            <span
              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                activeBoost
                  ? "bg-[#22C55E]/10 border-[#22C55E]/30 text-[#4ADE80]"
                  : "bg-[#181C24] border-[#262C38] text-[#94A3B8]"
              }`}
            >
              {activeBoost ? "ACTIVE" : "STANDBY"}
            </span>
          </div>
          <p className="text-[12px] text-[#94A3B8] max-w-xl">
            Temporarily switches to High Performance power plan, pauses non-essential background services
            (SysMain, Spooler, DiagTrack), and trims RAM working sets. One click restores everything.
          </p>
        </div>

        <button
          onClick={handleToggleBoost}
          disabled={boosting}
          className={`h-9 px-4 rounded text-[12px] font-semibold inline-flex items-center gap-2 cursor-pointer ${
            activeBoost
              ? "bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#F87171] hover:bg-[#EF4444]/25"
              : "bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018]"
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          {boosting ? "Working..." : activeBoost ? "Restore Normal Mode" : "Activate Game Booster"}
        </button>
      </div>

      {/* Windows Timer Resolution Controller (0.50 ms ISLC) */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Timer className="w-4 h-4 text-[#F59E0B]" />
              <h2 className="text-[14px] font-semibold text-[#F8FAFC]">
                Windows Timer Resolution Controller (ISLC / NtSetTimerResolution)
              </h2>
            </div>
            <p className="text-[12px] text-[#94A3B8] mt-0.5">
              Lowers Windows kernel sleep granularity from 15.625 ms down to 0.50 ms for tighter frame pacing & lower input lag.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleTimerToggle(true)}
              className="h-8 px-3 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold cursor-pointer"
            >
              Lock 0.50 ms
            </button>
            <button
              onClick={() => handleTimerToggle(false)}
              className="h-8 px-3 rounded bg-[#1B202A] border border-[#2B3345] text-[#CBD5E1] text-[12px] font-medium hover:border-[#3B4458] cursor-pointer"
            >
              Restore Default
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded bg-[#0F1115] border border-[#1E222B] p-3">
            <div className="text-[10px] uppercase text-[#64748B]">Current Resolution</div>
            <div className="mono-num text-[20px] font-semibold text-[#38BDF8] mt-0.5">
              {timer ? `${timer.current_ms.toFixed(3)} ms` : "--"}
            </div>
          </div>
          <div className="rounded bg-[#0F1115] border border-[#1E222B] p-3">
            <div className="text-[10px] uppercase text-[#64748B]">Hardware Finest</div>
            <div className="mono-num text-[20px] font-semibold text-[#4ADE80] mt-0.5">
              {timer ? `${timer.finest_ms.toFixed(3)} ms` : "--"}
            </div>
          </div>
          <div className="rounded bg-[#0F1115] border border-[#1E222B] p-3">
            <div className="text-[10px] uppercase text-[#64748B]">Lock State</div>
            <div className="mono-num text-[20px] font-semibold text-[#F8FAFC] mt-0.5">
              {timer?.high_res_active ? "LOCKED" : "DEFAULT"}
            </div>
          </div>
        </div>
      </div>

      {/* Laptop Thermal Modes */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 space-y-3">
        <h2 className="text-[14px] font-semibold text-[#F8FAFC]">Laptop CPU Thermal & Power Modes</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              id: "silent" as const,
              title: "Silent / Cool",
              desc: "Caps CPU boost & max state to 80% for quiet fans, cool palmrest, and long battery life.",
              icon: Leaf,
              color: "text-[#4ADE80]",
            },
            {
              id: "balanced" as const,
              title: "Balanced Daily",
              desc: "Efficient Aggressive boost on AC, power-saving on battery. Ideal for coding & browsing.",
              icon: Gauge,
              color: "text-[#38BDF8]",
            },
            {
              id: "performance" as const,
              title: "Performance Gaming",
              desc: "100% CPU boost, High Performance plan, active cooling policy for maximum FPS.",
              icon: Flame,
              color: "text-[#F59E0B]",
            },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                disabled={thermalBusy !== null}
                onClick={() => handleThermal(m.id)}
                className="text-left p-3.5 rounded-lg bg-[#0F1115] border border-[#232834] hover:border-[#38BDF8]/50 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${m.color}`} />
                  <span className="text-[13px] font-semibold text-[#F8FAFC]">{m.title}</span>
                </div>
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">{m.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
