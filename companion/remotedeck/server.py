"""FastAPI HTTP + WebSocket hub serving the RemoteDeck PWA and real-time control API."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import __version__
from .app_manager import AppManager
from .browser_manager import BrowserManager
from .config import ConfigStore, detect_browser_paths
from .device_manager import DeviceManager
from .discovery import MDNSBroadcaster, get_local_ip
from .input_controller import InputController
from .macro_engine import MacroEngine
from .media_session import get_now_playing
from .startup import is_startup_enabled, set_startup_enabled
from .system_control import SystemController
from .updater import check_for_update, spawn_in_place_update


class PairRequest(BaseModel):
    code: str
    device_name: str = "Mobile Remote"
    platform: str = "mobile"


class RuntimeState:
    """Shared application state for HTTP routes, WebSocket hub, and system tray."""

    def __init__(self, config: ConfigStore | None = None) -> None:
        self.config = config or ConfigStore()
        self.devices = DeviceManager(self.config)
        self.inputs = InputController()
        self.system = SystemController(self.inputs)
        self.browsers = BrowserManager(self.config, self.system)
        self.apps = AppManager(self.system)
        self.macros = MacroEngine(self.config, self.browsers, self.apps, self.system, self.inputs)
        self.clients: dict[WebSocket, str] = {}  # ws -> device_id
        self._clients_lock = asyncio.Lock()
        server_cfg = self.config.get()["server"]
        self.mdns = MDNSBroadcaster(port=int(server_cfg["port"]), name=server_cfg["laptop_name"])
        self._bg_task: asyncio.Task | None = None
        self.on_change_callbacks: list[Any] = []
        self.https_enabled: bool = False
        self.on_request_shutdown: Any = None

    def get_https_url(self) -> str:
        ip = get_local_ip()
        https_port = int(self.config.get()["server"].get("https_port", 8766))
        return f"https://{ip}:{https_port}"

    def request_shutdown(self) -> None:
        if callable(self.on_request_shutdown):
            try:
                self.on_request_shutdown()
            except Exception:
                pass

    def notify_ui(self) -> None:
        for cb in list(self.on_change_callbacks):
            try:
                cb()
            except Exception:
                pass

    def get_pair_url(self) -> str:
        ip = get_local_ip()
        port = int(self.config.get()["server"]["port"])
        info = self.devices.get_pairing_info()
        return f"http://{ip}:{port}/?pair={info['token']}"

    async def broadcast(self, message: dict[str, Any]) -> None:
        payload = json.dumps(message, ensure_ascii=False)
        async with self._clients_lock:
            sockets = list(self.clients.keys())
        stale: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_text(payload)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._clients_lock:
                for ws in stale:
                    dev_id = self.clients.pop(ws, None)
                    if dev_id:
                        self.devices.mark_offline(dev_id)

    async def broadcast_state(self) -> None:
        await self.broadcast({"type": "state", "data": self.config.get_public_state()})
        self.notify_ui()

    async def execute_action(self, action: dict[str, Any]) -> dict[str, Any]:
        atype = (action.get("type") or "").lower()
        target_monitor = self.config.get()["server"].get("target_monitor", "auto")

        if atype == "url":
            res = await asyncio.to_thread(
                self.browsers.open_url,
                action.get("url", ""),
                action.get("browser", "edge"),
                action.get("profile", ""),
                bool(action.get("app_mode", False)),
            )
            return res
        if atype == "browser":
            return await asyncio.to_thread(
                self.browsers.open_browser,
                action.get("browser", "edge"),
                action.get("profile", ""),
            )
        if atype == "macro":
            return await self.macros.run_macro(action.get("macro_id", ""), self.broadcast)
        if atype == "app":
            return await asyncio.to_thread(self.apps.launch, action.get("path", ""))
        if atype == "focus_app":
            return await asyncio.to_thread(
                self.apps.focus_window,
                action.get("hwnd"),
                action.get("target", ""),
                target_monitor,
            )
        if atype == "close_app":
            return await asyncio.to_thread(self.apps.close_window, action.get("hwnd"), action.get("target", ""))
        if atype == "media":
            ok = await asyncio.to_thread(self.inputs.media_command, action.get("command", "play_pause"))
            return {"ok": ok, "error": "" if ok else "Unsupported media command."}
        if atype == "volume":
            cmd = (action.get("command") or "").lower()
            if cmd == "up":
                vol = await asyncio.to_thread(self.system.change_volume, int(action.get("step", 5)))
            elif cmd == "down":
                vol = await asyncio.to_thread(self.system.change_volume, -int(action.get("step", 5)))
            elif cmd == "mute":
                vol = await asyncio.to_thread(self.system.toggle_mute)
            elif cmd == "set":
                vol = await asyncio.to_thread(self.system.set_volume, int(action.get("level", 50)))
            else:
                return {"ok": False, "error": f"Unknown volume command '{cmd}'"}
            await self.broadcast({"type": "volume_state", "data": vol})
            return {"ok": True, "volume": vol}
        if atype == "key":
            ok = await asyncio.to_thread(self.inputs.press_key, action.get("key", ""))
            return {"ok": ok, "error": "" if ok else f"Unknown key '{action.get('key')}'"}
        if atype == "hotkey":
            ok = await asyncio.to_thread(self.inputs.hotkey, action.get("keys", ""))
            return {"ok": ok, "error": "" if ok else f"Invalid hotkey '{action.get('keys')}'"}
        if atype == "text":
            await asyncio.to_thread(self.inputs.type_text, str(action.get("text", "")))
            return {"ok": True}
        if atype == "system":
            cmd = (action.get("command") or "").lower()
            if cmd == "fullscreen":
                ok = await asyncio.to_thread(self.system.toggle_fullscreen)
                return {"ok": ok}
            if cmd == "minimize_all":
                ok = await asyncio.to_thread(self.system.minimize_all)
                return {"ok": ok}
            if cmd == "lock_screen":
                ok = await asyncio.to_thread(self.system.lock_screen)
                return {"ok": ok}
            if cmd == "sleep_pc":
                ok = await asyncio.to_thread(self.system.sleep_pc)
                return {"ok": ok}
            return {"ok": False, "error": f"Unknown system command '{cmd}'"}
        return {"ok": False, "error": f"Unknown action type '{atype}'"}


def _get_web_dist_dir() -> Path:
    here = Path(__file__).resolve().parent
    return here.parent.parent / "web" / "dist"


def _get_ui_build_id() -> str:
    """Read build ID from web/dist/index.html meta tag, or hash index.html as fallback."""
    index_file = _get_web_dist_dir() / "index.html"
    if not index_file.is_file():
        return f"{__version__}-nobuild"
    try:
        raw = index_file.read_bytes()
        text = raw.decode("utf-8", errors="ignore")
        m = re.search(r'<meta\s+name=["\']remotedeck-build["\']\s+content=["\']([^"\']+)["\']', text)
        if m:
            return m.group(1).strip()
        return f"{__version__}-{hashlib.sha256(raw).hexdigest()[:10]}"
    except Exception:
        return __version__


_NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}
_IMMUTABLE_HEADERS = {
    "Cache-Control": "public, max-age=31536000, immutable",
}


def create_app(runtime: RuntimeState | None = None) -> tuple[FastAPI, RuntimeState]:
    state = runtime or RuntimeState()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        state.mdns.start()

        async def _status_loop() -> None:
            last_vol: dict[str, Any] = {}
            last_media: dict[str, Any] = {}
            while True:
                try:
                    if state.clients:
                        vol = await asyncio.to_thread(state.system.get_volume_state)
                        if vol != last_vol:
                            last_vol = vol
                            await state.broadcast({"type": "volume_state", "data": vol})
                        media = await get_now_playing()
                        if media != last_media:
                            last_media = media
                            await state.broadcast({"type": "now_playing", "data": media})
                except Exception:
                    pass
                await asyncio.sleep(2.0)

        state._bg_task = asyncio.create_task(_status_loop())
        try:
            yield
        finally:
            if state._bg_task:
                state._bg_task.cancel()
            state.mdns.stop()

    app = FastAPI(title="RemoteDeck Companion", version=__version__, lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _require_auth(request: Request) -> dict[str, Any]:
        auth = request.headers.get("authorization", "")
        token = ""
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
        if not token:
            token = request.query_params.get("token", "")
        dev = state.devices.verify_token(token)
        if not dev:
            raise HTTPException(status_code=401, detail="Invalid or revoked device token.")
        return dev

    @app.get("/api/health")
    async def health():
        cfg = state.config.get()["server"]
        return {
            "ok": True,
            "app": "RemoteDeck",
            "version": __version__,
            "ui_build_id": _get_ui_build_id(),
            "laptop_name": cfg["laptop_name"],
            "ip": get_local_ip(),
            "port": int(cfg["port"]),
            "https_port": int(cfg.get("https_port", 8766)),
            "https_enabled": bool(state.https_enabled),
            "https_url": state.get_https_url() if state.https_enabled else "",
        }

    @app.post("/api/pair")
    async def pair_device(payload: PairRequest):
        res = state.devices.pair(payload.code, payload.device_name, payload.platform)
        if not res:
            raise HTTPException(status_code=403, detail="Invalid or expired pairing code. Check the laptop window.")
        state.notify_ui()
        await state.broadcast_state()
        return {
            "ok": True,
            **res,
            "laptop_name": state.config.get()["server"]["laptop_name"],
            "state": state.config.get_public_state(),
        }

    @app.get("/api/state")
    async def get_state(request: Request):
        _require_auth(request)
        return {
            "state": state.config.get_public_state(),
            "volume": await asyncio.to_thread(state.system.get_volume_state),
            "now_playing": await get_now_playing(),
            "monitors": await asyncio.to_thread(state.system.list_monitors),
            "browsers_status": await asyncio.to_thread(state.browsers.get_browser_status),
            "startup_enabled": is_startup_enabled(),
            "pairing": {
                "pin": state.devices.get_pairing_info()["pin"],
                "expires_at": state.devices.get_pairing_info()["expires_at"],
                "url": state.get_pair_url(),
            },
            "macro_state": state.macros.get_state(),
            "ip": get_local_ip(),
        }

    @app.post("/api/pairing/rotate")
    async def rotate_pairing(request: Request):
        _require_auth(request)
        info = state.devices.rotate_pairing_code()
        state.notify_ui()
        return {
            "ok": True,
            "pin": info["pin"],
            "expires_at": info["expires_at"],
            "url": state.get_pair_url(),
        }

    @app.get("/api/apps/installed")
    async def installed_apps(request: Request, q: str = Query(default="")):
        _require_auth(request)
        return {"apps": await asyncio.to_thread(state.apps.discover_installed_apps, q)}

    @app.get("/api/apps/running")
    async def running_apps(request: Request):
        _require_auth(request)
        return {"apps": await asyncio.to_thread(state.apps.list_running_apps)}

    @app.get("/api/browsers/detect")
    async def detect_browsers(request: Request):
        _require_auth(request)
        return {"detected": detect_browser_paths(), "status": state.browsers.get_browser_status()}

    @app.get("/api/update/status")
    async def update_status(request: Request, force: int = Query(default=0)):
        _require_auth(request)
        return await asyncio.to_thread(check_for_update, bool(force))

    @app.post("/api/update/apply")
    async def update_apply(request: Request):
        _require_auth(request)
        await state.broadcast({"type": "server_updating", "data": {"message": "Updating laptop & reloading phones..."}})
        res = spawn_in_place_update()

        async def _delayed_shutdown() -> None:
            await asyncio.sleep(0.5)
            state.request_shutdown()

        asyncio.create_task(_delayed_shutdown())
        return res

    @app.post("/api/devices/{device_id}/revoke")
    async def revoke_device(device_id: str, request: Request):
        _require_auth(request)
        ok = state.devices.revoke(device_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Device not found.")
        # Force disconnect any live sockets belonging to the revoked device
        async with state._clients_lock:
            to_close = [ws for ws, did in state.clients.items() if did == device_id]
        for ws in to_close:
            try:
                await ws.close(code=4001, reason="Device revoked")
            except Exception:
                pass
        await state.broadcast_state()
        return {"ok": True}

    @app.websocket("/ws")
    async def websocket_endpoint(ws: WebSocket):
        token = ws.query_params.get("token", "")
        device = state.devices.verify_token(token)
        if not device:
            await ws.accept()
            await ws.send_text(json.dumps({"type": "auth_error", "error": "Invalid or revoked token"}))
            await ws.close(code=4001)
            return

        await ws.accept()
        device_id = device["id"]
        async with state._clients_lock:
            state.clients[ws] = device_id
            state.devices.mark_online(device_id)
        state.notify_ui()

        # Send initial full snapshot right away
        try:
            init_payload = {
                "type": "init",
                "data": {
                    "device_id": device_id,
                    "version": __version__,
                    "ui_build_id": _get_ui_build_id(),
                    "https_enabled": bool(state.https_enabled),
                    "https_port": int(state.config.get()["server"].get("https_port", 8766)),
                    "https_url": state.get_https_url() if state.https_enabled else "",
                    "state": state.config.get_public_state(),
                    "volume": await asyncio.to_thread(state.system.get_volume_state),
                    "now_playing": await get_now_playing(),
                    "monitors": await asyncio.to_thread(state.system.list_monitors),
                    "browsers_status": await asyncio.to_thread(state.browsers.get_browser_status),
                    "startup_enabled": is_startup_enabled(),
                    "macro_state": state.macros.get_state(),
                    "ip": get_local_ip(),
                    "devices": state.devices.list_devices(),
                },
            }
            await ws.send_text(json.dumps(init_payload, ensure_ascii=False))

            while True:
                raw = await ws.receive_text()
                try:
                    msg = json.loads(raw)
                except Exception:
                    continue
                mtype = msg.get("type", "")
                req_id = msg.get("id")

                if mtype == "ping":
                    await ws.send_text(
                        json.dumps({"type": "pong", "ts": msg.get("ts"), "server_ts": int(time.time() * 1000)})
                    )
                    continue

                # High-frequency touchpad events (no ack overhead)
                if mtype == "mouse_move":
                    state.inputs.mouse_move(msg.get("dx", 0), msg.get("dy", 0))
                    continue
                if mtype == "mouse_scroll":
                    state.inputs.mouse_scroll(msg.get("dy", 0), msg.get("dx", 0))
                    continue
                if mtype == "mouse_click":
                    state.inputs.mouse_click(msg.get("button", "left"), bool(msg.get("double", False)))
                    continue
                if mtype == "mouse_button":
                    state.inputs.mouse_button(msg.get("button", "left"), msg.get("state", "up"))
                    continue

                if mtype == "action":
                    result = await state.execute_action(msg.get("action") or {})
                    await ws.send_text(json.dumps({"type": "ack", "id": req_id, **result}))
                    continue

                if mtype == "macro_cancel":
                    cancelled = state.macros.cancel()
                    await ws.send_text(json.dumps({"type": "ack", "id": req_id, "ok": cancelled}))
                    continue

                if mtype == "save_pages":
                    pages = msg.get("pages")
                    if isinstance(pages, list):
                        state.config.update(lambda d: d.__setitem__("pages", pages))
                        await state.broadcast_state()
                        await ws.send_text(json.dumps({"type": "ack", "id": req_id, "ok": True}))
                    continue

                if mtype == "save_macros":
                    macros = msg.get("macros")
                    if isinstance(macros, list):
                        state.config.update(lambda d: d.__setitem__("macros", macros))
                        await state.broadcast_state()
                        await ws.send_text(json.dumps({"type": "ack", "id": req_id, "ok": True}))
                    continue

                if mtype == "save_favorites":
                    favs = msg.get("favorite_apps")
                    if isinstance(favs, list):
                        state.config.update(lambda d: d.__setitem__("favorite_apps", favs))
                        await state.broadcast_state()
                        await ws.send_text(json.dumps({"type": "ack", "id": req_id, "ok": True}))
                    continue

                if mtype == "save_layouts":
                    layouts = msg.get("layouts")
                    active_id = msg.get("active_layout_id")
                    if isinstance(layouts, list):
                        def _apply_layouts(d: dict[str, Any]) -> None:
                            d["layouts"] = layouts
                            if isinstance(active_id, str):
                                d["active_layout_id"] = active_id
                        state.config.update(_apply_layouts)
                        await state.broadcast_state()
                        await ws.send_text(json.dumps({"type": "ack", "id": req_id, "ok": True}))
                    continue

                if mtype == "update_settings":
                    updates = msg.get("settings") or {}

                    def _apply(d: dict[str, Any]) -> None:
                        if "laptop_name" in updates and str(updates["laptop_name"]).strip():
                            d["server"]["laptop_name"] = str(updates["laptop_name"]).strip()[:48]
                        if "target_monitor" in updates:
                            d["server"]["target_monitor"] = str(updates["target_monitor"])
                        if "browsers" in updates and isinstance(updates["browsers"], dict):
                            for bkey in ("edge", "brave"):
                                if bkey in updates["browsers"] and isinstance(updates["browsers"][bkey], dict):
                                    bdata = updates["browsers"][bkey]
                                    if "path" in bdata:
                                        d["browsers"][bkey]["path"] = str(bdata["path"]).strip()
                                    if "default_profile" in bdata:
                                        d["browsers"][bkey]["default_profile"] = str(bdata["default_profile"]).strip()

                    state.config.update(_apply)
                    if "startup_enabled" in updates:
                        set_startup_enabled(bool(updates["startup_enabled"]))
                    await state.broadcast_state()
                    await ws.send_text(
                        json.dumps(
                            {
                                "type": "settings_meta",
                                "data": {
                                    "browsers_status": state.browsers.get_browser_status(),
                                    "monitors": state.system.list_monitors(),
                                    "startup_enabled": is_startup_enabled(),
                                },
                            }
                        )
                    )
                    await ws.send_text(json.dumps({"type": "ack", "id": req_id, "ok": True}))
                    continue

                if mtype == "refresh_meta":
                    await ws.send_text(
                        json.dumps(
                            {
                                "type": "meta",
                                "data": {
                                    "version": __version__,
                                    "ui_build_id": _get_ui_build_id(),
                                    "https_enabled": bool(state.https_enabled),
                                    "https_port": int(state.config.get()["server"].get("https_port", 8766)),
                                    "https_url": state.get_https_url() if state.https_enabled else "",
                                    "volume": await asyncio.to_thread(state.system.get_volume_state),
                                    "now_playing": await get_now_playing(),
                                    "monitors": await asyncio.to_thread(state.system.list_monitors),
                                    "browsers_status": await asyncio.to_thread(state.browsers.get_browser_status),
                                    "startup_enabled": is_startup_enabled(),
                                    "devices": state.devices.list_devices(),
                                    "ip": get_local_ip(),
                                },
                            }
                        )
                    )
                    continue

        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            async with state._clients_lock:
                removed_dev = state.clients.pop(ws, None)
                if removed_dev:
                    state.devices.mark_offline(removed_dev)
            state.notify_ui()

    # Serve built React PWA static files with strict no-cache for HTML/manifest
    web_dist = _get_web_dist_dir()
    if web_dist.exists():
        @app.get("/{full_path:path}")
        async def serve_spa(full_path: str):
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API route not found")
            if full_path:
                candidate = (web_dist / full_path).resolve()
                if candidate.is_file() and str(candidate).startswith(str(web_dist.resolve())):
                    headers = (
                        _IMMUTABLE_HEADERS
                        if full_path.startswith("assets/")
                        else _NO_CACHE_HEADERS
                    )
                    return FileResponse(str(candidate), headers=headers)
            index_file = web_dist / "index.html"
            if index_file.exists():
                return FileResponse(str(index_file), headers=_NO_CACHE_HEADERS)
            return JSONResponse({"ok": False, "error": "PWA not built yet. Run npm run build in web/."}, status_code=503)
    else:
        @app.get("/")
        async def root_fallback():
            return {
                "app": "RemoteDeck Companion",
                "version": __version__,
                "status": "PWA build not found in web/dist. Run `npm run build` in web/.",
                "health": "/api/health",
            }

    return app, state
