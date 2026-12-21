"""Device pairing, persistent bearer tokens, and active connection tracking."""

from __future__ import annotations

import hashlib
import secrets
import threading
import time
import uuid
from typing import Any

from .config import ConfigStore


PAIR_TTL_SECONDS = 600  # 10 minutes


class DeviceManager:
    """Manages one-time QR/PIN pairing codes and trusted mobile devices."""

    def __init__(self, config: ConfigStore) -> None:
        self.config = config
        self._lock = threading.RLock()
        self._pair_token: str = ""
        self._pair_pin: str = ""
        self._pair_expires_at: float = 0.0
        self._online_devices: dict[str, int] = {}  # device_id -> active socket count
        self.rotate_pairing_code()

    def _hash_token(self, token: str) -> str:
        salt = self.config.get().get("secret_salt", "remotedeck")
        return hashlib.sha256(f"{salt}:{token}".encode("utf-8")).hexdigest()

    def rotate_pairing_code(self) -> dict[str, Any]:
        with self._lock:
            self._pair_token = secrets.token_urlsafe(12)
            self._pair_pin = f"{secrets.randbelow(1_000_000):06d}"
            self._pair_expires_at = time.time() + PAIR_TTL_SECONDS
            return {
                "token": self._pair_token,
                "pin": self._pair_pin,
                "expires_at": int(self._pair_expires_at),
            }

    def get_pairing_info(self) -> dict[str, Any]:
        with self._lock:
            if time.time() >= self._pair_expires_at:
                return self.rotate_pairing_code()
            return {
                "token": self._pair_token,
                "pin": self._pair_pin,
                "expires_at": int(self._pair_expires_at),
            }

    def pair(self, code: str, device_name: str, device_platform: str = "mobile") -> dict[str, Any] | None:
        """Exchange a valid one-time QR token or 6-digit PIN for a persistent device token."""
        cleaned = (code or "").strip()
        if not cleaned:
            return None

        with self._lock:
            if time.time() >= self._pair_expires_at:
                return None
            token_match = secrets.compare_digest(cleaned, self._pair_token)
            pin_match = secrets.compare_digest(cleaned.replace(" ", "").replace("-", ""), self._pair_pin)
            if not (token_match or pin_match):
                return None

            # Issue persistent device token
            device_id = f"dev-{uuid.uuid4().hex[:10]}"
            raw_token = secrets.token_urlsafe(32)
            token_hash = self._hash_token(raw_token)
            now = int(time.time())
            safe_name = (device_name or "Mobile Remote").strip()[:48]
            safe_platform = (device_platform or "mobile").strip()[:24]

            def _add(data: dict[str, Any]) -> None:
                data.setdefault("trusted_devices", []).append(
                    {
                        "id": device_id,
                        "name": safe_name,
                        "platform": safe_platform,
                        "token_hash": token_hash,
                        "created_at": now,
                        "last_seen": now,
                    }
                )

            self.config.update(_add)
            # Rotate pairing code after successful pairing for security
            self.rotate_pairing_code()

            return {
                "device_id": device_id,
                "device_name": safe_name,
                "device_token": raw_token,
            }

    def verify_token(self, raw_token: str | None) -> dict[str, Any] | None:
        if not raw_token:
            return None
        candidate_hash = self._hash_token(raw_token.strip())
        now = int(time.time())
        matched: dict[str, Any] | None = None

        def _check(data: dict[str, Any]) -> None:
            nonlocal matched
            for d in data.get("trusted_devices", []):
                stored = d.get("token_hash", "")
                if stored and secrets.compare_digest(candidate_hash, stored):
                    d["last_seen"] = now
                    matched = {
                        "id": d["id"],
                        "name": d.get("name", "Mobile Remote"),
                        "platform": d.get("platform", "mobile"),
                        "created_at": d.get("created_at"),
                        "last_seen": now,
                    }
                    break

        self.config.update(_check)
        return matched

    def revoke(self, device_id: str) -> bool:
        removed = False

        def _remove(data: dict[str, Any]) -> None:
            nonlocal removed
            devices = data.get("trusted_devices", [])
            new_devices = [d for d in devices if d.get("id") != device_id]
            removed = len(new_devices) != len(devices)
            data["trusted_devices"] = new_devices

        self.config.update(_remove)
        return removed

    def mark_online(self, device_id: str) -> None:
        with self._lock:
            self._online_devices[device_id] = self._online_devices.get(device_id, 0) + 1

    def mark_offline(self, device_id: str) -> None:
        with self._lock:
            count = self._online_devices.get(device_id, 0) - 1
            if count <= 0:
                self._online_devices.pop(device_id, None)
            else:
                self._online_devices[device_id] = count

    def list_devices(self) -> list[dict[str, Any]]:
        with self._lock:
            raw = self.config.get().get("trusted_devices", [])
            return [
                {
                    "id": d["id"],
                    "name": d.get("name", "Mobile Remote"),
                    "platform": d.get("platform", "mobile"),
                    "created_at": d.get("created_at"),
                    "last_seen": d.get("last_seen"),
                    "online": self._online_devices.get(d["id"], 0) > 0,
                }
                for d in raw
            ]

    def online_count(self) -> int:
        with self._lock:
            return len(self._online_devices)
