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
  RemoteLayout,
  RunningApp,
  SessionCreds,
  TileAction,
  TrustedDevice,
  UpdateStatus,
  VolumeState,
} from "./types";

export type ConnStatus = "disconnected" | "connecting" | "online" | "auth_error";

export const CLIENT_APP_VERSION: string = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "2.0.0";
export const CLIENT_BUILD_ID: string = typeof __UI_BUILD_ID__ !== "undefined" ? __UI_BUILD_ID__ : "dev";

const RELOAD_GUARD_KEY = "rd_reloaded_build_id";

function maybeAutoReloadForBuild(serverBuildId: unknown): boolean {
  if (typeof serverBuildId !== "string" || !serverBuildId) return false;
  if (CLIENT_BUILD_ID === "dev" || serverBuildId.endsWith("-nobuild")) return false;
  if (serverBuildId === CLIENT_BUILD_ID) return false;
  try {
    if (sessionStorage.getItem(RELOAD_GUARD_KEY) === serverBuildId) {
      return false;
    }
    sessionStorage.setItem(RELOAD_GUARD_KEY, serverBuildId);
  } catch {
    // ignore storage errors
  }
  const url = new URL(window.location.href);
  url.searchParams.set("_v", serverBuildId);
  window.location.replace(url.toString());
  return true;
}

export function useRemoteDeck() {
  const [session, setSession] = useState<SessionCreds | null>(() => loadSession());
  const [status, setStatus] = useState<ConnStatus>("disconnected");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [state, setState] = useState<PublicState | null>(null);
  const [volume, setVolume] = useState<VolumeState>({ level: 50, muted: false, supported: true });
  const [nowPlaying, setNowPlaying] = useState<NowPlaying>({
    available: false,
    title: "Ready",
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
  const [serverVersion, setServerVersion] = useState<string>(CLIENT_APP_VERSION);
  const [serverBuildId, setServerBuildId] = useState<string>(CLIENT_BUILD_ID);
  const [httpsEnabled, setHttpsEnabled] = useState(false);
  const [httpsUrl, setHttpsUrl] = useState("");
  const [updatingBanner, setUpdatingBanner] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const pingTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const sessionRef = useRef<SessionCreds | null>(session);
  sessionRef.current = session;

  // Strip temporary ?_v=... cache-buster after reload so URL stays clean
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("_v")) {
      params.delete("_v");
      const qs = params.toString();
      window.history.replaceState({}, document.title, window.location.pathname + (qs ? `?${qs}` : ""));
    }
  }, []);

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

  const connect = useCallback(
    (creds: SessionCreds) => {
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
        setUpdatingBanner(false);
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
            case "server_updating":
              setUpdatingBanner(true);
              showToast("Updating laptop & phone...");
              break;
            case "init": {
              const d = msg.data;
              if (d.ui_build_id) {
                setServerBuildId(d.ui_build_id);
                if (maybeAutoReloadForBuild(d.ui_build_id)) {
                  showToast("Loading updated remote...");
                  return;
                }
              }
              if (d.version) setServerVersion(d.version);
              if (typeof d.https_enabled === "boolean") setHttpsEnabled(d.https_enabled);
              if (typeof d.https_url === "string") setHttpsUrl(d.https_url);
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
                showToast("Macro finished with warning");
              }
              break;
            case "settings_meta":
              if (msg.data?.browsers_status) setBrowsersStatus(msg.data.browsers_status);
              if (msg.data?.monitors) setMonitors(msg.data.monitors);
              if (typeof msg.data?.startup_enabled === "boolean") setStartupEnabled(msg.data.startup_enabled);
              break;
            case "meta":
              if (msg.data?.ui_build_id) {
                setServerBuildId(msg.data.ui_build_id);
                if (maybeAutoReloadForBuild(msg.data.ui_build_id)) {
                  showToast("Loading updated remote...");
                  return;
                }
              }
              if (msg.data?.version) setServerVersion(msg.data.version);
              if (typeof msg.data?.https_enabled === "boolean") setHttpsEnabled(msg.data.https_enabled);
              if (typeof msg.data?.https_url === "string") setHttpsUrl(msg.data.https_url);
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
          const delay = Math.min(6000, 700 * Math.pow(1.5, attemptRef.current++));
          reconnectTimer.current = window.setTimeout(() => {
            if (sessionRef.current) connect(sessionRef.current);
          }, delay);
        }
      };
    },
    [showToast]
  );

  // Seamless HTTP -> HTTPS session handoff via URL hash (#handoff=TOKEN&name=...)
  const handoffDoneRef = useRef(false);
  useEffect(() => {
    if (handoffDoneRef.current) return;
    const hash = window.location.hash || "";
    if (hash.startsWith("#handoff=")) {
      handoffDoneRef.current = true;
      const params = new URLSearchParams(hash.slice(1));
      const token = params.get("handoff") || "";
      const deviceId = params.get("device") || "handoff";
      const deviceName = params.get("dname") || detectMobileDeviceName();
      const laptopName = params.get("lname") || "RemoteDeck PC";
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      if (token) {
        const creds: SessionCreds = {
          host: defaultHost(),
          token,
          deviceId,
          deviceName,
          laptopName,
        };
        saveSession(creds);
        setSession(creds);
        showToast("Switched to HTTPS Gyro Mode");
      }
    }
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

  // Reconnect & check UI build immediately when user returns to app on mobile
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

  const getHttpsHandoffUrl = useCallback(() => {
    if (!httpsUrl || !sessionRef.current) return httpsUrl;
    const s = sessionRef.current;
    const params = new URLSearchParams({
      handoff: s.token,
      device: s.deviceId,
      dname: s.deviceName,
      lname: s.laptopName,
    });
    return `${httpsUrl}/#${params.toString()}`;
  }, [httpsUrl]);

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

  const saveLayoutsToPc = useCallback(
    (layouts: RemoteLayout[], activeId: string) => {
      setState((prev) => (prev ? { ...prev, layouts, active_layout_id: activeId } : prev));
      sendRaw({ type: "save_layouts", id: makeId("lay"), layouts, active_layout_id: activeId });
      showToast("Layouts synced to laptop");
    },
    [sendRaw, showToast]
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

  const checkForUpdate = useCallback(
    async (force = false): Promise<UpdateStatus> => {
      return apiFetch(`/api/update/status?force=${force ? 1 : 0}`);
    },
    [apiFetch]
  );

  const applyUpdate = useCallback(async () => {
    setUpdatingBanner(true);
    showToast("Updating laptop & reloading phones...");
    return apiFetch("/api/update/apply", { method: "POST" });
  }, [apiFetch, showToast]);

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
    serverVersion,
    serverBuildId,
    httpsEnabled,
    httpsUrl,
    getHttpsHandoffUrl,
    updatingBanner,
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
    saveLayoutsToPc,
    updateSettings,
    fetchInstalledApps,
    fetchRunningApps,
    revokeDevice,
    rotatePairing,
    detectBrowsers,
    checkForUpdate,
    applyUpdate,
  };
}
