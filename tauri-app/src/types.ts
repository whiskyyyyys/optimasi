export interface TweakItem {
  id: string;
  name: string;
  category: string;
  risk: "safe" | "moderate" | "advanced";
  source: string;
  description: string;
  default_selected: boolean;
  tags: string[];
  has_revert: boolean;
  action_count: number;
}

export interface PresetItem {
  id: string;
  name: string;
  description: string;
  subtitle?: string;
  badge?: string;
  recommended_for?: string;
  tweak_ids: string[];
}

export interface MemoryModeItem {
  id: string;
  name: string;
  source: string;
  badge: string;
  threshold_percent: number;
  interval_sec: number;
  description: string;
}

export interface MemoryModeState {
  mode: string;
  auto_clean_count: number;
  total_freed_mb: number;
  last_clean_msg: string;
  message?: string;
}

export interface DnsPreset {
  key: string;
  name: string;
  primary: string;
  secondary: string;
}

export interface WingetApp {
  id: string;
  name: string;
  category: string;
  description: string;
}

export interface RobloxProfile {
  key: string;
  label: string;
  flag_count: number;
}

export interface RecommendedGame {
  name: string;
  genre: string;
  expected_fps: string;
  best_settings: string;
  profile_id: string;
  note: string;
}

export interface JunkCategoryMeta {
  key: string;
  label: string;
  desc: string;
}

export interface CatalogData {
  categories: string[];
  presets: Record<string, PresetItem> | PresetItem[];
  tweaks: TweakItem[];
  dns_presets: DnsPreset[];
  winget_apps: WingetApp[];
  roblox_profiles: RobloxProfile[];
  recommended_games: RecommendedGame[];
  junk_categories: JunkCategoryMeta[];
  memory_modes: MemoryModeItem[];
}

export interface TelemetryTick {
  cpu_percent: number;
  ram_percent: number;
  ram_used_gb: number;
  ram_total_gb: number;
  ram_available_gb: number;
  disk_percent: number;
  battery_percent: number | null;
  battery_plugged: boolean | null;
  net_rx_kbps: number;
  net_tx_kbps: number;
  timer_current_ms: number;
  timer_active: boolean;
  boost_active: boolean;
  memory_mode?: string;
}

export interface SystemSnapshot {
  os: { name: string; display_version: string; build: string; arch: string };
  manufacturer: string;
  model: string;
  is_laptop: boolean;
  battery: { has_battery: boolean; percent: number | null; plugged: boolean | null };
  cpu: { name: string; vendor: string; physical_cores: number; logical_cores: number; usage_percent: number };
  ram: { total_gb: number; used_gb: number; available_gb: number; percent: number };
  disk_c: { total_gb: number; used_gb: number; free_gb: number; percent: number };
  gpus: { name: string; vendor: string; subkey: string }[];
  gpu_primary_vendor: string;
  power_plan: string;
  is_admin: boolean;
  version: string;
  boost_active: boolean;
}

export interface HealthScoreData {
  score: number;
  grade: string;
  passed: number;
  total: number;
  checks: {
    id: string;
    label: string;
    passed: boolean;
    weight: number;
    detail?: string;
  }[];
}

export interface ToastMessage {
  id: number;
  type: "info" | "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export type PageId =
  | "dashboard"
  | "watchdog"
  | "ram"
  | "games"
  | "booster"
  | "cat_cpu"
  | "cat_gpu"
  | "cat_network"
  | "cat_privacy"
  | "cat_ram_storage"
  | "cat_services"
  | "winget"
  | "sensors"
  | "cleaner"
  | "backup";
