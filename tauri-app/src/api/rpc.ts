import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export async function rpcCall<T = unknown>(
  method: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  return invoke<T>("rpc_call", { method, params });
}

export async function toggleHudWindow(): Promise<boolean> {
  return invoke<boolean>("toggle_hud_window");
}

export async function quitApp(): Promise<void> {
  return invoke<void>("quit_app");
}

export async function onBackendLog(cb: (line: string) => void): Promise<UnlistenFn> {
  return listen<string>("backend-log", (event) => {
    if (typeof event.payload === "string") {
      cb(event.payload);
    }
  });
}

export interface UpdateProgressPayload {
  downloaded: number;
  total: number;
  speed_kbps: number;
}

export async function onUpdateProgress(
  cb: (payload: UpdateProgressPayload) => void
): Promise<UnlistenFn> {
  return listen<UpdateProgressPayload>("update-progress", (event) => {
    cb(event.payload);
  });
}
