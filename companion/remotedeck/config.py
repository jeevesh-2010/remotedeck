"""Local JSON configuration store with atomic writes and sensible defaults."""

from __future__ import annotations

import copy
import json
import os
import platform
import secrets
import shutil
import threading
import uuid
from pathlib import Path
from typing import Any


def get_config_dir() -> Path:
    override = os.environ.get("REMOTEDECK_CONFIG_DIR")
    if override:
        path = Path(override)
    else:
        appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        path = Path(appdata) / "RemoteDeck"
    path.mkdir(parents=True, exist_ok=True)
    return path


def detect_browser_paths() -> dict[str, str]:
    """Detect installed Microsoft Edge and Brave Browser executables."""
    candidates = {
        "edge": [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
        ],
        "brave": [
            r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
            r"C:\Program Files (x86)\BraveSoftware\Brave-Browser\Application\brave.exe",
            os.path.expandvars(r"%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe"),
        ],
    }
    found: dict[str, str] = {"edge": "", "brave": ""}
    for key, paths in candidates.items():
        for p in paths:
            if p and os.path.isfile(p):
                found[key] = p
                break
        if not found[key]:
            exe = "msedge" if key == "edge" else "brave"
            which = shutil.which(exe)
            if which:
                found[key] = which
    return found


def build_default_config() -> dict[str, Any]:
    detected = detect_browser_paths()
    hostname = platform.node() or "Living Room PC"

    entertainment_page_id = "page-entertainment"
    media_page_id = "page-media"
    shortcuts_page_id = "page-shortcuts"

    macro_movie = "macro-movie-mode"
    macro_youtube = "macro-youtube-mode"
    macro_relax = "macro-relax-mode"
    macro_desktop = "macro-desktop-mode"

    return {
        "version": 1,
        "server": {
            "host": "0.0.0.0",
            "port": 8765,
            "https_port": 8766,
            "laptop_name": hostname,
            "target_monitor": "auto",  # "auto" | monitor device name
        },
        "browsers": {
            "edge": {
                "name": "Microsoft Edge",
                "path": detected["edge"],
                "default_profile": "",
            },
            "brave": {
                "name": "Brave Browser",
                "path": detected["brave"],
                "default_profile": "",
            },
        },
        "pages": [
            {
                "id": entertainment_page_id,
                "name": "Entertainment",
                "icon": "tv",
                "tiles": [
                    {
                        "id": "tile-movie-mode",
                        "name": "Movie Mode",
                        "icon": "clapperboard",
                        "color": "#7c2d12",
                        "size": "2x1",
                        "action": {"type": "macro", "macro_id": macro_movie},
                    },
                    {
                        "id": "tile-netflix",
                        "name": "Netflix",
                        "icon": "film",
                        "color": "#991b1b",
                        "size": "1x1",
                        "action": {
                            "type": "url",
                            "url": "https://www.netflix.com",
                            "browser": "edge",
                            "profile": "",
                            "app_mode": False,
                        },
                    },
                    {
                        "id": "tile-youtube",
                        "name": "YouTube",
                        "icon": "youtube",
                        "color": "#b91c1c",
                        "size": "1x1",
                        "action": {
                            "type": "url",
                            "url": "https://www.youtube.com",
                            "browser": "brave",
                            "profile": "",
                            "app_mode": False,
                        },
                    },
                    {
                        "id": "tile-prime",
                        "name": "Prime Video",
                        "icon": "play-square",
                        "color": "#075985",
                        "size": "1x1",
                        "action": {
                            "type": "url",
                            "url": "https://www.primevideo.com",
                            "browser": "edge",
                            "profile": "",
                            "app_mode": False,
                        },
                    },
                    {
                        "id": "tile-jiohotstar",
                        "name": "JioHotstar",
                        "icon": "sparkles",
                        "color": "#1e3a8a",
                        "size": "1x1",
                        "action": {
                            "type": "url",
                            "url": "https://www.hotstar.com",
                            "browser": "edge",
                            "profile": "",
                            "app_mode": False,
                        },
                    },
                    {
                        "id": "tile-ytmusic",
                        "name": "YT Music",
                        "icon": "music",
                        "color": "#881337",
                        "size": "1x1",
                        "action": {
                            "type": "url",
                            "url": "https://music.youtube.com",
                            "browser": "brave",
                            "profile": "",
                            "app_mode": False,
                        },
                    },
                    {
                        "id": "tile-play-pause",
                        "name": "Play / Pause",
                        "icon": "play",
                        "color": "#1f2937",
                        "size": "1x1",
                        "action": {"type": "media", "command": "play_pause"},
                    },
                    {
                        "id": "tile-fullscreen",
                        "name": "Full Screen",
                        "icon": "maximize",
                        "color": "#1f2937",
                        "size": "1x1",
                        "action": {"type": "system", "command": "fullscreen"},
                    },
                    {
                        "id": "tile-desktop-mode",
                        "name": "Desktop",
                        "icon": "monitor",
                        "color": "#1e293b",
                        "size": "1x1",
                        "action": {"type": "macro", "macro_id": macro_desktop},
                    },
                ],
            },
            {
                "id": media_page_id,
                "name": "Media",
                "icon": "sliders-horizontal",
                "tiles": [
                    {
                        "id": "tile-m-play",
                        "name": "Play / Pause",
                        "icon": "play",
                        "color": "#27272a",
                        "size": "2x1",
                        "action": {"type": "media", "command": "play_pause"},
                    },
                    {
                        "id": "tile-m-mute",
                        "name": "Mute",
                        "icon": "volume-x",
                        "color": "#3f3f46",
                        "size": "1x1",
                        "action": {"type": "volume", "command": "mute"},
                    },
                    {
                        "id": "tile-m-prev",
                        "name": "Previous",
                        "icon": "skip-back",
                        "color": "#27272a",
                        "size": "1x1",
                        "action": {"type": "media", "command": "prev"},
                    },
                    {
                        "id": "tile-m-stop",
                        "name": "Stop",
                        "icon": "square",
                        "color": "#27272a",
                        "size": "1x1",
                        "action": {"type": "media", "command": "stop"},
                    },
                    {
                        "id": "tile-m-next",
                        "name": "Next",
                        "icon": "skip-forward",
                        "color": "#27272a",
                        "size": "1x1",
                        "action": {"type": "media", "command": "next"},
                    },
                    {
                        "id": "tile-m-voldown",
                        "name": "Vol -",
                        "icon": "volume-1",
                        "color": "#1e293b",
                        "size": "1x1",
                        "action": {"type": "volume", "command": "down", "step": 5},
                    },
                    {
                        "id": "tile-m-volup",
                        "name": "Vol +",
                        "icon": "volume-2",
                        "color": "#1e293b",
                        "size": "1x1",
                        "action": {"type": "volume", "command": "up", "step": 5},
                    },
                    {
                        "id": "tile-m-fs",
                        "name": "Full Screen",
                        "icon": "maximize",
                        "color": "#1e293b",
                        "size": "1x1",
                        "action": {"type": "system", "command": "fullscreen"},
                    },
                    {
                        "id": "tile-m-back",
                        "name": "Back",
                        "icon": "arrow-left",
                        "color": "#27272a",
                        "size": "1x1",
                        "action": {"type": "key", "key": "browser_back"},
                    },
                    {
                        "id": "tile-m-home",
                        "name": "Home",
                        "icon": "home",
                        "color": "#27272a",
                        "size": "1x1",
                        "action": {"type": "key", "key": "browser_home"},
                    },
                    {
                        "id": "tile-m-alttab",
                        "name": "Switch App",
                        "icon": "layers",
                        "color": "#27272a",
                        "size": "1x1",
                        "action": {"type": "hotkey", "keys": "alt+tab"},
                    },
                ],
            },
            {
                "id": shortcuts_page_id,
                "name": "Shortcuts",
                "icon": "zap",
                "tiles": [
                    {
                        "id": "tile-s-ytmode",
                        "name": "YouTube Mode",
                        "icon": "youtube",
                        "color": "#991b1b",
                        "size": "2x1",
                        "action": {"type": "macro", "macro_id": macro_youtube},
                    },
                    {
                        "id": "tile-s-relax",
                        "name": "Relax Mode",
                        "icon": "headphones",
                        "color": "#4c1d95",
                        "size": "1x1",
                        "action": {"type": "macro", "macro_id": macro_relax},
                    },
                    {
                        "id": "tile-s-edge",
                        "name": "Edge",
                        "icon": "globe",
                        "color": "#0c4a6e",
                        "size": "1x1",
                        "action": {"type": "browser", "browser": "edge"},
                    },
                    {
                        "id": "tile-s-brave",
                        "name": "Brave",
                        "icon": "shield",
                        "color": "#7c2d12",
                        "size": "1x1",
                        "action": {"type": "browser", "browser": "brave"},
                    },
                    {
                        "id": "tile-s-lock",
                        "name": "Lock PC",
                        "icon": "lock",
                        "color": "#3f3f46",
                        "size": "1x1",
                        "action": {"type": "system", "command": "lock_screen"},
                    },
                ],
            },
        ],
        "macros": [
            {
                "id": macro_movie,
                "name": "Movie Mode",
                "description": "Launch Netflix in Edge, maximize, set comfortable volume and full screen.",
                "icon": "clapperboard",
                "color": "#7c2d12",
                "steps": [
                    {"id": "st-1", "type": "minimize_all", "label": "Clear distractions", "delay_ms": 300},
                    {
                        "id": "st-2",
                        "type": "open_url",
                        "label": "Open Netflix in Edge",
                        "url": "https://www.netflix.com",
                        "browser": "edge",
                        "app_mode": False,
                        "delay_ms": 1500,
                    },
                    {"id": "st-3", "type": "volume_set", "label": "Set volume to 55%", "level": 55, "delay_ms": 200},
                    {"id": "st-4", "type": "fullscreen", "label": "Enter full screen", "delay_ms": 0},
                ],
            },
            {
                "id": macro_youtube,
                "name": "YouTube Mode",
                "description": "Open YouTube in Brave Browser and maximize for TV viewing.",
                "icon": "youtube",
                "color": "#991b1b",
                "steps": [
                    {
                        "id": "st-yt-1",
                        "type": "open_url",
                        "label": "Open YouTube in Brave",
                        "url": "https://www.youtube.com",
                        "browser": "brave",
                        "app_mode": False,
                        "delay_ms": 1200,
                    },
                    {"id": "st-yt-2", "type": "volume_set", "label": "Set volume to 50%", "level": 50, "delay_ms": 0},
                ],
            },
            {
                "id": macro_relax,
                "name": "Relax Mode",
                "description": "Open YouTube Music in Brave at a gentle volume.",
                "icon": "headphones",
                "color": "#4c1d95",
                "steps": [
                    {
                        "id": "st-rx-1",
                        "type": "open_url",
                        "label": "Open YouTube Music",
                        "url": "https://music.youtube.com",
                        "browser": "brave",
                        "app_mode": False,
                        "delay_ms": 1000,
                    },
                    {"id": "st-rx-2", "type": "volume_set", "label": "Set volume to 35%", "level": 35, "delay_ms": 0},
                ],
            },
            {
                "id": macro_desktop,
                "name": "Desktop Mode",
                "description": "Exit full screen and return to the Windows desktop.",
                "icon": "monitor",
                "color": "#1e293b",
                "steps": [
                    {"id": "st-dk-1", "type": "key_press", "label": "Exit full screen", "key": "escape", "delay_ms": 200},
                    {"id": "st-dk-2", "type": "minimize_all", "label": "Show desktop", "delay_ms": 0},
                ],
            },
        ],
        "favorite_apps": [],
        "layouts": [],
        "active_layout_id": "",
        "trusted_devices": [],
        "secret_salt": secrets.token_hex(16),
    }


