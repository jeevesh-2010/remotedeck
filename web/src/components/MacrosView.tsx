import { useState } from "react";
import { ArrowDown, ArrowUp, Edit3, Play, Plus, Square, Trash2, X } from "lucide-react";
import { getIcon, ICON_NAMES, TILE_COLORS } from "../icons";
import { haptic, makeId } from "../storage";
import type { BrowserKey, Macro, MacroProgress, MacroStep, TileAction } from "../types";

interface Props {
  macros: Macro[];
  macroProgress: MacroProgress;
  onSaveMacros: (macros: Macro[]) => void;
  onRunMacro: (action: TileAction) => void;
  onCancelMacro: () => void;
}

const STEP_LABELS: Record<MacroStep["type"], string> = {
  open_url: "Open Website (URL)",
  open_browser: "Open Browser",
  launch_app: "Launch App / File",
  focus_app: "Focus Running App",
  close_app: "Close Running App",
  volume_set: "Set Volume Level",
  mute: "Toggle Mute",
  media: "Media Command",
  key_press: "Press Key",
  hotkey: "Hotkey Combo",
  fullscreen: "Toggle Full Screen (F11)",
  minimize_all: "Show Desktop (Win+D)",
  wait: "Wait / Delay",
  lock_screen: "Lock Screen",
  sleep_pc: "Sleep PC",
};

