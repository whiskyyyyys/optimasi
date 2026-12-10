import { useCallback, useEffect, useState } from "react";
import {
  Cpu,
  Flame,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import { rpcCall } from "../api/rpc";

interface ManagedProc {
  pid: number;
  name: string;
  state: "boosted" | "throttled";
  cores_assigned: number;
  total_cores: number;
  ram_mb: number;
}

interface WatchdogStatus {
  enabled: boolean;
  park_bg_cores: boolean;
  enable_eco_qos: boolean;
  trim_bg_ram: boolean;
  aggressive_low: boolean;
  cpu_count: number;
  bg_cores_count: number;
  foreground_pid: number | null;
  foreground_name: string;
  foreground_is_game: boolean;
  boosted_count: number;
  throttled_count: number;
  total_boosts: number;
  total_throttles: number;
  managed_processes: ManagedProc[];
  protected_recording: string[];
  protected_chat: string[];
  protected_services_count: number;
  custom_protected: string[];
}

interface WatchdogPageProps {
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

function SwitchRow({
  title,
  desc,
  checked,
  onToggle,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      onClick={onToggle}
      className="px-4 py-3 flex items-center justify-between gap-4 cursor-pointer hover:bg-white/[0.025]"
    >
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-white">{title}</div>
        <div className="text-[11px] text-zinc-500">{desc}</div>
      </div>
      <div
        className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
          checked ? "bg-white" : "bg-white/[0.12]"
        }`}
      >
        <div
          className={`w-4 h-4 rounded-full transition-transform ${
            checked ? "translate-x-4 bg-[#09090B]" : "translate-x-0 bg-zinc-400"
          }`}
        />
      </div>
    </div>
  );
}

export function WatchdogPage({ onNotify }: WatchdogPageProps) {
  const [status, setStatus] = useState<WatchdogStatus | null>(null);
  const [newExe, setNewExe] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await rpcCall<WatchdogStatus>("get_watchdog_status");
      setStatus(res);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [refresh]);

  const updateConfig = async (patch: Record<string, unknown>, label?: string) => {
    setBusy(true);
    try {
      const res = await rpcCall<WatchdogStatus>("configure_watchdog", { options: patch });
      setStatus(res);
      if (label) {
        onNotify(res.enabled ? "success" : "info", label, res.enabled ? "Priority Watchdog aktif di background." : "Semua proses dikembalikan ke normal.");
      }
    } catch (e) {
      onNotify("error", "Watchdog error", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleAddProtected = async () => {
    const clean = newExe.trim();
    if (!clean) return;
    try {
      const res = await rpcCall<WatchdogStatus>("watchdog_add_protected", { exe_name: clean });
      setStatus(res);
      setNewExe("");
      onNotify("success", "Ditambahkan ke Proteksi", `${clean} tidak akan di-throttle saat di background.`);
    } catch (e) {
      onNotify("error", "Gagal menambah proteksi", String(e));
    }
  };

  const handleRemoveProtected = async (exe: string) => {
    try {
      const res = await rpcCall<WatchdogStatus>("watchdog_remove_protected", { exe_name: exe });
      setStatus(res);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header + Master Toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-400">
            Exclusive Real-Time Process Governor · CPU · Core Affinity · I/O · EcoQoS
          </div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-white mt-0.5">
            Priority Watchdog
          </h1>
          <p className="text-[12px] text-zinc-400 mt-0.5">
            Otomatis naikkan game aktif ke HIGH + semua core &amp; turunkan aplikasi latar belakang ke LOW + EcoQoS + 1–2 core
          </p>
        </div>

        <button
          disabled={busy || !status}
          onClick={() =>
            updateConfig(
              { enabled: !(status?.enabled ?? false) },
              !(status?.enabled ?? false) ? "Priority Watchdog Aktif" : "Priority Watchdog Dimatikan"
            )
          }
          className={`h-9 px-4 rounded-lg text-[12px] font-semibold inline-flex items-center gap-2 cursor-pointer ${
            status?.enabled
              ? "bg-emerald-500 hover:bg-emerald-400 text-[#05180B]"
              : "bg-white hover:bg-zinc-200 text-[#09090B]"
          }`}
        >
          <Zap className="w-3.5 h-3.5 fill-current" />
          {status?.enabled ? "Watchdog ACTIVE (Klik untuk Matikan)" : "Aktifkan Priority Watchdog"}
        </button>
      </div>

      {/* Live Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.07] rounded-xl bg-[#111114] border border-white/[0.07]">
        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Active Foreground</div>
          <div className="text-[15px] font-semibold text-white mt-1 truncate">
            {status?.foreground_name || "Scanning..."}
          </div>
          <div className="text-[11px] text-emerald-400 mt-0.5">
            {status?.enabled
              ? `HIGH CPU · ALL ${status.cpu_count} Cores`
              : "Standby (Watchdog Off)"}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Background Throttled</div>
          <div className="mono-num text-[24px] font-semibold text-white mt-1">
            {status ? status.throttled_count : 0}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">
            Pinned to {status?.bg_cores_count ?? 2}/{status?.cpu_count ?? 12} cores
          </div>
        </div>

        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Total Actions</div>
          <div className="mono-num text-[24px] font-semibold text-emerald-400 mt-1">
            {status ? status.total_boosts + status.total_throttles : 0}
          </div>
          <div className="mono-num text-[11px] text-zinc-500 mt-0.5">
            {status ? `${status.total_boosts} boosts · ${status.total_throttles} throttles` : ""}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">Protected Apps</div>
          <div className="mono-num text-[24px] font-semibold text-white mt-1">
            {status
              ? status.protected_recording.length +
                status.protected_chat.length +
                status.protected_services_count +
                status.custom_protected.length
              : "--"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Recording · Chat · Services</div>
        </div>
      </div>

      {/* Watchdog Engine Controls + Protection Whitelist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-xl bg-[#111114] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
          <div className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400 flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5" />
            Governor Modules
          </div>
          <SwitchRow
            title="Matikan Core Utama untuk Aplikasi Background"
            desc={`Aplikasi background dikunci ke ${status?.bg_cores_count ?? 2} core terakhir — ${
              (status?.cpu_count ?? 12) - (status?.bg_cores_count ?? 2)
            } core utama bebas 100% untuk game!`}
            checked={status?.park_bg_cores ?? true}
            onToggle={() => updateConfig({ park_bg_cores: !(status?.park_bg_cores ?? true) })}
          />
          <SwitchRow
            title="Windows EcoQoS Power Throttling (Background)"
            desc="Paksa aplikasi latar belakang berjalan di mode efisiensi daya rendah & otomatis mati saat dibuka lagi"
            checked={status?.enable_eco_qos ?? true}
            onToggle={() => updateConfig({ enable_eco_qos: !(status?.enable_eco_qos ?? true) })}
          />
          <SwitchRow
            title="Aggressive Low Priority (IDLE + Very Low I/O)"
            desc="Taruh aplikasi background di antrean CPU & SSD paling belakang agar zero stutter"
            checked={status?.aggressive_low ?? true}
            onToggle={() => updateConfig({ aggressive_low: !(status?.aggressive_low ?? true) })}
          />
          <SwitchRow
            title="Auto-Trim RAM Aplikasi Background"
            desc="Lepas RAM working-set aplikasi yang ditinggal di latar belakang"
            checked={status?.trim_bg_ram ?? true}
            onToggle={() => updateConfig({ trim_bg_ram: !(status?.trim_bg_ram ?? true) })}
          />
        </div>

        {/* Protection Whitelist */}
        <div className="lg:col-span-6 rounded-xl bg-[#111114] border border-white/[0.07] p-4 space-y-3.5">
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Proteksi Otomatis (Tidak Pernah Di-Throttle)
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
              <div className="font-semibold text-white">Recording</div>
              <div className="text-zinc-500 mt-0.5">OBS, Medal, Bandicam, Radeon ReLive</div>
            </div>
            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
              <div className="font-semibold text-white">Chat &amp; Voice</div>
              <div className="text-zinc-500 mt-0.5">Discord, WhatsApp, Telegram, Zoom</div>
            </div>
            <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
              <div className="font-semibold text-white">Services &amp; Audio</div>
              <div className="text-zinc-500 mt-0.5">audiodg, dwm, Vanguard, EAC, Windows</div>
            </div>
          </div>

          {/* Custom Protected Input */}
          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-medium text-zinc-300">Tambah Proteksi Aplikasi Sendiri (.exe)</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newExe}
                onChange={(e) => setNewExe(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddProtected()}
                placeholder="Contoh: spotify.exe"
                className="flex-1 h-8 px-3 rounded-lg bg-[#09090B] border border-white/[0.09] text-[12px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
              />
              <button
                onClick={handleAddProtected}
                className="h-8 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Protect
              </button>
            </div>
            {status && status.custom_protected.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {status.custom_protected.map((exe) => (
                  <span
                    key={exe}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[11px] mono-num text-emerald-300"
                  >
                    <Shield className="w-2.5 h-2.5" />
                    {exe}
                    <button
                      onClick={() => handleRemoveProtected(exe)}
                      className="text-emerald-400/70 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Governed Processes Table */}
      <div className="rounded-xl bg-[#111114] border border-white/[0.07] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-emerald-400" />
            <span className="text-[13px] font-semibold text-white">
              Live Watchdog Activity ({status?.managed_processes.length ?? 0} proses dikelola)
            </span>
          </div>
          <button
            onClick={refresh}
            className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0D0D10] sticky top-0 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-2.5 px-4">Application</th>
                <th className="py-2.5 px-3">PID</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">CPU Cores</th>
                <th className="py-2.5 px-4 text-right">RAM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[12px]">
              {!status?.enabled ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-zinc-500">
                    Klik <span className="text-white font-medium">Aktifkan Priority Watchdog</span> di atas untuk mulai mengatur prioritas CPU, Core, I/O &amp; EcoQoS secara otomatis.
                  </td>
                </tr>
              ) : status.managed_processes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-zinc-500">
                    Memantau proses aktif &amp; latar belakang...
                  </td>
                </tr>
              ) : (
                status.managed_processes.map((p) => (
                  <tr key={p.pid} className="hover:bg-white/[0.025]">
                    <td className="py-2 px-4 font-medium text-zinc-200">{p.name}</td>
                    <td className="py-2 px-3 mono-num text-zinc-500">{p.pid}</td>
                    <td className="py-2 px-3">
                      {p.state === "boosted" ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                          BOOSTED · HIGH
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          THROTTLED · LOW + EcoQoS
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 mono-num text-zinc-300">
                      {p.cores_assigned} / {p.total_cores} cores
                    </td>
                    <td className="py-2 px-4 mono-num text-right text-zinc-400">
                      {p.ram_mb.toFixed(1)} MB
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
