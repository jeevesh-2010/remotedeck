import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  DownloadCloud,
  ExternalLink,
  LogOut,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Wifi,
  X,
} from "lucide-react";
import { CLIENT_APP_VERSION, type ConnStatus } from "../useRemoteDeck";
import type { MonitorInfo, PublicState, TrustedDevice, UpdateStatus } from "../types";

interface Props {
  state: PublicState;
  status: ConnStatus;
  latencyMs: number | null;
  serverIp: string;
  serverVersion: string;
  httpsEnabled: boolean;
  httpsHandoffUrl: string;
  currentDeviceId: string;
  devices: TrustedDevice[];
  monitors: MonitorInfo[];
  browsersStatus: Record<string, { installed: boolean; path: string }>;
  startupEnabled: boolean;
  onReconnect: () => void;
  onUnpair: () => void;
  onUpdateSettings: (settings: Record<string, unknown>) => void;
  onRevokeDevice: (id: string) => Promise<void>;
  onRotatePairing: () => Promise<{ pin: string; url: string; expires_at: number }>;
  onDetectBrowsers: () => Promise<{ detected: { edge: string; brave: string } }>;
  onCheckForUpdate: (force?: boolean) => Promise<UpdateStatus>;
  onApplyUpdate: () => Promise<unknown>;
  onClose: () => void;
}

