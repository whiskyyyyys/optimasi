use serde::Serialize;
use std::{
    sync::{mpsc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{State, WebviewWindow};

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn SetThreadExecutionState(flags: u32) -> u32;
}

#[cfg(windows)]
#[link(name = "shell32")]
extern "system" {
    fn ShellExecuteW(
        hwnd: *mut std::ffi::c_void,
        verb: *const u16,
        file: *const u16,
        args: *const u16,
        cwd: *const u16,
        show: i32,
    ) -> isize;
}

fn settings_uri(page: &str) -> Option<&'static str> {
    match page {
        "game-mode" => Some("ms-settings:gaming-gamemode"),
        "graphics" => Some("ms-settings:display-advancedgraphics"),
        "captures" => Some("ms-settings:gaming-gamedvr"),
        "startup" => Some("ms-settings:startupapps"),
        _ => None,
    }
}

#[tauri::command]
pub fn open_windows_quick_setting(window: WebviewWindow, page: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Buka halaman Quick Tweaks di jendela utama.".into());
    }
    let uri = settings_uri(&page).ok_or("Pengaturan Windows tidak dikenal.")?;
    #[cfg(windows)]
    {
        let file: Vec<u16> = uri.encode_utf16().chain(Some(0)).collect();
        let open = [111, 112, 101, 110, 0];
        let result = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                open.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if result > 32 {
            return Ok(());
        }
        Err("Windows Settings tidak bisa dibuka di perangkat ini.".into())
    }
    #[cfg(not(windows))]
    {
        let _ = uri;
        Err("Hanya tersedia di Windows.".into())
    }
}

#[derive(Default)]
pub struct AwakeState(Mutex<Option<AwakeSession>>);

struct AwakeSession {
    deadline: Instant,
    stop: mpsc::Sender<()>,
    worker: thread::JoinHandle<()>,
}

#[derive(Serialize)]
pub struct AwakeStatus {
    remaining_seconds: u64,
}

fn bounded_awake_duration(minutes: u64) -> Result<Duration, String> {
    match minutes {
        15 | 30 | 60 => Ok(Duration::from_secs(minutes * 60)),
        _ => Err("Pilih durasi 15, 30, atau 60 menit.".into()),
    }
}

fn set_awake(active: bool) -> bool {
    #[cfg(windows)]
    {
        const CONTINUOUS: u32 = 0x80000000;
        const SYSTEM_REQUIRED: u32 = 1;
        (unsafe { SetThreadExecutionState(CONTINUOUS | if active { SYSTEM_REQUIRED } else { 0 }) })
            != 0
    }
    #[cfg(not(windows))]
    {
        let _ = active;
        false
    }
}

fn read_status(slot: &mut Option<AwakeSession>) -> AwakeStatus {
    if slot.as_ref().is_some_and(|s| s.worker.is_finished()) {
        if let Some(session) = slot.take() {
            let _ = session.worker.join();
        }
    }
    AwakeStatus {
        remaining_seconds: slot.as_ref().map_or(0, |s| {
            let left = s.deadline.saturating_duration_since(Instant::now());
            left.as_secs() + u64::from(left.subsec_nanos() > 0)
        }),
    }
}

#[tauri::command]
pub fn keep_awake_status(state: State<'_, AwakeState>) -> Result<AwakeStatus, String> {
    let mut slot = state
        .0
        .lock()
        .map_err(|_| "Penahan tidur tidak tersedia.")?;
    Ok(read_status(&mut slot))
}

#[tauri::command]
pub fn start_keep_awake(
    window: WebviewWindow,
    state: State<'_, AwakeState>,
    minutes: u64,
) -> Result<AwakeStatus, String> {
    if window.label() != "main" {
        return Err("Buka halaman Quick Tweaks di jendela utama.".into());
    }
    let duration = bounded_awake_duration(minutes)?;
    let mut slot = state
        .0
        .lock()
        .map_err(|_| "Penahan tidur tidak tersedia.")?;
    let status = read_status(&mut slot);
    if slot.is_some() {
        return Ok(status);
    }
    let (stop, canceled) = mpsc::channel();
    let (ready, started) = mpsc::sync_channel(1);
    let deadline = Instant::now() + duration;
    let worker = thread::Builder::new()
        .name("optimasi-keep-awake".into())
        .spawn(move || {
            if !set_awake(true) {
                let _ = ready.send(false);
                return;
            }
            if ready.send(true).is_ok() {
                let _ = canceled.recv_timeout(deadline.saturating_duration_since(Instant::now()));
            }
            // The same dedicated thread must clear its execution state.
            let _ = set_awake(false);
        })
        .map_err(|e| e.to_string())?;
    if started.recv_timeout(Duration::from_secs(2)) != Ok(true) {
        return Err("Windows tidak mengizinkan sesi penahan tidur.".into());
    }
    *slot = Some(AwakeSession {
        deadline,
        stop,
        worker,
    });
    Ok(read_status(&mut slot))
}

#[tauri::command]
pub fn stop_keep_awake(
    window: WebviewWindow,
    state: State<'_, AwakeState>,
) -> Result<AwakeStatus, String> {
    if window.label() != "main" {
        return Err("Buka halaman Quick Tweaks di jendela utama.".into());
    }
    let mut slot = state
        .0
        .lock()
        .map_err(|_| "Penahan tidur tidak tersedia.")?;
    if let Some(session) = slot.take() {
        let _ = session.stop.send(());
        let _ = session.worker.join();
    }
    Ok(read_status(&mut slot))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_routes_are_fixed() {
        assert_eq!(
            settings_uri("game-mode"),
            Some("ms-settings:gaming-gamemode")
        );
        for bad in ["", "ms-settings:privacy", "https://example.com", "cmd.exe"] {
            assert!(settings_uri(bad).is_none());
        }
    }

    #[test]
    fn awake_duration_is_time_limited() {
        for value in [0, 1, 61, u64::MAX] {
            assert!(bounded_awake_duration(value).is_err());
        }
        assert_eq!(bounded_awake_duration(30).unwrap().as_secs(), 1800);
        assert_eq!(read_status(&mut None).remaining_seconds, 0);
    }
}