def _deep_merge(base: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    result = copy.deepcopy(base)
    for k, v in incoming.items():
        if k in result and isinstance(result[k], dict) and isinstance(v, dict):
            result[k] = _deep_merge(result[k], v)
        else:
            result[k] = v
    return result


class ConfigStore:
    """Thread-safe local JSON configuration manager."""

    def __init__(self, path: Path | None = None) -> None:
        self.config_dir = get_config_dir()
        self.path = path or (self.config_dir / "config.json")
        self._lock = threading.RLock()
        self._data: dict[str, Any] = {}
        self.load()

    def load(self) -> dict[str, Any]:
        with self._lock:
            defaults = build_default_config()
            if self.path.exists():
                try:
                    raw = json.loads(self.path.read_text(encoding="utf-8"))
                    if isinstance(raw, dict):
                        # Preserve user's pages/macros/favorites directly while filling missing top-level keys
                        merged = _deep_merge(defaults, raw)
                        for list_key in ("pages", "macros", "favorite_apps", "layouts", "trusted_devices"):
                            if list_key in raw and isinstance(raw[list_key], list):
                                merged[list_key] = raw[list_key]
                        # Auto-fill browser paths if empty
                        detected = detect_browser_paths()
                        for bkey in ("edge", "brave"):
                            if not merged["browsers"][bkey].get("path") and detected[bkey]:
                                merged["browsers"][bkey]["path"] = detected[bkey]
                        self._data = merged
                        return copy.deepcopy(self._data)
                except Exception:
                    # Backup corrupt file rather than losing it silently
                    backup = self.path.with_suffix(f".corrupt-{uuid.uuid4().hex[:6]}.json")
                    try:
                        shutil.copy2(self.path, backup)
                    except Exception:
                        pass
            self._data = defaults
            self._save_unlocked()
            return copy.deepcopy(self._data)

    def _save_unlocked(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)

    def get(self) -> dict[str, Any]:
        with self._lock:
            return copy.deepcopy(self._data)

    def get_public_state(self) -> dict[str, Any]:
        """Return config payload safe to sync to paired phones (no token hashes or salt)."""
        with self._lock:
            devices = [
                {
                    "id": d["id"],
                    "name": d.get("name", "Mobile Device"),
                    "platform": d.get("platform", "unknown"),
                    "created_at": d.get("created_at"),
                    "last_seen": d.get("last_seen"),
                }
                for d in self._data.get("trusted_devices", [])
            ]
            return {
                "server": {
                    "laptop_name": self._data["server"]["laptop_name"],
                    "port": self._data["server"]["port"],
                    "https_port": self._data["server"].get("https_port", 8766),
                    "target_monitor": self._data["server"].get("target_monitor", "auto"),
                },
                "browsers": copy.deepcopy(self._data["browsers"]),
                "pages": copy.deepcopy(self._data["pages"]),
                "macros": copy.deepcopy(self._data["macros"]),
                "favorite_apps": copy.deepcopy(self._data["favorite_apps"]),
                "layouts": copy.deepcopy(self._data.get("layouts", [])),
                "active_layout_id": self._data.get("active_layout_id", ""),
                "trusted_devices": devices,
            }

    def update(self, mutator) -> dict[str, Any]:
        with self._lock:
            result = mutator(self._data)
            self._save_unlocked()
            return result
