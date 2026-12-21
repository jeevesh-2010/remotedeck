import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { LogOut, QrCode, RefreshCw, ShieldCheck, Trash2, Wifi, X } from "lucide-react";
import type { ConnStatus } from "../useRemoteDeck";
import type { MonitorInfo, PublicState, TrustedDevice } from "../types";

interface Props {
  state: PublicState;
  status: ConnStatus;
  latencyMs: number | null;
  serverIp: string;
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
}

export function SettingsView({
  state,
  status,
  latencyMs,
  serverIp,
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
}: Props) {
  const [laptopName, setLaptopName] = useState(state.server.laptop_name);
  const [edgePath, setEdgePath] = useState(state.browsers.edge.path);
  const [edgeProfile, setEdgeProfile] = useState(state.browsers.edge.default_profile);
  const [bravePath, setBravePath] = useState(state.browsers.brave.path);
  const [braveProfile, setBraveProfile] = useState(state.browsers.brave.default_profile);
  const [targetMonitor, setTargetMonitor] = useState(state.server.target_monitor || "auto");
  const [qrData, setQrData] = useState<{ pin: string; url: string } | null>(null);

  const openQrModal = async () => {
    try {
      const data = await onRotatePairing();
      setQrData({ pin: data.pin, url: data.url });
    } catch {
      // ignore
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
      : latencyMs < 40
      ? `Excellent (${latencyMs} ms)`
      : latencyMs < 120
      ? `Good (${latencyMs} ms)`
      : `Fair (${latencyMs} ms)`;

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      {/* Connection Card */}
      <div className="card">
        <div className="section-header">
          <span className="section-title">Connection</span>
          <span className="conn-pill">
            <span className={`conn-dot ${status === "online" ? "online" : "offline"}`} />
            {qualityLabel}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, fontSize: 13 }}>
          <Wifi size={18} color={status === "online" ? "#22c55e" : "#ef4444"} />
          <div>
            <div style={{ fontWeight: 700 }}>{state.server.laptop_name}</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              {serverIp ? `http://${serverIp}:${state.server.port}` : `Port ${state.server.port}`}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button className="btn" onClick={onReconnect}>
            <RefreshCw size={14} /> Reconnect
          </button>
          <button className="btn" onClick={openQrModal}>
            <QrCode size={14} /> Pair Phone
          </button>
        </div>
      </div>

      {/* Laptop & Display Settings */}
      <div className="card">
        <div className="section-header">
          <span className="section-title">Laptop &amp; Display</span>
        </div>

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

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 13,
            padding: "8px 0",
          }}
        >
          <span>Start companion with Windows</span>
          <input
            type="checkbox"
            checked={startupEnabled}
            onChange={(e) => onUpdateSettings({ startup_enabled: e.target.checked })}
          />
        </label>
      </div>

      {/* Browsers Card */}
      <div className="card">
        <div className="section-header">
          <span className="section-title">Browsers</span>
          <button className="btn sm" onClick={handleAutoDetect}>
            Auto-Detect
          </button>
        </div>

        <div className="field">
          <label>
            Microsoft Edge{" "}
            <span style={{ color: browsersStatus.edge?.installed ? "#22c55e" : "#ef4444" }}>
              ({browsersStatus.edge?.installed ? "Found" : "Not found"})
            </span>
          </label>
          <input className="input" value={edgePath} onChange={(e) => setEdgePath(e.target.value)} placeholder="msedge.exe path" />
          <input
            className="input"
            value={edgeProfile}
            onChange={(e) => setEdgeProfile(e.target.value)}
            placeholder="Default profile (optional, e.g. Profile 1)"
            style={{ fontSize: 12 }}
          />
        </div>

        <div className="field">
          <label>
            Brave Browser{" "}
            <span style={{ color: browsersStatus.brave?.installed ? "#22c55e" : "#ef4444" }}>
              ({browsersStatus.brave?.installed ? "Found" : "Not found"})
            </span>
          </label>
          <input className="input" value={bravePath} onChange={(e) => setBravePath(e.target.value)} placeholder="brave.exe path" />
          <input
            className="input"
            value={braveProfile}
            onChange={(e) => setBraveProfile(e.target.value)}
            placeholder="Default profile (optional, e.g. Default)"
            style={{ fontSize: 12 }}
          />
        </div>

        <button className="btn primary" style={{ width: "100%" }} onClick={saveAll}>
          Save Settings
        </button>
      </div>

      {/* Trusted Devices */}
      <div className="card">
        <div className="section-header">
          <span className="section-title">Trusted Devices ({devices.length})</span>
        </div>
        <div className="list-stack">
          {devices.map((d) => (
            <div className="list-row" key={d.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <ShieldCheck size={16} color={d.online ? "#22c55e" : "#6e6e7a"} />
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
                <button className="btn icon-only danger" onClick={() => void onRevokeDevice(d.id)} aria-label="Revoke device">
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <button className="btn danger" style={{ width: "100%" }} onClick={onUnpair}>
        <LogOut size={15} /> Unpair This Device
      </button>

      {/* QR Pairing Modal */}
      {qrData && (
        <div className="modal-backdrop" onClick={() => setQrData(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()} style={{ textAlign: "center" }}>
            <div className="section-header">
              <div style={{ fontSize: 16, fontWeight: 700 }}>Pair Another Phone</div>
              <button className="btn icon-only ghost" onClick={() => setQrData(null)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ background: "#fff", padding: 14, borderRadius: 16, display: "inline-block", margin: "10px 0" }}>
              <QRCodeSVG value={qrData.url} size={180} />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "0.2em", marginTop: 6 }}>
              {qrData.pin.slice(0, 3)} {qrData.pin.slice(3)}
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>{qrData.url}</div>
          </div>
        </div>
      )}
    </div>
  );
}
