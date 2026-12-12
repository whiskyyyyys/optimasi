"""Build the lean Python 3.11 + Nuitka standalone sidecar (optimasi-core.exe) for Tauri v2.

Usage:
    python build_core.py --managed-gcc
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENTRYPOINT = ROOT / "src" / "optimasi" / "rpc_server.py"
BUILD_OUT = ROOT / "build_core_nuitka"
TAURI_RES_DIR = ROOT / "tauri-app" / "src-tauri" / "resources" / "optimasi-core"


def _strip_external_mingw_from_path(env: dict[str, str]) -> dict[str, str]:
    clean = dict(env)
    parts = clean.get("PATH", "").split(os.pathsep)
    kept = [p for p in parts if "mingw" not in p.lower() and "winlibs" not in p.lower()]
    clean["PATH"] = os.pathsep.join(kept)
    return clean


def main() -> int:
    parser = argparse.ArgumentParser(description="Build Optimasi Windows Python core sidecar via Nuitka.")
    parser.add_argument(
        "--managed-gcc",
        action="store_true",
        help="Strip external MinGW from PATH so Nuitka uses its cached WinLibs GCC 15.2.",
    )
    args = parser.parse_args()

    if sys.version_info[:2] != (3, 11):
        print(f"[WARN] Expected Python 3.11, running on {sys.version.split()[0]}.")

    BUILD_OUT.mkdir(parents=True, exist_ok=True)

    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    version = project["project"]["version"] + ".0"

    cmd = [
        sys.executable,
        "-m",
        "nuitka",
        "--standalone",
        "--msvc=latest",
        "--assume-yes-for-downloads",
        f"--output-dir={BUILD_OUT}",
        "--output-filename=optimasi-core.exe",
        "--nofollow-import-to=PySide6",
        "--nofollow-import-to=shiboken6",
        "--nofollow-import-to=optimasi.ui",
        "--nofollow-import-to=pytest",
        "--include-package=optimasi.core",
        "--include-package=optimasi.tweaks",
        "--company-name=WhisXD",
        "--product-name=Optimasi Windows Core",
        f"--file-version={version}",
        f"--product-version={version}",
        "--file-description=Optimasi Windows Optimization Engine Sidecar",
        str(ENTRYPOINT),
    ]

    env = _strip_external_mingw_from_path(os.environ) if args.managed_gcc else dict(os.environ)
    env["PYTHONPATH"] = str(ROOT / "src") + os.pathsep + env.get("PYTHONPATH", "")

    print("[BUILD] Running Nuitka sidecar build...")
    print(" ", " ".join(cmd))
    res = subprocess.run(cmd, cwd=str(ROOT), env=env)
    if res.returncode != 0:
        print(f"[ERROR] Nuitka build failed with exit code {res.returncode}")
        return res.returncode

    dist_dir = BUILD_OUT / "rpc_server.dist"
    if not dist_dir.exists():
        print(f"[ERROR] Expected Nuitka dist folder not found: {dist_dir}")
        return 1

    if TAURI_RES_DIR.exists():
        shutil.rmtree(TAURI_RES_DIR)
    TAURI_RES_DIR.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(dist_dir, TAURI_RES_DIR)

    exe_path = TAURI_RES_DIR / "optimasi-core.exe"
    if not exe_path.exists():
        print(f"[ERROR] Sidecar executable missing after copy: {exe_path}")
        return 1

    total_mb = sum(f.stat().st_size for f in TAURI_RES_DIR.rglob("*") if f.is_file()) / (1024 * 1024)
    print(f"[OK] Sidecar built at {exe_path} (bundle size: {total_mb:.1f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
