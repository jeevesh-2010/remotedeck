"""Windows application discovery, running app switcher, launcher, and file opener."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path
from typing import Any

import psutil
import win32con
import win32gui
import win32process

from .system_control import SystemController

IGNORED_WINDOW_CLASSES = {
    "Shell_TrayWnd",
    "Progman",
    "WorkerW",
    "Windows.UI.Core.CoreWindow",
    "ApplicationFrameWindow",
    "DV2ControlHost",
}

IGNORED_EXES = {
    "textinputhost.exe",
    "searchhost.exe",
    "startmenuexperiencehost.exe",
    "shellexperiencehost.exe",
    "lockapp.exe",
}


class AppManager:
    """Discovers installed apps, manages running windows, and launches apps/files."""

    def __init__(self, system: SystemController) -> None:
        self.system = system

    def discover_installed_apps(self, query: str = "") -> list[dict[str, str]]:
        """Discover installed desktop apps via Windows Start Menu shortcuts (.lnk)."""
        roots = [
            Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData"))
            / r"Microsoft\Windows\Start Menu\Programs",
            Path(os.environ.get("APPDATA", ""))
            / r"Microsoft\Windows\Start Menu\Programs",
        ]
        skip_keywords = (
            "uninstall",
            "readme",
            "documentation",
            "help",
            "release notes",
            "website",
            "manual",
            "license",
        )
        apps_by_name: dict[str, dict[str, str]] = {}
        q = (query or "").strip().lower()

        for root in roots:
            if not root.exists():
                continue
            for lnk in root.rglob("*.lnk"):
                name = lnk.stem.strip()
                lower = name.lower()
                if not name or any(bad in lower for bad in skip_keywords):
                    continue
                if q and q not in lower:
                    continue
                if lower not in apps_by_name:
                    apps_by_name[lower] = {
                        "id": f"app-{abs(hash(str(lnk))) % 10_000_000}",
                        "name": name,
                        "path": str(lnk),
                        "category": lnk.parent.name if lnk.parent != root else "Apps",
                    }

        items = sorted(apps_by_name.values(), key=lambda x: x["name"].lower())
        return items[:250]

    def list_running_apps(self) -> list[dict[str, Any]]:
        """List visible top-level application windows on Windows."""
        results: list[dict[str, Any]] = []
        seen_hwnds: set[int] = set()

        def _cb(hwnd, _):
            if hwnd in seen_hwnds:
                return
            if not win32gui.IsWindowVisible(hwnd):
                return
            title = (win32gui.GetWindowText(hwnd) or "").strip()
            if not title:
                return
            cls = win32gui.GetClassName(hwnd) or ""
            if cls in IGNORED_WINDOW_CLASSES:
                return
            # Skip tool windows / owned popups
            if win32gui.GetWindow(hwnd, win32con.GW_OWNER):
                return
            try:
                _, pid = win32process.GetWindowThreadProcessId(hwnd)
                proc = psutil.Process(pid)
                exe = proc.name()
                if exe.lower() in IGNORED_EXES:
                    return
                results.append(
                    {
                        "hwnd": int(hwnd),
                        "pid": int(pid),
                        "title": title[:80],
                        "exe": exe,
                        "name": exe.rsplit(".", 1)[0],
                    }
                )
                seen_hwnds.add(hwnd)
            except Exception:
                pass

        win32gui.EnumWindows(_cb, None)
        return results

    def launch(self, path: str) -> dict[str, Any]:
        target = (path or "").strip()
        if not target:
            return {"ok": False, "error": "No application or file path provided."}
        if not os.path.exists(target):
            # Fallback: allow commands on PATH (e.g., notepad.exe, calc.exe)
            try:
                subprocess.Popen([target], shell=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {"ok": True, "path": target}
            except Exception as exc:
                return {"ok": False, "error": f"Path not found: {target} ({exc})"}
        try:
            os.startfile(target)  # Handles .lnk, .exe, folders, and documents natively
            return {"ok": True, "path": target}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def focus_window(self, hwnd: int | None = None, name_or_exe: str = "", target_monitor: str = "auto") -> dict[str, Any]:
        if hwnd:
            ok = self.system.focus_and_maximize_hwnd(int(hwnd), target_monitor)
            return {"ok": ok}
        query = (name_or_exe or "").strip().lower()
        if not query:
            return {"ok": False, "error": "No target window specified."}
        for app in self.list_running_apps():
            if query in app["title"].lower() or query in app["exe"].lower():
                ok = self.system.focus_and_maximize_hwnd(app["hwnd"], target_monitor)
                return {"ok": ok, "matched": app["title"]}
        return {"ok": False, "error": f"No running window matched '{name_or_exe}'."}

    def close_window(self, hwnd: int | None = None, name_or_exe: str = "") -> dict[str, Any]:
        target_hwnd = hwnd
        if not target_hwnd and name_or_exe:
            query = name_or_exe.strip().lower()
            for app in self.list_running_apps():
                if query in app["title"].lower() or query in app["exe"].lower():
                    target_hwnd = app["hwnd"]
                    break
        if not target_hwnd:
            return {"ok": False, "error": "Window not found."}
        try:
            win32gui.PostMessage(int(target_hwnd), win32con.WM_CLOSE, 0, 0)
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
