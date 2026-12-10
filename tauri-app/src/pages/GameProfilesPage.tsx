import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Code2,
  Flame,
  Gamepad2,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { RecommendedGame, RobloxProfile } from "../types";

interface GameProfilesPageProps {
  robloxProfiles: RobloxProfile[];
  recommendedGames: RecommendedGame[];
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

interface StudioOptions {
  fps_cap: number;
  quality_level: number;
  renderer: "d3d11" | "vulkan" | "opengl" | "auto";
  render_kilopixels: number;
  texture_quality: number;
  msaa_off: boolean;
  low_mesh_lod: boolean;
  alt_enter_fullscreen: boolean;
  disable_dpi_scale: boolean;
  stop_grass_motion: boolean;
  smooth_textures_mod: boolean;
  auto_reinject: boolean;
  custom_json: string;
}

interface RobloxStudioStatus {
  options: StudioOptions;
  roblox_dirs: string[];
  injected_paths: string[];
  injected_count: number;
  active_fflags: Record<string, unknown>;
  log_verification?: {
    verified: boolean;
    active_version: string;
    log_name: string;
  };
}

interface GameStatus {
  roblox_dirs: string[];
  detected_exes: Record<string, string[]>;
}

const DEFAULT_OPTS: StudioOptions = {
  fps_cap: 240,
  quality_level: 3,
  renderer: "d3d11",
  render_kilopixels: 921,
  texture_quality: 1,
  msaa_off: true,
  low_mesh_lod: true,
  alt_enter_fullscreen: true,
  disable_dpi_scale: true,
  stop_grass_motion: true,
  smooth_textures_mod: false,
  auto_reinject: true,
  custom_json: "{}",
};

const QUICK_STUDIO_PRESETS: {
  id: string;
  label: string;
  tag: string;
  desc: string;
  opts: Partial<StudioOptions>;
}[] = [
  {
    id: "smooth_660m",
    label: "Smooth 120–240 FPS (ADVAN 1701)",
    tag: "BALANCED",
    desc: "Native Res · D3D11 · MSAA Off · Low Mesh LOD · Tex Low",
    opts: {
      fps_cap: 240,
      renderer: "d3d11",
      render_kilopixels: 0,
      texture_quality: 1,
      msaa_off: true,
      low_mesh_lod: true,
      alt_enter_fullscreen: true,
      disable_dpi_scale: true,
      stop_grass_motion: true,
      smooth_textures_mod: false,
    },
  },
  {
    id: "competitive_pvp",
    label: "Competitive 720p Boost (Blox Fruits)",
    tag: "HIGH FPS",
    desc: "720p Scale (921kp) · MSAA Off · LOD 0 · Tex Potato · 240 Cap",
    opts: {
      fps_cap: 240,
      renderer: "d3d11",
      render_kilopixels: 921,
      texture_quality: 0,
      msaa_off: true,
      low_mesh_lod: true,
      alt_enter_fullscreen: true,
      disable_dpi_scale: true,
      stop_grass_motion: true,
      smooth_textures_mod: false,
    },
  },
  {
    id: "ultra_potato",
    label: "Ultra Brutal Potato + Smooth Plastic",
    tag: "MAX FPS",
    desc: "540p Scale (480kp) · Hapus Tekstur Material · MSAA Off · LOD 0",
    opts: {
      fps_cap: 240,
      renderer: "d3d11",
      render_kilopixels: 480,
      texture_quality: 0,
      msaa_off: true,
      low_mesh_lod: true,
      alt_enter_fullscreen: true,
      disable_dpi_scale: true,
      stop_grass_motion: true,
      smooth_textures_mod: true,
    },
  },
];

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
  highlight,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  highlight?: boolean;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.025] ${
        highlight ? "bg-emerald-500/[0.04]" : ""
      }`}
    >
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-white">{label}</div>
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

export function GameProfilesPage({
  recommendedGames,
  dryRun,
  onNotify,
}: GameProfilesPageProps) {
  const [status, setStatus] = useState<GameStatus | null>(null);
  const [studio, setStudio] = useState<RobloxStudioStatus | null>(null);
  const [opts, setOpts] = useState<StudioOptions>(DEFAULT_OPTS);
  const [showRawJson, setShowRawJson] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [gs, st] = await Promise.all([
        rpcCall<GameStatus>("get_game_status"),
        rpcCall<RobloxStudioStatus>("get_roblox_studio"),
      ]);
      setStatus(gs);
      setStudio(st);
      if (st?.options) {
        setOpts({ ...DEFAULT_OPTS, ...st.options });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleInject = async (overrideOpts?: StudioOptions) => {
    const payload = overrideOpts || opts;
    try {
      const parsed = JSON.parse(payload.custom_json || "{}");
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        onNotify("error", "JSON tidak valid", "Custom FFlags harus berupa object JSON: { ... }");
        return;
      }
    } catch (e) {
      onNotify("error", "Format JSON salah", String(e));
      return;
    }

    setBusy("inject");
    try {
      const res = await rpcCall<{ ok: boolean; message: string; injected_count: number }>(
        "inject_roblox_studio",
        { options: payload, dry_run: dryRun }
      );
      onNotify(res.ok ? "success" : "warning", "Roblox FFlag Injector", res.message);
      await loadAll();
    } catch (e) {
      onNotify("error", "Inject FFlags gagal", String(e));
    } finally {
      setBusy(null);
    }
  };

  const handleApplyQuickPreset = async (preset: (typeof QUICK_STUDIO_PRESETS)[number]) => {
    const next: StudioOptions = { ...opts, ...preset.opts };
    setOpts(next);
    await handleInject(next);
  };

  const revertRoblox = async () => {
    setBusy("revert_roblox");
    try {
      const res = await rpcCall<{ ok: boolean; message: string }>("revert_roblox_profile", {
        dry_run: dryRun,
      });
      onNotify("info", "Roblox Defaults Restored", res.message);
      await loadAll();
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
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-400">
            100% 2026 Roblox Official Allowlist · Native XML FPS Cap · Tanpa Bloxstrap
          </div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-white mt-0.5">
            Roblox FFlag Studio &amp; Game Profiles
          </h1>
          <p className="text-[12px] text-zinc-400 mt-0.5">
            Hanya menggunakan FastFlag yang 100% lolos Allowlist Roblox 2026 + Native FramerateCap + Smooth Plastic Mod
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={cleanCache}
            disabled={busy !== null}
            className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[12px] font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clean Cache
          </button>
          <button
            onClick={revertRoblox}
            disabled={busy !== null}
            className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[12px] font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default
          </button>
          <button
            onClick={() => handleInject()}
            disabled={busy !== null}
            className="h-8 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Flame className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
            {busy === "inject" ? "Injecting..." : "Inject & Terapkan"}
          </button>
        </div>
      </div>

      {/* Important Info Banner */}
      <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] px-4 py-3 flex items-start gap-2.5 text-[12px] text-zinc-300">
        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">Penting:</span> Tutup &amp; buka ulang Roblox setelah klik{" "}
          <span className="text-white font-medium">Inject &amp; Terapkan</span>. Semua opsi di bawah ini{" "}
          <span className="text-emerald-400 font-medium">100% lolos Allowlist Roblox 2026</span> (flag lama seperti
          Gray Sky / DisablePostFx sudah diblokir permanen oleh Roblox). Untuk efek paling kerasa langsung, coba{" "}
          <span className="text-white font-medium">Render Scale 720p/540p</span> +{" "}
          <span className="text-white font-medium">Smooth Plastic Texture Mod</span> +{" "}
          <span className="text-white font-medium">Alt+Enter Fullscreen</span>!
        </div>
      </div>

      {/* Live Official Roblox Detection Bar */}
      <div className="rounded-xl bg-[#111114] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${
              studio && studio.injected_count > 0 ? "text-emerald-400" : "text-zinc-500"
            }`}
          />
          <div className="min-w-0">
            <div className="text-[11px] text-zinc-500">Official Roblox Path</div>
            <div className="mono-num text-[12px] text-zinc-200 truncate">
              {studio?.roblox_dirs?.length
                ? studio.roblox_dirs.join(" · ")
                : "Belum terdeteksi (buka Roblox sekali)"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {studio?.log_verification?.verified && (
            <span className="mono-num text-[11px] font-semibold px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300">
              Roblox Log Verified ({studio.log_verification.active_version || "Loaded"})
            </span>
          )}
          <span
            className={`mono-num text-[11px] font-semibold px-2.5 py-1 rounded-md ${
              studio && studio.injected_count > 0
                ? "bg-white/[0.08] text-white"
                : "bg-white/[0.05] text-zinc-400"
            }`}
          >
            {studio && studio.injected_count > 0
              ? `${studio.injected_count} Allowlist Flags Active`
              : "Default (Not Injected)"}
          </span>
        </div>
      </div>

      {/* 1-Click Quick FFlag Presets */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {QUICK_STUDIO_PRESETS.map((p) => (
          <button
            key={p.id}
            disabled={busy !== null}
            onClick={() => handleApplyQuickPreset(p)}
            className="text-left p-3.5 rounded-xl bg-[#111114] border border-white/[0.07] hover:border-white/25 hover:bg-white/[0.03] cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-white inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
                {p.label}
              </span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-200">
                {p.tag}
              </span>
            </div>
            <div className="mono-num text-[11px] text-zinc-500">{p.desc}</div>
          </button>
        ))}
      </div>

      {/* Visual FFlag Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Core Selectors */}
        <div className="lg:col-span-6 rounded-xl bg-[#111114] border border-white/[0.07] p-4 space-y-4">
          <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            Verified Allowlist Graphics &amp; FPS
          </div>

          {/* Native XML FPS Cap */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-zinc-200">
              Native FPS Cap (GlobalBasicSettings_13.xml)
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {[60, 120, 144, 240].map((fps) => (
                <button
                  key={fps}
                  onClick={() => setOpts((o) => ({ ...o, fps_cap: fps }))}
                  className={`h-8 rounded-lg mono-num text-[12px] font-semibold border cursor-pointer ${
                    opts.fps_cap === fps
                      ? "bg-white text-[#09090B] border-white"
                      : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white"
                  }`}
                >
                  {fps} FPS
                </button>
              ))}
            </div>
          </div>

          {/* Dynamic Render Scale (KiloPixels — HUGE visible FPS boost!) */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-zinc-200">
              Render Resolution Scale (DFIntDebugDynamicRenderKiloPixels)
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                [0, "Native"],
                [1440, "900p"],
                [921, "720p Fast"],
                [480, "540p Max"],
              ].map(([val, lbl]) => (
                <button
                  key={String(val)}
                  onClick={() => setOpts((o) => ({ ...o, render_kilopixels: Number(val) }))}
                  className={`h-8 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    opts.render_kilopixels === val
                      ? "bg-white text-[#09090B] border-white font-semibold"
                      : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Renderer */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-zinc-200">Graphics API (Renderer)</label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  ["d3d11", "D3D11"],
                  ["vulkan", "Vulkan"],
                  ["opengl", "OpenGL"],
                  ["auto", "Auto"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  onClick={() => setOpts((o) => ({ ...o, renderer: val }))}
                  className={`h-8 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    opts.renderer === val
                      ? "bg-white text-[#09090B] border-white font-semibold"
                      : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Texture Quality */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-zinc-200">Texture Quality Override</label>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                [0, "Potato"],
                [1, "Low"],
                [2, "Med"],
                [3, "High"],
                [-1, "Auto"],
              ].map(([val, lbl]) => (
                <button
                  key={String(val)}
                  onClick={() => setOpts((o) => ({ ...o, texture_quality: Number(val) }))}
                  className={`h-8 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    opts.texture_quality === val
                      ? "bg-white text-[#09090B] border-white font-semibold"
                      : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Feature Switches */}
        <div className="lg:col-span-6 rounded-xl bg-[#111114] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden flex flex-col justify-between">
          <ToggleRow
            label="Smooth Plastic Texture Mod (Langsung Terlihat!)"
            desc="Pindahkan tekstur PBR berat ke backup agar map jadi mulus & FPS melonjak (1-klik Reset)"
            checked={opts.smooth_textures_mod}
            onChange={(v) => setOpts((o) => ({ ...o, smooth_textures_mod: v }))}
            highlight
          />
          <ToggleRow
            label="Force MSAA Anti-Aliasing OFF (0x)"
            desc="FIntDebugForceMSAASamples=0 — hemat beban GPU Radeon 660M secara langsung"
            checked={opts.msaa_off}
            onChange={(v) => setOpts((o) => ({ ...o, msaa_off: v }))}
          />
          <ToggleRow
            label="Lowest Mesh / Geometry LOD (CSG LOD=0)"
            desc="Sederhanakan poligon jarak jauh di map berat seperti Blox Fruits"
            checked={opts.low_mesh_lod}
            onChange={(v) => setOpts((o) => ({ ...o, low_mesh_lod: v }))}
          />
          <ToggleRow
            label="True Exclusive Fullscreen (Alt+Enter)"
            desc="Aktifkan mode Fullscreen eksklusif via Alt+Enter untuk input lag terendah"
            checked={opts.alt_enter_fullscreen}
            onChange={(v) => setOpts((o) => ({ ...o, alt_enter_fullscreen: v }))}
          />
          <ToggleRow
            label="Disable DPI Scaling & Grass Motion"
            desc="Matikan scaling blur Windows 125% & hentikan animasi gerak rumput"
            checked={opts.disable_dpi_scale && opts.stop_grass_motion}
            onChange={(v) =>
              setOpts((o) => ({ ...o, disable_dpi_scale: v, stop_grass_motion: v }))
            }
          />
          <ToggleRow
            label="Auto-Reinject Saat Roblox Update"
            desc="Pengganti Bloxstrap: otomatis pasang ulang FFlags tiap Roblox update versi baru"
            checked={opts.auto_reinject}
            onChange={(v) => setOpts((o) => ({ ...o, auto_reinject: v }))}
          />
        </div>
      </div>

      {/* Collapsible Custom Raw JSON FFlags Editor */}
      <div className="rounded-xl bg-[#111114] border border-white/[0.07] overflow-hidden">
        <button
          onClick={() => setShowRawJson((s) => !s)}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.025] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-zinc-400" />
            <span className="text-[13px] font-semibold text-white">
              Custom Raw FFlags JSON (Opsional / Pro)
            </span>
          </div>
          <span className="text-[11px] text-zinc-500">{showRawJson ? "Hide" : "Expand"}</span>
        </button>
        {showRawJson && (
          <div className="px-4 pb-4 space-y-2 border-t border-white/[0.06] pt-3">
            <p className="text-[11px] text-zinc-400">
              Tempel FFlags Allowlist tambahan dalam format JSON object:
            </p>
            <textarea
              value={opts.custom_json}
              onChange={(e) => setOpts((o) => ({ ...o, custom_json: e.target.value }))}
              rows={4}
              spellCheck={false}
              className="w-full rounded-lg bg-[#09090B] border border-white/[0.08] p-3 mono-num text-[12px] text-zinc-200 focus:outline-none focus:border-white/25 selectable"
              placeholder='{"DFIntDebugDynamicRenderKiloPixels": 921}'
            />
          </div>
        )}
      </div>

      {/* Recommended Games Matrix */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center gap-2">
          <Gamepad2 className="w-4 h-4 text-zinc-300" />
          <h2 className="text-[14px] font-semibold text-white">
            Recommended Games &amp; Best Settings (ADVAN 1701 · Radeon 660M)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recommendedGames.map((g) => {
            const detectedCount = status?.detected_exes?.[g.profile_id]?.length ?? 0;
            return (
              <div
                key={g.profile_id}
                className="rounded-xl bg-[#111114] border border-white/[0.07] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-white">{g.name}</div>
                      <div className="text-[11px] text-zinc-500">{g.genre}</div>
                    </div>
                    <span className="mono-num text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 shrink-0">
                      {g.expected_fps}
                    </span>
                  </div>
                  <div className="mt-2.5 text-[11px] text-zinc-300 bg-white/[0.025] border border-white/[0.06] rounded-lg px-3 py-2">
                    <span className="text-zinc-500 uppercase text-[9px] font-semibold block mb-0.5">
                      Recommended Graphics
                    </span>
                    {g.best_settings}
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-2">{g.note}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                  {detectedCount > 0 ? (
                    <span className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Installed ({detectedCount} exe)
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-500">Ready to configure</span>
                  )}
                  <button
                    onClick={() => boostGame(g.profile_id, g.name)}
                    disabled={busy !== null}
                    className="h-7 px-3 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-medium text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Zap className="w-3 h-3" />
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
