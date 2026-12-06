use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

type PendingMap = Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>;

struct RunningSidecar {
    child: Child,
    stdin: ChildStdin,
}

pub struct SidecarManager {
    app: AppHandle,
    proc: Arc<Mutex<Option<RunningSidecar>>>,
    pending: PendingMap,
    next_id: AtomicU64,
}

impl SidecarManager {
    pub fn new(app: AppHandle) -> Self {
        Self {
            app,
            proc: Arc::new(Mutex::new(None)),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next_id: AtomicU64::new(1),
        }
    }

    fn resolve_command(&self) -> Result<(Command, String), String> {
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Ok(res_dir) = self.app.path().resource_dir() {
            candidates.push(res_dir.join("optimasi-core").join("optimasi-core.exe"));
            candidates.push(
                res_dir
                    .join("resources")
                    .join("optimasi-core")
                    .join("optimasi-core.exe"),
            );
        }
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                candidates.push(dir.join("optimasi-core").join("optimasi-core.exe"));
                candidates.push(
                    dir.join("resources")
                        .join("optimasi-core")
                        .join("optimasi-core.exe"),
                );
            }
        }

        for path in candidates {
            if path.exists() {
                let mut cmd = Command::new(&path);
                if let Some(parent) = path.parent() {
                    cmd.current_dir(parent);
                }
                return Ok((cmd, path.display().to_string()));
            }
        }

        // Dev fallback: run Python 3.11 venv directly from repository root
        let cwd = std::env::current_dir().map_err(|e| e.to_string())?;
        for base in [cwd.clone(), cwd.join(".."), cwd.join("..").join("..")] {
            let py = base.join(".venv311").join("Scripts").join("python.exe");
            let src = base.join("src");
            if py.exists() && src.exists() {
                let mut cmd = Command::new(&py);
                cmd.args(["-u", "-m", "optimasi.rpc_server"]);
                cmd.env("PYTHONPATH", &src);
                cmd.current_dir(&base);
                return Ok((cmd, format!("{} -m optimasi.rpc_server", py.display())));
            }
        }

        Err("Sidecar optimasi-core.exe not found in app resources or .venv311.".to_string())
    }

    fn ensure_started(&self) -> Result<(), String> {
        let mut guard = self.proc.lock().map_err(|e| e.to_string())?;
        if let Some(running) = guard.as_mut() {
            if running.child.try_wait().ok().flatten().is_none() {
                return Ok(());
            }
        }
        *guard = None;

        let (mut cmd, desc) = self.resolve_command()?;
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env("PYTHONIOENCODING", "utf-8");

        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn sidecar ({desc}): {e}"))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to capture sidecar stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to capture sidecar stdout".to_string())?;
        let stderr = child.stderr.take();

        if let Some(err_stream) = stderr {
            let app_err = self.app.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(err_stream);
                for line in reader.lines().flatten() {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() {
                        let _ = app_err.emit("backend-log", format!("[STDERR] {trimmed}"));
                    }
                }
            });
        }

        let pending = Arc::clone(&self.pending);
        let app = self.app.clone();

        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line_res in reader.lines() {
                let Ok(line) = line_res else { break };
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
                    let _ = app.emit("backend-log", trimmed.to_string());
                    continue;
                };

                if let Some(id) = val.get("id").and_then(|v| v.as_u64()) {
                    let tx = pending.lock().ok().and_then(|mut map| map.remove(&id));
                    if let Some(tx) = tx {
                        let ok = val.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
                        if ok {
                            let _ = tx.send(Ok(val.get("result").cloned().unwrap_or(Value::Null)));
                        } else {
                            let err = val
                                .get("error")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Unknown backend error")
                                .to_string();
                            let _ = tx.send(Err(err));
                        }
                    }
                } else if let Some(ev) = val.get("event").and_then(|v| v.as_str()) {
                    match ev {
                        "log" => {
                            if let Some(msg) = val.get("line").and_then(|v| v.as_str()) {
                                let _ = app.emit("backend-log", msg.to_string());
                            }
                        }
                        "update_progress" => {
                            let _ = app.emit("update-progress", val);
                        }
                        _ => {}
                    }
                }
            }

            // Fail any orphaned in-flight requests if sidecar exits
            if let Ok(mut map) = pending.lock() {
                for (_, tx) in map.drain() {
                    let _ = tx.send(Err("Backend sidecar process exited unexpectedly.".to_string()));
                }
            }
        });

        *guard = Some(RunningSidecar { child, stdin });
        Ok(())
    }

    pub async fn call(&self, method: String, params: Value) -> Result<Value, String> {
        self.ensure_started()?;
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();

        {
            let mut map = self.pending.lock().map_err(|e| e.to_string())?;
            map.insert(id, tx);
        }

        let req_line = format!(
            "{}\n",
            json!({
                "id": id,
                "method": method,
                "params": params
            })
        );

        let write_res = {
            let mut guard = self.proc.lock().map_err(|e| e.to_string())?;
            if let Some(running) = guard.as_mut() {
                running
                    .stdin
                    .write_all(req_line.as_bytes())
                    .and_then(|_| running.stdin.flush())
            } else {
                Err(std::io::Error::new(
                    std::io::ErrorKind::BrokenPipe,
                    "Sidecar not running",
                ))
            }
        };

        if let Err(e) = write_res {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return Err(format!("Failed writing to sidecar: {e}"));
        }

        match tokio::time::timeout(std::time::Duration::from_secs(600), rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err("Backend channel closed.".to_string()),
            Err(_) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&id);
                }
                Err(format!("RPC call '{method}' timed out."))
            }
        }
    }

    pub fn shutdown(&self) {
        if let Ok(mut guard) = self.proc.lock() {
            if let Some(mut running) = guard.take() {
                let _ = running.child.kill();
                let _ = running.child.wait();
            }
        }
    }
}

#[tauri::command]
async fn rpc_call(
    method: String,
    params: Option<Value>,
    state: State<'_, SidecarManager>,
) -> Result<Value, String> {
    state.call(method, params.unwrap_or_else(|| json!({}))).await
}

#[tauri::command]
fn toggle_hud_window(app: AppHandle) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("hud") {
        let _ = existing.close();
        return Ok(false);
    }

    let _win = WebviewWindowBuilder::new(&app, "hud", WebviewUrl::App("index.html#hud".into()))
        .title("Optimasi HUD")
        .inner_size(296.0, 108.0)
        .position(20.0, 20.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .skip_taskbar(true)
        .build()
        .map_err(|e| e.to_string())?;

    Ok(true)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    if let Some(mgr) = app.try_state::<SidecarManager>() {
        mgr.shutdown();
    }
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle().clone();
            let manager = SidecarManager::new(handle.clone());
            let _ = manager.ensure_started();
            app.manage(manager);

            // System tray setup
            let show_i = MenuItem::with_id(app, "show", "Open Optimasi Windows", true, None::<&str>)?;
            let hud_i = MenuItem::with_id(app, "hud", "Toggle Mini Telemetry HUD", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &hud_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Optimasi Windows v3.1.0")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                    "hud" => {
                        let _ = toggle_hud_window(app.clone());
                    }
                    "quit" => {
                        quit_app(app.clone());
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![rpc_call, toggle_hud_window, quit_app])
        .build(tauri::generate_context!())
        .expect("error while building Optimasi Windows Tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(mgr) = app_handle.try_state::<SidecarManager>() {
                mgr.shutdown();
            }
        }
    });
}
