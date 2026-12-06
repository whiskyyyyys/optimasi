import { useCallback, useEffect, useState } from "react";
import { Download, History, RefreshCw, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { onUpdateProgress, rpcCall, type UpdateProgressPayload } from "../api/rpc";

interface UndoSession {
  path: string;
  name: string;
  timestamp?: string;
  entry_count?: number;
}

interface UpdateInfo {
  current_version: string;
  latest_version: string;
  tag_name: string;
  release_name: string;
  changelog: string;
  asset_name: string;
  asset_size: number;
}

interface BackupUpdatesPageProps {
  version: string;
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

export function BackupUpdatesPage({ version, dryRun, onNotify }: BackupUpdatesPageProps) {
  const [sessions, setSessions] = useState<UndoSession[]>([]);
  const [busy, setBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string>("Click Check for Updates to query GitHub Releases.");
  const [progress, setProgress] = useState<UpdateProgressPayload | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const res = await rpcCall<UndoSession[]>("list_undo_sessions");
      setSessions(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSessions();
    let unlisten: (() => void) | undefined;
    onUpdateProgress((p) => setProgress(p)).then((u) => {
      unlisten = u;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, [loadSessions]);

  const handleRestorePoint = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("create_restore_point", {
        description: "OptimasiWindowsRestorePoint",
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", "System Restore Point", res.message);
    } catch (e) {
      onNotify("error", "Restore point failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleExportReg = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("export_registry", {
        full: false,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", "Registry Backup", res.message);
    } catch (e) {
      onNotify("error", "Registry backup failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRevertSession = async (path: string, name: string) => {
    setBusy(true);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("revert_session", {
        path,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", `Reverted ${name}`, res.message);
    } catch (e) {
      onNotify("error", "Revert failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckUpdate = async () => {
    setBusy(true);
    setUpdateStatus("Checking GitHub Releases...");
    try {
      const res = await rpcCall<{ update: UpdateInfo | null; error: string | null }>("check_update");
      if (res.error) {
        setUpdateStatus(res.error);
        onNotify("warning", "Update Check", res.error);
      } else if (res.update) {
        setUpdateInfo(res.update);
        setUpdateStatus(`New version v${res.update.latest_version} available (${res.update.asset_name}).`);
        onNotify("info", `Update v${res.update.latest_version} Available`, "Ready to download & install.");
      } else {
        setUpdateInfo(null);
        setUpdateStatus(`You are up to date on Optimasi Windows v${version}.`);
        onNotify("success", "Up to Date", `Optimasi Windows v${version} is the latest release.`);
      }
    } catch (e) {
      setUpdateStatus(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleInstallUpdate = async () => {
    setBusy(true);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("download_and_install_update", {
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", "Auto-Updater", res.message);
    } catch (e) {
      onNotify("error", "Update install failed", String(e));
    } finally {
      setBusy(false);
    }
  };

  const pct =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100)) : 0;

  return (
    <div className="space-y-5">
      <div className="pb-3 border-b border-[#1E222B]">
        <h1 className="text-[18px] font-semibold text-[#F8FAFC]">Backup, Undo Sessions & Auto-Updates</h1>
        <p className="text-[12px] text-[#94A3B8] mt-0.5">
          Safety net with Windows Restore Points, Registry snapshots, one-click Undo, and in-app GitHub Releases updater
        </p>
      </div>

      {/* In-App Updater */}
      <div className="rounded-lg bg-[#14171D] border border-[#38BDF8]/35 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-[#38BDF8]" />
              <h2 className="text-[14px] font-semibold text-[#F8FAFC]">In-App GitHub Auto-Updater</h2>
              <span className="mono-num text-[10px] px-1.5 py-0.5 rounded bg-[#0F1115] border border-[#262C38] text-[#94A3B8]">
                Current v{version}
              </span>
            </div>
            <p className="text-[12px] text-[#94A3B8] mt-0.5">{updateStatus}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCheckUpdate}
              disabled={busy}
              className="h-8 px-3 rounded bg-[#1B202A] border border-[#2B3345] hover:border-[#38BDF8]/50 text-[12px] font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Check for Updates
            </button>
            {updateInfo && (
              <button
                onClick={handleInstallUpdate}
                disabled={busy}
                className="h-8 px-3.5 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download & Install v{updateInfo.latest_version}
              </button>
            )}
          </div>
        </div>

        {progress && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] mono-num text-[#94A3B8]">
              <span>Downloading update... {pct}%</span>
              <span>{progress.speed_kbps.toFixed(0)} KB/s</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#0F1115] overflow-hidden">
              <div className="h-full bg-[#38BDF8] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Backup Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F8FAFC]">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              Windows Restore Point
            </div>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              Creates a native Windows System Protection snapshot before major tweaks.
            </p>
          </div>
          <button
            onClick={handleRestorePoint}
            disabled={busy}
            className="h-8 px-3 rounded bg-[#1B202A] border border-[#2B3345] hover:border-[#22C55E]/50 text-[12px] font-medium text-[#E2E8F0] shrink-0 cursor-pointer"
          >
            Create Point
          </button>
        </div>

        <div className="rounded-lg bg-[#14171D] border border-[#1E222B] p-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F8FAFC]">
              <Save className="w-4 h-4 text-[#38BDF8]" />
              Export Registry Backup
            </div>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              Exports key HKLM/HKCU optimization hives to %LOCALAPPDATA%\OptimasiWindows\backups.
            </p>
          </div>
          <button
            onClick={handleExportReg}
            disabled={busy}
            className="h-8 px-3 rounded bg-[#1B202A] border border-[#2B3345] hover:border-[#38BDF8]/50 text-[12px] font-medium text-[#E2E8F0] shrink-0 cursor-pointer"
          >
            Export .REG
          </button>
        </div>
      </div>

      {/* Undo Sessions */}
      <div className="rounded-lg bg-[#14171D] border border-[#1E222B] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1E222B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#38BDF8]" />
            <span className="text-[13px] font-semibold text-[#F8FAFC]">Recorded Undo Sessions ({sessions.length})</span>
          </div>
          <button
            onClick={loadSessions}
            className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
          >
            Refresh
          </button>
        </div>
        <div className="divide-y divide-[#1A1E26] max-h-64 overflow-y-auto">
          {sessions.length === 0 ? (
            <div className="p-4 text-[12px] text-[#64748B]">
              No undo sessions recorded yet. Every live tweak apply automatically creates a reversible snapshot here.
            </div>
          ) : (
            sessions.map((s) => (
              <div key={s.path} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[#E2E8F0] truncate">{s.name}</div>
                  <div className="mono-num text-[11px] text-[#64748B] truncate">{s.path}</div>
                </div>
                <button
                  onClick={() => handleRevertSession(s.path, s.name)}
                  disabled={busy}
                  className="h-7 px-2.5 rounded bg-[#1B202A] border border-[#2B3345] hover:border-[#F59E0B]/50 text-[11px] font-medium text-[#FBBF24] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Revert
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