export function MacrosView({ macros, macroProgress, onSaveMacros, onRunMacro, onCancelMacro }: Props) {
  const [editing, setEditing] = useState<Macro | null>(null);
  const [isNew, setIsNew] = useState(false);

  const saveMacro = (m: Macro) => {
    if (isNew) {
      onSaveMacros([...macros, m]);
    } else {
      onSaveMacros(macros.map((x) => (x.id === m.id ? m : x)));
    }
    setEditing(null);
    setIsNew(false);
  };

  const deleteMacro = (id: string) => {
    onSaveMacros(macros.filter((m) => m.id !== id));
    setEditing(null);
    setIsNew(false);
  };

  return (
    <div>
      {macroProgress.running && (
        <div className="macro-banner">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700 }}>
              {macroProgress.macro_name} — Step {macroProgress.step_index}/{macroProgress.total_steps}
            </div>
            <div style={{ color: "var(--muted)", marginTop: 2 }}>{macroProgress.step_label}</div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${
                    macroProgress.total_steps
                      ? ((macroProgress.step_index || 0) / macroProgress.total_steps) * 100
                      : 10
                  }%`,
                }}
              />
            </div>
          </div>
          <button className="btn sm danger" onClick={onCancelMacro}>
            <Square size={12} /> Cancel
          </button>
        </div>
      )}

      <div className="section-header" style={{ marginBottom: 12 }}>
        <span className="section-title">Macros ({macros.length})</span>
        <button
          className="btn sm primary"
          onClick={() => {
            setIsNew(true);
            setEditing({
              id: makeId("macro"),
              name: "New Macro",
              description: "",
              icon: "zap",
              color: "#7c2d12",
              steps: [
                {
                  id: makeId("st"),
                  type: "open_url",
                  url: "https://",
                  browser: "edge",
                  delay_ms: 1000,
                },
              ],
            });
          }}
        >
          <Plus size={14} /> New Macro
        </button>
      </div>

      <div className="list-stack">
        {macros.map((m) => {
          const Icon = getIcon(m.icon);
          return (
            <div className="card" key={m.id} style={{ padding: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: m.color || "#27272a",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon size={20} color="#fff" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{m.name}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    {m.description || `${m.steps.length} step(s)`}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button
                  className="btn primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    haptic(16);
                    onRunMacro({ type: "macro", macro_id: m.id });
                  }}
                >
                  <Play size={14} /> Run ({m.steps.length} steps)
                </button>
                <button
                  className="btn icon-only"
                  onClick={() => {
                    setIsNew(false);
                    setEditing(m);
                  }}
                  aria-label="Edit macro"
                >
                  <Edit3 size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <MacroEditorModal
          initial={editing}
          isNew={isNew}
          onSave={saveMacro}
          onDelete={isNew ? undefined : () => deleteMacro(editing.id)}
          onClose={() => {
            setEditing(null);
            setIsNew(false);
          }}
        />
      )}
    </div>
  );
}

function MacroEditorModal({
  initial,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  initial: Macro;
  isNew: boolean;
  onSave: (m: Macro) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [desc, setDesc] = useState(initial.description || "");
  const [icon, setIcon] = useState(initial.icon);
  const [color, setColor] = useState(initial.color);
  const [steps, setSteps] = useState<MacroStep[]>(() => [...initial.steps]);

  const updateStep = (idx: number, patch: Partial<MacroStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    [next[idx], next[target]] = [next[target], next[idx]];
    setSteps(next);
  };

  const removeStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      { id: makeId("st"), type: "volume_set", level: 50, delay_ms: 200 },
    ]);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{isNew ? "Create Macro" : "Edit Macro"}</div>
          <button className="btn icon-only ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="field">
          <label>Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Movie Mode" />
        </div>

        <div className="field">
          <label>Description</label>
          <input
            className="input"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="What this macro does"
          />
        </div>

        <div className="field">
          <label>Color</label>
          <div className="color-grid">
            {TILE_COLORS.slice(0, 6).map((c) => (
              <button
                key={c}
                type="button"
                className={`color-swatch ${color === c ? "selected" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <label>Icon</label>
          <div className="icon-grid" style={{ maxHeight: 100 }}>
            {ICON_NAMES.slice(0, 14).map((iname) => {
              const Icon = getIcon(iname);
              return (
                <button
                  key={iname}
                  type="button"
                  className={`icon-cell ${icon === iname ? "selected" : ""}`}
                  onClick={() => setIcon(iname)}
                >
                  <Icon size={16} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="section-header" style={{ marginTop: 12 }}>
          <span className="section-title">Sequential Steps ({steps.length})</span>
          <button className="btn sm" onClick={addStep}>
            <Plus size={13} /> Add Step
          </button>
        </div>

        <div className="list-stack" style={{ marginBottom: 14 }}>
          {steps.map((st, idx) => (
            <div key={st.id} className="card" style={{ padding: 10, background: "var(--surface-2)" }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)", width: 18 }}>{idx + 1}.</span>
                <select
                  className="select"
                  style={{ flex: 1, padding: "6px 8px", fontSize: 12 }}
                  value={st.type}
                  onChange={(e) => updateStep(idx, { type: e.target.value as MacroStep["type"] })}
                >
                  {Object.entries(STEP_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <button className="btn icon-only sm ghost" onClick={() => moveStep(idx, -1)}>
                  <ArrowUp size={13} />
                </button>
                <button className="btn icon-only sm ghost" onClick={() => moveStep(idx, 1)}>
                  <ArrowDown size={13} />
                </button>
                <button className="btn icon-only sm ghost" onClick={() => removeStep(idx)}>
                  <Trash2 size={13} color="#fca5a5" />
                </button>
              </div>

              {st.type === "open_url" && (
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 6, marginBottom: 6 }}>
                  <input
                    className="input"
                    style={{ padding: "6px 8px", fontSize: 12 }}
                    placeholder="https://www.netflix.com"
                    value={st.url || ""}
                    onChange={(e) => updateStep(idx, { url: e.target.value })}
                  />
                  <select
                    className="select"
                    style={{ padding: "6px 8px", fontSize: 12 }}
                    value={st.browser || "edge"}
                    onChange={(e) => updateStep(idx, { browser: e.target.value as BrowserKey })}
                  >
                    <option value="edge">Edge</option>
                    <option value="brave">Brave</option>
                  </select>
                </div>
              )}

              {st.type === "open_browser" && (
                <select
                  className="select"
                  style={{ padding: "6px 8px", fontSize: 12, marginBottom: 6 }}
                  value={st.browser || "edge"}
                  onChange={(e) => updateStep(idx, { browser: e.target.value as BrowserKey })}
                >
                  <option value="edge">Microsoft Edge</option>
                  <option value="brave">Brave Browser</option>
                </select>
              )}

              {st.type === "launch_app" && (
                <input
                  className="input"
                  style={{ padding: "6px 8px", fontSize: 12, marginBottom: 6 }}
                  placeholder="Executable or shortcut path"
                  value={st.path || ""}
                  onChange={(e) => updateStep(idx, { path: e.target.value })}
                />
              )}

              {(st.type === "focus_app" || st.type === "close_app") && (
                <input
                  className="input"
                  style={{ padding: "6px 8px", fontSize: 12, marginBottom: 6 }}
                  placeholder="Window title or exe (e.g. brave.exe)"
                  value={st.target || ""}
                  onChange={(e) => updateStep(idx, { target: e.target.value })}
                />
              )}

              {st.type === "volume_set" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="range"
                    className="slider"
                    min={0}
                    max={100}
                    value={st.level ?? 50}
                    onChange={(e) => updateStep(idx, { level: Number(e.target.value) })}
                  />
                  <span style={{ fontSize: 12, fontWeight: 700, width: 38 }}>{st.level ?? 50}%</span>
                </div>
              )}

              {st.type === "media" && (
                <select
                  className="select"
                  style={{ padding: "6px 8px", fontSize: 12, marginBottom: 6 }}
                  value={st.command || "play_pause"}
                  onChange={(e) => updateStep(idx, { command: e.target.value })}
                >
                  <option value="play_pause">Play / Pause</option>
                  <option value="next">Next</option>
                  <option value="prev">Previous</option>
                  <option value="stop">Stop</option>
                </select>
              )}

              {st.type === "key_press" && (
                <input
                  className="input"
                  style={{ padding: "6px 8px", fontSize: 12, marginBottom: 6 }}
                  placeholder="Key (e.g. escape, enter, f11, space)"
                  value={st.key || ""}
                  onChange={(e) => updateStep(idx, { key: e.target.value })}
                />
              )}

              {st.type === "hotkey" && (
                <input
                  className="input"
                  style={{ padding: "6px 8px", fontSize: 12, marginBottom: 6 }}
                  placeholder="Hotkey (e.g. alt+tab, win+d)"
                  value={st.keys || ""}
                  onChange={(e) => updateStep(idx, { keys: e.target.value })}
                />
              )}

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Delay after (ms):</span>
                <input
                  type="number"
                  className="input"
                  style={{ width: 90, padding: "4px 8px", fontSize: 12 }}
                  min={0}
                  max={30000}
                  step={100}
                  value={st.delay_ms ?? 0}
                  onChange={(e) => updateStep(idx, { delay_ms: Number(e.target.value) })}
                />
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          {onDelete && (
            <button className="btn danger" onClick={onDelete}>
              <Trash2 size={15} />
            </button>
          )}
          <button className="btn" style={{ flex: 1 }} onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            style={{ flex: 2 }}
            onClick={() =>
              onSave({
                id: initial.id,
                name: name.trim() || "Macro",
                description: desc.trim(),
                icon,
                color,
                steps,
              })
            }
          >
            Save Macro
          </button>
        </div>
      </div>
    </div>
  );
}
