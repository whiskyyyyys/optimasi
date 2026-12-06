import { useEffect, useState } from "react";
import { CheckCircle2, Gamepad2, RotateCcw, Sparkles, Trash2, Zap } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { RecommendedGame, RobloxProfile } from "../types";

interface GameProfilesPageProps {
  robloxProfiles: RobloxProfile[];
  recommendedGames: RecommendedGame[];
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

interface GameStatus {
  roblox_dirs: string[];
  detected_exes: Record<string, string[]>;
}

export function GameProfilesPage({
  robloxProfiles,
  recommendedGames,
  dryRun,
  onNotify,
}: GameProfilesPageProps) {
  const [status, setStatus] = useState<GameStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    rpcCall<GameStatus>("get_game_status")
      .then(setStatus)
      .catch(() => {});
  }, []);

  const applyRoblox = async (key: string, label: string) => {
    setBusy(key);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("apply_roblox_profile", {
        profile_key: key,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", label, res.message);
    } catch (e) {
      onNotify("error", "Roblox FFlags failed", String(e));
    } finally {
      setBusy(null);
    }
  };

  const revertRoblox = async () => {
    setBusy("revert_roblox");
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("revert_roblox_profile", {
        dry_run: dryRun,
      });
      onNotify("info", "Roblox Defaults Restored", res.message);
    } catch (e) {
      onNotify("error", "Revert failed", String(e));
    } finally {
      setBusy(null);
    }
  };

  const cleanCache = async () => {
    setBusy("clean_roblox");
    try {
      const res = await rpcCall<{ deleted: number; freed_mb: number }>("clean_roblox_cache", {
        dry_run: dryRun,
      });
      onNotify("success", "Roblox Cache Cleaned", `Removed ${res.deleted} files (${res.freed_mb} MB freed).`);
    } catch (e) {
      onNotify("error", "Cache clean failed", String(e));
    } finally {
      setBusy(null);
    }
  };

  const boostGame = async (profileId: string, name: string) => {
    setBusy(profileId);
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("boost_game_profile", {
        profile_id: profileId,
        dry_run: dryRun,
      });
      onNotify(res.ok ? "success" : "warning", `Boosted ${name}`, res.message);
    } catch (e) {
      onNotify("error", "Game boost failed", String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="pb-3 border-b border-[#1E222B]">
        <h1 className="text-[18px] font-semibold text-[#F8FAFC]">Game Profiles & Roblox Optimizer</h1>
        <p className="text-[12px] text-[#94A3B8] mt-0.5">
          Tuned specifically for ADVAN 1701 (AMD Ryzen 5 6600H + Radeon 660M RDNA2 iGPU)
        </p>
      </div>

      {/* Roblox Dedicated Optimizer */}
      <div className="rounded-lg bg-[#14171D] border border-[#38BDF8]/35 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#38BDF8]" />
            <span className="text-[14px] font-semibold text-[#F8FAFC]">
              Roblox ClientAppSettings FFlags Optimizer
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={cleanCache}
              disabled={busy !== null}
              className="h-7 px-2.5 rounded bg-[#1B202A] border border-[#2A3140] hover:border-[#38BDF8]/50 text-[11px] text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clean Roblox Cache
            </button>
            <button
              onClick={revertRoblox}
              disabled={busy !== null}
              className="h-7 px-2.5 rounded bg-[#1B202A] border border-[#2A3140] hover:border-[#F59E0B]/50 text-[11px] text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Revert FFlags
            </button>
          </div>
        </div>

        <div className="text-[11px] text-[#94A3B8]">
          Detected Roblox Paths:{" "}
          <span className="mono-num text-[#E2E8F0]">
            {status?.roblox_dirs?.length ? status.roblox_dirs.join(" · ") : "Scanning..."}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {robloxProfiles.map((prof) => (
            <div
              key={prof.key}
              className="p-3 rounded-lg bg-[#0F1115] border border-[#232834] flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-[13px] font-medium text-[#F1F5F9]">{prof.label}</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">
                  {prof.flag_count} FFlags (D3D11 + No PostFx + Shadow Off + High Perf GPU)
                </div>
              </div>
              <button
                onClick={() => applyRoblox(prof.key, prof.label)}
                disabled={busy !== null}
                className="h-8 px-3 rounded bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#081018] text-[12px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {busy === prof.key ? "Applying..." : "Apply"}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Recommended Games Matrix */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Gamepad2 className="w-4 h-4 text-[#38BDF8]" />
          <h2 className="text-[14px] font-semibold text-[#F8FAFC]">
            Recommended Games & Best Settings (Radeon 660M)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recommendedGames.map((g) => {
            const detectedCount = status?.detected_exes?.[g.profile_id]?.length ?? 0;
            return (
              <div
                key={g.profile_id}
                className="rounded-lg bg-[#14171D] border border-[#1E222B] p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-[#F8FAFC]">{g.name}</div>
                      <div className="text-[11px] text-[#64748B]">{g.genre}</div>
                    </div>
                    <span className="mono-num text-[11px] font-semibold px-2 py-0.5 rounded bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#4ADE80] shrink-0">
                      {g.expected_fps}
                    </span>
                  </div>
                  <div className="mt-2.5 text-[11px] text-[#CBD5E1] bg-[#0F1115] border border-[#1E222B] rounded px-2.5 py-2">
                    <span className="text-[#64748B] uppercase text-[9px] font-semibold block mb-0.5">
                      Recommended Graphics
                    </span>
                    {g.best_settings}
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-2">{g.note}</p>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#1A1E26]">
                  {detectedCount > 0 ? (
                    <span className="text-[11px] text-[#4ADE80] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Installed ({detectedCount} exe)
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#64748B]">Ready to configure</span>
                  )}
                  <button
                    onClick={() => boostGame(g.profile_id, g.name)}
                    disabled={busy !== null}
                    className="h-7 px-2.5 rounded bg-[#1B202A] hover:bg-[#252C3A] border border-[#2B3345] text-[11px] font-medium text-[#F1F5F9] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Zap className="w-3 h-3 text-[#38BDF8]" />
                    {busy === g.profile_id ? "Boosting..." : "Boost GPU + CPU"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
