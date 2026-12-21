import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearSession,
  defaultHost,
  detectMobileDeviceName,
  detectPlatform,
  loadSession,
  makeId,
  normalizeHost,
  saveSession,
} from "./storage";
import type {
  DeckPage,
  FavoriteApp,
  Macro,
  MacroProgress,
  MonitorInfo,
  NowPlaying,
  PublicState,
  RunningApp,
  SessionCreds,
  TileAction,
  TrustedDevice,
  VolumeState,
} from "./types";

export type ConnStatus = "disconnected" | "connecting" | "online" | "auth_error";

export function useRemoteDeck() {
  const [session, setSession] = useState<SessionCreds | null>(() => loadSession());
  const [status, setStatus] = useState<ConnStatus>("disconnected");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [state, setState] = useState<PublicState | null>(null);
  const [volume, setVolume] = useState<VolumeState>({ level: 50, muted: false, supported: true });
  const [nowPlaying, setNowPlaying] = useState<NowPlaying>({
    available: false,
    title: "Nothing playing",
    artist: "Windows Desktop",
    status: "idle",
    source: "none",
  });
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [browsersStatus, setBrowsersStatus] = useState<Record<string, { installed: boolean; path: string }>>({});
  const [startupEnabled, setStartupEnabled] = useState(false);
  const [macroProgress, setMacroProgress] = useState<MacroProgress>({ running: false });
  const [devices, setDevices] = useState<TrustedDevice[]>([]);
  const [serverIp, setServerIp] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const pingTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const sessionRef = useRef<SessionCreds | null>(session);
  sessionRef.current = session;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const sendRaw = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const sendAction = useCallback(
    (action: TileAction) => {
      const ok = sendRaw({ type: "action", id: makeId("act"), action });
      if (!ok) showToast("Not connected to laptop");
      return ok;
    },
    [sendRaw, showToast]
  );

  const connect = useCallback((creds: SessionCreds) => {
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (reconnectTimer.current) {
      window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    if (pingTimer.current) {
      window.clearInterval(pingTimer.current);
      pingTimer.current = null;
    }

    setStatus("connecting");
    const base = normalizeHost(creds.host);
    const wsUrl = base.replace(/^http/i, "ws") + `/ws?token=${encodeURIComponent(creds.token)}`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      setStatus("disconnected");
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      attemptRef.current = 0;
      setStatus("online");
      ws.send(JSON.stringify({ type: "ping", ts: Date.now() }));
      pingTimer.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping", ts: Date.now() }));
        }
      }, 5000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        switch (msg.type) {
          case "pong":
            if (typeof msg.ts === "number") {
              setLatencyMs(Math.max(1, Date.now() - msg.ts));
            }
            break;
          case "auth_error":
            setStatus("auth_error");
            clearSession();
            setSession(null);
            showToast("Device access was revoked");
            break;
          case "init": {
            const d = msg.data;
            setState(d.state);
            if (d.volume) setVolume(d.volume);
            if (d.now_playing) setNowPlaying(d.now_playing);
            if (d.monitors) setMonitors(d.monitors);
            if (d.browsers_status) setBrowsersStatus(d.browsers_status);
            if (typeof d.startup_enabled === "boolean") setStartupEnabled(d.startup_enabled);
            if (d.macro_state) setMacroProgress(d.macro_state);
            if (d.ip) setServerIp(d.ip);
            if (d.devices) setDevices(d.devices);
            break;
          }
          case "state":
            setState(msg.data);
            if (msg.data?.trusted_devices) {
              setDevices((prev) =>
                msg.data.trusted_devices.map((td: TrustedDevice) => ({
                  ...td,
                  online: prev.find((p) => p.id === td.id)?.online ?? false,
                }))
              );
            }
            break;
          case "volume_state":
            setVolume(msg.data);
            break;
          case "now_playing":
            setNowPlaying(msg.data);
            break;
          case "macro_progress":
            setMacroProgress(msg.data);
            if (msg.data?.warnings?.length && !msg.data.running) {
              showToast(`Macro finished with warning`);
            }
            break;
          case "settings_meta":
            if (msg.data?.browsers_status) setBrowsersStatus(msg.data.browsers_status);
            if (msg.data?.monitors) setMonitors(msg.data.monitors);
            if (typeof msg.data?.startup_enabled === "boolean") setStartupEnabled(msg.data.startup_enabled);
            break;
          case "meta":
            if (msg.data?.volume) setVolume(msg.data.volume);
            if (msg.data?.now_playing) setNowPlaying(msg.data.now_playing);
            if (msg.data?.monitors) setMonitors(msg.data.monitors);
            if (msg.data?.browsers_status) setBrowsersStatus(msg.data.browsers_status);
            if (typeof msg.data?.startup_enabled === "boolean") setStartupEnabled(msg.data.startup_enabled);
            if (msg.data?.devices) setDevices(msg.data.devices);
            if (msg.data?.ip) setServerIp(msg.data.ip);
            break;
          case "ack":
            if (msg.ok === false && msg.error) {
              showToast(msg.error);
            }
            break;
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = (ev) => {
      if (pingTimer.current) {
        window.clearInterval(pingTimer.current);
        pingTimer.current = null;
      }
      if (ev.code === 4001) {
        setStatus("auth_error");
        clearSession();
        setSession(null);
        return;
      }
      setStatus("disconnected");
      if (sessionRef.current) {
        const delay = Math.min(8000, 800 * Math.pow(1.6, attemptRef.current++));
        reconnectTimer.current = window.setTimeout(() => {
          if (sessionRef.current) connect(sessionRef.current);
        }, delay);
      }
    };
  }, [showToast]);

  useEffect(() => {
    if (session) {
      connect(session);
    }
    return () => {
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
      if (pingTimer.current) window.clearInterval(pingTimer.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [session, connect]);

  // Reconnect immediately when user returns to app on mobile
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && sessionRef.current) {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          connect(sessionRef.current);
        } else {
          sendRaw({ type: "refresh_meta" });
        }
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [connect, sendRaw]);

  const pair = useCallback(
    async (hostInput: string, code: string, customName?: string): Promise<string | null> => {
      const host = normalizeHost(hostInput || defaultHost());
      try {
        const res = await fetch(`${host}/api/pair`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: code.trim(),
            device_name: (customName || detectMobileDeviceName()).trim(),
            platform: detectPlatform(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return data.detail || "Pairing failed. Verify the laptop IP and code.";
        }
        const creds: SessionCreds = {
          host,
          token: data.device_token,
          deviceId: data.device_id,
          deviceName: data.device_name,
          laptopName: data.laptop_name || "RemoteDeck PC",
        };
        saveSession(creds);
        setSession(creds);
        if (data.state) setState(data.state);
        showToast(`Connected to ${creds.laptopName}`);
        return null;
      } catch {
        return "Could not reach laptop. Ensure both devices are on the same Wi-Fi.";
      }
    },
    [showToast]
  );

  // Auto-pair when opened via QR code URL (?pair=TOKEN)
  const autoPairedRef = useRef(false);
  useEffect(() => {
    if (autoPairedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const pairToken = params.get("pair");
    if (pairToken) {
      autoPairedRef.current = true;
      window.history.replaceState({}, document.title, window.location.pathname);
      void pair(defaultHost(), pairToken);
    }
  }, [pair]);

  const unpair = useCallback(() => {
    clearSession();
    setSession(null);
    setState(null);
    setStatus("disconnected");
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const manualReconnect = useCallback(() => {
    if (sessionRef.current) {
      attemptRef.current = 0;
      connect(sessionRef.current);
    }
  }, [connect]);

  const savePages = useCallback(
    (pages: DeckPage[]) => {
      setState((prev) => (prev ? { ...prev, pages } : prev));
      sendRaw({ type: "save_pages", id: makeId("pg"), pages });
    },
    [sendRaw]
  );

  const saveMacros = useCallback(
    (macros: Macro[]) => {
      setState((prev) => (prev ? { ...prev, macros } : prev));
      sendRaw({ type: "save_macros", id: makeId("mc"), macros });
    },
    [sendRaw]
  );

  const saveFavorites = useCallback(
    (favorite_apps: FavoriteApp[]) => {
      setState((prev) => (prev ? { ...prev, favorite_apps } : prev));
      sendRaw({ type: "save_favorites", id: makeId("fav"), favorite_apps });
    },
    [sendRaw]
  );

  const updateSettings = useCallback(
    (settings: Record<string, unknown>) => {
      sendRaw({ type: "update_settings", id: makeId("set"), settings });
      showToast("Settings saved");
    },
    [sendRaw, showToast]
  );

  const apiFetch = useCallback(async (path: string, init?: RequestInit) => {
    const cur = sessionRef.current;
    if (!cur) throw new Error("Not paired");
    const res = await fetch(`${normalizeHost(cur.host)}${path}`, {
      ...init,
      headers: {
        ...(init?.headers || {}),
        Authorization: `Bearer ${cur.token}`,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }, []);

  const fetchInstalledApps = useCallback(
    async (q = ""): Promise<FavoriteApp[]> => {
      const data = await apiFetch(`/api/apps/installed?q=${encodeURIComponent(q)}`);
      return data.apps || [];
    },
    [apiFetch]
  );

  const fetchRunningApps = useCallback(async (): Promise<RunningApp[]> => {
    const data = await apiFetch("/api/apps/running");
    return data.apps || [];
  }, [apiFetch]);

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      await apiFetch(`/api/devices/${deviceId}/revoke`, { method: "POST" });
      showToast("Device revoked");
      sendRaw({ type: "refresh_meta" });
    },
    [apiFetch, sendRaw, showToast]
  );

  const rotatePairing = useCallback(async (): Promise<{ pin: string; url: string; expires_at: number }> => {
    return apiFetch("/api/pairing/rotate", { method: "POST" });
  }, [apiFetch]);

  const detectBrowsers = useCallback(async () => {
    return apiFetch("/api/browsers/detect");
  }, [apiFetch]);

  return {
    session,
    status,
    latencyMs,
    state,
    volume,
    nowPlaying,
    monitors,
    browsersStatus,
    startupEnabled,
    macroProgress,
    devices,
    serverIp,
    toast,
    showToast,
    sendRaw,
    sendAction,
    pair,
    unpair,
    manualReconnect,
    savePages,
    saveMacros,
    saveFavorites,
    updateSettings,
    fetchInstalledApps,
    fetchRunningApps,
    revokeDevice,
    rotatePairing,
    detectBrowsers,
  };
}
