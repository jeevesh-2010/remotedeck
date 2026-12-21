"""Live Now Playing info via Windows SMTC (when available) with smart foreground fallback."""

from __future__ import annotations

import asyncio
from typing import Any

import win32gui

MEDIA_TITLE_MARKERS = (
    ("youtube music", "YouTube Music"),
    ("youtube", "YouTube"),
    ("netflix", "Netflix"),
    ("prime video", "Prime Video"),
    ("hotstar", "JioHotstar"),
    ("spotify", "Spotify"),
    ("vlc", "VLC"),
    ("plex", "Plex"),
)


def _fallback_from_foreground() -> dict[str, Any]:
    """Lightweight fallback reading active window title when WinRT SMTC bindings aren't installed."""
    try:
        hwnd = win32gui.GetForegroundWindow()
        title = (win32gui.GetWindowText(hwnd) or "").strip() if hwnd else ""
    except Exception:
        title = ""

    lower = title.lower()
    source = ""
    clean_title = title
    for marker, label in MEDIA_TITLE_MARKERS:
        if marker in lower:
            source = label
            # Strip trailing browser suffixes
            for suffix in (" - Microsoft Edge", " - Brave", " - Google Chrome", " - YouTube"):
                if clean_title.endswith(suffix):
                    clean_title = clean_title[: -len(suffix)].strip()
            break

    return {
        "available": bool(source),
        "title": clean_title if source else (title[:64] or "Nothing playing"),
        "artist": source or "Windows Desktop",
        "status": "active" if source else "idle",
        "source": "window",
    }


async def get_now_playing() -> dict[str, Any]:
    """Query Windows GlobalSystemMediaTransportControls if installed, else fallback cleanly."""
    try:
        from winsdk.windows.media.control import (  # type: ignore[import-not-found]
            GlobalSystemMediaTransportControlsSessionManager as MediaManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
        )

        manager = await MediaManager.request_async()
        session = manager.get_current_session()
        if session is not None:
            props = await session.try_get_media_properties_async()
            info = session.get_playback_info()
            status_map = {
                PlaybackStatus.PLAYING: "playing",
                PlaybackStatus.PAUSED: "paused",
                PlaybackStatus.STOPPED: "stopped",
            }
            status_str = status_map.get(info.playback_status, "idle")
            app_id = (session.source_app_user_model_id or "").split("!")[0]
            return {
                "available": True,
                "title": props.title or "Unknown title",
                "artist": props.artist or app_id or "Media",
                "status": status_str,
                "source": "smtc",
            }
    except Exception:
        pass

    return await asyncio.to_thread(_fallback_from_foreground)
