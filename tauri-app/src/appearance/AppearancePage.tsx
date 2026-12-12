import { Monitor, Moon, Sun, Waves } from "lucide-react";
import type { Theme } from "./useAppearance";

const themes = [
  { id: "dark", name: "Hitam", description: "Arang pekat dengan aksen ungu lembut.", Icon: Moon },
  { id: "light", name: "Putih", description: "Putih hangat dengan teks gelap.", Icon: Sun },
  { id: "system", name: "Sistem", description: "Ikuti tema terang atau gelap Windows.", Icon: Monitor },
] as const;

export function AppearancePage({ theme, motion, setTheme, setMotion }: {
  theme: Theme; motion: boolean; setTheme: (value: Theme) => void; setMotion: (value: boolean) => void;
}) {
  return (
    <div className="op-overview op-appearance">
      <header className="op-view-head">
        <div className="op-kicker"><span /> 03 / PENGATURAN</div>
        <h1>Tampilan</h1>
        <p className="op-subtitle">Sesuaikan rupa Optimasi. Pengaturan ini hanya mengubah aplikasi, bukan Windows.</p>
      </header>
      <fieldset className="op-surface">
        <legend className="op-mono-label">01 / TEMA</legend>
        <div className="op-theme-grid">
          {themes.map(({ id, name, description, Icon }) =>
            <label className="op-theme-choice" key={id}>
              <input type="radio" name="optimasi-theme" value={id} checked={theme === id} onChange={() => setTheme(id)} />
              <span className={`op-theme-swatch op-theme-swatch--${id}`} aria-hidden="true">
                <b /><span><i /><i /><i /></span>
              </span>
              <span className="op-theme-name"><Icon size={15} aria-hidden="true" />{name}</span>
              <small>{description}</small>
            </label>
          )}
        </div>
      </fieldset>
      <section className="op-surface op-motion-card" aria-labelledby="op-motion-heading">
        <div className="op-motion-mark"><Waves size={20} aria-hidden="true" /></div>
        <div>
          <h2 id="op-motion-heading">Animasi antarmuka</h2>
          <p className="op-subtitle" id="op-motion-description">Transisi singkat saat pindah halaman. Optimasi tetap mengikuti preferensi pengurangan gerakan dari Windows.</p>
        </div>
        <label className="op-switch">
          <input type="checkbox" role="switch" aria-labelledby="op-motion-heading" aria-describedby="op-motion-description" checked={motion} onChange={(e) => setMotion(e.target.checked)} />
          <span aria-hidden="true" />
        </label>
      </section>
    </div>
  );
}
