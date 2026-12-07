import { useEffect, useState } from "react";
import { ArrowRight, Download, RefreshCw, Sparkles, X } from "lucide-react";
import { onUpdateProgress, quitApp, rpcCall, type UpdateProgressPayload } from "../api/rpc";

export interface AppUpdateInfo {
  current_version: string;
  latest_version: string;
  tag_name: string;
  release_name: string;
  changelog: string;
  asset_name: string;
  asset_size: number;
}

interface UpdateModalProps {
  update: AppUpdateInfo;
  dryRun: boolean;
  onClose: () => void;
  onSkipVersion: (ver: string) => void;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

function fmtSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UpdateModal({
  update,
  dryRun,
  onClose,
  onSkipVersion,
  onNotify,
}: UpdateModalProps) {
  const [installing, setInstalling] = useState(false);
  const [phase, setPhase] = useState<"idle" | "downloading" | "installing">("idle");
  const [progress, setProgress] = useState<UpdateProgressPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    onUpdateProgress((p) => {
      setPhase("downloading");
      setProgress(p);
    }).then((u) => {
      unlisten = u;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleInstallNow = async () => {
    setInstalling(true);
    setError(null);
    setPhase("downloading");
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("download_and_install_update", {
        dry_run: dryRun,
      });
      if (!res.ok) {
        setError(res.message || "Gagal mengunduh update.");
        setInstalling(false);
        setPhase("idle");
        return;
      }
      if (dryRun) {
        onNotify("info", "Dry-Run Auto-Update", res.message);
        setInstalling(false);
        setPhase("idle");
        onClose();
        return;
      }
      setPhase("installing");
      onNotify("success", "Menginstall Update...", "Aplikasi akan restart otomatis dalam beberapa detik.");
      // Give detached NSIS helper script 700ms to spawn, then quit cleanly so files unlock
      setTimeout(() => {
        quitApp();
      }, 700);
    } catch (e) {
      setError(String(e));
      setInstalling(false);
      setPhase("idle");
    }
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#111114] border border-white/[0.12] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-emerald-400">
              <Sparkles className="w-3 h-3" />
              Pembaruan Tersedia
            </div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-white">
              {update.release_name || `Optimasi Windows v${update.latest_version}`}
            </h2>
            <div className="flex items-center gap-2 text-[11px] mono-num text-zinc-400">
              <span className="px-1.5 py-0.5 rounded bg-white/[0.05]">v{update.current_version}</span>
              <ArrowRight className="w-3 h-3 text-zinc-500" />
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                v{update.latest_version}
              </span>
              {update.asset_size > 0 && (
                <span className="text-zinc-500">· {fmtSize(update.asset_size)}</span>
              )}
            </div>
          </div>
          {!installing && (
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Changelog */}
        <div className="px-5 py-4 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Yang Baru di Versi Ini
          </div>
          <div className="max-h-48 overflow-y-auto rounded-lg bg-[#09090B] border border-white/[0.07] p-3.5 text-[12px] text-zinc-300 whitespace-pre-wrap leading-relaxed selectable">
            {update.changelog || "Peningkatan performa, perbaikan bug, dan optimasi terbaru."}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[12px] text-rose-300">
              {error}
            </div>
          )}

          {installing && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] mono-num">
                <span className="text-zinc-300 inline-flex items-center gap-1.5">
                  <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" />
                  {phase === "installing"
                    ? "Menginstall update secara otomatis & me-restart aplikasi..."
                    : `Mengunduh langsung di aplikasi... ${pct}%`}
                </span>
                {progress && phase === "downloading" && (
                  <span className="text-zinc-400">
                    {(progress.speed_kbps / 1024).toFixed(2)} MB/s
                  </span>
                )}
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-white transition-all duration-200"
                  style={{ width: `${phase === "installing" ? 100 : Math.max(4, pct)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#0C0C0E] border-t border-white/[0.07] flex items-center justify-between gap-2">
          <button
            onClick={() => onSkipVersion(update.latest_version)}
            disabled={installing}
            className="text-[11px] text-zinc-500 hover:text-zinc-300 disabled:opacity-40 cursor-pointer"
          >
            Lewati versi ini
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={installing}
              className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] font-medium text-zinc-300 disabled:opacity-40 cursor-pointer"
            >
              Nanti Saja
            </button>
            <button
              onClick={handleInstallNow}
              disabled={installing}
              className="h-8 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[12px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {installing ? "Memproses..." : "Update Sekarang (1-Klik)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
