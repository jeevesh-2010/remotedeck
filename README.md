# RemoteDeck

> **Your Entertainment. Your Controls. One Tap Away.**

A lightweight, bloat-free, local-first wireless remote-control ecosystem that turns any Windows 10 laptop connected to a non-smart HDMI TV into a smart entertainment hub controlled from **both Android and iOS**.

No cloud servers. No external accounts. No app-store installs required.

---

## Architecture

- **Windows 10 Companion (`companion/`)** — Lightweight Python 3.13 system-tray application running a FastAPI + WebSocket server over local Wi-Fi, with native Win32 `SendInput` input control, `pycaw` master volume control, independent Microsoft Edge & Brave Browser management, Start Menu app discovery, live window switcher, and an async sequential Macro Engine.
- **Mobile Remote PWA (`web/`)** — Fast, minimal, dark-charcoal React + TypeScript Progressive Web App served directly by the laptop (`~73 kB` gzipped JS). Works identically on Android Chrome and iOS Safari — installable via **Add to Home Screen**.
- **Local Security** — One-time QR code or 6-digit PIN exchanged for a persistent SHA-256-hashed per-device bearer token stored in `%APPDATA%\RemoteDeck\config.json`. Revoke any device anytime from the tray window or mobile Settings.

---

## Quick Start (One-Command Universal Setup)

Paste this single command into **PowerShell** on **any Windows 10 or Windows 11 laptop** — it automatically downloads RemoteDeck, installs Python packages into a local `.venv`, creates a Desktop shortcut, adds the Private Wi-Fi Firewall rule, and launches the QR pairing window (no Git or Node.js required!):

```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; irm "https://raw.githubusercontent.com/jeevesh-2010/remotedeck/main/install.ps1?t=$(Get-Date -UFormat %s)" | iex
```

Re-running the same command later cleanly updates RemoteDeck while keeping your saved tiles, macros, and paired phones in `%APPDATA%\RemoteDeck\config.json`.

---

## Manual Setup (Optional)

### 1. First-Time Windows Setup

```powershell
# From the repository root
python -m venv companion\.venv
companion\.venv\Scripts\python.exe -m pip install -r companion\requirements.txt

# Allow local Wi-Fi connections (Private network profile, TCP port 8765)
powershell -ExecutionPolicy Bypass -File companion\scripts\setup_firewall.ps1
```

### 2. Build the Mobile Remote PWA (already built in `web/dist/`)

```powershell
cd web
npm.cmd install
npm.cmd run build
```

### 3. Launch RemoteDeck Companion

Double-click:

```
companion\start_remotedeck.bat
```

Or run directly:

```powershell
companion\.venv\Scripts\python.exe companion\remotedeck\main.py
```

A dark status & pairing window opens showing:
- **QR code** — scan with your iPhone or Android camera to open & pair instantly
- **6-digit PIN** — fallback for manual pairing if you type `http://<LAPTOP-IP>:8765`
- **Trusted devices list** with one-click revoke
- **Start automatically with Windows** toggle

> Tip: On your phone, use **Share → Add to Home Screen** (iOS) or **Menu → Add to Home screen** (Android) for a full-screen native-app experience.

---

## What's New in v2.0

- **Minimalist Google TV–Style Remote** — Pure OLED black single-screen layout with soft pill controls, circular D-pad ring (plus built-in swipe touchpad toggle), and **zero bottom tab bars**. Secondary tools (**Apps**, **Macros**, **Keyboard**, **Layouts**, **Settings**) open as fast slide-up sheets.
- **LG Magic Remote–Style Gyro Air-Mouse** — Real phone gyro pointing via **tap Air Mouse** (full click pad + vertical scroll wheel strip + sensitivity/invert) or **press-and-hold center OK** for quick pointing. Companion serves **both HTTP (`:8765`) and HTTPS (`:8766`)** with a seamless one-tap handoff so iOS Safari and Android Chrome unlock motion sensors without re-pairing.
- **Complete Layout Customization & Presets** — Switch between **Google TV**, **Touchpad-First**, **Media Pro**, and **Tile Deck**, or build your own custom layouts (toggle/reorder blocks, D-pad size & default mode, volume style, shortcut columns, and custom shortcut picks). Stored per phone with one-tap **Push to PC / Pull from PC** sync.
- **Laptop + Phone Synced Updates** — Strict `no-cache` headers for HTML/manifest, automatic `ui_build_id` reload on reconnect whenever the laptop updates, and a built-in **Update Laptop & Phone** button in both the Windows tray window and phone Settings.

