import { useEffect, useState } from "react";
import { AppWindow, Plus, RefreshCw, Search, Star, Trash2, X } from "lucide-react";
import { haptic } from "../storage";
import type { FavoriteApp, RunningApp, TileAction } from "../types";

interface Props {
  favoriteApps: FavoriteApp[];
  onSaveFavorites: (apps: FavoriteApp[]) => void;
  onAction: (action: TileAction) => void;
  fetchInstalledApps: (q?: string) => Promise<FavoriteApp[]>;
  fetchRunningApps: () => Promise<RunningApp[]>;
}

export function AppsView({
  favoriteApps,
  onSaveFavorites,
  onAction,
  fetchInstalledApps,
  fetchRunningApps,
}: Props) {
  const [running, setRunning] = useState<RunningApp[]>([]);
  const [loadingRunning, setLoadingRunning] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [installed, setInstalled] = useState<FavoriteApp[]>([]);
  const [search, setSearch] = useState("");
  const [loadingInstalled, setLoadingInstalled] = useState(false);

  const loadRunning = async () => {
    setLoadingRunning(true);
    try {
      setRunning(await fetchRunningApps());
    } catch {
      // ignore
    } finally {
      setLoadingRunning(false);
    }
  };

  useEffect(() => {
    void loadRunning();
  }, []);

  const openDiscover = async () => {
    setShowDiscover(true);
    setLoadingInstalled(true);
    try {
      setInstalled(await fetchInstalledApps(""));
    } catch {
      setInstalled([]);
    } finally {
      setLoadingInstalled(false);
    }
  };

  const toggleFavorite = (app: FavoriteApp) => {
    haptic(10);
    const exists = favoriteApps.some((f) => f.path === app.path);
    if (exists) {
      onSaveFavorites(favoriteApps.filter((f) => f.path !== app.path));
    } else {
      onSaveFavorites([...favoriteApps, app]);
    }
  };

  const filteredInstalled = installed.filter((a) =>
    a.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div>
      {/* Favorite Apps */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="section-header">
          <span className="section-title">Favourite Apps ({favoriteApps.length})</span>
          <button className="btn sm primary" onClick={openDiscover}>
            <Plus size={14} /> Add Apps
          </button>
        </div>

        {favoriteApps.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 0" }}>
            No apps selected yet. Tap <strong>Add Apps</strong> to discover installed Windows apps and pin only your favourites.
          </div>
        ) : (
          <div className="chip-grid">
            {favoriteApps.map((app) => (
              <div className="list-row" key={app.id}>
                <button
                  style={{ flex: 1, textAlign: "left", display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
                  onClick={() => {
                    haptic(12);
                    onAction({ type: "app", path: app.path });
                  }}
                >
                  <AppWindow size={16} />
                  <span style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {app.name}
                  </span>
                </button>
                <button className="btn icon-only ghost" onClick={() => toggleFavorite(app)} aria-label="Remove favourite">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Running Windows Apps */}
      <div className="card">
        <div className="section-header">
          <span className="section-title">Running Windows ({running.length})</span>
          <button className="btn sm" onClick={loadRunning}>
            <RefreshCw size={13} className={loadingRunning ? "spin" : ""} /> Refresh
          </button>
        </div>

        {running.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 0" }}>
            No visible windows detected.
          </div>
        ) : (
          <div className="list-stack">
            {running.map((app) => (
              <div className="list-row" key={app.hwnd}>
                <button
                  style={{ flex: 1, textAlign: "left", minWidth: 0 }}
                  onClick={() => {
                    haptic(10);
                    onAction({ type: "focus_app", hwnd: app.hwnd } as unknown as TileAction);
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {app.title}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>{app.exe}</div>
                </button>
                <button
                  className="btn sm"
                  onClick={() => onAction({ type: "focus_app", hwnd: app.hwnd } as unknown as TileAction)}
                >
                  Focus
                </button>
                <button
                  className="btn icon-only danger"
                  onClick={() => {
                    onAction({ type: "close_app", hwnd: app.hwnd } as unknown as TileAction);
                    setTimeout(() => void loadRunning(), 400);
                  }}
                  aria-label="Close window"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Discover Installed Apps Modal */}
      {showDiscover && (
        <div className="modal-backdrop" onClick={() => setShowDiscover(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Discover Installed Apps</div>
              <button className="btn icon-only ghost" onClick={() => setShowDiscover(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ position: "relative", marginBottom: 12 }}>
              <Search size={15} style={{ position: "absolute", left: 12, top: 12, color: "var(--muted)" }} />
              <input
                className="input"
                style={{ paddingLeft: 36 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search installed apps..."
              />
            </div>

            {loadingInstalled ? (
              <div style={{ padding: 20, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
                Scanning Start Menu apps...
              </div>
            ) : (
              <div className="list-stack" style={{ maxHeight: "55vh", overflowY: "auto" }}>
                {filteredInstalled.map((app) => {
                  const pinned = favoriteApps.some((f) => f.path === app.path);
                  return (
                    <div className="list-row" key={app.path}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {app.name}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--subtle)" }}>{app.category}</div>
                      </div>
                      <button
                        className={`btn sm ${pinned ? "primary" : ""}`}
                        onClick={() => toggleFavorite(app)}
                      >
                        <Star size={13} fill={pinned ? "currentColor" : "none"} />
                        {pinned ? "Added" : "Add"}
                      </button>
                    </div>
                  );
                })}
                {filteredInstalled.length === 0 && (
                  <div style={{ padding: 14, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
                    No matching apps found.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
