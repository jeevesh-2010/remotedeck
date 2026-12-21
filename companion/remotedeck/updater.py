"""In-place GitHub update checker and detached Windows updater for RemoteDeck."""

from __future__ import annotations

import logging
import os
import re
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any

from . import __version__

logger = logging.getLogger(__name__)

REPO_OWNER = "jeevesh-2010"
REPO_NAME = "remotedeck"
BRANCH = "main"
VERSION_URL = f"https://raw.githubusercontent.com/{REPO_OWNER}/{REPO_NAME}/{BRANCH}/companion/remotedeck/__init__.py"
ZIP_URL = f"https://github.com/{REPO_OWNER}/{REPO_NAME}/archive/refs/heads/{BRANCH}.zip"

_cache_lock = threading.Lock()
_cached_status: dict[str, Any] | None = None
_cached_at: float = 0.0
CACHE_TTL_SEC = 120.0


def _parse_version_tuple(ver: str) -> tuple[int, ...]:
    nums = [int(x) for x in re.findall(r"\d+", ver or "")]
    return tuple(nums) if nums else (0,)


def _get_repo_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


def check_for_update(force: bool = False) -> dict[str, Any]:
    """Check GitHub for a newer RemoteDeck version (cached for 2 minutes)."""
    global _cached_status, _cached_at
    now = time.time()
    with _cache_lock:
        if not force and _cached_status and (now - _cached_at) < CACHE_TTL_SEC:
            return dict(_cached_status)

    result: dict[str, Any] = {
        "current_version": __version__,
        "latest_version": __version__,
        "update_available": False,
        "checked_at": int(now),
        "error": "",
    }
    try:
        url = f"{VERSION_URL}?t={int(now)}"
        req = urllib.request.Request(url, headers={"User-Agent": "RemoteDeck-Updater", "Cache-Control": "no-cache"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            text = resp.read().decode("utf-8", errors="replace")
        m = re.search(r'__version__\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            latest = m.group(1).strip()
            result["latest_version"] = latest
            result["update_available"] = _parse_version_tuple(latest) > _parse_version_tuple(__version__)
        else:
            result["error"] = "Could not parse remote version."
    except Exception as exc:
        result["error"] = f"Update check failed: {exc}"

    with _cache_lock:
        _cached_status = dict(result)
        _cached_at = now
    return result


def spawn_in_place_update() -> dict[str, Any]:
    """Launch a detached PowerShell updater that updates RemoteDeck and relaunches it.

    Preserves ``companion/.venv``, ``.git`` (if present), and ``%APPDATA%\\RemoteDeck\\config.json``.
    """
    install_dir = _get_repo_root()
    pid = os.getpid()
    tmp_dir = Path(tempfile.gettempdir()) / "remotedeck-self-update"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    script_path = tmp_dir / "apply_update.ps1"

    safe_install = str(install_dir).replace("'", "''")
    safe_zip_url = ZIP_URL.replace("'", "''")
    ps_script = f"""$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$TargetDir = '{safe_install}'
$OldPid = {pid}
$ZipUrl = '{safe_zip_url}'
$LogFile = Join-Path $env:APPDATA "RemoteDeck\\updater.log"
New-Item -ItemType Directory -Force -Path (Split-Path $LogFile) | Out-Null

function Log([string]$m) {{
    $line = "$(Get-Date -Format 's') $m"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}}

try {{
    Log "Starting update for $TargetDir (waiting for PID $OldPid)"
    for ($i = 0; $i -lt 30; $i++) {{
        if (-not (Get-Process -Id $OldPid -ErrorAction SilentlyContinue)) {{ break }}
        Start-Sleep -Milliseconds 300
    }}
    Start-Sleep -Milliseconds 500

    $Work = Join-Path $env:TEMP ("rd-upd-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $Work | Out-Null
    $Zip = Join-Path $Work "remotedeck.zip"
    $Ext = Join-Path $Work "ext"

    try {{
        Invoke-WebRequest -Uri $ZipUrl -OutFile $Zip -UseBasicParsing -TimeoutSec 120
        if ((Get-Item $Zip).Length -lt 100KB) {{ throw "Archive too small" }}
        Expand-Archive -Path $Zip -DestinationPath $Ext -Force
        $Src = Get-ChildItem -Path $Ext -Directory | Select-Object -First 1
        if (-not $Src) {{ throw "Archive empty" }}

        # Copy updated files while preserving companion/.venv and .git
        foreach ($item in Get-ChildItem -Path $Src.FullName -Force) {{
            if ($item.Name -eq ".git") {{ continue }}
            $dest = Join-Path $TargetDir $item.Name
            if ($item.Name -eq "companion" -and (Test-Path $dest)) {{
                foreach ($sub in Get-ChildItem -Path $item.FullName -Force) {{
                    if ($sub.Name -eq ".venv") {{ continue }}
                    $subDest = Join-Path $dest $sub.Name
                    if ($sub.PSIsContainer) {{
                        if (Test-Path $subDest) {{ Remove-Item -Path $subDest -Recurse -Force }}
                        Copy-Item -Path $sub.FullName -Destination $subDest -Recurse -Force
                    }} else {{
                        Copy-Item -Path $sub.FullName -Destination $subDest -Force
                    }}
                }}
            }} else {{
                if ($item.PSIsContainer -and (Test-Path $dest)) {{
                    Remove-Item -Path $dest -Recurse -Force
                }}
                Copy-Item -Path $item.FullName -Destination $dest -Recurse -Force
            }}
        }}

        $CompanionDir = Join-Path $TargetDir "companion"
        $VenvPy = Join-Path $CompanionDir ".venv\\Scripts\\python.exe"
        $Req = Join-Path $CompanionDir "requirements.txt"
        if ((Test-Path $VenvPy) -and (Test-Path $Req)) {{
            Log "Updating Python dependencies"
            & $VenvPy -m pip install -r $Req --disable-pip-version-check --quiet
        }}

        # Ensure TCP 8766 firewall rule exists when admin (ignore otherwise)
        try {{
            if (-not (Get-NetFirewallRule -DisplayName "RemoteDeck Local Wi-Fi (8766)" -ErrorAction SilentlyContinue)) {{
                New-NetFirewallRule -DisplayName "RemoteDeck Local Wi-Fi (8766)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8766 -Profile Private -ErrorAction SilentlyContinue | Out-Null
            }}
        }} catch {{}}

        Log "Relaunching RemoteDeck"
        $Bat = Join-Path $CompanionDir "start_remotedeck.bat"
        if (Test-Path $Bat) {{
            Start-Process -FilePath $Bat -WorkingDirectory $CompanionDir
        }} elseif (Test-Path $VenvPy) {{
            Start-Process -FilePath $VenvPy -ArgumentList "remotedeck\\main.py" -WorkingDirectory $CompanionDir
        }}
        Log "Update complete"
    }} finally {{
        Remove-Item -Path $Work -Recurse -Force -ErrorAction SilentlyContinue
    }}
}} catch {{
    Log "ERROR: $($_.Exception.Message)"
}}
"""
    script_path.write_text(ps_script, encoding="ascii", errors="ignore")

    creation_flags = 0
    if os.name == "nt":
        creation_flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP

    subprocess.Popen(
        [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            str(script_path),
        ],
        creationflags=creation_flags,
        close_fds=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    logger.info("Spawned detached updater script %s", script_path)
    return {"ok": True, "restarting": True, "install_dir": str(install_dir)}