---

## Features

- **Customisable Stream Deck Dashboard**
  - Multi-page grid (Entertainment, Media, Shortcuts, plus create/rename/delete custom pages)
  - 1×1 and 2×1 tiles with custom name, icon, background color, and action
  - Independent **Microsoft Edge** & **Brave Browser** selection with optional profile and frameless TV App mode (`--app=URL`)
  - Smart window reuse & focus
  - Touch-friendly drag-and-drop tile rearrangement synced live across every paired phone
  - Slim live Now Playing bar & mute/volume control
- **Smart Action System (Macros)**
  - Editable templates included: **Movie Mode**, **YouTube Mode**, **Relax Mode**, **Desktop Mode**
  - Visual Macro Builder with sequential actions, optional per-step delays, live step progress, fail-soft warnings, and Cancel button
  - Supported steps: `open_url`, `open_browser`, `launch_app`, `focus_app`, `close_app`, `volume_set`, `mute`, `media`, `key_press`, `hotkey`, `fullscreen`, `minimize_all`, `wait`, `lock_screen`, `sleep_pc`
- **Universal Remote**
  - Media transport (Previous, Seek Back, Play/Pause, Seek Forward, Next, Stop, Full Screen)
  - Debounced live Volume slider + Mute / Vol− / Vol+
  - D-Pad navigation + Back / Esc / Enter
- **Touchpad**
  - Smooth relative pointer control with adjustable speed
  - Single tap (left click), double tap, long-press drag, vertical scroll strip, Left/Right click buttons
- **Smart Keyboard**
  - Search/type bar sending Unicode text directly to Windows, Enter-to-search, special keys, arrow keys, Copy/Paste/Undo/Select All, Alt+Tab, Win+D, URL bar, New/Close tab
- **Application Launcher**
  - Discover installed Start Menu apps and pin only your favourites
  - View, focus, or close running Windows applications
- **Settings**
  - Connection status, live latency (ms), reconnect, unpair
  - Laptop name, target TV monitor selector (for extended dual-monitor setups)
  - Independent Edge & Brave executable/profile configuration with Auto-Detect
  - Trusted device management & revoke
  - Generate QR code to pair additional phones
  - Start with Windows toggle

---

## Project Layout

```
companion/
  remotedeck/
    config.py           # Local JSON config store (%APPDATA%\RemoteDeck\config.json)
    device_manager.py   # One-time QR/PIN pairing & persistent bearer tokens
    input_controller.py # Native Win32 SendInput (mouse, keyboard, media keys)
    system_control.py   # pycaw volume, monitor enum, windowing, lock/sleep
    media_session.py    # Windows SMTC (optional) + active window fallback
    browser_manager.py  # Independent Edge & Brave launcher + smart reuse
    app_manager.py      # Installed app discovery & running window switcher
    macro_engine.py     # Async fail-soft sequential macro runner
    discovery.py        # LAN IPv4 detector + optional mDNS broadcaster
    startup.py          # Windows HKCU Run registry toggle
    server.py           # FastAPI HTTP/WS hub + PWA static host
    tray_app.py         # pystray icon + dark Tkinter pairing window
    main.py             # Entry point (--headless, --host, --port)
  scripts/
    setup_firewall.ps1  # Windows Firewall rule helper (TCP 8765 Private)
  requirements.txt
  start_remotedeck.bat
web/
  src/
    components/
      PairingView.tsx
      DashboardView.tsx
      RemoteView.tsx
      AppsView.tsx
      MacrosView.tsx
      SettingsView.tsx
    useRemoteDeck.ts    # WebSocket client, auto-reconnect, live sync
    icons.ts
    storage.ts
    styles.css
    types.ts
    App.tsx
    main.tsx
  dist/                 # Production PWA build served by companion
```

---

## Headless Mode

To run only the HTTP/WebSocket server (without the tray icon or pairing window):

```powershell
companion\.venv\Scripts\python.exe companion\remotedeck\main.py --headless --port 8765
```

> Note: `zeroconf` (optional mDNS `remotedeck.local` broadcast) is commented out in `requirements.txt` because strict Windows Application Control policies may block its compiled C extension. QR pairing, manual IP pairing, and `http://<LAPTOP-NAME>:8765` work without it.
