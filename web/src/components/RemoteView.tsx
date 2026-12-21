import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  Delete,
  FastForward,
  Maximize,
  MousePointer2,
  Pause,
  Play,
  Rewind,
  Send,
  SkipBack,
  SkipForward,
  Square,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { haptic } from "../storage";
import type { NowPlaying, TileAction, VolumeState } from "../types";

interface Props {
  volume: VolumeState;
  nowPlaying: NowPlaying;
  onAction: (action: TileAction) => void;
  sendRaw: (payload: Record<string, unknown>) => boolean;
}

export function RemoteView({ volume, nowPlaying, onAction, sendRaw }: Props) {
  const [mode, setMode] = useState<"controls" | "touchpad" | "keyboard">("controls");
  const [textDraft, setTextDraft] = useState("");
  const [sensitivity, setSensitivity] = useState(1.8);
  const volTimer = useRef<number | null>(null);

  const act = (action: TileAction) => {
    haptic(10);
    onAction(action);
  };

  const handleVolumeSlider = (val: number) => {
    if (volTimer.current) window.clearTimeout(volTimer.current);
    volTimer.current = window.setTimeout(() => {
      onAction({ type: "volume", command: "set", level: val });
    }, 35);
  };

  const sendTypedText = (appendEnter = false) => {
    if (!textDraft && !appendEnter) return;
    if (textDraft) onAction({ type: "text", text: textDraft } as unknown as TileAction);
    if (appendEnter) onAction({ type: "key", key: "enter" });
    setTextDraft("");
    haptic(12);
  };

  return (
    <div>
      {/* Segmented switcher */}
      <div className="seg-tabs">
        <button className={`seg-tab ${mode === "controls" ? "active" : ""}`} onClick={() => setMode("controls")}>
          Remote
        </button>
        <button className={`seg-tab ${mode === "touchpad" ? "active" : ""}`} onClick={() => setMode("touchpad")}>
          Touchpad
        </button>
        <button className={`seg-tab ${mode === "keyboard" ? "active" : ""}`} onClick={() => setMode("keyboard")}>
          Keyboard
        </button>
      </div>

      {mode === "controls" && (
        <>
          {/* Media Transport */}
          <div className="card remote-section">
            <div className="section-header">
              <span className="section-title">Media</span>
              <span style={{ fontSize: 11, color: "var(--subtle)", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {nowPlaying.title}
              </span>
            </div>
            <div className="transport-row">
              <button className="transport-btn" onClick={() => act({ type: "media", command: "prev" })} aria-label="Previous">
                <SkipBack size={18} />
              </button>
              <button className="transport-btn" onClick={() => act({ type: "media", command: "seek_backward" })} aria-label="Seek Back">
                <Rewind size={18} />
              </button>
              <button className="transport-btn primary" onClick={() => act({ type: "media", command: "play_pause" })} aria-label="Play or Pause">
                {nowPlaying.status === "playing" ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <button className="transport-btn" onClick={() => act({ type: "media", command: "seek_forward" })} aria-label="Seek Forward">
                <FastForward size={18} />
              </button>
              <button className="transport-btn" onClick={() => act({ type: "media", command: "next" })} aria-label="Next">
                <SkipForward size={18} />
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
              <button className="btn" onClick={() => act({ type: "media", command: "stop" })}>
                <Square size={14} /> Stop
              </button>
              <button className="btn" onClick={() => act({ type: "system", command: "fullscreen" })}>
                <Maximize size={14} /> Full Screen
              </button>
            </div>
          </div>

          {/* Volume */}
          <div className="card remote-section">
            <div className="section-header">
              <span className="section-title">Volume</span>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{volume.muted ? "Muted" : `${volume.level}%`}</span>
            </div>
            <div className="vol-row">
              <button className="btn icon-only" onClick={() => act({ type: "volume", command: "mute" })} aria-label="Mute">
                {volume.muted ? <VolumeX size={16} color="#ef4444" /> : <VolumeX size={16} />}
              </button>
              <button className="btn icon-only" onClick={() => act({ type: "volume", command: "down", step: 5 })} aria-label="Volume Down">
                <Volume1 size={16} />
              </button>
              <input
                type="range"
                className="slider"
                min={0}
                max={100}
                value={volume.level}
                onChange={(e) => handleVolumeSlider(Number(e.target.value))}
              />
              <button className="btn icon-only" onClick={() => act({ type: "volume", command: "up", step: 5 })} aria-label="Volume Up">
                <Volume2 size={16} />
              </button>
            </div>
          </div>

          {/* Navigation D-Pad */}
          <div className="card remote-section">
            <div className="section-header">
              <span className="section-title">Navigation</span>
            </div>
            <div className="dpad-wrap">
              <div />
              <button className="dpad-btn" onClick={() => act({ type: "key", key: "up" })} aria-label="Up">
                <ArrowUp size={20} />
              </button>
              <div />
              <button className="dpad-btn" onClick={() => act({ type: "key", key: "left" })} aria-label="Left">
                <ArrowLeft size={20} />
              </button>
              <button className="dpad-btn center" onClick={() => act({ type: "key", key: "enter" })}>
                OK
              </button>
              <button className="dpad-btn" onClick={() => act({ type: "key", key: "right" })} aria-label="Right">
                <ArrowRight size={20} />
              </button>
              <div />
              <button className="dpad-btn" onClick={() => act({ type: "key", key: "down" })} aria-label="Down">
                <ArrowDown size={20} />
              </button>
              <div />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 10 }}>
              <button className="btn" onClick={() => act({ type: "key", key: "browser_back" })}>
                Back
              </button>
              <button className="btn" onClick={() => act({ type: "key", key: "escape" })}>
                Esc
              </button>
              <button className="btn" onClick={() => act({ type: "key", key: "enter" })}>
                Enter
              </button>
            </div>
          </div>
        </>
      )}

      {mode === "touchpad" && (
        <TouchpadPanel sensitivity={sensitivity} setSensitivity={setSensitivity} sendRaw={sendRaw} />
      )}

      {mode === "keyboard" && (
        <div className="card">
          <div className="section-header">
            <span className="section-title">Smart Keyboard</span>
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <input
              className="input"
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              placeholder="Type search query or text..."
              onKeyDown={(e) => {
                if (e.key === "Enter") sendTypedText(true);
              }}
            />
            <button className="btn primary" onClick={() => sendTypedText(false)} aria-label="Send text">
              <Send size={16} />
            </button>
          </div>
          <button
            className="btn"
            style={{ width: "100%", marginBottom: 14 }}
            onClick={() => sendTypedText(true)}
          >
            <CornerDownLeft size={15} /> Type &amp; Press Enter (Search)
          </button>

          <div className="section-title" style={{ marginBottom: 8 }}>Special Keys</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 14 }}>
            <button className="btn sm" onClick={() => act({ type: "key", key: "backspace" })}>
              <Delete size={14} /> Bksp
            </button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "enter" })}>Enter</button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "space" })}>Space</button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "tab" })}>Tab</button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "escape" })}>Esc</button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "home" })}>Home</button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "end" })}>End</button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "delete" })}>Del</button>
          </div>

          <div className="section-title" style={{ marginBottom: 8 }}>Arrow Keys</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 14 }}>
            <button className="btn sm" onClick={() => act({ type: "key", key: "left" })}><ArrowLeft size={15} /></button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "up" })}><ArrowUp size={15} /></button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "down" })}><ArrowDown size={15} /></button>
            <button className="btn sm" onClick={() => act({ type: "key", key: "right" })}><ArrowRight size={15} /></button>
          </div>

          <div className="section-title" style={{ marginBottom: 8 }}>Shortcuts</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+c" })}>Copy</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+v" })}>Paste</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+a" })}>Select All</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+z" })}>Undo</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "alt+tab" })}>Alt+Tab</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "win+d" })}>Desktop</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+l" })}>URL Bar</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+t" })}>New Tab</button>
            <button className="btn sm" onClick={() => act({ type: "hotkey", keys: "ctrl+w" })}>Close Tab</button>
          </div>
        </div>
      )}
    </div>
  );
}

