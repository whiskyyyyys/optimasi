import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, CircleAlert, FileCheck2, Gamepad2, Info, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import { rpcCall } from "../api/rpc";
import type { RecommendedGame } from "../types";

interface Props {
  recommendedGames: RecommendedGame[];
  dryRun: boolean;
  onNotify: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}
type ProfileId = "smooth_660m" | "ultra_fps";
type State = "missing" | "invalid" | "match" | "different" | "legacy_format";
type Flag = boolean | number | string;
interface Target {
  path: string;
  state: State;
  managed_flags: Record<string, Flag>;
  other_count: number;
  backup: boolean;
  error?: string;
}
interface Report {
  profile_key: ProfileId;
  targets: Target[];
  target_token: string | null;
  source: "running" | "registered" | "single_candidate" | "ambiguous" | "detected" | "unresolved" | "not_found";
  player_running: boolean;
  player_variant: "desktop" | "store" | "external" | "unknown";
  candidate_count: number;
  expected_flags: Record<string, Flag>;
  game_effect_verified: false;
  message: string;
}
interface Result {
  ok: boolean;
  message: string;
  dry_run?: boolean;
  game_effect_verified?: false;
}

const PROFILES: { id: ProfileId; name: string; note: string }[] = [
  { id: "smooth_660m", name: "Balanced textures", note: "A modest texture override. Start here on integrated graphics." },
  { id: "ultra_fps", name: "Lower textures", note: "Lower texture detail. This does not raise or unlock the FPS cap." },
];
const STATES: Record<State, string> = {
  missing: "No override file",
  invalid: "Invalid or unreadable JSON",
  match: "Matches this profile on disk",
  different: "Different values on disk",
  legacy_format: "Old JSON format (boolean / number)",
};
function shownVersion(path: string) {
  return path.match(/(?:^|[\/\\])(version-[^\/\\]+)/i)?.[1] ?? "Roblox Player";
}

