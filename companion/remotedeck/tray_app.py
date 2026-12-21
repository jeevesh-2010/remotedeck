"""System tray icon (pystray) and dark charcoal Tkinter pairing/status window."""

from __future__ import annotations

import os
import subprocess
import threading
import tkinter as tk
from tkinter import messagebox
from typing import Callable

from PIL import Image, ImageDraw, ImageTk
import pystray
import qrcode

from . import __version__
from .discovery import get_local_ip
from .server import RuntimeState
from .startup import is_startup_enabled, set_startup_enabled
from .updater import check_for_update, spawn_in_place_update

BG = "#000000"
CARD = "#111113"
BORDER = "#222226"
TEXT = "#f4f4f5"
MUTED = "#9b9ba6"
ACCENT = "#8ab4f8"
GREEN = "#22c55e"
RED = "#ef4444"


def _create_tray_icon_image() -> Image.Image:
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([4, 4, 60, 60], radius=14, fill=(24, 24, 27, 255), outline=(82, 82, 91, 255), width=2)
    # 2x2 Stream Deck tile grid glyph
    tile_color = (244, 244, 245, 255)
    accent = (239, 68, 68, 255)
    draw.rounded_rectangle([14, 14, 30, 30], radius=4, fill=accent)
    draw.rounded_rectangle([34, 14, 50, 30], radius=4, fill=tile_color)
    draw.rounded_rectangle([14, 34, 30, 50], radius=4, fill=tile_color)
    draw.rounded_rectangle([34, 34, 50, 50], radius=4, fill=tile_color)
    return img


