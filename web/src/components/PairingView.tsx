import { useState } from "react";
import { Wifi, ArrowRight, Loader2 } from "lucide-react";
import { defaultHost, detectMobileDeviceName } from "../storage";

interface Props {
  onPair: (host: string, code: string, deviceName: string) => Promise<string | null>;
}

export function PairingView({ onPair }: Props) {
  const [host, setHost] = useState(() => defaultHost());
  const [pin, setPin] = useState("");
  const [name, setName] = useState(() => detectMobileDeviceName());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) {
      setError("Enter the 6-digit PIN or pairing code shown on your laptop.");
      return;
    }
    setError(null);
    setLoading(true);
    const err = await onPair(host, pin, name);
    setLoading(false);
    if (err) setError(err);
  };

  return (
    <div className="pair-screen">
      <div className="pair-card">
        <div className="brand-row" style={{ marginBottom: 18 }}>
          <div className="brand-mark" style={{ width: 34, height: 34 }}>
            <span />
            <span />
            <span />
            <span />
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.03em" }}>RemoteDeck</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>Your Entertainment. Your Controls.</div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "center",
            padding: "10px 12px",
            borderRadius: 12,
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            marginBottom: 18,
            fontSize: 12,
            color: "var(--muted)",
          }}
        >
          <Wifi size={18} color="#22c55e" style={{ flexShrink: 0 }} />
          <span>
            Connect both devices to the same Wi-Fi, then scan the QR code on the laptop companion or enter the 6-digit PIN below.
          </span>
        </div>

        <form onSubmit={submit}>
          <div className="field">
            <label>Laptop Address</label>
            <input
              className="input"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="http://192.168.1.42:8765"
              autoCapitalize="none"
              autoCorrect="off"
            />
          </div>

          <div className="field">
            <label>6-Digit Pairing PIN</label>
            <input
              className="input"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="123 456"
              inputMode="numeric"
              style={{ fontSize: 20, letterSpacing: "0.2em", textAlign: "center", fontWeight: 700 }}
            />
          </div>

          <div className="field">
            <label>Device Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Phone"
            />
          </div>

          {error && (
            <div
              style={{
                marginBottom: 12,
                padding: "9px 12px",
                borderRadius: 10,
                background: "rgba(127, 29, 29, 0.35)",
                border: "1px solid rgba(239, 68, 68, 0.45)",
                color: "#fca5a5",
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          <button className="btn primary" type="submit" disabled={loading} style={{ width: "100%", padding: 13 }}>
            {loading ? <Loader2 size={16} /> : <>Connect to Laptop <ArrowRight size={16} /></>}
          </button>
        </form>
      </div>
    </div>
  );
}
