import { useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CornerDownLeft, Delete, Keyboard, Send, X } from "lucide-react";
import { haptic } from "../storage";
import type { TileAction } from "../types";

interface Props {
  onAction: (action: TileAction) => void;
  onClose: () => void;
}

export function KeyboardSheet({ onAction, onClose }: Props) {
  const [textDraft, setTextDraft] = useState("");

  const act = (action: TileAction) => {
    haptic(10);
    onAction(action);
  };

  const sendTyped = (appendEnter = false) => {
    if (!textDraft && !appendEnter) return;
    if (textDraft) onAction({ type: "text", text: textDraft });
    if (appendEnter) onAction({ type: "key", key: "enter" });
    setTextDraft("");
    haptic(12);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Keyboard size={18} />
            <span className="sheet-title">Keyboard</span>
          </div>
          <button className="btn icon-only ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <input
            className="input"
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            placeholder="Type search query or text..."
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") sendTyped(true);
            }}
          />
          <button className="btn primary icon-only" style={{ width: 44, height: 44 }} onClick={() => sendTyped(false)} aria-label="Send text">
            <Send size={16} />
          </button>
        </div>

        <button className="btn" style={{ width: "100%", marginBottom: 14 }} onClick={() => sendTyped(true)}>
          <CornerDownLeft size={15} /> Type &amp; Press Enter
        </button>

        <div className="section-title" style={{ marginBottom: 8 }}>Keys</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7, marginBottom: 14 }}>
          <button className="btn sm" onClick={() => act({ type: "key", key: "backspace" })}>
            <Delete size={14} />
          </button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "enter" })}>Enter</button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "space" })}>Space</button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "tab" })}>Tab</button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "escape" })}>Esc</button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "home" })}>Home</button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "end" })}>End</button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "delete" })}>Del</button>
        </div>

        <div className="section-title" style={{ marginBottom: 8 }}>Arrows</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7, marginBottom: 14 }}>
          <button className="btn sm" onClick={() => act({ type: "key", key: "left" })}><ArrowLeft size={15} /></button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "up" })}><ArrowUp size={15} /></button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "down" })}><ArrowDown size={15} /></button>
          <button className="btn sm" onClick={() => act({ type: "key", key: "right" })}><ArrowRight size={15} /></button>
        </div>

        <div className="section-title" style={{ marginBottom: 8 }}>Shortcuts</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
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
    </div>
  );
}
