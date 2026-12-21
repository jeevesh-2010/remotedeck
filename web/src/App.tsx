import { useEffect, useMemo, useRef, useState } from "react";
import {
  AppWindow,
  ArrowLeft,
  FastForward,
  Home,
  Keyboard,
  LayoutGrid,
  Loader2,
  Minus,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Rewind,
  Settings,
  SkipBack,
  SkipForward,
  Square,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { AirMouseSheet } from "./components/AirMouseSheet";
import { AppsView } from "./components/AppsView";
import { DpadRing } from "./components/DpadRing";
import { KeyboardSheet } from "./components/KeyboardSheet";
import { LayoutsSheet } from "./components/LayoutsSheet";
import { MacrosView } from "./components/MacrosView";
import { PairingView } from "./components/PairingView";
import { SettingsSheet } from "./components/SettingsSheet";
import { TouchpadSurface } from "./components/TouchpadSurface";
import { getIcon } from "./icons";
import {
  buildPresetLayouts,
  deriveShortcutsFromPages,
  loadLocalLayouts,
  saveLocalLayouts,
} from "./layouts";
import { haptic } from "./storage";
import type { RemoteBlockId, RemoteLayout, SheetId, TileAction } from "./types";
import { useGyroMouse } from "./useGyroMouse";
import { useRemoteDeck } from "./useRemoteDeck";

export function App() {
  const rd = useRemoteDeck();
  const [sheet, setSheet] = useState<SheetId>(null);

  // Gyro air-mouse preferences (persisted locally on phone)
  const [gyroSens, setGyroSens] = useState<number>(() => {
    const raw = localStorage.getItem("rd_gyro_sens");
    return raw ? Math.min(3.5, Math.max(0.6, Number(raw) || 1.5)) : 1.5;
  });
  const [gyroInvertY, setGyroInvertY] = useState<boolean>(
    () => localStorage.getItem("rd_gyro_invert_y") === "1"
  );

  useEffect(() => {
    localStorage.setItem("rd_gyro_sens", String(gyroSens));
  }, [gyroSens]);

  useEffect(() => {
    localStorage.setItem("rd_gyro_invert_y", gyroInvertY ? "1" : "0");
  }, [gyroInvertY]);

  const gyro = useGyroMouse({
    sensitivity: gyroSens,
    invertY: gyroInvertY,
    sendRaw: rd.sendRaw,
  });

  // Per-device custom layouts (with optional PC sync)
  const [layoutsState, setLayoutsState] = useState<{ layouts: RemoteLayout[]; activeId: string }>(
    () => {
      const saved = loadLocalLayouts();
      if (saved) return saved;
      const presets = buildPresetLayouts();
      return { layouts: presets, activeId: presets[0].id };
    }
  );

  // Seed initial shortcut icons from server pages on very first boot if user hasn't customized
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || !rd.state) return;
    seededRef.current = true;
    const hasLocal = loadLocalLayouts();
    if (!hasLocal) {
      if (rd.state.layouts && rd.state.layouts.length > 0) {
        const activeId = rd.state.active_layout_id || rd.state.layouts[0].id;
        setLayoutsState({ layouts: rd.state.layouts, activeId });
        saveLocalLayouts(rd.state.layouts, activeId);
      } else {
        const presets = buildPresetLayouts(deriveShortcutsFromPages(rd.state.pages));
        setLayoutsState({ layouts: presets, activeId: presets[0].id });
        saveLocalLayouts(presets, presets[0].id);
      }
    }
  }, [rd.state]);

  const updateLayouts = (next: RemoteLayout[], nextActiveId?: string) => {
    const aid = nextActiveId || layoutsState.activeId;
    setLayoutsState({ layouts: next, activeId: aid });
    saveLocalLayouts(next, aid);
  };

  const setActiveLayout = (id: string) => {
    setLayoutsState((prev) => {
      saveLocalLayouts(prev.layouts, id);
      return { ...prev, activeId: id };
    });
  };

  const pullLayoutsFromPc = () => {
    const pc = rd.state?.layouts;
    if (!pc || pc.length === 0) return;
    const aid = rd.state?.active_layout_id || pc[0].id;
    updateLayouts(pc, aid);
    rd.showToast("Pulled layouts from laptop");
  };

  const activeLayout = useMemo(
    () => layoutsState.layouts.find((l) => l.id === layoutsState.activeId) || layoutsState.layouts[0],
    [layoutsState]
  );

  const volTimer = useRef<number | null>(null);
  const handleVolumeSlider = (val: number) => {
    if (volTimer.current) window.clearTimeout(volTimer.current);
    volTimer.current = window.setTimeout(() => {
      rd.sendAction({ type: "volume", command: "set", level: val });
    }, 30);
  };

  const act = (action: TileAction) => {
    haptic(10);
    rd.sendAction(action);
  };

  const openAirMouse = async () => {
    haptic(12);
    setSheet("airmouse");
    if (gyro.support === "ready") {
      await gyro.start();
    }
  };

  if (!rd.session) {
    return (
      <>
        {rd.toast && <div className="toast">{rd.toast}</div>}
        <PairingView onPair={rd.pair} />
      </>
    );
  }

  const connClass = rd.status === "online" ? "online" : rd.status === "connecting" ? "" : "offline";
  const httpsHandoffUrl = rd.getHttpsHandoffUrl();

  const renderBlock = (id: RemoteBlockId) => {
    switch (id) {
      case "now_playing":
        return (
          <div className="np-pill" key={id}>
            <button
              className="np-play"
              aria-label="Play or Pause"
              onClick={() => act({ type: "media", command: "play_pause" })}
            >
              {rd.nowPlaying.status === "playing" ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <div className="np-meta">
              <div className="np-title">{rd.nowPlaying.title || "Ready"}</div>
              <div className="np-sub">{rd.nowPlaying.artist || rd.state?.server.laptop_name}</div>
            </div>
            <button
              className="np-vol"
              onClick={() => act({ type: "volume", command: "mute" })}
              aria-label="Mute"
            >
              {rd.volume.muted ? <VolumeX size={13} color="var(--danger)" /> : <Volume2 size={13} />}
              <span>{rd.volume.muted ? "Mute" : `${rd.volume.level}%`}</span>
            </button>
          </div>
        );

      case "dpad":
        return (
          <DpadRing
            key={id}
            size={activeLayout.dpadSize}
            defaultMode={activeLayout.dpadDefaultMode}
            gyroSupport={gyro.support}
            onStartHoldGyro={gyro.start}
            onStopHoldGyro={gyro.stop}
            onOpenAirMouseFallback={() => setSheet("airmouse")}
            onAction={rd.sendAction}
            sendRaw={rd.sendRaw}
          />
        );

      case "nav_row":
        return (
          <div className="pill-row" key={id}>
            <button className="round-pill" onClick={() => act({ type: "key", key: "browser_back" })}>
              <ArrowLeft size={18} />
              <span>Back</span>
            </button>
            <button className="round-pill" onClick={() => act({ type: "key", key: "browser_home" })}>
              <Home size={18} />
              <span>Home</span>
            </button>
            <button className={`round-pill ${gyro.active ? "accent" : ""}`} onClick={() => void openAirMouse()}>
              <MousePointer2 size={18} />
              <span>Pointer</span>
            </button>
            <button className="round-pill" onClick={() => { haptic(10); setSheet("keyboard"); }}>
              <Keyboard size={18} />
              <span>Keys</span>
            </button>
          </div>
        );

      case "volume":
        if (activeLayout.volumeStyle === "slider") {
          return (
            <div className="vol-slider-card" key={id}>
              <button
                className="btn icon-only sm ghost"
                onClick={() => act({ type: "volume", command: "mute" })}
                aria-label="Mute"
              >
                <VolumeX size={16} color={rd.volume.muted ? "var(--danger)" : undefined} />
              </button>
              <Volume1 size={15} color="var(--subtle)" />
              <input
                type="range"
                className="slider"
                min={0}
                max={100}
                value={rd.volume.level}
                onChange={(e) => handleVolumeSlider(Number(e.target.value))}
              />
              <span style={{ fontSize: 12, fontWeight: 700, width: 34, textAlign: "right" }}>
                {rd.volume.muted ? "—" : `${rd.volume.level}%`}
              </span>
            </div>
          );
        }
        if (activeLayout.volumeStyle === "compact") {
          return (
            <div className="vol-rocker-wrap" key={id}>
              <button className="vol-pill-btn" style={{ height: 44 }} onClick={() => act({ type: "volume", command: "down", step: 5 })}>
                <Minus size={16} />
              </button>
              <button
                className={`vol-mute-btn ${rd.volume.muted ? "muted" : ""}`}
                style={{ height: 44, width: 64 }}
                onClick={() => act({ type: "volume", command: "mute" })}
              >
                {rd.volume.muted ? <VolumeX size={15} /> : <span>{rd.volume.level}%</span>}
              </button>
              <button className="vol-pill-btn" style={{ height: 44 }} onClick={() => act({ type: "volume", command: "up", step: 5 })}>
                <Plus size={16} />
              </button>
            </div>
          );
        }
        return (
          <div className="vol-rocker-wrap" key={id}>
            <button className="vol-pill-btn" onClick={() => act({ type: "volume", command: "down", step: 5 })}>
              <Volume1 size={17} />
              <span>−</span>
            </button>
            <button
              className={`vol-mute-btn ${rd.volume.muted ? "muted" : ""}`}
              onClick={() => act({ type: "volume", command: "mute" })}
              aria-label="Mute"
            >
              {rd.volume.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              <span>{rd.volume.muted ? "Muted" : `${rd.volume.level}%`}</span>
            </button>
            <button className="vol-pill-btn" onClick={() => act({ type: "volume", command: "up", step: 5 })}>
              <span>+</span>
              <Volume2 size={17} />
            </button>
          </div>
        );

      case "media":
        return (
          <div className="transport-row" key={id}>
            <button className="transport-btn" onClick={() => act({ type: "media", command: "prev" })} aria-label="Prev">
              <SkipBack size={17} />
            </button>
            <button className="transport-btn" onClick={() => act({ type: "media", command: "seek_backward" })} aria-label="Rewind">
              <Rewind size={17} />
            </button>
            <button className="transport-btn primary" onClick={() => act({ type: "media", command: "play_pause" })} aria-label="Play Pause">
              {rd.nowPlaying.status === "playing" ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button className="transport-btn" onClick={() => act({ type: "media", command: "seek_forward" })} aria-label="Forward">
              <FastForward size={17} />
            </button>
            <button className="transport-btn" onClick={() => act({ type: "media", command: "next" })} aria-label="Next">
              <SkipForward size={17} />
            </button>
          </div>
        );

      case "touchpad":
        return <TouchpadSurface key={id} sensitivity={1.9} sendRaw={rd.sendRaw} />;

      case "quick_shortcuts":
        if (!activeLayout.shortcuts.length) return null;
        return (
          <div className={`shortcut-grid cols-${activeLayout.shortcutColumns}`} key={id}>
            {activeLayout.shortcuts.map((sc) => {
              const Icon = getIcon(sc.icon);
              return (
                <button key={sc.id} className="shortcut-tile" onClick={() => act(sc.action)}>
                  <Icon size={19} />
                  <span>{sc.name}</span>
                </button>
              );
            })}
          </div>
        );

      case "utility_bar":
        return (
          <div className="utility-bar" key={id}>
            <button className="utility-btn" onClick={() => { haptic(8); setSheet("apps"); }}>
              <AppWindow size={18} />
              <span>Apps</span>
            </button>
            <button className="utility-btn" onClick={() => { haptic(8); setSheet("macros"); }}>
              <Zap size={18} />
              <span>Macros</span>
            </button>
            <button className="utility-btn" onClick={() => { haptic(8); setSheet("keyboard"); }}>
              <Keyboard size={18} />
              <span>Keys</span>
            </button>
            <button className="utility-btn" onClick={() => { haptic(8); setSheet("layouts"); }}>
              <LayoutGrid size={18} />
              <span>Layout</span>
            </button>
            <button className="utility-btn" onClick={() => { haptic(8); setSheet("settings"); }}>
              <Settings size={18} />
              <span>More</span>
            </button>
          </div>
        );
    }
  };

  return (
    <div className="app-shell">
      {rd.toast && <div className="toast">{rd.toast}</div>}

      {rd.updatingBanner && (
        <div className="updating-overlay">
          <Loader2 size={28} className="spin" color="var(--accent)" />
          <div style={{ fontSize: 16, fontWeight: 700 }}>Updating RemoteDeck…</div>
          <div style={{ fontSize: 12, color: "var(--muted)", maxWidth: 280 }}>
            Your laptop is installing the latest version. This phone will reload automatically once it reconnects.
          </div>
        </div>
      )}

      {/* Minimal Top Bar */}
      <header className="topbar">
        <button className="conn-btn" onClick={rd.manualReconnect} title="Tap to reconnect">
          <span className={`conn-dot ${connClass}`} />
          <span className="conn-name">{rd.state?.server.laptop_name || rd.session.laptopName}</span>
          {rd.status === "online" && rd.latencyMs !== null && (
            <span className="conn-ms">{rd.latencyMs}ms</span>
          )}
        </button>

        <div className="top-actions">
          <button
            className={`icon-pill ${gyro.active ? "active" : ""}`}
            onClick={() => void openAirMouse()}
            aria-label="Air Mouse"
            title="Gyro Air-Mouse"
          >
            <MousePointer2 size={17} />
          </button>
          <button
            className="icon-pill"
            onClick={() => { haptic(8); setSheet("layouts"); }}
            aria-label="Customize Layout"
            title="Layouts"
          >
            <LayoutGrid size={17} />
          </button>
          <button
            className="icon-pill"
            onClick={() => { haptic(8); setSheet("settings"); }}
            aria-label="Settings"
            title="Settings"
          >
            <Settings size={17} />
          </button>
        </div>
      </header>

      {/* Single-Screen Minimalist Remote Canvas */}
      <main className="remote-canvas">
        {rd.macroProgress.running && (
          <div className="macro-banner">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>
                {rd.macroProgress.macro_name} — {rd.macroProgress.step_index}/{rd.macroProgress.total_steps}
              </div>
              <div style={{ color: "var(--muted)", marginTop: 2, fontSize: 11 }}>
                {rd.macroProgress.step_label}
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${
                      rd.macroProgress.total_steps
                        ? ((rd.macroProgress.step_index || 0) / rd.macroProgress.total_steps) * 100
                        : 10
                    }%`,
                  }}
                />
              </div>
            </div>
            <button className="btn sm danger" onClick={() => rd.sendRaw({ type: "macro_cancel" })}>
              <Square size={11} /> Stop
            </button>
          </div>
        )}

        {activeLayout.blocks.filter((b) => b.enabled).map((b) => renderBlock(b.id))}
      </main>

      {/* Slide-Up Sheets (no bottom tabs!) */}
      {sheet === "airmouse" && (
        <AirMouseSheet
          active={gyro.active}
          support={gyro.support}
          sensitivity={gyroSens}
          setSensitivity={setGyroSens}
          invertY={gyroInvertY}
          setInvertY={setGyroInvertY}
          httpsEnabled={rd.httpsEnabled}
          httpsHandoffUrl={httpsHandoffUrl}
          onStart={gyro.start}
          onStop={gyro.stop}
          onRecenter={gyro.recenter}
          sendRaw={rd.sendRaw}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet === "keyboard" && (
        <KeyboardSheet onAction={rd.sendAction} onClose={() => setSheet(null)} />
      )}

      {sheet === "apps" && rd.state && (
        <div className="modal-backdrop" onClick={() => setSheet(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <AppWindow size={18} />
                <span className="sheet-title">Apps</span>
              </div>
              <button className="btn icon-only ghost" onClick={() => setSheet(null)}>
                <X size={18} />
              </button>
            </div>
            <AppsView
              favoriteApps={rd.state.favorite_apps}
              onSaveFavorites={rd.saveFavorites}
              onAction={rd.sendAction}
              fetchInstalledApps={rd.fetchInstalledApps}
              fetchRunningApps={rd.fetchRunningApps}
            />
          </div>
        </div>
      )}

      {sheet === "macros" && rd.state && (
        <div className="modal-backdrop" onClick={() => setSheet(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Zap size={18} />
                <span className="sheet-title">Macros</span>
              </div>
              <button className="btn icon-only ghost" onClick={() => setSheet(null)}>
                <X size={18} />
              </button>
            </div>
            <MacrosView
              macros={rd.state.macros}
              macroProgress={rd.macroProgress}
              onSaveMacros={rd.saveMacros}
              onRunMacro={rd.sendAction}
              onCancelMacro={() => rd.sendRaw({ type: "macro_cancel" })}
            />
          </div>
        </div>
      )}

      {sheet === "layouts" && (
        <LayoutsSheet
          layouts={layoutsState.layouts}
          activeLayoutId={layoutsState.activeId}
          pcLayouts={rd.state?.layouts || []}
          pages={rd.state?.pages || []}
          macros={rd.state?.macros || []}
          favoriteApps={rd.state?.favorite_apps || []}
          onSetActive={setActiveLayout}
          onUpdateLayouts={updateLayouts}
          onPushToPc={rd.saveLayoutsToPc}
          onPullFromPc={pullLayoutsFromPc}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet === "settings" && rd.state && (
        <SettingsSheet
          state={rd.state}
          status={rd.status}
          latencyMs={rd.latencyMs}
          serverIp={rd.serverIp}
          serverVersion={rd.serverVersion}
          httpsEnabled={rd.httpsEnabled}
          httpsHandoffUrl={httpsHandoffUrl}
          currentDeviceId={rd.session.deviceId}
          devices={rd.devices}
          monitors={rd.monitors}
          browsersStatus={rd.browsersStatus}
          startupEnabled={rd.startupEnabled}
          onReconnect={rd.manualReconnect}
          onUnpair={rd.unpair}
          onUpdateSettings={rd.updateSettings}
          onRevokeDevice={rd.revokeDevice}
          onRotatePairing={rd.rotatePairing}
          onDetectBrowsers={rd.detectBrowsers}
          onCheckForUpdate={rd.checkForUpdate}
          onApplyUpdate={rd.applyUpdate}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

export default App;