export function SettingsSheet({
  state,
  status,
  latencyMs,
  serverIp,
  serverVersion,
  httpsEnabled,
  httpsHandoffUrl,
  currentDeviceId,
  devices,
  monitors,
  browsersStatus,
  startupEnabled,
  onReconnect,
  onUnpair,
  onUpdateSettings,
  onRevokeDevice,
  onRotatePairing,
  onDetectBrowsers,
  onCheckForUpdate,
  onApplyUpdate,
  onClose,
}: Props) {
  const [laptopName, setLaptopName] = useState(state.server.laptop_name);
  const [edgePath, setEdgePath] = useState(state.browsers.edge.path);
  const [edgeProfile, setEdgeProfile] = useState(state.browsers.edge.default_profile);
  const [bravePath, setBravePath] = useState(state.browsers.brave.path);
  const [braveProfile, setBraveProfile] = useState(state.browsers.brave.default_profile);
  const [targetMonitor, setTargetMonitor] = useState(state.server.target_monitor || "auto");
  const [qrData, setQrData] = useState<{ pin: string; url: string } | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateStatus | null>(null);
  const [checkingUpd, setCheckingUpd] = useState(false);

  const openQr = async () => {
    try {
      const data = await onRotatePairing();
      setQrData({ pin: data.pin, url: data.url });
    } catch {
      // ignore
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpd(true);
    try {
      setUpdateInfo(await onCheckForUpdate(true));
    } catch {
      setUpdateInfo({
        current_version: serverVersion,
        latest_version: serverVersion,
        update_available: false,
        error: "Could not reach GitHub.",
      });
    } finally {
      setCheckingUpd(false);
    }
  };

  const handleAutoDetect = async () => {
    try {
      const res = await onDetectBrowsers();
      if (res.detected.edge) setEdgePath(res.detected.edge);
      if (res.detected.brave) setBravePath(res.detected.brave);
    } catch {
      // ignore
    }
  };

  const saveAll = () => {
    onUpdateSettings({
      laptop_name: laptopName,
      target_monitor: targetMonitor,
      browsers: {
        edge: { path: edgePath, default_profile: edgeProfile },
        brave: { path: bravePath, default_profile: braveProfile },
      },
    });
  };

  const qualityLabel =
    status !== "online"
      ? "Offline"
      : latencyMs === null
      ? "Connected"
      : `${latencyMs} ms`;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Settings size={18} />
            <span className="sheet-title">Settings</span>
          </div>
          <button className="btn icon-only ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="list-stack" style={{ gap: 12 }}>
          {/* Connection */}
          <div className="card">
            <div className="section-header">
              <span className="section-title">Connection</span>
              <span className="conn-pill">
                <span className={`conn-dot ${status === "online" ? "online" : "offline"}`} />
                {qualityLabel}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, fontSize: 13 }}>
              <Wifi size={17} color={status === "online" ? "var(--green)" : "var(--danger)"} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{state.server.laptop_name}</div>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>
                  {serverIp ? `${window.location.protocol}//${serverIp}:${window.location.port || state.server.port}` : `Port ${state.server.port}`}
                </div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button className="btn sm" onClick={onReconnect}>
                <RefreshCw size={13} /> Reconnect
              </button>
              <button className="btn sm" onClick={openQr}>
                <QrCode size={13} /> Pair Phone
              </button>
            </div>
          </div>

          {/* Updates (Laptop + Phone together) */}
          <div className="card">
            <div className="section-header">
              <span className="section-title">Software Update</span>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>v{serverVersion} (UI {CLIENT_APP_VERSION})</span>
            </div>
            {updateInfo?.error && (
              <div style={{ fontSize: 12, color: "var(--danger)", marginBottom: 8 }}>{updateInfo.error}</div>
            )}
            {updateInfo?.update_available ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 12, color: "var(--accent)" }}>
                  New version <strong>v{updateInfo.latest_version}</strong> ready! Updates the laptop and auto-reloads this phone.
                </div>
                <button className="btn primary" onClick={() => void onApplyUpdate()}>
                  <DownloadCloud size={15} /> Update Laptop &amp; Phone
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {updateInfo ? "You are up to date." : "Check GitHub for a newer release."}
                </span>
                <button className="btn sm" disabled={checkingUpd} onClick={handleCheckUpdate}>
                  <RefreshCw size={13} className={checkingUpd ? "spin" : ""} /> Check
                </button>
              </div>
            )}
          </div>

          {/* HTTPS Gyro Mode */}
          {httpsEnabled && httpsHandoffUrl && !window.isSecureContext && (
            <div className="card">
              <div className="section-header">
                <span className="section-title">Gyro Air-Mouse (HTTPS)</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
                Switch to secure port {state.server.https_port || 8766} once to enable real phone gyro pointing.
              </div>
              <a
                href={httpsHandoffUrl}
                className="btn accent"
                style={{ width: "100%", textDecoration: "none", display: "flex" }}
              >
                <ExternalLink size={14} /> Open HTTPS Gyro Mode
              </a>
            </div>
          )}

          {/* Laptop & Display */}
          <div className="card">
            <div className="section-title" style={{ marginBottom: 10 }}>Laptop &amp; Display</div>
            <div className="field">
              <label>Laptop Name</label>
              <input className="input" value={laptopName} onChange={(e) => setLaptopName(e.target.value)} />
            </div>
            <div className="field">
              <label>Target TV Display</label>
              <select className="select" value={targetMonitor} onChange={(e) => setTargetMonitor(e.target.value)}>
                <option value="auto">Auto (Primary / Duplicate TV)</option>
                {monitors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {m.width}×{m.height}
                  </option>
                ))}
              </select>
            </div>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
              <span>Start companion with Windows</span>
              <input
                type="checkbox"
                checked={startupEnabled}
                onChange={(e) => onUpdateSettings({ startup_enabled: e.target.checked })}
              />
            </label>
          </div>

          {/* Browsers */}
          <div className="card">
            <div className="section-header">
              <span className="section-title">Browsers</span>
              <button className="btn sm" onClick={handleAutoDetect}>Auto-Detect</button>
            </div>
            <div className="field">
              <label>
                Microsoft Edge{" "}
                <span style={{ color: browsersStatus.edge?.installed ? "var(--green)" : "var(--danger)" }}>
                  ({browsersStatus.edge?.installed ? "Found" : "Missing"})
                </span>
              </label>
              <input className="input" value={edgePath} onChange={(e) => setEdgePath(e.target.value)} placeholder="msedge.exe" />
              <input className="input" value={edgeProfile} onChange={(e) => setEdgeProfile(e.target.value)} placeholder="Profile (optional)" style={{ fontSize: 12 }} />
            </div>
            <div className="field">
              <label>
                Brave Browser{" "}
                <span style={{ color: browsersStatus.brave?.installed ? "var(--green)" : "var(--danger)" }}>
                  ({browsersStatus.brave?.installed ? "Found" : "Missing"})
                </span>
              </label>
              <input className="input" value={bravePath} onChange={(e) => setBravePath(e.target.value)} placeholder="brave.exe" />
              <input className="input" value={braveProfile} onChange={(e) => setBraveProfile(e.target.value)} placeholder="Profile (optional)" style={{ fontSize: 12 }} />
            </div>
            <button className="btn primary" style={{ width: "100%" }} onClick={saveAll}>
              Save Settings
            </button>
          </div>

          {/* Trusted Devices */}
          <div className="card">
            <div className="section-title" style={{ marginBottom: 10 }}>Trusted Devices ({devices.length})</div>
            <div className="list-stack">
              {devices.map((d) => (
                <div className="list-row" key={d.id}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <ShieldCheck size={15} color={d.online ? "var(--green)" : "var(--subtle)"} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        {d.name} {d.id === currentDeviceId && <span style={{ color: "var(--muted)", fontSize: 11 }}>(This phone)</span>}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>
                        {d.platform} · {d.online ? "Online" : "Offline"}
                      </div>
                    </div>
                  </div>
                  {d.id !== currentDeviceId && (
                    <button className="btn icon-only sm danger" onClick={() => void onRevokeDevice(d.id)}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <button className="btn danger" style={{ width: "100%" }} onClick={onUnpair}>
            <LogOut size={15} /> Unpair This Device
          </button>
        </div>

        {qrData && (
          <div className="modal-backdrop" onClick={() => setQrData(null)}>
            <div className="modal-sheet" onClick={(e) => e.stopPropagation()} style={{ textAlign: "center" }}>
              <div className="sheet-handle" />
              <div className="sheet-head">
                <span className="sheet-title">Pair Another Phone</span>
                <button className="btn icon-only ghost" onClick={() => setQrData(null)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ background: "#fff", padding: 14, borderRadius: 16, display: "inline-block", margin: "8px 0" }}>
                <QRCodeSVG value={qrData.url} size={180} />
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "0.2em", marginTop: 6 }}>
                {qrData.pin.slice(0, 3)} {qrData.pin.slice(3)}
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 6 }}>{qrData.url}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
