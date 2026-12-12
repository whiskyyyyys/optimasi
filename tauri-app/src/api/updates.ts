import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface AppUpdateInfo {
  current_version: string;
  latest_version: string;
  changelog: string;
}

export interface UpdateProgress {
  phase: "downloading" | "verifying" | "installing";
  downloaded: number;
  total: number | null;
}

export const checkNativeUpdate = () => invoke<AppUpdateInfo | null>("check_native_update");
export const installNativeUpdate = (expectedVersion: string) =>
  invoke<void>("install_native_update", { expectedVersion });
export const onUpdateProgress = (cb: (value: UpdateProgress) => void) =>
  listen<UpdateProgress>("update-progress", ({ payload }) => cb(payload));
