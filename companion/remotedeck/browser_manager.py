"""Microsoft Edge and Brave Browser launcher with smart window reuse and TV app mode."""

from __future__ import annotations

import os
import subprocess
import time
from typing import Any
from urllib.parse import urlparse

import psutil
import win32gui
import win32process

from .config import ConfigStore, detect_browser_paths
from .system_control import SystemController

BROWSER_EXE_NAMES = {
    "edge": "msedge.exe",
    "brave": "brave.exe",
}

DOMAIN_TITLE_HINTS = {
    "netflix.com": "netflix",
    "youtube.com": "youtube",
    "music.youtube.com": "youtube music",
    "primevideo.com": "prime video",
    "hotstar.com": "hotstar",
    "spotify.com": "spotify",
}


def normalize_url(url: str) -> str:
    raw = (url or "").strip()
    if not raw:
        return ""
    if not (raw.startswith("http://") or raw.startswith("https://")):
        raw = "https://" + raw
    return raw


def _domain_hint(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower().removeprefix("www.")
        if host in DOMAIN_TITLE_HINTS:
            return DOMAIN_TITLE_HINTS[host]
        return host.split(".")[0] if host else ""
    except Exception:
        return ""


class BrowserManager:
    """Independently manages Microsoft Edge and Brave Browser shortcuts."""

    def __init__(self, config: ConfigStore, system: SystemController) -> None:
        self.config = config
        self.system = system

    def get_browser_path(self, browser_key: str) -> str:
        key = (browser_key or "edge").lower()
        cfg = self.config.get().get("browsers", {}).get(key, {})
        path = (cfg.get("path") or "").strip()
        if path and os.path.isfile(path):
            return path
        detected = detect_browser_paths().get(key, "")
        return detected

    def get_browser_status(self) -> dict[str, Any]:
        cfg = self.config.get().get("browsers", {})
        status = {}
        for key in ("edge", "brave"):
            entry = cfg.get(key, {})
            path = (entry.get("path") or "").strip()
            exists = bool(path and os.path.isfile(path))
            status[key] = {
                "name": entry.get("name", key.title()),
                "path": path,
                "default_profile": entry.get("default_profile", ""),
                "installed": exists,
            }
        return status

    def _find_browser_windows(self, browser_key: str) -> list[tuple[int, str]]:
        target_exe = BROWSER_EXE_NAMES.get(browser_key, "")
        if not target_exe:
            return []
        windows: list[tuple[int, str]] = []
        pid_cache: dict[int, str] = {}

        def _enum_cb(hwnd, _):
            if not win32gui.IsWindowVisible(hwnd):
                return
            title = win32gui.GetWindowText(hwnd) or ""
            if not title:
                return
            try:
                _, pid = win32process.GetWindowThreadProcessId(hwnd)
                if pid not in pid_cache:
                    try:
                        pid_cache[pid] = psutil.Process(pid).name().lower()
                    except Exception:
                        pid_cache[pid] = ""
                if pid_cache[pid] == target_exe:
                    windows.append((hwnd, title))
            except Exception:
                pass

        win32gui.EnumWindows(_enum_cb, None)
        return windows

    def open_browser(self, browser_key: str = "edge", profile: str = "") -> dict[str, Any]:
        key = (browser_key or "edge").lower()
        exe = self.get_browser_path(key)
        if not exe:
            return {"ok": False, "error": f"{key.title()} browser executable not found. Configure it in Settings."}

        target_monitor = self.config.get()["server"].get("target_monitor", "auto")
        existing = self._find_browser_windows(key)
        if existing:
            hwnd = existing[0][0]
            self.system.focus_and_maximize_hwnd(hwnd, target_monitor)
            return {"ok": True, "reused": True, "browser": key}

        args = [exe]
        prof = profile or self.config.get().get("browsers", {}).get(key, {}).get("default_profile", "")
        if prof:
            args.append(f"--profile-directory={prof}")
        args.append("--start-maximized")

        try:
            subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(0.8)
            windows = self._find_browser_windows(key)
            if windows:
                self.system.focus_and_maximize_hwnd(windows[0][0], target_monitor)
            return {"ok": True, "reused": False, "browser": key}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_url(
        self,
        url: str,
        browser_key: str = "edge",
        profile: str = "",
        app_mode: bool = False,
    ) -> dict[str, Any]:
        clean_url = normalize_url(url)
        if not clean_url:
            return {"ok": False, "error": "Invalid or empty URL."}

        key = (browser_key or "edge").lower()
        exe = self.get_browser_path(key)
        if not exe:
            return {"ok": False, "error": f"{key.title()} executable not found. Check Settings → Browsers."}

        target_monitor = self.config.get()["server"].get("target_monitor", "auto")
        hint = _domain_hint(clean_url)
        existing = self._find_browser_windows(key)

        # If a window matching the target service is already active/titled, reuse & focus it!
        if existing and hint:
            for hwnd, title in existing:
                if hint in title.lower():
                    self.system.focus_and_maximize_hwnd(hwnd, target_monitor)
                    return {"ok": True, "reused": True, "focused_existing": True, "browser": key, "url": clean_url}

        prof = profile or self.config.get().get("browsers", {}).get(key, {}).get("default_profile", "")
        args = [exe]
        if prof:
            args.append(f"--profile-directory={prof}")

        if app_mode:
            args.append(f"--app={clean_url}")
            args.append("--start-maximized")
        else:
            if not existing:
                args.append("--start-maximized")
            args.append(clean_url)

        try:
            subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            # Wait briefly for window to appear/update then bring to foreground & maximize
            before_hwnds = {h for h, _ in existing}
            time.sleep(0.9)
            after = self._find_browser_windows(key)
            chosen_hwnd = None
            # Prefer a brand-new window (e.g., TV app mode) or matching title
            for hwnd, title in after:
                if hwnd not in before_hwnds:
                    chosen_hwnd = hwnd
                    break
            if chosen_hwnd is None and hint:
                for hwnd, title in after:
                    if hint in title.lower():
                        chosen_hwnd = hwnd
                        break
            if chosen_hwnd is None and after:
                chosen_hwnd = after[0][0]
            if chosen_hwnd is not None:
                self.system.focus_and_maximize_hwnd(chosen_hwnd, target_monitor)
            return {"ok": True, "reused": bool(existing and not app_mode), "browser": key, "url": clean_url}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
