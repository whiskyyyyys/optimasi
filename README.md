# Optimasi Windows

Native Windows 10/11 Performance, Gaming, RAM, Privacy & System Optimizer built with **Tauri v2 (Rust + WebView2 + React/Tailwind)** and a lean **Python 3.11 + Nuitka** optimization engine sidecar.

![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0ea5e9)
![Frontend](https://img.shields.io/badge/App-Tauri%20v2%20%2B%20React%20%2B%20Rust-22c55e)
![Backend](https://img.shields.io/badge/Engine-Python%203.11%20%2B%20Nuitka-f59e0b)
![Elevation](https://img.shields.io/badge/UAC-Auto%20Administrator-38bdf8)

---

## What's New in v3.0.0 (Native Tauri v2 Architecture)

- **Native Tauri v2 Desktop App** — Ultra-fast Rust shell + crisp Swiss-industrial dark UI (zero AI slop, zero purple neon gradients, `tabular-nums` live telemetry, custom frameless titlebar, system tray, collapsible live log drawer).
- **Automatic Administrator Elevation** — Native `requireAdministrator` Windows UAC manifest embedded directly in the executable.
- **Lean Python 3.11 + Nuitka Sidecar (`optimasi-core.exe`)** — Persistent JSON-RPC over stdin/stdout with zero console window flicker (`CREATE_NO_WINDOW`) and full compatibility with all 62+ Windows optimizations.
- **Always-On-Top Mini Telemetry HUD** — Toggleable frameless transparent overlay showing live CPU %, RAM %, Timer Resolution ms, and 1-click RAM clean.
- **Winget App Installer & Updater** (WinUtil-inspired) — Batch install curated Gaming/Dev/Utility apps silently and scan/upgrade all outdated Windows apps in 1 click.
- **Windows Timer Resolution Controller** (ISLC-inspired) — Lock Windows kernel timer to `0.50 ms` via `ntdll!NtSetTimerResolution` for tighter frame pacing and lower input latency.
- **Hardware Sensors & Health** — Live Laptop Battery Health (Design vs Full Charge mWh, wear %, cycle count), NVMe/SSD SMART status & temperature, and ACPI thermal zones.
- **Extra Win11Debloat & Sophia Script Tweaks** — Taskbar right-click `End Task`, Lock Screen Spotlight Ads off, Fast Startup off.
- **ADVAN 1701 & Roblox tools** — Player texture presets, file verification, and cache maintenance without an FPS guarantee.
- **RAM Optimizer** — ISLC-style Standby List purge, working-set trimmer, file cache flush, and live Top Processes manager.
- **In-App GitHub Auto-Updater** — Checks for updates when Optimasi opens. Since v3.4.1, downloads are verified by the native Tauri updater before passive installation and restart.

---

## Installation (Windows 10/11)

1. Download **`OptimasiWindows-Setup-3.5.0-x64.exe`** from [GitHub Releases](https://github.com/whiskyyyyys/optimasi/releases/latest).
2. Run the installer — it installs cleanly to `C:\Program Files\Optimasi Windows` with Start Menu and Desktop shortcuts.
3. Launch **Optimasi Windows** — Windows UAC will automatically elevate it as Administrator.

---

## Building From Source

### Prerequisites
- **Python 3.11** (venv at `.venv311`) with `nuitka`, `psutil`, `pillow`, `pytest`
- **Node.js 20+**
- **Rust (`stable-x86_64-pc-windows-msvc`)** + Visual Studio Build Tools 2022 (C++ Desktop workload)

### 1. Run Backend Tests
```powershell
.\.venv311\Scripts\python.exe -m pytest -v
```

### 2. Build Lean Python 3.11 + Nuitka Sidecar
```powershell
.\.venv311\Scripts\python.exe build_core.py --managed-gcc
```

### 3. Build Tauri v2 App & Windows NSIS Installer
```powershell
Set-Location tauri-app
npm.cmd ci
npm.cmd run tauri build
```

Output installer:
`tauri-app\src-tauri\target\release\bundle\nsis\Optimasi Windows_<version>_x64-setup.exe`

---

## Control Center
- **Live dashboard:** recent CPU and RAM samples, storage and timer status, and a clear connection indicator. The system check reports configuration checks, not measured performance.
- **Preset Review:** inspect catalog actions before running them. The dashboard starts in Preview. Advanced bundles, bundles with extra operations, and presets with missing action details cannot be applied from this view.
- **Activity Journal:** stores only the last 20 supported operations on this device (preset, memory mode, and MemReduct cleanup). It stores the time, mode, and outcome, not RPC arguments, paths, or raw engine output. You can clear it or export a plain-text summary.
- **Search:** press `Ctrl+K` to focus tweak search and `Esc` to clear it.

Preview changes only actions that accept it; it does not disable existing background automation such as the watchdog or tray actions. Review those independently. This refresh changes the Tauri frontend without changing the Windows sidecar, permissions, or installer.

---

## Roblox Config Check and Before & After
- **Config Check** locates the desktop Roblox Player, reads `ClientSettings/ClientAppSettings.json`, and uses the running or registered desktop Player when available, and compares the chosen texture override with the values on disk. It does not edit Studio, game assets, or `GlobalBasicSettings`.
- **Preview** performs no writes. **Save to Player** changes only the two Optimasi-managed texture keys and writes a version-specific backup. **Restore backup** restores those keys only. Existing unrelated JSON keys are preserved. Older boolean/integer values are detected separately and replaced with quoted JSON strings only after explicit Save.
- Close Roblox Player before saving, switch Optimasi from Preview to Live, then reopen Roblox after saving. A file match is not proof the client applied the values and is not an FPS measurement. For supported FPS limits, use Roblox's own **Esc → Settings → Maximum Frame Rate** where available.
- **Before & After** records two 10-second averages of system CPU, RAM and timer resolution, with no OS changes. Run the same workload for both samples. Measurements last for this app session.
- Rebuild the bundled Python sidecar and Tauri app after updating source. Old installers lack the new file-check RPC and do not gain this feature by upgrading the frontend alone.

References: [Roblox's published FastFlag allowlist](https://devforum.roblox.com/t/allowlist-for-local-client-configuration-via-fast-flags/3966569/1) · [Roblox graphics settings](https://en.help.roblox.com/hc/en-us/articles/203314310-Graphics-Quality) · [Maximum Frame Rate](https://devforum.roblox.com/t/introducing-the-maximum-framerate-setting/2995965/1).

---

## Safety & Reversibility

- **Dry-Run Mode**: Toggle `DRY-RUN ON` in the titlebar to preview any tweak without modifying Windows.
- **Automatic Undo Sessions**: Every live tweak run saves previous registry/service states to `%LOCALAPPDATA%\OptimasiWindows\sessions` for 1-click revert.
- **System Restore Points & `.reg` Backups**: Built into the **Backup & Updates** page.

## Windows Quick Tweaks

- Open supported Windows Settings pages for Game Mode, per-app graphics, captures, and
  startup apps. Opening a page does not change Windows by itself.
- **Stay Awake** temporarily prevents automatic idle sleep for 15, 30, or 60 minutes using
  the Windows power API. It allows the screen to turn off, does not override manual sleep
  or lid-close behavior, and ends automatically or when Optimasi exits completely. It can
  use more battery. No permanent power plan or registry change is made.
- **Developer: Allow Long Build Paths**, in Services & System, is opt-in and not in any
  preset. It affects only tools that support long paths. Use Recovery to undo to the
  exact saved value. See [Microsoft's documentation](https://learn.microsoft.com/windows/win32/fileio/maximum-file-path-limitation).

## Appearance

Switch between Black, White, and your system theme in **Appearance**. The choice is
saved locally. Short UI transitions can be disabled there and honor reduced motion
in Windows. Themes don't change Windows system colors.

## Publishing Windows updates

Keep the updater public key in the app configuration. Custody of the matching encrypted
private key and its password belongs to the release maintainer. Never commit either
secret. Losing the key means existing installations need a new trusted bootstrap.

1. Bump the same version in the app, frontend package and lockfile, Rust package, and Python
   engine. Rebuild the sidecar before producing the Tauri installer.
2. Provide `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as local
   environment variables (or private CI secrets) for the release build. Use `npm.cmd run tauri dev`
   for UI development without release signing.
3. After building, run `node scripts/prepare-release.mjs "<installer.exe>" "<new-output-directory>" "<release-notes.md>"`
   from `tauri-app`. It verifies the installer signature and produces the installer, signature,
   SHA-256 checksum, and `latest.json`.
4. Attach all four files to a **draft** GitHub Release named `v<version>` targeting the exact
   source commit. Verify the uploads before publishing it as the latest stable release.
   Do not overwrite old release assets. The in-app updater reads the latest release's
   `latest.json`; the v3.4.0 updater reads the GitHub release tag and its setup executable directly.

For v3.4.0 users, the first transition can still use the legacy updater. The signed
in-app update path applies from v3.4.1 onward. Contact a maintainer if an in-app
download or verification fails; do not bypass verification.
