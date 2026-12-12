use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_updater::UpdaterExt;

use crate::SidecarManager;

static UPDATING: AtomicBool = AtomicBool::new(false);
struct UpdateGuard;
impl Drop for UpdateGuard {
    fn drop(&mut self) {
        UPDATING.store(false, Ordering::Release);
    }
}

#[derive(Serialize)]
pub struct UpdateInfo {
    current_version: String,
    latest_version: String,
    changelog: String,
}

#[derive(Clone, Serialize)]
struct Progress {
    phase: &'static str,
    downloaded: u64,
    total: Option<u64>,
}

fn main_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Buka jendela utama Optimasi.".into())
    }
}

#[tauri::command]
pub async fn check_native_update(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Option<UpdateInfo>, String> {
    main_window(&window)?;
    let update = app
        .updater_builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateInfo {
        current_version: app.package_info().version.to_string(),
        latest_version: u.version,
        changelog: u.body.unwrap_or_default(),
    }))
}

#[tauri::command]
pub async fn install_native_update(
    window: WebviewWindow,
    app: AppHandle,
    expected_version: String,
) -> Result<(), String> {
    main_window(&window)?;
    if UPDATING.swap(true, Ordering::AcqRel) {
        return Err("Pembaruan lain masih berjalan.".into());
    }
    let _guard = UpdateGuard;
    let before_exit = app.clone();
    let update = app
        .updater_builder()
        .timeout(Duration::from_secs(180))
        .on_before_exit(move || {
            if let Some(sidecar) = before_exit.try_state::<SidecarManager>() {
                sidecar.shutdown();
            }
        })
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("Pembaruan tidak tersedia lagi. Cek versi terbaru lalu coba lagi.")?;
    if update.version != expected_version {
        return Err("Versi pembaruan berubah. Tutup dialog ini lalu cek lagi.".into());
    }

    let mut downloaded = 0u64;
    let mut last_event = std::time::Instant::now();
    let bytes = update
        .download(
            |chunk, total| {
                let first_chunk = downloaded == 0;
                downloaded += chunk as u64;
                if first_chunk || last_event.elapsed() >= Duration::from_millis(100) {
                    last_event = std::time::Instant::now();
                    let _ = window.emit(
                        "update-progress",
                        Progress {
                            phase: "downloading",
                            downloaded,
                            total,
                        },
                    );
                }
            },
            || {
                let _ = window.emit(
                    "update-progress",
                    Progress {
                        phase: "verifying",
                        downloaded: 0,
                        total: None,
                    },
                );
            },
        )
        .await
        .map_err(|e| format!("Unduhan atau verifikasi gagal: {e}"))?;

    let sidecar = app
        .try_state::<SidecarManager>()
        .ok_or("Mesin Optimasi belum siap.")?;
    let _rpc_guard = tokio::time::timeout(Duration::from_secs(5), sidecar.rpc_gate.write())
        .await
        .map_err(|_| "Optimasi sedang mengerjakan operasi lain. Tunggu selesai lalu coba lagi.")?;
    let _ = window.emit(
        "update-progress",
        Progress {
            phase: "installing",
            downloaded,
            total: Some(downloaded),
        },
    );
    if let Err(err) = update.install(bytes) {
        if let Some(sidecar) = app.try_state::<SidecarManager>() {
            let _ = sidecar.ensure_started();
        }
        return Err(format!("Windows tidak bisa memulai pembaruan: {err}"));
    }
    Ok(())
}
