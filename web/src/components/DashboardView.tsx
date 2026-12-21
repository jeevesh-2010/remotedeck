import { useMemo, useRef, useState } from "react";
import {
  Check,
  Edit3,
  FolderPlus,
  GripVertical,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getIcon, ICON_NAMES, TILE_COLORS } from "../icons";
import { haptic, makeId } from "../storage";
import type {
  BrowserKey,
  DeckPage,
  FavoriteApp,
  Macro,
  MacroProgress,
  NowPlaying,
  Tile,
  TileAction,
  TileSize,
  VolumeState,
} from "../types";

interface Props {
  pages: DeckPage[];
  macros: Macro[];
  favoriteApps: FavoriteApp[];
  volume: VolumeState;
  nowPlaying: NowPlaying;
  macroProgress: MacroProgress;
  onAction: (action: TileAction) => void;
  onSavePages: (pages: DeckPage[]) => void;
  onCancelMacro: () => void;
}

const SYSTEM_PRESETS = [
  { label: "Play / Pause", action: { type: "media", command: "play_pause" } as TileAction, icon: "play" },
  { label: "Next Track", action: { type: "media", command: "next" } as TileAction, icon: "skip-forward" },
  { label: "Previous Track", action: { type: "media", command: "prev" } as TileAction, icon: "skip-back" },
  { label: "Stop", action: { type: "media", command: "stop" } as TileAction, icon: "square" },
  { label: "Volume Up", action: { type: "volume", command: "up", step: 5 } as TileAction, icon: "volume-2" },
  { label: "Volume Down", action: { type: "volume", command: "down", step: 5 } as TileAction, icon: "volume-1" },
  { label: "Mute", action: { type: "volume", command: "mute" } as TileAction, icon: "volume-x" },
  { label: "Full Screen", action: { type: "system", command: "fullscreen" } as TileAction, icon: "maximize" },
  { label: "Show Desktop", action: { type: "system", command: "minimize_all" } as TileAction, icon: "monitor" },
  { label: "Back", action: { type: "key", key: "browser_back" } as TileAction, icon: "arrow-left" },
  { label: "Home", action: { type: "key", key: "browser_home" } as TileAction, icon: "home" },
  { label: "Switch App (Alt+Tab)", action: { type: "hotkey", keys: "alt+tab" } as TileAction, icon: "layers" },
  { label: "Lock PC", action: { type: "system", command: "lock_screen" } as TileAction, icon: "lock" },
  { label: "Sleep PC", action: { type: "system", command: "sleep_pc" } as TileAction, icon: "moon" },
];

