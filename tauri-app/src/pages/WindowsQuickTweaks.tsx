import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpRight, BatteryCharging, Clapperboard, Gamepad2, Monitor, Power, Rocket } from "lucide-react";
import "./windows-quick-tweaks.css";

const links = [
  { id: "game-mode", icon: Gamepad2, title: "Game Mode", desc: "Periksa mode gaming bawaan Windows sebelum mengubah registry atau layanan." },
  { id: "graphics", icon: Monitor, title: "Grafik per aplikasi", desc: "Pilih GPU untuk Roblox atau aplikasi lain jika PC punya lebih dari satu GPU." },
  { id: "captures", icon: Clapperboard, title: "Rekaman latar", desc: "Matikan rekaman latar kalau tidak dipakai, tanpa menghapus Xbox Game Bar." },
  { id: "startup", icon: Rocket, title: "Aplikasi startup", desc: "Pilih sendiri aplikasi yang tidak perlu menyala saat masuk Windows." },
] as const;

type AwakeStatus = { remaining_seconds: number };
const clock = (n: number) =>
  [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60].map((unit) => String(unit).padStart(2,"0")).join(":");

export function WindowsQuickTweaks() {
  const [ends, setEnds] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = ends !== null;

  const updateClock = (reply: AwakeStatus | null) => {
    const left = reply?.remaining_seconds ?? 0;
    setSeconds(left);
    setEnds(left > 0 ? Date.now() + left * 1_000 : null);
  };

  useEffect(() => {
    let alive = true;
    const get = () => invoke<AwakeStatus>("keep_awake_status").then((reply) => {
      if (alive) updateClock(reply);
    }).catch(() => {});
    void get();
    window.addEventListener("focus", get);
    return () => { alive = false; window.removeEventListener("focus", get); };
  }, []);

  useEffect(() => {
    if (ends === null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((ends - Date.now()) / 1_000));
      setSeconds(left);
      if (!left) setEnds(null);
    };
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, [ends]);

  const request = async (minutes?: 15 | 30 | 60) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = minutes
        ? await invoke<AwakeStatus>("start_keep_awake", { minutes })
        : await invoke<AwakeStatus>("stop_keep_awake");
      updateClock(next);
      setNotice(next.remaining_seconds > 0 ? "Sesi aktif. Sleep otomatis ditunda." : "Sesi selesai. Aturan tidur Windows kembali normal.");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const open = async (page: (typeof links)[number]) => {
    setError("");
    setNotice("");
    try {
      await invoke("open_windows_quick_setting", { page: page.id });
      setNotice(`Membuka ${page.title} di Settings Windows.`);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <section className="op-overview oq-page">
      <header className="op-view-head">
        <div>
          <div className="op-kicker">WINDOWS / QUICK TWEAKS</div>
          <h1>Siapkan sesi main.</h1>
          <p className="op-subtitle">Atur hal yang memang bisa dikendalikan Windows. Tidak ada injeksi game atau klaim FPS instan.</p>
        </div>
      </header>

      <article className="op-surface oq-awake">
        <div>
          <span className="oq-icon"><BatteryCharging size={20} aria-hidden /></span>
          <div className="op-kicker">SESSION TIMER</div>
          <h2>Tahan sleep untuk sementara</h2>
          <p>Berguna saat render, unduh aset, atau tes game. Layar masih boleh mati. Menutup laptop atau memilih Sleep tetap bisa membuat PC tidur.</p>
          <div className="oq-actions">
            {([15, 30, 60] as const).map((m) =>
              <button type="button" className="op-btn" key={m} disabled={busy || active} onClick={() => void request(m)}>{m} menit</button>
            )}
            {active && <button type="button" className="op-btn op-btn--primary" disabled={busy} onClick={() => void request()}><Power size={14} /> Hentikan</button>}
          </div>
          <div className="oq-note">Bisa memakai baterai lebih lama. Quit Completely juga mengakhiri sesi.</div>
        </div>
        <div className="oq-timer" aria-label={active ? "Timer aktif" : "Timer tidak aktif"}>
          <span><i data-active={active} />{active ? "AKTIF" : "SIAP"}</span>
          <strong>{active ? clock(seconds) : "––:––:––"}</strong>
          <small>WAKTU TERSISA</small>
        </div>
      </article>

      <div className="oq-section-head">
        <div className="op-kicker">SYSTEM SHORTCUTS</div>
        <h2>Pengaturan gaming bawaan</h2>
        <p>Membuka Settings; perubahan hanya terjadi kalau kau memilihnya di sana.</p>
      </div>
      <div className="oq-grid">
        {links.map(({ icon: Icon, ...item }, index) => (
          <button type="button" className="op-surface oq-link" key={item.id} onClick={() => void open({ ...item, icon: Icon })}>
            <Icon size={20} aria-hidden />
            <span><strong>{item.title}</strong><small>{item.desc}</small></span>
            <span className="oq-link-index"><ArrowUpRight size={16} aria-hidden />0{index + 1}</span>
          </button>
        ))}
      </div>
      {error && <p className="oq-error" role="alert">{error}</p>}
      {notice && <p role="status" className="oq-note">{notice}</p>}
    </section>
  );
}
