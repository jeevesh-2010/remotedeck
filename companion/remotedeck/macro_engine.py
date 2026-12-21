"""Async sequential Macro Engine with fail-soft execution, delays, cancellation, and progress."""

from __future__ import annotations

import asyncio
from typing import Any, Awaitable, Callable

from .app_manager import AppManager
from .browser_manager import BrowserManager
from .config import ConfigStore
from .input_controller import InputController
from .system_control import SystemController

BroadcastFn = Callable[[dict[str, Any]], Awaitable[None]]


class MacroEngine:
    """Runs multi-step macros sequentially while streaming live progress to all clients."""

    def __init__(
        self,
        config: ConfigStore,
        browsers: BrowserManager,
        apps: AppManager,
        system: SystemController,
        inputs: InputController,
    ) -> None:
        self.config = config
        self.browsers = browsers
        self.apps = apps
        self.system = system
        self.inputs = inputs
        self._running_task: asyncio.Task | None = None
        self._cancel_event: asyncio.Event | None = None
        self._current_state: dict[str, Any] = {"running": False}

    def get_state(self) -> dict[str, Any]:
        return dict(self._current_state)

    def cancel(self) -> bool:
        if self._cancel_event and not self._cancel_event.is_set():
            self._cancel_event.set()
            return True
        return False

    async def run_macro(self, macro_id: str, broadcast: BroadcastFn) -> dict[str, Any]:
        macro = next((m for m in self.config.get().get("macros", []) if m["id"] == macro_id), None)
        if not macro:
            return {"ok": False, "error": f"Macro '{macro_id}' not found."}

        # Cancel any currently running macro cleanly
        if self._running_task and not self._running_task.done():
            self.cancel()
            try:
                await asyncio.wait_for(self._running_task, timeout=2.0)
            except Exception:
                pass

        self._cancel_event = asyncio.Event()
        cancel_ev = self._cancel_event

        async def _runner() -> None:
            steps = macro.get("steps", [])
            total = len(steps)
            warnings: list[str] = []

            self._current_state = {
                "running": True,
                "macro_id": macro_id,
                "macro_name": macro.get("name", "Macro"),
                "step_index": 0,
                "total_steps": total,
                "step_label": "Starting...",
                "warnings": [],
                "cancelled": False,
            }
            await broadcast({"type": "macro_progress", "data": dict(self._current_state)})

            for idx, step in enumerate(steps):
                if cancel_ev.is_set():
                    self._current_state.update(
                        {"running": False, "cancelled": True, "step_label": "Cancelled"}
                    )
                    await broadcast({"type": "macro_progress", "data": dict(self._current_state)})
                    return

                label = step.get("label") or step.get("type", "Step").replace("_", " ").title()
                self._current_state.update(
                    {"step_index": idx + 1, "step_label": label, "total_steps": total}
                )
                await broadcast({"type": "macro_progress", "data": dict(self._current_state)})

                result = await asyncio.to_thread(self._execute_step, step)
                if not result.get("ok", True):
                    err = result.get("error") or f"Step '{label}' failed"
                    warnings.append(err)
                    self._current_state["warnings"] = list(warnings)
                    await broadcast({"type": "macro_progress", "data": dict(self._current_state)})

                delay_ms = int(step.get("delay_ms") or 0)
                if delay_ms > 0 and idx < total - 1:
                    try:
                        await asyncio.wait_for(cancel_ev.wait(), timeout=delay_ms / 1000.0)
                        self._current_state.update(
                            {"running": False, "cancelled": True, "step_label": "Cancelled"}
                        )
                        await broadcast({"type": "macro_progress", "data": dict(self._current_state)})
                        return
                    except asyncio.TimeoutError:
                        pass

            self._current_state.update(
                {
                    "running": False,
                    "cancelled": False,
                    "step_label": "Done with warnings" if warnings else "Completed",
                    "warnings": warnings,
                }
            )
            await broadcast({"type": "macro_progress", "data": dict(self._current_state)})
            # Push refreshed volume after macro finishes
            await broadcast({"type": "volume_state", "data": await asyncio.to_thread(self.system.get_volume_state)})

        self._running_task = asyncio.create_task(_runner())
        return {"ok": True, "macro_id": macro_id, "name": macro.get("name", "Macro")}

    def _execute_step(self, step: dict[str, Any]) -> dict[str, Any]:
        stype = (step.get("type") or "").lower()
        target_monitor = self.config.get()["server"].get("target_monitor", "auto")

        try:
            if stype == "open_url":
                return self.browsers.open_url(
                    step.get("url", ""),
                    browser_key=step.get("browser", "edge"),
                    profile=step.get("profile", ""),
                    app_mode=bool(step.get("app_mode", False)),
                )
            if stype == "open_browser":
                return self.browsers.open_browser(
                    browser_key=step.get("browser", "edge"),
                    profile=step.get("profile", ""),
                )
            if stype == "launch_app":
                return self.apps.launch(step.get("path", ""))
            if stype == "focus_app":
                return self.apps.focus_window(name_or_exe=step.get("target", ""), target_monitor=target_monitor)
            if stype == "close_app":
                return self.apps.close_window(name_or_exe=step.get("target", ""))
            if stype == "volume_set":
                self.system.set_volume(int(step.get("level", 50)))
                return {"ok": True}
            if stype == "mute":
                self.system.toggle_mute()
                return {"ok": True}
            if stype == "media":
                ok = self.inputs.media_command(step.get("command", "play_pause"))
                return {"ok": ok, "error": "" if ok else "Unsupported media command"}
            if stype == "key_press":
                ok = self.inputs.press_key(step.get("key", ""))
                return {"ok": ok, "error": "" if ok else f"Unknown key '{step.get('key')}'"}
            if stype == "hotkey":
                ok = self.inputs.hotkey(step.get("keys", ""))
                return {"ok": ok, "error": "" if ok else f"Invalid hotkey '{step.get('keys')}'"}
            if stype == "fullscreen":
                return {"ok": self.system.toggle_fullscreen()}
            if stype == "minimize_all":
                return {"ok": self.system.minimize_all()}
            if stype == "wait":
                return {"ok": True}  # Handled via step.delay_ms
            if stype == "lock_screen":
                return {"ok": self.system.lock_screen()}
            if stype == "sleep_pc":
                return {"ok": self.system.sleep_pc()}
            return {"ok": False, "error": f"Unknown step type '{stype}'"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