class PairingWindow:
    """Lightweight dark status and QR pairing window run on the Tk thread."""

    def __init__(self, runtime: RuntimeState) -> None:
        self.runtime = runtime
        self.root: tk.Tk | None = None
        self._qr_photo: ImageTk.PhotoImage | None = None
        self._lock = threading.Lock()
        self._open_event = threading.Event()
        self._visible = False

    def show(self) -> None:
        if self.root is None:
            return
        self.root.after(0, self._show_on_thread)

    def _show_on_thread(self) -> None:
        if not self.root:
            return
        self._visible = True
        self.refresh()
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()

    def hide(self) -> None:
        if self.root:
            self._visible = False
            self.root.withdraw()

    def run_mainloop(self, on_ready: Callable[[], None] | None = None) -> None:
        root = tk.Tk()
        self.root = root
        root.title("RemoteDeck Companion")
        root.configure(bg=BG)
        root.geometry("460x640")
        root.resizable(False, False)
        root.protocol("WM_DELETE_WINDOW", self.hide)

        # Header
        header = tk.Frame(root, bg=BG, padx=20, pady=16)
        header.pack(fill="x")
        tk.Label(header, text="RemoteDeck", bg=BG, fg=TEXT, font=("Segoe UI", 16, "bold")).pack(anchor="w")
        self.subtitle_lbl = tk.Label(header, text="", bg=BG, fg=MUTED, font=("Segoe UI", 9))
        self.subtitle_lbl.pack(anchor="w", pady=(2, 0))

        # QR Card
        qr_card = tk.Frame(root, bg=CARD, highlightbackground=BORDER, highlightthickness=1, padx=20, pady=18)
        qr_card.pack(fill="x", padx=20)
        tk.Label(
            qr_card,
            text="Scan with your phone camera to pair",
            bg=CARD,
            fg=MUTED,
            font=("Segoe UI", 9),
        ).pack()

        self.qr_label = tk.Label(qr_card, bg="#ffffff", padx=6, pady=6)
        self.qr_label.pack(pady=12)

        self.pin_label = tk.Label(qr_card, text="PIN: ------", bg=CARD, fg=TEXT, font=("Consolas", 14, "bold"))
        self.pin_label.pack()

        self.url_label = tk.Label(qr_card, text="", bg=CARD, fg=MUTED, font=("Consolas", 9))
        self.url_label.pack(pady=(4, 2))
        self.https_label = tk.Label(qr_card, text="", bg=CARD, fg=ACCENT, font=("Consolas", 8))
        self.https_label.pack(pady=(0, 10))

        btn_row = tk.Frame(qr_card, bg=CARD)
        btn_row.pack()
        self._make_btn(btn_row, "Copy URL", self._copy_url).pack(side="left", padx=3)
        self._make_btn(btn_row, "New Code", self._rotate_code).pack(side="left", padx=3)
        self._make_btn(btn_row, "Firewall", self._setup_firewall).pack(side="left", padx=3)
        self._make_btn(btn_row, "Update", self._check_and_update).pack(side="left", padx=3)

        # Connected devices section
        dev_card = tk.Frame(root, bg=CARD, highlightbackground=BORDER, highlightthickness=1, padx=16, pady=12)
        dev_card.pack(fill="both", expand=True, padx=20, pady=14)
        self.dev_header = tk.Label(dev_card, text="Trusted Devices", bg=CARD, fg=TEXT, font=("Segoe UI", 10, "bold"))
        self.dev_header.pack(anchor="w", pady=(0, 6))
        self.dev_list_frame = tk.Frame(dev_card, bg=CARD)
        self.dev_list_frame.pack(fill="both", expand=True)

        # Footer options
        footer = tk.Frame(root, bg=BG, padx=20, pady=10)
        footer.pack(fill="x")
        self.startup_var = tk.BooleanVar(value=is_startup_enabled())
        chk = tk.Checkbutton(
            footer,
            text="Start automatically with Windows",
            variable=self.startup_var,
            command=self._toggle_startup,
            bg=BG,
            fg=TEXT,
            selectcolor=CARD,
            activebackground=BG,
            activeforeground=TEXT,
            font=("Segoe UI", 9),
        )
        chk.pack(side="left")

        self.runtime.on_change_callbacks.append(lambda: root.after(0, self.refresh))
        self.refresh()
        self._show_on_thread()
        if on_ready:
            on_ready()
        root.mainloop()

    def _make_btn(self, parent, text: str, cmd):
        return tk.Button(
            parent,
            text=text,
            command=cmd,
            bg="#27272a",
            fg=TEXT,
            activebackground="#3f3f46",
            activeforeground=TEXT,
            relief="flat",
            bd=0,
            padx=12,
            pady=6,
            cursor="hand2",
            font=("Segoe UI", 9),
        )

    def _copy_url(self) -> None:
        if not self.root:
            return
        url = f"http://{get_local_ip()}:{self.runtime.config.get()['server']['port']}"
        self.root.clipboard_clear()
        self.root.clipboard_append(url)
        messagebox.showinfo("Copied", f"Copied URL to clipboard:\n{url}", parent=self.root)

    def _rotate_code(self) -> None:
        self.runtime.devices.rotate_pairing_code()
        self.refresh()

    def _toggle_startup(self) -> None:
        ok = set_startup_enabled(self.startup_var.get())
        if not ok and self.root:
            messagebox.showerror("Startup", "Could not update Windows startup entry.", parent=self.root)

    def _setup_firewall(self) -> None:
        script = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "scripts", "setup_firewall.ps1"))
        if not os.path.isfile(script):
            messagebox.showerror("Firewall", "setup_firewall.ps1 not found.", parent=self.root)
            return
        try:
            subprocess.Popen(
                [
                    "powershell",
                    "-Command",
                    f"Start-Process powershell -Verb RunAs -ArgumentList '-ExecutionPolicy Bypass -File \"{script}\"'",
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except Exception as exc:
            messagebox.showerror("Firewall", str(exc), parent=self.root)

    def _check_and_update(self) -> None:
        def _worker() -> None:
            info = check_for_update(force=True)
            if not self.root:
                return

            def _show() -> None:
                if info.get("error"):
                    messagebox.showerror("Update Check", info["error"], parent=self.root)
                    return
                if not info.get("update_available"):
                    messagebox.showinfo(
                        "Up to Date",
                        f"RemoteDeck v{__version__} is already the latest version.",
                        parent=self.root,
                    )
                    return
                if messagebox.askyesno(
                    "Update Available",
                    f"RemoteDeck v{info['latest_version']} is available (current v{__version__}).\n\n"
                    "Update laptop & auto-reload connected phones now?",
                    parent=self.root,
                ):
                    spawn_in_place_update()
                    self.runtime.request_shutdown()

            self.root.after(0, _show)

        threading.Thread(target=_worker, daemon=True).start()

    def _revoke_device(self, device_id: str) -> None:
        self.runtime.devices.revoke(device_id)
        self.refresh()

    def refresh(self) -> None:
        if not self.root:
            return
        ip = get_local_ip()
        cfg = self.runtime.config.get()["server"]
        port = int(cfg["port"])
        online = self.runtime.devices.online_count()
        self.subtitle_lbl.config(text=f"v{__version__}  •  {cfg['laptop_name']}  •  {online} phone(s)")

        pair_url = self.runtime.get_pair_url()
        pin = self.runtime.devices.get_pairing_info()["pin"]
        formatted_pin = f"{pin[:3]} {pin[3:]}"
        self.pin_label.config(text=f"PIN: {formatted_pin}")
        self.url_label.config(text=f"http://{ip}:{port}")
        if self.runtime.https_enabled:
            self.https_label.config(text=f"Gyro Air-Mouse (HTTPS): {self.runtime.get_https_url()}")
        else:
            self.https_label.config(text="HTTPS gyro disabled (install cryptography)")

        qr = qrcode.QRCode(version=None, box_size=5, border=2)
        qr.add_data(pair_url)
        qr.make(fit=True)
        pil_img = qr.make_image(fill_color="#111113", back_color="#ffffff").convert("RGB")
        pil_img = pil_img.resize((190, 190), Image.Resampling.NEAREST)
        self._qr_photo = ImageTk.PhotoImage(pil_img)
        self.qr_label.config(image=self._qr_photo)

        for child in self.dev_list_frame.winfo_children():
            child.destroy()

        devices = self.runtime.devices.list_devices()
        self.dev_header.config(text=f"Trusted Devices ({len(devices)})")
        if not devices:
            tk.Label(
                self.dev_list_frame,
                text="No phones paired yet. Scan the QR code above.",
                bg=CARD,
                fg=MUTED,
                font=("Segoe UI", 9),
            ).pack(anchor="w", pady=6)
        else:
            for d in devices:
                row = tk.Frame(self.dev_list_frame, bg=CARD, pady=4)
                row.pack(fill="x")
                dot_color = GREEN if d.get("online") else MUTED
                tk.Label(row, text="●", bg=CARD, fg=dot_color, font=("Segoe UI", 10)).pack(side="left")
                tk.Label(
                    row,
                    text=f"  {d.get('name', 'Mobile')}",
                    bg=CARD,
                    fg=TEXT,
                    font=("Segoe UI", 9),
                ).pack(side="left")
                tk.Button(
                    row,
                    text="Revoke",
                    command=lambda did=d["id"]: self._revoke_device(did),
                    bg="#27272a",
                    fg=RED,
                    relief="flat",
                    bd=0,
                    padx=8,
                    pady=2,
                    cursor="hand2",
                    font=("Segoe UI", 8),
                ).pack(side="right")

        self.startup_var.set(is_startup_enabled())

    def shutdown(self) -> None:
        if self.root:
            try:
                self.root.after(0, self.root.quit)
            except Exception:
                pass


class TrayController:
    """Runs the Windows system tray icon alongside the pairing window."""

    def __init__(self, runtime: RuntimeState, pairing_window: PairingWindow, on_quit: Callable[[], None]) -> None:
        self.runtime = runtime
        self.window = pairing_window
        self.on_quit = on_quit
        self.icon: pystray.Icon | None = None

    def _build_menu(self) -> pystray.Menu:
        return pystray.Menu(
            pystray.MenuItem("Open Pairing & Status", lambda *_: self.window.show(), default=True),
            pystray.MenuItem(
                "Start with Windows",
                lambda *_: set_startup_enabled(not is_startup_enabled()),
                checked=lambda *_: is_startup_enabled(),
            ),
            pystray.MenuItem("Generate New Pairing Code", lambda *_: (self.runtime.devices.rotate_pairing_code(), self.runtime.notify_ui())),
            pystray.MenuItem("Check for Updates", lambda *_: (self.window.show(), self.window._check_and_update())),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit RemoteDeck", lambda *_: self._quit()),
        )

    def _quit(self) -> None:
        if self.icon:
            self.icon.stop()
        self.on_quit()

    def start_background(self) -> None:
        self.icon = pystray.Icon("RemoteDeck", _create_tray_icon_image(), "RemoteDeck Companion", self._build_menu())
        threading.Thread(target=self.icon.run, daemon=True).start()
