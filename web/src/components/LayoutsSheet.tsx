import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { getIcon, ICON_NAMES } from "../icons";
import { BLOCK_META, buildPresetLayouts, cloneLayout, deriveShortcutsFromPages } from "../layouts";
import { haptic, makeId } from "../storage";
import type {
  BrowserKey,
  DeckPage,
  FavoriteApp,
  Macro,
  RemoteLayout,
  ShortcutItem,
  TileAction,
} from "../types";

interface Props {
  layouts: RemoteLayout[];
  activeLayoutId: string;
  pcLayouts: RemoteLayout[];
  pages: DeckPage[];
  macros: Macro[];
  favoriteApps: FavoriteApp[];
  onSetActive: (id: string) => void;
  onUpdateLayouts: (next: RemoteLayout[], nextActiveId?: string) => void;
  onPushToPc: (layouts: RemoteLayout[], activeId: string) => void;
  onPullFromPc: () => void;
  onClose: () => void;
}

const SYSTEM_QUICK_ACTIONS: { label: string; icon: string; action: TileAction }[] = [
  { label: "Play / Pause", icon: "play", action: { type: "media", command: "play_pause" } },
  { label: "Next", icon: "skip-forward", action: { type: "media", command: "next" } },
  { label: "Previous", icon: "skip-back", action: { type: "media", command: "prev" } },
  { label: "Mute", icon: "volume-x", action: { type: "volume", command: "mute" } },
  { label: "Full Screen", icon: "maximize", action: { type: "system", command: "fullscreen" } },
  { label: "Desktop", icon: "monitor", action: { type: "system", command: "minimize_all" } },
  { label: "Alt+Tab", icon: "layers", action: { type: "hotkey", keys: "alt+tab" } },
  { label: "Lock PC", icon: "lock", action: { type: "system", command: "lock_screen" } },
  { label: "Sleep PC", icon: "moon", action: { type: "system", command: "sleep_pc" } },
];

