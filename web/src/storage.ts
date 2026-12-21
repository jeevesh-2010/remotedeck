import type { SessionCreds } from "./types";

const STORAGE_KEY = "remotedeck_session_v1";

export function loadSession(): SessionCreds | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.host) {
      return parsed as SessionCreds;
    }
  } catch {
    // ignore corrupt storage
  }
  return null;
}

export function saveSession(creds: SessionCreds): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function defaultHost(): string {
  // Use same origin when served from the Windows companion directly
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return "";
}

export function normalizeHost(input: string): string {
  const raw = input.trim().replace(/\/+$/, "");
  if (!raw) return defaultHost();
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  if (raw.includes(":")) return `http://${raw}`;
  return `http://${raw}:8765`;
}

export function detectMobileDeviceName(): string {
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android\s[\d.]+;\s([^)]+?)(?:\sBuild|\))/i);
    if (match?.[1]) return match[1].trim().slice(0, 32);
    return "Android Phone";
  }
  return "Web Remote";
}

export function detectPlatform(): string {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "web";
}

export function makeId(prefix = "id"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function haptic(ms = 12): void {
  try {
    if ("vibrate" in navigator) navigator.vibrate(ms);
  } catch {
    // iOS Safari silently ignores vibrate
  }
}
