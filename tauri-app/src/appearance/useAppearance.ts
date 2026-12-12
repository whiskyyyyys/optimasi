import { useEffect, useState } from "react";

export type Theme = "dark" | "light" | "system";
type Preference = { theme: Theme; motion: boolean };
const key = "optimasi.appearance.v1";
const fallback: Preference = { theme: "dark", motion: true };

function read(): Preference {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (value && ["dark", "light", "system"].includes(value.theme) && typeof value.motion === "boolean") {
      return { theme: value.theme, motion: value.motion };
    }
  } catch { /* Preferences are optional in preview and private windows. */ }
  return fallback;
}

export function useAppearance() {
  const [preference, setPreference] = useState(read);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const refresh = () => {
      document.documentElement.dataset.opTheme = preference.theme === "system" ? (media.matches ? "dark" : "light") : preference.theme;
      document.documentElement.dataset.opMotion = preference.motion ? "on" : "off";
    };
    refresh();
    media.addEventListener("change", refresh);
    return () => media.removeEventListener("change", refresh);
  }, [preference]);
  useEffect(() => {
    const handle = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setPreference(read());
    };
    window.addEventListener("storage", handle);
    return () => window.removeEventListener("storage", handle);
  }, []);

  function change(next: Preference) {
    setPreference(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* use session preference */ }
  }

  return { ...preference, setTheme: (theme: Theme) => change({ ...preference, theme }),
    setMotion: (motion: boolean) => change({ ...preference, motion }) };
}
