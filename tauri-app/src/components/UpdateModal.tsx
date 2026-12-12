import { useState } from "react";
import { ArrowRight, Download, RefreshCw, Sparkles, X } from "lucide-react";
import { installNativeUpdate, onUpdateProgress, type AppUpdateInfo, type UpdateProgress } from "../api/updates";

interface UpdateModalProps {
  update: AppUpdateInfo;
  onClose: () => void;
  onSkipVersion: (ver: string) => void;
}

export function UpdateModal({
  update,
  onClose,
  onSkipVersion,
}: UpdateModalProps) {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleInstallNow = async () => {
    setInstalling(true);
    setProgress(null);
    setError(null);
    let unlisten: (() => void) | undefined;
    try {
      unlisten = await onUpdateProgress(setProgress);
      await installNativeUpdate(update.latest_version);
    } catch (e) {
      setError(String(e));
      setInstalling(false);
    } finally {
      unlisten?.();
    }
  };

  const phase = progress?.phase ?? "downloading";
  const pct =
    progress?.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="Pembaruan Optimasi" className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#111114] border border-white/[0.12] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-emerald-400">
              <Sparkles className="w-3 h-3" />
              Pembaruan Tersedia
            </div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-white">
              {`Optimasi Windows v${update.latest_version}`}
            </h2>
            <div className="flex items-center gap-2 text-[11px] mono-num text-zinc-400">
              <span className="px-1.5 py-0.5 rounded bg-white/[0.05]">v{update.current_version}</span>
              <ArrowRight className="w-3 h-3 text-zinc-500" />
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                v{update.latest_version}
              </span>
            </div>
          </div>
          {!installing && (
            <button
              aria-label="Tutup pembaruan"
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
            {update.changelog || "Tidak ada catatan pembaruan untuk versi ini."}
          </div>

          {error && (
            <div role="alert" className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[12px] text-rose-300">
              {error}
            </div>
          )}

          {installing && (
            <div role="status" className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] mono-num">
                <span className="text-zinc-300 inline-flex items-center gap-1.5">
                  <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" />
                  {phase === "installing" ? "Memasang pembaruan. Aplikasi akan dibuka kembali."
                    : phase === "verifying" ? "Memverifikasi tanda tangan pembaruan…"
                    : progress?.total ? `Mengunduh… ${pct}%` : "Menghubungi GitHub / mengunduh…"}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-white transition-all duration-200"
                  style={{ width: `${phase !== "downloading" ? 100 : progress?.total ? pct : 0}%` }}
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
              {installing ? "Memproses..." : "Perbarui & buka kembali"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