export function GameProfilesPage({ dryRun, recommendedGames, onNotify }: Props) {
  const [profile, setProfile] = useState<ProfileId>("smooth_660m");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"apply" | "restore" | "cache" | "game" | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const epoch = useRef(0);
  const scan = useCallback(async () => {
    const seq = ++epoch.current;
    setLoading(true);
    setError("");
    setReport(null);
    try {
      const r = await rpcCall<Report>("get_roblox_fflag_status", { profile_key: profile });
      if (epoch.current !== seq) return;
      if (!r || r.profile_key !== profile || !Array.isArray(r.targets) || typeof r.expected_flags !== "object" || !r.expected_flags) {
        setError("This engine does not support the Player file check. Rebuild the bundled sidecar before applying a profile.");
        return;
      }
      setReport(r);
    } catch (e) {
      if (epoch.current === seq) {
        const reason = String(e);
        setError(/unknown method|method not found/i.test(reason)
          ? "This engine does not support the Player file check. Rebuild the bundled sidecar before applying a profile."
          : `Could not read the Player configuration. ${reason}`);
      }
    } finally {
      if (epoch.current === seq) setLoading(false);
    }
  }, [profile]);
  useEffect(() => {
    void scan();
    return () => { ++epoch.current; };
  }, [scan]);

  const usable = !!report?.target_token && !!report.targets.length && report.targets.every((t) => t.state !== "invalid");
  const canSave = usable && !report?.player_running;
  const legacyFormat = !!report?.targets.some((t) => t.state === "legacy_format");
  const launchLabel = report?.player_variant === "store" ? "Microsoft Store"
    : report?.player_variant === "external" ? "External launcher"
    : report?.source === "running" ? "Running desktop Player"
    : report?.source === "registered" ? "Windows launch target"
    : report?.source === "single_candidate" ? "Single desktop installation"
    : "Launch target not confirmed";
  const hasBackup = !!report?.targets.some((t) => t.backup);
  const matching = !!report?.targets.length && report.targets.every((t) => t.state === "match");

  async function run(action: "apply" | "restore", simulate: boolean) {
    if (busy || loading || (!simulate && (dryRun || !canSave)) || (action === "apply" && !usable) ||
      (action === "restore" && (!hasBackup || !usable))) return;
    if (!simulate && !window.confirm(action === "apply"
      ? "Write these supported texture settings? Close Roblox Player first, then reopen it to test."
      : "Restore the managed texture values from Optimasi’s backup? Close Roblox Player first.")) return;
    setBusy(action);
    setResult(null);
    try {
      const r = await rpcCall<Result>(action === "apply" ? "apply_roblox_profile" : "revert_roblox_profile",
        { profile_key: profile, dry_run: simulate, target_token: report?.target_token });
      if (!r || typeof r.ok !== "boolean") throw Error("The engine returned no action result.");
      setResult({ ...r, dry_run: simulate });
      onNotify(r.ok ? "success" : "warning", simulate ? "Roblox preview" : "Roblox configuration", r.message);
      await scan();
    } catch (e) {
      const message = String(e);
      setResult({ ok: false, message });
      onNotify("error", "Could not complete the Roblox action", message);
    } finally { setBusy(null); }
  }

  async function cleanCache() {
    if (busy) return;
    if (!dryRun && !window.confirm("Clean the Roblox cache? This does not change FastFlags or the FPS limit.")) return;
    setBusy("cache");
    try {
      const r = await rpcCall<{ deleted?: number; freed_mb?: number; message?: string }>("clean_roblox_cache", { dry_run: dryRun });
      const count = r.deleted ?? 0;
      const size = (r.freed_mb ?? 0).toFixed(1);
      onNotify("info", dryRun ? "Cache clean preview" : "Cache cleanup finished",
        r.message ?? `${count} ${dryRun ? "candidate" : "removed"} files · ${size} MB`);
    } catch (e) { onNotify("error", "Cache cleanup failed", String(e)); }
    finally { setBusy(null); }
  }

  async function runWindowsProfile(game: RecommendedGame) {
    if (busy || game.profile_id === "roblox") return;
    if (!dryRun && !window.confirm(`Apply the existing Windows graphics and CPU preferences for ${game.name}?`)) return;
    setBusy("game");
    try {
      const r = await rpcCall<Result>("boost_game_profile", { profile_id: game.profile_id, dry_run: dryRun });
      onNotify(r.ok ? "info" : "warning", dryRun ? "Windows profile preview" : "Windows profile result", r.message);
    } catch (e) { onNotify("error", "Windows profile failed", String(e)); }
    finally { setBusy(null); }
  }

  return (
    <div className="op-overview">
      <header className="op-overview-head">
        <div><div className="op-kicker"><span /> ROBLOX PLAYER</div><h1>Roblox Config Check</h1>
          <p className="op-subtitle">Texture profiles with on-disk verification. No FPS unlock or client asset changes.</p>
        </div>
        <button type="button" className="op-btn" onClick={() => void scan()} disabled={loading || busy !== null}>
          <RefreshCw size={14} /> {loading ? "Checking…" : "Check Player files"}
        </button>
      </header>

      <div className="op-board">
        <section className="op-surface">
          <header className="op-panel-head"><div><h2>Choose a texture profile</h2><p>Only a small subset of Roblox’s published allowlist is changed.</p></div><Gamepad2 size={18} className="op-panel-icon" /></header>
          <div className="op-preset-list" aria-label="Roblox texture profiles">
            {PROFILES.map((p) => <button type="button" key={p.id} className={`op-preset op-roblox-choice ${p.id === profile ? "op-roblox-choice--selected" : ""}`}
              aria-pressed={p.id === profile} disabled={busy !== null} onClick={() => { setResult(null); setProfile(p.id); }}>
              <span><strong>{p.name}</strong><small>{p.note}</small></span>
              <span className="op-preset-meta">{p.id === profile ? "Selected" : "Select"}</span>
            </button>)}
          </div>
          {report && <details className="op-roblox-details">
            <summary>Expected configuration (JSON strings)</summary>
            <div className="op-flag-values">{Object.entries(report.expected_flags).map(([k, v]) => <div key={k}><code>{k}</code><span>{JSON.stringify(v)}</span></div>)}</div>
          </details>}
          <div className="op-action-row op-roblox-buttons">
            <button type="button" className="op-btn op-btn--primary" disabled={loading || busy !== null || !usable} onClick={() => void run("apply", true)}><FileCheck2 size={14} /> Preview profile</button>
            <button type="button" className="op-btn" disabled={dryRun || loading || busy !== null || !canSave} onClick={() => void run("apply", false)}><ArrowDownToLine size={14} /> Save to Player</button>
            {hasBackup && <button type="button" className="op-btn" disabled={dryRun || loading || busy !== null || !canSave} onClick={() => void run("restore", false)}><RotateCcw size={14} /> Restore backup</button>}
          </div>
          {dryRun && <p className="op-note">Preview is on. Switch to Live to make a file change.</p>}
          {report?.player_running && <p className="op-note">Close Roblox Player, then check again before saving or restoring.</p>}
          {legacyFormat && <p className="op-note">Saving replaces only the two texture values with quoted JSON strings. Optimasi can restore the original values.</p>}
          {result && <p role="status" className={`op-roblox-result ${result.ok ? "op-ok" : "op-warning"}`}>{result.message}</p>}
        </section>

        <section className="op-surface">
          <header className="op-panel-head"><div><h2>Player file status</h2><p>On-disk readback, not proof Roblox applied it.</p></div>{matching ? <ShieldCheck size={18} className="op-panel-icon" /> : <CircleAlert size={18} className="op-panel-icon" />}</header>
          {report && <p className="op-note"><strong>{launchLabel}</strong> · {report.candidate_count} standard folder(s)</p>}
          {loading ? <p className="op-note" role="status">Looking for the desktop Roblox Player.</p>
            : error ? <p className="op-roblox-result op-warning" role="alert">{error}</p>
            : report?.targets.length ? (
              <div className="op-roblox-targets">
                {report.targets.map((t) => <article key={t.path}>
                  <h3>{shownVersion(t.path)}</h3>
                  <p className={t.state === "match" ? "op-ok" : "op-warning"}>{STATES[t.state] ?? "Unknown state"}</p>
                  <p className="op-note">{t.other_count} other existing keys · {t.backup ? "Optimasi backup available" : "No Optimasi backup"}</p>
                  <details className="op-roblox-details">
                    <summary>File and saved values</summary>
                    <code className="op-roblox-path">{t.path}</code>
                    {t.error && <p className="op-note">{t.error}</p>}
                    <div className="op-flag-values">{Object.entries(t.managed_flags ?? {}).map(([k, v]) => <div key={k}><code>{k}</code><span>{JSON.stringify(v)}</span></div>)}</div>
                  </details>
                </article>)}
              </div>
            ) : null}
          {report?.message && <p className={report.targets.length ? "op-note" : "op-roblox-result op-warning"} role="status">{report.message}</p>}
        </section>
      </div>

      <section className="op-surface">
        <header className="op-panel-head"><div><h2>Confirm inside Roblox</h2><p>Roblox may change the allowlist. A saved override does not guarantee the client uses it or that FPS improves.</p></div><Info size={18} className="op-panel-icon" /></header>
        <ol className="op-roblox-steps">
          <li>Close Roblox Player before saving, then reopen it and launch the same experience.</li>
          <li>Open <strong>Esc → Settings</strong>. For performance, set <strong>Graphics Mode</strong> to <strong>Manual</strong> and lower <strong>Graphics Quality</strong>.</li>
          <li>For a comparison, press <strong>Shift+F5</strong> in Roblox Player and check the same place, camera angle, graphics quality, and FPS cap before and after. Check textures too; FPS alone cannot tell you if a FastFlag took effect.</li>
          <li>Set <strong>Maximum Frame Rate</strong> in Roblox itself if available. Optimasi does not change the cap.</li>
        </ol>
      </section>

      <section className="op-surface op-memory">
        <header className="op-panel-head"><div><h2>Cache and game tips</h2><p>Separate from FastFlags. Cache cleanup is maintenance, not an FPS boost.</p></div><Gamepad2 size={18} className="op-panel-icon" /></header>
        <div className="op-action-row"><button type="button" className="op-btn" disabled={busy !== null} onClick={() => void cleanCache()}>{dryRun ? "Preview cache cleanup" : "Clean Roblox cache"}</button></div>
        {recommendedGames.length > 0 && <div className="op-roblox-tips">
          {recommendedGames.map((game) => <article key={`${game.name}-${game.profile_id}`}>
            <h3>{game.name}</h3>
            <p>{game.best_settings}</p>
            {game.profile_id !== "roblox" && <button type="button" className="op-btn" disabled={busy !== null} onClick={() => void runWindowsProfile(game)}>
              {dryRun ? "Preview Windows profile" : "Apply Windows profile"}
            </button>}
          </article>)}
        </div>}
      </section>
    </div>
  );
}
