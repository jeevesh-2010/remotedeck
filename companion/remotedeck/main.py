"""Entry point for the RemoteDeck Windows 10 Desktop Companion."""

from __future__ import annotations

import argparse
import logging
import os
import sys
import threading
import traceback
from pathlib import Path

import uvicorn

# Support launching directly via `python companion/remotedeck/main.py`
if __package__ in (None, ""):
    sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from remotedeck.config import get_config_dir
from remotedeck.discovery import get_local_ip
from remotedeck.server import create_app
from remotedeck.tls import ensure_tls_cert


def _ensure_streams_and_logging() -> Path:
    """Ensure stdout/stderr exist under pythonw.exe and configure a local log file."""
    log_path = get_config_dir() / "companion.log"
    if sys.stdout is None or sys.stderr is None:
        log_file = open(log_path, "a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = log_file
        if sys.stderr is None:
            sys.stderr = log_file
    logging.basicConfig(
        filename=str(log_path),
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    return log_path


def _show_error_dialog(title: str, message: str) -> None:
    try:
        import tkinter as tk
        from tkinter import messagebox

        root = tk.Tk()
        root.withdraw()
        messagebox.showerror(title, message)
        root.destroy()
    except Exception:
        pass


def main() -> None:
    log_path = _ensure_streams_and_logging()

    parser = argparse.ArgumentParser(description="RemoteDeck Windows 10 Desktop Companion")
    parser.add_argument("--headless", action="store_true", help="Run server without tray icon or pairing window")
    parser.add_argument("--host", default=None, help="Bind address override")
    parser.add_argument("--port", type=int, default=None, help="HTTP port override")
    parser.add_argument("--https-port", type=int, default=None, help="HTTPS port override (for gyro air-mouse)")
    args = parser.parse_args()

    try:
        app, runtime = create_app()
        cfg = runtime.config.get()["server"]
        host = args.host or cfg["host"]
        port = args.port or int(cfg["port"])
        https_port = args.https_port or int(cfg.get("https_port", 8766))
        ip = get_local_ip()

        # Prepare optional self-signed TLS cert so browsers allow gyro air-mouse on HTTPS
        tls_pair = ensure_tls_cert(ip)
        runtime.https_enabled = tls_pair is not None

        logging.info("Starting RemoteDeck Companion HTTP on http://%s:%s", ip, port)
        print(f"RemoteDeck Companion starting on http://{ip}:{port}")
        if tls_pair:
            logging.info("Starting RemoteDeck Companion HTTPS (gyro) on https://%s:%s", ip, https_port)
            print(f"HTTPS Gyro Air-Mouse URL: https://{ip}:{https_port}")
        print(f"Pairing PIN: {runtime.devices.get_pairing_info()['pin']}")
        print(f"Pairing URL: {runtime.get_pair_url()}")

        class _ThreadedServer(uvicorn.Server):
            def install_signal_handlers(self) -> None:
                # Signal handlers can only be registered on the main thread
                pass

        servers: list[_ThreadedServer] = []
        http_cfg = uvicorn.Config(
            app,
            host=host,
            port=port,
            log_level="warning",
            use_colors=False,
            log_config=None,
        )
        http_server = _ThreadedServer(http_cfg)
        servers.append(http_server)

        if tls_pair:
            cert_path, key_path = tls_pair
            https_cfg = uvicorn.Config(
                app,
                host=host,
                port=https_port,
                ssl_certfile=str(cert_path),
                ssl_keyfile=str(key_path),
                log_level="warning",
                use_colors=False,
                log_config=None,
            )
            servers.append(_ThreadedServer(https_cfg))

        if args.headless:
            threads = [threading.Thread(target=s.run, daemon=True) for s in servers[1:]]
            for t in threads:
                t.start()
            runtime.on_request_shutdown = lambda: [setattr(s, "should_exit", True) for s in servers]
            try:
                servers[0].run()
            finally:
                for s in servers:
                    s.should_exit = True
            return

        for s in servers:
            threading.Thread(target=s.run, daemon=True).start()

        from remotedeck.tray_app import PairingWindow, TrayController

        window = PairingWindow(runtime)

        def _shutdown() -> None:
            for s in servers:
                s.should_exit = True
            window.shutdown()

        runtime.on_request_shutdown = _shutdown
        tray = TrayController(runtime, window, on_quit=_shutdown)
        window.run_mainloop(on_ready=tray.start_background)
        for s in servers:
            s.should_exit = True
    except Exception as exc:
        tb = traceback.format_exc()
        logging.error("Fatal error in RemoteDeck Companion:\n%s", tb)
        if not args.headless:
            _show_error_dialog(
                "RemoteDeck Failed to Start",
                f"{exc}\n\nDetails saved to:\n{log_path}",
            )
        raise


if __name__ == "__main__":
    main()
