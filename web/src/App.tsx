import { useState } from "react";
import { AppWindow, Gamepad2, LayoutGrid, Settings, Zap } from "lucide-react";
import { AppsView } from "./components/AppsView";
import { DashboardView } from "./components/DashboardView";
import { MacrosView } from "./components/MacrosView";
import { PairingView } from "./components/PairingView";
import { RemoteView } from "./components/RemoteView";
import { SettingsView } from "./components/SettingsView";
import type { TabId } from "./types";
import { useRemoteDeck } from "./useRemoteDeck";

export function App() {
  const rd = useRemoteDeck();
  const [tab, setTab] = useState<TabId>("dashboard");

  if (!rd.session) {
    return (
      <>
        {rd.toast && <div className="toast">{rd.toast}</div>}
        <PairingView onPair={rd.pair} />
      </>
    );
  }

  const connClass = rd.status === "online" ? "online" : rd.status === "connecting" ? "" : "offline";
  const connText =
    rd.status === "online"
      ? rd.latencyMs !== null
        ? `${rd.latencyMs}ms`
        : "Online"
      : rd.status === "connecting"
      ? "Connecting"
      : "Offline";

  return (
    <div className="app-shell">
      {rd.toast && <div className="toast">{rd.toast}</div>}

      <header className="topbar">
        <div className="brand-row">
          <div className="brand-mark">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div>
            <div className="brand-title">RemoteDeck</div>
            <div className="brand-sub">{rd.state?.server.laptop_name || rd.session.laptopName}</div>
          </div>
        </div>
        <button className="conn-pill" onClick={rd.manualReconnect}>
          <span className={`conn-dot ${connClass}`} />
          <span>{connText}</span>
        </button>
      </header>

      <main className="content">
        {!rd.state ? (
          <div className="card" style={{ textAlign: "center", padding: 30, color: "var(--muted)", fontSize: 13 }}>
            Connecting to {rd.session.laptopName}...
          </div>
        ) : (
          <>
            {tab === "dashboard" && (
              <DashboardView
                pages={rd.state.pages}
                macros={rd.state.macros}
                favoriteApps={rd.state.favorite_apps}
                volume={rd.volume}
                nowPlaying={rd.nowPlaying}
                macroProgress={rd.macroProgress}
                onAction={rd.sendAction}
                onSavePages={rd.savePages}
                onCancelMacro={() => rd.sendRaw({ type: "macro_cancel" })}
              />
            )}

            {tab === "remote" && (
              <RemoteView
                volume={rd.volume}
                nowPlaying={rd.nowPlaying}
                onAction={rd.sendAction}
                sendRaw={rd.sendRaw}
              />
            )}

            {tab === "apps" && (
              <AppsView
                favoriteApps={rd.state.favorite_apps}
                onSaveFavorites={rd.saveFavorites}
                onAction={rd.sendAction}
                fetchInstalledApps={rd.fetchInstalledApps}
                fetchRunningApps={rd.fetchRunningApps}
              />
            )}

            {tab === "macros" && (
              <MacrosView
                macros={rd.state.macros}
                macroProgress={rd.macroProgress}
                onSaveMacros={rd.saveMacros}
                onRunMacro={rd.sendAction}
                onCancelMacro={() => rd.sendRaw({ type: "macro_cancel" })}
              />
            )}

            {tab === "settings" && (
              <SettingsView
                state={rd.state}
                status={rd.status}
                latencyMs={rd.latencyMs}
                serverIp={rd.serverIp}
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
              />
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav">
        <button className={`nav-item ${tab === "dashboard" ? "active" : ""}`} onClick={() => setTab("dashboard")}>
          <LayoutGrid size={20} />
          <span>Dashboard</span>
        </button>
        <button className={`nav-item ${tab === "remote" ? "active" : ""}`} onClick={() => setTab("remote")}>
          <Gamepad2 size={20} />
          <span>Remote</span>
        </button>
        <button className={`nav-item ${tab === "apps" ? "active" : ""}`} onClick={() => setTab("apps")}>
          <AppWindow size={20} />
          <span>Apps</span>
        </button>
        <button className={`nav-item ${tab === "macros" ? "active" : ""}`} onClick={() => setTab("macros")}>
          <Zap size={20} />
          <span>Macros</span>
        </button>
        <button className={`nav-item ${tab === "settings" ? "active" : ""}`} onClick={() => setTab("settings")}>
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>
    </div>
  );
}
export default App;
