"""Low-latency native Win32 input controller using SendInput (mouse, keyboard, media)."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import time

user32 = ctypes.WinDLL("user32", use_last_error=True)

# Make coordinates DPI-aware on Windows 10 scaling
try:
    user32.SetProcessDPIAware()
except Exception:
    pass

INPUT_MOUSE = 0
INPUT_KEYBOARD = 1

KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004

MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_MIDDLEDOWN = 0x0020
MOUSEEVENTF_MIDDLEUP = 0x0040
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_HWHEEL = 0x1000

ULONG_PTR = ctypes.POINTER(ctypes.c_ulong)


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("mi", MOUSEINPUT),
        ("ki", KEYBDINPUT),
        ("hi", HARDWAREINPUT),
    ]


class INPUT(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [
        ("type", wintypes.DWORD),
        ("u", _INPUT_UNION),
    ]


user32.SendInput.argtypes = (wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
user32.SendInput.restype = wintypes.UINT

# Virtual-Key map: name -> (vk, is_extended)
VK_MAP: dict[str, tuple[int, bool]] = {
    "backspace": (0x08, False),
    "tab": (0x09, False),
    "enter": (0x0D, False),
    "return": (0x0D, False),
    "shift": (0x10, False),
    "ctrl": (0x11, False),
    "control": (0x11, False),
    "alt": (0x12, False),
    "pause": (0x13, False),
    "capslock": (0x14, False),
    "esc": (0x1B, False),
    "escape": (0x1B, False),
    "space": (0x20, False),
    "pageup": (0x21, True),
    "pagedown": (0x22, True),
    "end": (0x23, True),
    "home": (0x24, True),
    "left": (0x25, True),
    "arrow_left": (0x25, True),
    "up": (0x26, True),
    "arrow_up": (0x26, True),
    "right": (0x27, True),
    "arrow_right": (0x27, True),
    "down": (0x28, True),
    "arrow_down": (0x28, True),
    "insert": (0x2D, True),
    "delete": (0x2E, True),
    "del": (0x2E, True),
    "win": (0x5B, True),
    "meta": (0x5B, True),
    "lwin": (0x5B, True),
    "f1": (0x70, False),
    "f2": (0x71, False),
    "f3": (0x72, False),
    "f4": (0x73, False),
    "f5": (0x74, False),
    "f6": (0x75, False),
    "f7": (0x76, False),
    "f8": (0x77, False),
    "f9": (0x78, False),
    "f10": (0x79, False),
    "f11": (0x7A, False),
    "f12": (0x7B, False),
    "browser_back": (0xA6, True),
    "back": (0xA6, True),
    "browser_forward": (0xA7, True),
    "browser_refresh": (0xA8, True),
    "browser_home": (0xAC, True),
    "volume_mute": (0xAD, True),
    "volume_down": (0xAE, True),
    "volume_up": (0xAF, True),
    "media_next": (0xB0, True),
    "media_prev": (0xB1, True),
    "media_stop": (0xB2, True),
    "media_play_pause": (0xB3, True),
    "play_pause": (0xB3, True),
    "plus": (0xBB, False),
    "minus": (0xBD, False),
    "comma": (0xBC, False),
    "period": (0xBE, False),
    "slash": (0xBF, False),
}

# Add alphanumeric keys
for _c in "abcdefghijklmnopqrstuvwxyz":
    VK_MAP[_c] = (ord(_c.upper()), False)
for _d in "0123456789":
    VK_MAP[_d] = (ord(_d), False)


def _send_inputs(*inputs: INPUT) -> None:
    arr = (INPUT * len(inputs))(*inputs)
    user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))


def _make_key(vk: int, extended: bool = False, up: bool = False) -> INPUT:
    flags = 0
    if extended:
        flags |= KEYEVENTF_EXTENDEDKEY
    if up:
        flags |= KEYEVENTF_KEYUP
    return INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(wVk=vk, wScan=0, dwFlags=flags, time=0, dwExtraInfo=0))


def _make_unicode(code_unit: int, up: bool = False) -> INPUT:
    flags = KEYEVENTF_UNICODE | (KEYEVENTF_KEYUP if up else 0)
    return INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(wVk=0, wScan=code_unit, dwFlags=flags, time=0, dwExtraInfo=0))


def _make_mouse(flags: int, dx: int = 0, dy: int = 0, mouse_data: int = 0) -> INPUT:
    return INPUT(
        type=INPUT_MOUSE,
        mi=MOUSEINPUT(
            dx=int(dx),
            dy=int(dy),
            mouseData=ctypes.c_ulong(mouse_data & 0xFFFFFFFF).value,
            dwFlags=flags,
            time=0,
            dwExtraInfo=0,
        ),
    )


class InputController:
    """Sends keyboard, media, and mouse events to Windows."""

    def press_key(self, key: str) -> bool:
        name = (key or "").strip().lower()
        entry = VK_MAP.get(name)
        if not entry:
            return False
        vk, ext = entry
        _send_inputs(_make_key(vk, ext, False), _make_key(vk, ext, True))
        return True

    def hotkey(self, combo: str) -> bool:
        parts = [p.strip().lower() for p in (combo or "").split("+") if p.strip()]
        if not parts:
            return False
        entries: list[tuple[int, bool]] = []
        for part in parts:
            entry = VK_MAP.get(part)
            if not entry:
                return False
            entries.append(entry)
        inputs = [_make_key(vk, ext, False) for vk, ext in entries]
        inputs.extend(_make_key(vk, ext, True) for vk, ext in reversed(entries))
        _send_inputs(*inputs)
        return True

    def type_text(self, text: str) -> None:
        if not text:
            return
        # Cap per-call length to keep input responsive
        clipped = text[:1000]
        inputs: list[INPUT] = []
        for ch in clipped:
            if ch == "\n":
                inputs.append(_make_key(0x0D, False, False))
                inputs.append(_make_key(0x0D, False, True))
            elif ch == "\t":
                inputs.append(_make_key(0x09, False, False))
                inputs.append(_make_key(0x09, False, True))
            else:
                encoded = ch.encode("utf-16-le")
                for i in range(0, len(encoded), 2):
                    unit = int.from_bytes(encoded[i : i + 2], "little")
                    inputs.append(_make_unicode(unit, False))
                    inputs.append(_make_unicode(unit, True))
        # Send in chunks so SendInput never overflows
        chunk = 64
        for i in range(0, len(inputs), chunk):
            _send_inputs(*inputs[i : i + chunk])

    def media_command(self, command: str) -> bool:
        cmd = (command or "").strip().lower()
        mapping = {
            "play_pause": "media_play_pause",
            "play": "media_play_pause",
            "pause": "media_play_pause",
            "next": "media_next",
            "prev": "media_prev",
            "previous": "media_prev",
            "stop": "media_stop",
            "seek_forward": "right",
            "seek_backward": "left",
            "seek_forward_10": "l",
            "seek_backward_10": "j",
            "fullscreen": "f11",
        }
        key = mapping.get(cmd)
        if not key:
            return False
        return self.press_key(key)

    def mouse_move(self, dx: float, dy: float) -> None:
        ix = int(round(dx))
        iy = int(round(dy))
        if ix == 0 and iy == 0:
            return
        _send_inputs(_make_mouse(MOUSEEVENTF_MOVE, dx=ix, dy=iy))

    def mouse_click(self, button: str = "left", double: bool = False) -> None:
        btn = (button or "left").lower()
        if btn == "right":
            down, up = MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP
        elif btn == "middle":
            down, up = MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP
        else:
            down, up = MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP
        clicks = 2 if double else 1
        for i in range(clicks):
            _send_inputs(_make_mouse(down), _make_mouse(up))
            if i == 0 and double:
                time.sleep(0.05)

    def mouse_button(self, button: str, state: str) -> None:
        btn = (button or "left").lower()
        is_down = state == "down"
        if btn == "right":
            flag = MOUSEEVENTF_RIGHTDOWN if is_down else MOUSEEVENTF_RIGHTUP
        elif btn == "middle":
            flag = MOUSEEVENTF_MIDDLEDOWN if is_down else MOUSEEVENTF_MIDDLEUP
        else:
            flag = MOUSEEVENTF_LEFTDOWN if is_down else MOUSEEVENTF_LEFTUP
        _send_inputs(_make_mouse(flag))

    def mouse_scroll(self, dy: float = 0, dx: float = 0) -> None:
        if dy:
            # Windows wheel delta is 120 per notch
            _send_inputs(_make_mouse(MOUSEEVENTF_WHEEL, mouse_data=int(round(dy * 24))))
        if dx:
            _send_inputs(_make_mouse(MOUSEEVENTF_HWHEEL, mouse_data=int(round(dx * 24))))
