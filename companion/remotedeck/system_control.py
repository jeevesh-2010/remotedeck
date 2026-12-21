"""Windows system volume, display monitor management, windowing, and power actions."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import threading
import time
from typing import Any

from .input_controller import InputController

user32 = ctypes.WinDLL("user32", use_last_error=True)
powrprof = ctypes.WinDLL("powrprof", use_last_error=True)

SW_RESTORE = 9
SW_MAXIMIZE = 3
SW_SHOW = 5
SW_MINIMIZE = 6
HWND_TOP = 0
SWP_SHOWWINDOW = 0x0040


class _MONITORINFOEXW(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", wintypes.RECT),
        ("rcWork", wintypes.RECT),
        ("dwFlags", wintypes.DWORD),
        ("szDevice", wintypes.WCHAR * 32),
    ]


class SystemController:
    """Thread-safe Windows volume, monitor, window, and power controller."""

    def __init__(self, input_ctrl: InputController) -> None:
        self.input_ctrl = input_ctrl
        self._vol_lock = threading.Lock()

    def _with_volume_endpoint(self, fn):
        """Invoke a callback with the Windows master audio endpoint (COM-safe per thread)."""
        with self._vol_lock:
            import comtypes

            comtypes.CoInitialize()
            try:
                from pycaw.pycaw import AudioUtilities

                devices = AudioUtilities.GetSpeakers()
                if hasattr(devices, "EndpointVolume"):
                    endpoint = devices.EndpointVolume
                else:
                    from ctypes import POINTER, cast
                    from comtypes import CLSCTX_ALL
                    from pycaw.pycaw import IAudioEndpointVolume

                    interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
                    endpoint = cast(interface, POINTER(IAudioEndpointVolume))
                return fn(endpoint)
            finally:
                try:
                    comtypes.CoUninitialize()
                except Exception:
                    pass

    def get_volume_state(self) -> dict[str, Any]:
        try:
            def _read(ep):
                scalar = float(ep.GetMasterVolumeLevelScalar())
                muted = bool(ep.GetMute())
                return {"level": int(round(scalar * 100)), "muted": muted, "supported": True}

            return self._with_volume_endpoint(_read)
        except Exception:
            return {"level": 50, "muted": False, "supported": False}

    def set_volume(self, level: int) -> dict[str, Any]:
        clamped = max(0, min(100, int(level)))
        try:
            def _write(ep):
                ep.SetMasterVolumeLevelScalar(clamped / 100.0, None)
                if clamped > 0 and ep.GetMute():
                    ep.SetMute(0, None)
                return {"level": clamped, "muted": bool(ep.GetMute()), "supported": True}

            return self._with_volume_endpoint(_write)
        except Exception:
            return {"level": clamped, "muted": False, "supported": False}

    def change_volume(self, delta: int) -> dict[str, Any]:
        state = self.get_volume_state()
        if state.get("supported"):
            return self.set_volume(state["level"] + int(delta))
        key = "volume_up" if delta >= 0 else "volume_down"
        self.input_ctrl.press_key(key)
        return state

    def toggle_mute(self) -> dict[str, Any]:
        try:
            def _toggle(ep):
                new_state = 0 if bool(ep.GetMute()) else 1
                ep.SetMute(new_state, None)
                return {
                    "level": int(round(float(ep.GetMasterVolumeLevelScalar()) * 100)),
                    "muted": bool(new_state),
                    "supported": True,
                }

            return self._with_volume_endpoint(_toggle)
        except Exception:
            self.input_ctrl.press_key("volume_mute")
            return self.get_volume_state()

    def list_monitors(self) -> list[dict[str, Any]]:
        monitors: list[dict[str, Any]] = []
        MonitorEnumProc = ctypes.WINFUNCTYPE(
            ctypes.c_int, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(wintypes.RECT), wintypes.LPARAM
        )

        def _callback(hmonitor, hdc, lprect, lparam):
            info = _MONITORINFOEXW()
            info.cbSize = ctypes.sizeof(_MONITORINFOEXW)
            if user32.GetMonitorInfoW(hmonitor, ctypes.byref(info)):
                r = info.rcMonitor
                w = info.rcWork
                monitors.append(
                    {
                        "id": info.szDevice,
                        "name": f"Display {len(monitors) + 1}" + (" (Primary)" if info.dwFlags & 1 else ""),
                        "primary": bool(info.dwFlags & 1),
                        "x": int(r.left),
                        "y": int(r.top),
                        "width": int(r.right - r.left),
                        "height": int(r.bottom - r.top),
                        "work": {
                            "x": int(w.left),
                            "y": int(w.top),
                            "width": int(w.right - w.left),
                            "height": int(w.bottom - w.top),
                        },
                    }
                )
            return 1

        user32.EnumDisplayMonitors(None, None, MonitorEnumProc(_callback), 0)
        return monitors

    def get_target_monitor(self, target_id: str = "auto") -> dict[str, Any] | None:
        monitors = self.list_monitors()
        if not monitors:
            return None
        if target_id and target_id != "auto":
            for m in monitors:
                if m["id"] == target_id:
                    return m
        # Default: primary display (works in Duplicate and Second-screen-only modes)
        for m in monitors:
            if m["primary"]:
                return m
        return monitors[0]

    def focus_and_maximize_hwnd(self, hwnd: int, target_monitor_id: str = "auto") -> bool:
        if not hwnd or not user32.IsWindow(hwnd):
            return False
        try:
            # Restore if minimized so SetWindowPos works cleanly
            user32.ShowWindow(hwnd, SW_RESTORE)
            # Optional move onto target monitor
            mon = self.get_target_monitor(target_monitor_id)
            if mon and target_monitor_id and target_monitor_id != "auto":
                w = mon["work"]
                user32.SetWindowPos(
                    hwnd, HWND_TOP, w["x"], w["y"], w["width"], w["height"], SWP_SHOWWINDOW
                )
            # Bypass Windows foreground lock by briefly tapping Alt
            current_fg = user32.GetForegroundWindow()
            if current_fg != hwnd:
                self.input_ctrl.press_key("alt")
            user32.SetForegroundWindow(hwnd)
            user32.BringWindowToTop(hwnd)
            user32.ShowWindow(hwnd, SW_MAXIMIZE)
            return True
        except Exception:
            return False

    def minimize_all(self) -> bool:
        return self.input_ctrl.hotkey("win+d")

    def toggle_fullscreen(self) -> bool:
        return self.input_ctrl.press_key("f11")

    def lock_screen(self) -> bool:
        return bool(user32.LockWorkStation())

    def sleep_pc(self) -> bool:
        try:
            # Hibernate=False, Force=False, DisableWakeEvent=False
            def _do_sleep():
                time.sleep(0.35)
                powrprof.SetSuspendState(0, 0, 0)

            threading.Thread(target=_do_sleep, daemon=True).start()
            return True
        except Exception:
            return False