export function LayoutsSheet({
  layouts,
  activeLayoutId,
  pcLayouts,
  pages,
  macros,
  favoriteApps,
  onSetActive,
  onUpdateLayouts,
  onPushToPc,
  onPullFromPc,
  onClose,
}: Props) {
  const [tab, setTab] = useState<"presets" | "customize" | "shortcuts">("presets");
  const [addingShortcut, setAddingShortcut] = useState(false);

  const active = layouts.find((l) => l.id === activeLayoutId) || layouts[0];

  const patchActive = (updater: (l: RemoteLayout) => RemoteLayout) => {
    const next = layouts.map((l) => (l.id === active.id ? updater(l) : l));
    onUpdateLayouts(next, active.id);
  };

  const duplicateLayout = (src: RemoteLayout) => {
    const copy = cloneLayout(src, makeId("layout"), `${src.name} Copy`);
    onUpdateLayouts([...layouts, copy], copy.id);
    setTab("customize");
    haptic(12);
  };

  const createBlankLayout = () => {
    const base = active || buildPresetLayouts(deriveShortcutsFromPages(pages))[0];
    const created = cloneLayout(base, makeId("layout"), `Custom ${layouts.length + 1}`);
    onUpdateLayouts([...layouts, created], created.id);
    setTab("customize");
    haptic(12);
  };

  const deleteLayout = (id: string) => {
    if (layouts.length <= 1) return;
    const next = layouts.filter((l) => l.id !== id);
    onUpdateLayouts(next, activeLayoutId === id ? next[0].id : activeLayoutId);
    haptic(12);
  };

  const resetPresets = () => {
    const presets = buildPresetLayouts(deriveShortcutsFromPages(pages));
    const customs = layouts.filter((l) => !l.isPreset);
    const merged = [...presets, ...customs];
    onUpdateLayouts(merged, presets[0].id);
    haptic(14);
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= active.blocks.length) return;
    patchActive((l) => {
      const blocks = [...l.blocks];
      [blocks[idx], blocks[target]] = [blocks[target], blocks[idx]];
      return { ...l, blocks };
    });
    haptic(8);
  };

  const toggleBlock = (idx: number) => {
    patchActive((l) => ({
      ...l,
      blocks: l.blocks.map((b, i) => (i === idx ? { ...b, enabled: !b.enabled } : b)),
    }));
    haptic(8);
  };

  const moveShortcut = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= active.shortcuts.length) return;
    patchActive((l) => {
      const shortcuts = [...l.shortcuts];
      [shortcuts[idx], shortcuts[target]] = [shortcuts[target], shortcuts[idx]];
      return { ...l, shortcuts };
    });
  };

  const removeShortcut = (id: string) => {
    patchActive((l) => ({ ...l, shortcuts: l.shortcuts.filter((s) => s.id !== id) }));
  };

  const addShortcut = (item: ShortcutItem) => {
    patchActive((l) => ({ ...l, shortcuts: [...l.shortcuts, item] }));
    setAddingShortcut(false);
    haptic(12);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <LayoutGrid size={18} />
            <span className="sheet-title">Layouts &amp; Customize</span>
          </div>
          <button className="btn icon-only ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="seg-tabs">
          <button className={`seg-tab ${tab === "presets" ? "active" : ""}`} onClick={() => setTab("presets")}>
            Layouts
          </button>
          <button className={`seg-tab ${tab === "customize" ? "active" : ""}`} onClick={() => setTab("customize")}>
            Blocks
          </button>
          <button className={`seg-tab ${tab === "shortcuts" ? "active" : ""}`} onClick={() => setTab("shortcuts")}>
            Shortcuts
          </button>
        </div>

        {tab === "presets" && (
          <>
            <div className="list-stack" style={{ marginBottom: 12 }}>
              {layouts.map((l) => {
                const isActive = l.id === active.id;
                return (
                  <div
                    key={l.id}
                    className="list-row"
                    style={{
                      borderColor: isActive ? "rgba(138, 180, 248, 0.55)" : "var(--border)",
                      background: isActive ? "var(--accent-soft)" : "var(--surface-2)",
                    }}
                  >
                    <button
                      style={{ flex: 1, textAlign: "left", minWidth: 0 }}
                      onClick={() => {
                        haptic(10);
                        onSetActive(l.id);
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 700 }}>
                        {isActive && <Check size={14} color="var(--accent)" />}
                        <span>{l.name}</span>
                        {l.isPreset && (
                          <span style={{ fontSize: 10, color: "var(--subtle)", fontWeight: 600 }}>PRESET</span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                        {l.blocks.filter((b) => b.enabled).length} blocks · {l.shortcuts.length} shortcuts
                      </div>
                    </button>
                    <button
                      className="btn icon-only sm ghost"
                      title="Duplicate"
                      onClick={() => duplicateLayout(l)}
                    >
                      <Copy size={14} />
                    </button>
                    {!l.isPreset && layouts.length > 1 && (
                      <button
                        className="btn icon-only sm ghost"
                        title="Delete"
                        onClick={() => deleteLayout(l.id)}
                      >
                        <Trash2 size={14} color="var(--danger)" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
              <button className="btn primary" onClick={createBlankLayout}>
                <Plus size={14} /> New Layout
              </button>
              <button className="btn" onClick={resetPresets}>
                <RotateCcw size={14} /> Reset Presets
              </button>
            </div>

            <div className="card">
              <div className="section-title" style={{ marginBottom: 8 }}>Sync Across Devices (Laptop PC)</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
                Layouts are stored on this phone. Push them to your laptop to share with other phones.
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button className="btn sm" onClick={() => onPushToPc(layouts, active.id)}>
                  <Upload size={13} /> Push to PC
                </button>
                <button className="btn sm" disabled={pcLayouts.length === 0} onClick={onPullFromPc}>
                  <Download size={13} /> Pull ({pcLayouts.length})
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "customize" && (
          <>
            <div className="field">
              <label>Layout Name</label>
              <input
                className="input"
                value={active.name}
                onChange={(e) => patchActive((l) => ({ ...l, name: e.target.value }))}
              />
            </div>

            <div className="section-title" style={{ marginBottom: 8 }}>Visible Blocks &amp; Order</div>
            <div className="list-stack" style={{ marginBottom: 14 }}>
              {active.blocks.map((blk, idx) => {
                const meta = BLOCK_META[blk.id];
                return (
                  <div className="list-row" key={blk.id} style={{ opacity: blk.enabled ? 1 : 0.55 }}>
                    <button
                      className={`btn icon-only sm ${blk.enabled ? "accent" : ""}`}
                      onClick={() => toggleBlock(idx)}
                      aria-label={blk.enabled ? "Hide block" : "Show block"}
                    >
                      {blk.enabled ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{meta.label}</div>
                      <div style={{ fontSize: 11, color: "var(--subtle)" }}>{meta.hint}</div>
                    </div>
                    <button className="btn icon-only sm ghost" disabled={idx === 0} onClick={() => moveBlock(idx, -1)}>
                      <ArrowUp size={13} />
                    </button>
                    <button
                      className="btn icon-only sm ghost"
                      disabled={idx === active.blocks.length - 1}
                      onClick={() => moveBlock(idx, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="card">
              <div className="section-title" style={{ marginBottom: 10 }}>Block Sizing &amp; Style</div>

              <div className="field">
                <label>D-Pad Ring Size</label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {(["compact", "standard", "large"] as const).map((sz) => (
                    <button
                      key={sz}
                      className={`btn sm ${active.dpadSize === sz ? "primary" : ""}`}
                      onClick={() => patchActive((l) => ({ ...l, dpadSize: sz }))}
                    >
                      {sz.charAt(0).toUpperCase() + sz.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label>Default D-Pad Mode</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <button
                    className={`btn sm ${active.dpadDefaultMode === "dpad" ? "primary" : ""}`}
                    onClick={() => patchActive((l) => ({ ...l, dpadDefaultMode: "dpad" }))}
                  >
                    Arrow Ring
                  </button>
                  <button
                    className={`btn sm ${active.dpadDefaultMode === "touchpad" ? "primary" : ""}`}
                    onClick={() => patchActive((l) => ({ ...l, dpadDefaultMode: "touchpad" }))}
                  >
                    Swipe Pad
                  </button>
                </div>
              </div>

              <div className="field">
                <label>Volume Style</label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {(["rocker", "slider", "compact"] as const).map((vs) => (
                    <button
                      key={vs}
                      className={`btn sm ${active.volumeStyle === vs ? "primary" : ""}`}
                      onClick={() => patchActive((l) => ({ ...l, volumeStyle: vs }))}
                    >
                      {vs.charAt(0).toUpperCase() + vs.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label>Shortcuts Grid Columns</label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {([2, 3, 4] as const).map((cols) => (
                    <button
                      key={cols}
                      className={`btn sm ${active.shortcutColumns === cols ? "primary" : ""}`}
                      onClick={() => patchActive((l) => ({ ...l, shortcutColumns: cols }))}
                    >
                      {cols} cols
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "shortcuts" && (
          <>
            <div className="section-header">
              <span className="section-title">Quick Shortcuts ({active.shortcuts.length})</span>
              <button className="btn sm primary" onClick={() => setAddingShortcut((v) => !v)}>
                <Plus size={13} /> {addingShortcut ? "Cancel" : "Add"}
              </button>
            </div>

            {addingShortcut && (
              <AddShortcutForm
                macros={macros}
                favoriteApps={favoriteApps}
                pages={pages}
                onAdd={addShortcut}
              />
            )}

            <div className="list-stack">
              {active.shortcuts.map((sc, idx) => {
                const Icon = getIcon(sc.icon);
                return (
                  <div className="list-row" key={sc.id}>
                    <Icon size={16} color="var(--accent)" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {sc.name}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--subtle)" }}>{sc.action.type}</div>
                    </div>
                    <button className="btn icon-only sm ghost" disabled={idx === 0} onClick={() => moveShortcut(idx, -1)}>
                      <ArrowUp size={13} />
                    </button>
                    <button
                      className="btn icon-only sm ghost"
                      disabled={idx === active.shortcuts.length - 1}
                      onClick={() => moveShortcut(idx, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button className="btn icon-only sm ghost" onClick={() => removeShortcut(sc.id)}>
                      <Trash2 size={13} color="var(--danger)" />
                    </button>
                  </div>
                );
              })}
              {active.shortcuts.length === 0 && (
                <div style={{ textAlign: "center", padding: 16, fontSize: 12, color: "var(--muted)" }}>
                  No shortcuts in this layout yet. Tap Add above.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AddShortcutForm({
  macros,
  favoriteApps,
  pages,
  onAdd,
}: {
  macros: Macro[];
  favoriteApps: FavoriteApp[];
  pages: DeckPage[];
  onAdd: (s: ShortcutItem) => void;
}) {
  const [kind, setKind] = useState<"url" | "macro" | "app" | "system" | "existing">("url");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("https://");
  const [browser, setBrowser] = useState<BrowserKey>("edge");
  const [icon, setIcon] = useState("globe");
  const [macroId, setMacroId] = useState(macros[0]?.id || "");
  const [appPath, setAppPath] = useState(favoriteApps[0]?.path || "");
  const [sysIdx, setSysIdx] = useState(0);

  const existingTiles = pages.flatMap((p) => p.tiles);

  const submit = () => {
    let action: TileAction;
    let finalName = name.trim();
    let finalIcon = icon;
    if (kind === "url") {
      action = { type: "url", url: url.trim(), browser, app_mode: false };
      if (!finalName) finalName = "Website";
    } else if (kind === "macro") {
      const m = macros.find((x) => x.id === macroId);
      action = { type: "macro", macro_id: macroId };
      if (!finalName) finalName = m?.name || "Macro";
      if (m?.icon) finalIcon = m.icon;
    } else if (kind === "app") {
      const a = favoriteApps.find((x) => x.path === appPath);
      action = { type: "app", path: appPath.trim() };
      if (!finalName) finalName = a?.name || "App";
      finalIcon = "app-window";
    } else {
      const p = SYSTEM_QUICK_ACTIONS[sysIdx];
      action = p.action;
      if (!finalName) finalName = p.label;
      finalIcon = p.icon;
    }
    onAdd({ id: makeId("sc"), name: finalName, icon: finalIcon, action });
  };

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="field">
        <label>Add From</label>
        <select className="select" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="url">Website URL</option>
          <option value="macro">Macro</option>
          <option value="app">App / File</option>
          <option value="system">System / Media Control</option>
          <option value="existing">Pick from Existing Tiles</option>
        </select>
      </div>

      {kind === "existing" ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {existingTiles.map((t) => (
            <button
              key={t.id}
              className="btn sm"
              onClick={() => onAdd({ id: makeId("sc"), name: t.name, icon: t.icon, action: t.action })}
            >
              {t.name}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="field">
            <label>Label</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. YouTube" />
          </div>

          {kind === "url" && (
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 10 }}>
              <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
              <select className="select" value={browser} onChange={(e) => setBrowser(e.target.value as BrowserKey)}>
                <option value="edge">Edge</option>
                <option value="brave">Brave</option>
              </select>
            </div>
          )}

          {kind === "macro" && (
            <div className="field">
              <select className="select" value={macroId} onChange={(e) => setMacroId(e.target.value)}>
                {macros.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          )}

          {kind === "app" && (
            <div className="field">
              <input className="input" value={appPath} onChange={(e) => setAppPath(e.target.value)} placeholder="App or file path" />
              {favoriteApps.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                  {favoriteApps.map((a) => (
                    <button key={a.id} className="btn sm" onClick={() => { setAppPath(a.path); if (!name) setName(a.name); }}>
                      {a.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {kind === "system" && (
            <div className="field">
              <select className="select" value={sysIdx} onChange={(e) => setSysIdx(Number(e.target.value))}>
                {SYSTEM_QUICK_ACTIONS.map((p, i) => (
                  <option key={p.label} value={i}>{p.label}</option>
                ))}
              </select>
            </div>
          )}

          <div className="field">
            <label>Icon</label>
            <div className="icon-grid" style={{ maxHeight: 96 }}>
              {ICON_NAMES.slice(0, 21).map((iname) => {
                const Icon = getIcon(iname);
                return (
                  <button
                    key={iname}
                    type="button"
                    className={`icon-cell ${icon === iname ? "selected" : ""}`}
                    onClick={() => setIcon(iname)}
                  >
                    <Icon size={15} />
                  </button>
                );
              })}
            </div>
          </div>

          <button className="btn primary" style={{ width: "100%" }} onClick={submit}>
            Add Shortcut
          </button>
        </>
      )}
    </div>
  );
}
