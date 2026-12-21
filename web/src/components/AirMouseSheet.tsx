import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  MousePointer2,
  Pause,
  Play,
  ShieldAlert,
  X,
} from "lucide-react";
import { haptic } from "../storage";
import type { GyroSupportState } from "../useGyroMouse";

interface Props {
  active: boolean;
  support: GyroSupportState;
  sensitivity: number;
  setSensitivity: (v: number) => void;
  invertY: boolean;
  setInvertY: (v: boolean) => void;
  httpsEnabled: boolean;
  httpsHandoffUrl: string;
  onStart: () => Promise<boolean>;
  onStop: () => void;
  onRecenter: () => void;
  sendRaw: (payload: Record<string, unknown>) => boolean;
  onClose: () => void;
}

export function AirMouseSheet({
  active,
  support,
  sensitivity,
  setSensitivity,
  invertY,
  setInvertY,
  httpsEnabled,
  httpsHandoffUrl,
  onStart,
  onStop,
  onRecenter,
  sendRaw,
  onClose,
}: Props) {
  const scrollLastY = useRef<number | null>(null);
  const tapStart = useRef(0);
  const lastTap = useRef(0);
  const holdTimer = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const onPadDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    tapStart.current = Date.now();
    holdTimer.current = window.setTimeout(() => {
      setDragging(true);
      haptic(20);
      sendRaw({ type: "mouse_button", button: "left", state: "down" });
    }, 380);
  };

  const onPadUp = () => {
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (dragging) {
      setDragging(false);
      sendRaw({ type: "mouse_button", button: "left", state: "up" });
      return;
    }
    if (Date.now() - tapStart.current < 320) {
      const now = Date.now();
      const dbl = now - lastTap.current < 280;
      lastTap.current = dbl ? 0 : now;
      haptic(10);
      sendRaw({ type: "mouse_click", button: "left", double: dbl });
    }
  };

  const onWheelDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollLastY.current = e.clientY;
  };

  const onWheelMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (scrollLastY.current === null) return;
    const dy = scrollLastY.current - e.clientY;
    scrollLastY.current = e.clientY;
    sendRaw({ type: "mouse_scroll", dy });
  };

  const onWheelUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    scrollLastY.current = null;
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        onStop();
        onClose();
      }}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <MousePointer2 size={18} color="var(--accent)" />
            <span className="sheet-title">Air Mouse</span>
          </div>
          <button
            className="btn icon-only ghost"
            onClick={() => {
              onStop();
              onClose();
            }}
          >
            <X size={18} />
          </button>
        </div>

        {support === "insecure" ? (
          <div className="card" style={{ textAlign: "center", padding: 18 }}>
            <ShieldAlert size={28} color="var(--accent)" style={{ marginBottom: 8 }} />
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
              Switch to HTTPS for Gyro Sensors
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.5, marginBottom: 14 }}>
              iPhone &amp; Android browsers block gyro motion sensors on plain <code>http://</code> Wi-Fi links.
              Open the laptop&apos;s secure port once (accept the local certificate prompt) — your pairing transfers automatically.
            </div>
            {httpsEnabled && httpsHandoffUrl ? (
              <>
                <div style={{ background: "#fff", padding: 10, borderRadius: 14, display: "inline-block", marginBottom: 12 }}>
                  <QRCodeSVG value={httpsHandoffUrl} size={136} />
                </div>
                <a
                  href={httpsHandoffUrl}
                  className="btn primary"
                  style={{ width: "100%", textDecoration: "none", display: "flex" }}
                >
                  <ExternalLink size={15} /> Open HTTPS Gyro Mode
                </a>
                <div style={{ fontSize: 11, color: "var(--subtle)", marginTop: 8 }}>
                  Tap Advanced → Proceed on the one-time browser warning.
                </div>
              </>
            ) : (
              <div style={{ fontSize: 12, color: "var(--danger)" }}>
                HTTPS server isn&apos;t running on the laptop yet. Update the laptop companion to enable port 8766.
              </div>
            )}
          </div>
        ) : (
          <>
            {support === "denied" && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 14,
                  background: "var(--danger-bg)",
                  color: "var(--danger)",
                  fontSize: 12,
                  marginBottom: 12,
                }}
              >
                Motion sensor permission was denied. Allow Motion &amp; Orientation access in browser settings and retry.
              </div>
            )}

            <div
              className={`airmouse-pad ${active ? "" : "paused"}`}
              onPointerDown={onPadDown}
              onPointerUp={onPadUp}
              onPointerCancel={onPadUp}
            >
              <div style={{ textAlign: "center", pointerEvents: "none", paddingRight: 44 }}>
                <Crosshair
                  size={34}
                  color={active ? "var(--accent)" : "var(--subtle)"}
                  style={{ marginBottom: 8 }}
                />
                <div style={{ fontSize: 14, fontWeight: 700, color: active ? "var(--text)" : "var(--muted)" }}>
                  {dragging ? "Dragging…" : active ? "Tilt to Point · Tap to Click" : "Air Mouse Paused"}
                </div>
                <div style={{ fontSize: 11, color: "var(--subtle)", marginTop: 4 }}>
                  Double-tap · Hold to drag
                </div>
              </div>

              <div
                className="airmouse-wheel"
                onPointerDown={onWheelDown}
                onPointerMove={onWheelMove}
                onPointerUp={onWheelUp}
                onPointerCancel={onWheelUp}
              >
                <ChevronUp size={15} />
                <span style={{ writingMode: "vertical-rl" }}>SCROLL</span>
                <ChevronDown size={15} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 10 }}>
              <button className="btn" onClick={() => { haptic(10); sendRaw({ type: "mouse_click", button: "left" }); }}>
                Left
              </button>
              <button
                className={`btn ${active ? "accent" : "primary"}`}
                onClick={() => {
                  haptic(12);
                  if (active) onStop();
                  else void onStart();
                }}
              >
                {active ? <Pause size={14} /> : <Play size={14} />}
                {active ? "Pause" : "Start"}
              </button>
              <button className="btn" onClick={() => { haptic(10); sendRaw({ type: "mouse_click", button: "right" }); }}>
                Right
              </button>
            </div>

            <div className="card" style={{ marginTop: 12 }}>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Sensitivity ({sensitivity.toFixed(1)}×)</label>
                <input
                  type="range"
                  className="slider"
                  min={0.6}
                  max={3.5}
                  step={0.1}
                  value={sensitivity}
                  onChange={(e) => setSensitivity(Number(e.target.value))}
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--muted)" }}>
                  <input type="checkbox" checked={invertY} onChange={(e) => setInvertY(e.target.checked)} />
                  Invert vertical tilt
                </label>
                <button className="btn sm" onClick={() => { haptic(8); onRecenter(); }}>
                  <Crosshair size={13} /> Recenter
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
