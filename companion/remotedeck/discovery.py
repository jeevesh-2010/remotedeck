"""Local Wi-Fi IPv4 detection and optional mDNS broadcaster (remotedeck.local)."""

from __future__ import annotations

import socket


def get_local_ip() -> str:
    """Find the active LAN IPv4 address without sending external traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    finally:
        sock.close()

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                return ip
    except Exception:
        pass
    return "127.0.0.1"


class MDNSBroadcaster:
    """Publishes _http._tcp / remotedeck.local on the home Wi-Fi when zeroconf is available."""

    def __init__(self, port: int, name: str = "RemoteDeck") -> None:
        self.port = port
        self.name = name
        self._zeroconf = None
        self._info = None

    def start(self) -> None:
        try:
            from zeroconf import ServiceInfo, Zeroconf

            ip = get_local_ip()
            if ip == "127.0.0.1":
                return
            self._zeroconf = Zeroconf()
            self._info = ServiceInfo(
                "_http._tcp.local.",
                f"RemoteDeck._http._tcp.local.",
                addresses=[socket.inet_aton(ip)],
                port=self.port,
                properties={"path": "/", "app": "RemoteDeck", "name": self.name},
                server="remotedeck.local.",
            )
            self._zeroconf.register_service(self._info)
        except Exception:
            self._zeroconf = None
            self._info = None

    def stop(self) -> None:
        try:
            if self._zeroconf and self._info:
                self._zeroconf.unregister_service(self._info)
            if self._zeroconf:
                self._zeroconf.close()
        except Exception:
            pass
        self._zeroconf = None
        self._info = None