function TouchpadPanel({
  sensitivity,
  setSensitivity,
  sendRaw,
}: {
  sensitivity: number;
  setSensitivity: (v: number) => void;
  sendRaw: (payload: Record<string, unknown>) => boolean;
}) {
  const lastPos = useRef<{ x: number; y: number } | null>(null);
  const startTime = useRef(0);
  const movedDist = useRef(0);
  const lastTapTime = useRef(0);
  const longPressTimer = useRef<number | null>(null);
  const dragging = useRef(false);
  const scrollLastY = useRef<number | null>(null);
  const [draggingUi, setDraggingUi] = useState(false);

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPos.current = { x: e.clientX, y: e.clientY };
    startTime.current = Date.now();
    movedDist.current = 0;

    longPressTimer.current = window.setTimeout(() => {
      if (movedDist.current < 8) {
        dragging.current = true;
        setDraggingUi(true);
        haptic(25);
        sendRaw({ type: "mouse_button", button: "left", state: "down" });
      }
    }, 450);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!lastPos.current) return;
    const dx = e.clientX - lastPos.current.x;
    const dy = e.clientY - lastPos.current.y;
    movedDist.current += Math.abs(dx) + Math.abs(dy);
    lastPos.current = { x: e.clientX, y: e.clientY };
    sendRaw({ type: "mouse_move", dx: dx * sensitivity, dy: dy * sensitivity });
  };

  const onUp = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (dragging.current) {
      dragging.current = false;
      setDraggingUi(false);
      sendRaw({ type: "mouse_button", button: "left", state: "up" });
      lastPos.current = null;
      return;
    }
    const elapsed = Date.now() - startTime.current;
    if (movedDist.current < 10 && elapsed < 280) {
      const now = Date.now();
      const isDouble = now - lastTapTime.current < 300;
      lastTapTime.current = isDouble ? 0 : now;
      haptic(10);
      sendRaw({ type: "mouse_click", button: "left", double: isDouble });
    }
    lastPos.current = null;
  };

  const onScrollDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollLastY.current = e.clientY;
  };

  const onScrollMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (scrollLastY.current === null) return;
    const dy = scrollLastY.current - e.clientY;
    scrollLastY.current = e.clientY;
    sendRaw({ type: "mouse_scroll", dy });
  };

  const onScrollUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    scrollLastY.current = null;
  };

  return (
    <div className="card">
      <div className="section-header">
        <span className="section-title">Touchpad</span>
        <span style={{ fontSize: 11, color: "var(--muted)" }}>
          {draggingUi ? "Dragging..." : "Tap · Double-tap · Hold to drag"}
        </span>
      </div>

      <div
        className="touchpad"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, pointerEvents: "none" }}>
          <MousePointer2 size={24} />
          <span>{draggingUi ? "Release to drop" : "Slide to move cursor"}</span>
        </div>

        <div
          className="touchpad-scroll"
          onPointerDown={onScrollDown}
          onPointerMove={onScrollMove}
          onPointerUp={onScrollUp}
          onPointerCancel={onScrollUp}
        >
          SCROLL
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
        <button className="btn" onClick={() => sendRaw({ type: "mouse_click", button: "left" })}>
          Left Click
        </button>
        <button className="btn" onClick={() => sendRaw({ type: "mouse_click", button: "right" })}>
          Right Click
        </button>
      </div>

      <div className="field" style={{ marginTop: 14, marginBottom: 0 }}>
        <label>Pointer Speed ({sensitivity.toFixed(1)}×)</label>
        <input
          type="range"
          className="slider"
          min={0.8}
          max={3.5}
          step={0.1}
          value={sensitivity}
          onChange={(e) => setSensitivity(Number(e.target.value))}
        />
      </div>
    </div>
  );
}