export function DashboardView({
  pages,
  macros,
  favoriteApps,
  volume,
  nowPlaying,
  macroProgress,
  onAction,
  onSavePages,
  onCancelMacro,
}: Props) {
  const [activePageId, setActivePageId] = useState<string>(() => pages[0]?.id || "");
  const [editMode, setEditMode] = useState(false);
  const [editingTile, setEditingTile] = useState<Tile | null>(null);
  const [creatingTile, setCreatingTile] = useState(false);
  const [showPageModal, setShowPageModal] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) || pages[0],
    [pages, activePageId]
  );

  const updateCurrentPageTiles = (tiles: Tile[]) => {
    if (!activePage) return;
    onSavePages(pages.map((p) => (p.id === activePage.id ? { ...p, tiles } : p)));
  };

  const handleTileTap = (tile: Tile) => {
    if (editMode) {
      setEditingTile(tile);
      setCreatingTile(false);
      return;
    }
    haptic(14);
    onAction(tile.action);
  };

  // Pointer-based drag and drop (reliable on iOS, Android, and desktop!)
  const startDrag = (e: React.PointerEvent, tileId: string) => {
    if (!editMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragId(tileId);
    setHoverId(tileId);
  };

  const moveDrag = (e: React.PointerEvent) => {
    if (!editMode || !dragId) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-tile-id]") as HTMLElement | null;
    if (el?.dataset.tileId) {
      setHoverId(el.dataset.tileId);
    }
  };

  const endDrag = () => {
    if (!editMode || !dragId || !activePage) {
      setDragId(null);
      setHoverId(null);
      return;
    }
    if (hoverId && hoverId !== dragId) {
      const list = [...activePage.tiles];
      const from = list.findIndex((t) => t.id === dragId);
      const to = list.findIndex((t) => t.id === hoverId);
      if (from >= 0 && to >= 0) {
        const [moved] = list.splice(from, 1);
        list.splice(to, 0, moved);
        updateCurrentPageTiles(list);
        haptic(18);
      }
    }
    setDragId(null);
    setHoverId(null);
  };

  const saveTileModal = (tile: Tile) => {
    if (!activePage) return;
    if (creatingTile) {
      updateCurrentPageTiles([...activePage.tiles, tile]);
    } else {
      updateCurrentPageTiles(activePage.tiles.map((t) => (t.id === tile.id ? tile : t)));
    }
    setEditingTile(null);
    setCreatingTile(false);
  };

  const deleteTile = (tileId: string) => {
    if (!activePage) return;
    updateCurrentPageTiles(activePage.tiles.filter((t) => t.id !== tileId));
    setEditingTile(null);
    setCreatingTile(false);
  };

  const badgeFor = (tile: Tile): string | null => {
    if (tile.action.type === "url") return tile.action.browser === "brave" ? "Brave" : "Edge";
    if (tile.action.type === "macro") return "Macro";
    if (tile.action.type === "app") return "App";
    return null;
  };

  return (
    <div>
      {/* Slim Live Now Playing Bar */}
      <div className="now-playing">
        <button
          className="np-btn"
          aria-label="Play or Pause"
          onClick={() => {
            haptic(10);
            onAction({ type: "media", command: "play_pause" });
          }}
        >
          {nowPlaying.status === "playing" ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <div className="np-info">
          <div className="np-title">{nowPlaying.title || "Ready to control"}</div>
          <div className="np-sub">{nowPlaying.artist || "Windows Desktop"}</div>
        </div>
        <button
          className="np-btn"
          aria-label="Mute"
          onClick={() => {
            haptic(10);
            onAction({ type: "volume", command: "mute" });
          }}
          style={{ width: "auto", padding: "0 10px", gap: 5, fontSize: 12, fontWeight: 700 }}
        >
          {volume.muted ? <VolumeX size={15} color="#ef4444" /> : <Volume2 size={15} />}
          <span>{volume.muted ? "Mute" : `${volume.level}%`}</span>
        </button>
      </div>

      {/* Live Macro Progress Banner */}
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

      {/* Page Tabs & Edit Toggle */}
      <div className="page-bar">
        {pages.map((p) => {
          const Icon = getIcon(p.icon);
          return (
            <button
              key={p.id}
              className={`page-pill ${p.id === activePage?.id ? "active" : ""}`}
              onClick={() => setActivePageId(p.id)}
            >
              <Icon size={13} />
              <span>{p.name}</span>
            </button>
          );
        })}
        <button className="page-pill" onClick={() => setShowPageModal(true)} title="Manage pages">
          <FolderPlus size={13} />
        </button>
        <div style={{ flex: 1 }} />
        <button
          className={`page-pill ${editMode ? "active" : ""}`}
          onClick={() => setEditMode((v) => !v)}
        >
          {editMode ? <Check size={13} /> : <Edit3 size={13} />}
          <span>{editMode ? "Done" : "Edit"}</span>
        </button>
      </div>

      {editMode && (
        <div
          style={{
            marginBottom: 10,
            padding: "8px 12px",
            borderRadius: 10,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            fontSize: 12,
            color: "var(--muted)",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <GripVertical size={14} />
          <span>Drag tiles to rearrange. Tap a tile to edit or delete it.</span>
        </div>
      )}

      {/* Stream Deck Grid */}
      <div className="deck-grid" ref={gridRef}>
        {activePage?.tiles.map((tile) => {
          const Icon = getIcon(tile.icon);
          const badge = badgeFor(tile);
          return (
            <button
              key={tile.id}
              data-tile-id={tile.id}
              className={[
                "tile",
                tile.size === "2x1" ? "span-2" : "",
                editMode ? "editing" : "",
                dragId === tile.id ? "dragging" : "",
                dragId && hoverId === tile.id && hoverId !== dragId ? "drop-target" : "",
              ].join(" ")}
              style={{ background: tile.color || "#27272a" }}
              onClick={() => handleTileTap(tile)}
              onPointerDown={(e) => startDrag(e, tile.id)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {badge && !editMode && <span className="tile-badge">{badge}</span>}
              {editMode && (
                <span className="tile-badge" style={{ display: "inline-flex", alignItems: "center" }}>
                  <Edit3 size={10} />
                </span>
              )}
              <div className="tile-icon">
                <Icon size={22} color="#ffffff" />
              </div>
              <div className="tile-label">{tile.name}</div>
            </button>
          );
        })}

        <button
          className="tile tile-add"
          onClick={() => {
            setCreatingTile(true);
            setEditingTile({
              id: makeId("tile"),
              name: "New Tile",
              icon: "globe",
              color: "#1e3a8a",
              size: "1x1",
              action: { type: "url", url: "https://", browser: "edge", profile: "", app_mode: false },
            });
          }}
        >
          <Plus size={22} />
          <div className="tile-label" style={{ color: "var(--muted)", textShadow: "none" }}>
            Add Tile
          </div>
        </button>
      </div>

      {/* Tile Creator / Editor Modal */}
      {editingTile && (
        <TileEditorModal
          initial={editingTile}
          isNew={creatingTile}
          macros={macros}
          favoriteApps={favoriteApps}
          onSave={saveTileModal}
          onDelete={creatingTile ? undefined : () => deleteTile(editingTile.id)}
          onClose={() => {
            setEditingTile(null);
            setCreatingTile(false);
          }}
        />
      )}

      {/* Pages Manager Modal */}
      {showPageModal && (
        <PageManagerModal
          pages={pages}
          onSave={(next) => {
            onSavePages(next);
            if (!next.find((p) => p.id === activePageId) && next[0]) {
              setActivePageId(next[0].id);
            }
          }}
          onClose={() => setShowPageModal(false)}
        />
      )}
    </div>
  );
}

function TileEditorModal({
  initial,
  isNew,
  macros,
  favoriteApps,
  onSave,
  onDelete,
  onClose,
}: {
  initial: Tile;
  isNew: boolean;
  macros: Macro[];
  favoriteApps: FavoriteApp[];
  onSave: (tile: Tile) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  const [color, setColor] = useState(initial.color);
  const [size, setSize] = useState<TileSize>(initial.size);
  const [actionType, setActionType] = useState<TileAction["type"]>(initial.action.type);
  const [url, setUrl] = useState(initial.action.url || "");
  const [browser, setBrowser] = useState<BrowserKey>(initial.action.browser || "edge");
  const [profile, setProfile] = useState(initial.action.profile || "");
  const [appMode, setAppMode] = useState(Boolean(initial.action.app_mode));
  const [macroId, setMacroId] = useState(initial.action.macro_id || macros[0]?.id || "");
  const [appPath, setAppPath] = useState(initial.action.path || "");
  const [presetIdx, setPresetIdx] = useState(0);

  const handleSubmit = () => {
    let action: TileAction;
    if (actionType === "url") {
      action = { type: "url", url: url.trim(), browser, profile: profile.trim(), app_mode: appMode };
    } else if (actionType === "browser") {
      action = { type: "browser", browser, profile: profile.trim() };
    } else if (actionType === "macro") {
      action = { type: "macro", macro_id: macroId };
    } else if (actionType === "app") {
      action = { type: "app", path: appPath.trim() };
    } else if (actionType === "media" || actionType === "volume" || actionType === "key" || actionType === "hotkey" || actionType === "system") {
      action = SYSTEM_PRESETS[presetIdx]?.action || initial.action;
    } else {
      action = initial.action;
    }

    onSave({
      id: initial.id,
      name: name.trim() || "Untitled",
      icon,
      color,
      size,
      action,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{isNew ? "Create Custom Tile" : "Edit Tile"}</div>
          <button className="btn icon-only ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="field">
          <label>Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Netflix" />
        </div>

        <div className="field">
          <label>Action Type</label>
          <select
            className="select"
            value={["media", "volume", "key", "hotkey", "system"].includes(actionType) ? "system" : actionType}
            onChange={(e) => setActionType(e.target.value as TileAction["type"])}
          >
            <option value="url">Open Website (URL)</option>
            <option value="macro">Run Macro</option>
            <option value="app">Launch App / Open File or Folder</option>
            <option value="browser">Launch Browser</option>
            <option value="system">System / Media Control</option>
          </select>
        </div>

        {actionType === "url" && (
          <>
            <div className="field">
              <label>Website URL</label>
              <input
                className="input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.netflix.com"
                autoCapitalize="none"
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label>Browser</label>
                <select className="select" value={browser} onChange={(e) => setBrowser(e.target.value as BrowserKey)}>
                  <option value="edge">Microsoft Edge</option>
                  <option value="brave">Brave Browser</option>
                </select>
              </div>
              <div className="field">
                <label>Profile (optional)</label>
                <input
                  className="input"
                  value={profile}
                  onChange={(e) => setProfile(e.target.value)}
                  placeholder="Default"
                />
              </div>
            </div>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                marginBottom: 12,
                color: "var(--muted)",
              }}
            >
              <input type="checkbox" checked={appMode} onChange={(e) => setAppMode(e.target.checked)} />
              Open in frameless TV App mode (--app=URL)
            </label>
          </>
        )}

        {actionType === "browser" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="field">
              <label>Browser</label>
              <select className="select" value={browser} onChange={(e) => setBrowser(e.target.value as BrowserKey)}>
                <option value="edge">Microsoft Edge</option>
                <option value="brave">Brave Browser</option>
              </select>
            </div>
            <div className="field">
              <label>Profile (optional)</label>
              <input className="input" value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="Default" />
            </div>
          </div>
        )}

        {actionType === "macro" && (
          <div className="field">
            <label>Select Macro</label>
            <select className="select" value={macroId} onChange={(e) => setMacroId(e.target.value)}>
              {macros.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {actionType === "app" && (
          <div className="field">
            <label>Application, File, or Folder Path</label>
            <input
              className="input"
              value={appPath}
              onChange={(e) => setAppPath(e.target.value)}
              placeholder="C:\Users\...\video.mp4 or app shortcut"
            />
            {favoriteApps.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                {favoriteApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setAppPath(app.path);
                      if (isNew) setName(app.name);
                    }}
                  >
                    {app.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {["media", "volume", "key", "hotkey", "system"].includes(actionType) && (
          <div className="field">
            <label>Control Action</label>
            <select
              className="select"
              value={presetIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setPresetIdx(idx);
                setIcon(SYSTEM_PRESETS[idx].icon);
                if (isNew) setName(SYSTEM_PRESETS[idx].label);
              }}
            >
              {SYSTEM_PRESETS.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label>Tile Size</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" className={`btn ${size === "1x1" ? "primary" : ""}`} onClick={() => setSize("1x1")}>
              1×1 Standard
            </button>
            <button type="button" className={`btn ${size === "2x1" ? "primary" : ""}`} onClick={() => setSize("2x1")}>
              2×1 Wide
            </button>
          </div>
        </div>

        <div className="field">
          <label>Background Color</label>
          <div className="color-grid">
            {TILE_COLORS.map((c) => (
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
          <div className="icon-grid">
            {ICON_NAMES.map((iname) => {
              const Icon = getIcon(iname);
              return (
                <button
                  key={iname}
                  type="button"
                  className={`icon-cell ${icon === iname ? "selected" : ""}`}
                  onClick={() => setIcon(iname)}
                >
                  <Icon size={17} />
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          {onDelete && (
            <button className="btn danger" onClick={onDelete}>
              <Trash2 size={15} />
            </button>
          )}
          <button className="btn" style={{ flex: 1 }} onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" style={{ flex: 2 }} onClick={handleSubmit}>
            Save Tile
          </button>
        </div>
      </div>
    </div>
  );
}

function PageManagerModal({
  pages,
  onSave,
  onClose,
}: {
  pages: DeckPage[];
  onSave: (pages: DeckPage[]) => void;
  onClose: () => void;
}) {
  const [newName, setNewName] = useState("");

  const addPage = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSave([...pages, { id: makeId("page"), name: trimmed, icon: "layers", tiles: [] }]);
    setNewName("");
  };

  const removePage = (id: string) => {
    if (pages.length <= 1) return;
    onSave(pages.filter((p) => p.id !== id));
  };

  const renamePage = (id: string, name: string) => {
    onSave(pages.map((p) => (p.id === id ? { ...p, name } : p)));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Dashboard Pages</div>
          <button className="btn icon-only ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="list-stack" style={{ marginBottom: 14 }}>
          {pages.map((p) => (
            <div className="list-row" key={p.id}>
              <input
                className="input"
                value={p.name}
                onChange={(e) => renamePage(p.id, e.target.value)}
                style={{ padding: "6px 10px" }}
              />
              <button
                className="btn icon-only danger"
                disabled={pages.length <= 1}
                onClick={() => removePage(p.id)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New page name (e.g. Sports)"
            onKeyDown={(e) => e.key === "Enter" && addPage()}
          />
          <button className="btn primary" onClick={addPage}>
            <Plus size={16} /> Add
          </button>
        </div>
      </div>
    </div>
  );
}
