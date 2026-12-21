import { useCallback, useEffect, useRef, useState } from "react";

export type GyroSupportState = "ready" | "insecure" | "unsupported" | "denied";

interface GyroOptions {
  sensitivity: number;
  invertY: boolean;
  sendRaw: (payload: Record<string, unknown>) => boolean;
}

/**
 * LG Magic Remote–style air-mouse hook.
 * Prefers DeviceMotionEvent.rotationRate (low-drift angular velocity),
 * with automatic fallback to DeviceOrientationEvent deltas.
 */
export function useGyroMouse({ sensitivity, invertY, sendRaw }: GyroOptions) {
  const [active, setActive] = useState(false);
  const [support, setSupport] = useState<GyroSupportState>(() => {
    if (typeof window === "undefined") return "unsupported";
    if (!window.isSecureContext) return "insecure";
    if (!("DeviceMotionEvent" in window) && !("DeviceOrientationEvent" in window)) return "unsupported";
    return "ready";
  });

  const activeRef = useRef(false);
  const sensRef = useRef(sensitivity);
  const invertYRef = useRef(invertY);
  const sendRef = useRef(sendRaw);
  const lastOriRef = useRef<{ beta: number; gamma: number; alpha: number } | null>(null);
  const gotMotionRateRef = useRef(false);
  const accumRef = useRef({ dx: 0, dy: 0 });
  const rafRef = useRef<number | null>(null);

  sensRef.current = sensitivity;
  invertYRef.current = invertY;
  sendRef.current = sendRaw;

  const flush = useCallback(() => {
    rafRef.current = null;
    if (!activeRef.current) return;
    const { dx, dy } = accumRef.current;
    if (Math.abs(dx) >= 0.4 || Math.abs(dy) >= 0.4) {
      accumRef.current.dx = 0;
      accumRef.current.dy = 0;
      sendRef.current({
        type: "mouse_move",
        dx: Number(dx.toFixed(2)),
        dy: Number(dy.toFixed(2)),
      });
    }
  }, []);

  const scheduleMove = useCallback(
    (dx: number, dy: number) => {
      accumRef.current.dx += dx;
      accumRef.current.dy += dy;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(flush);
      }
    },
    [flush]
  );

  const requestPermissionIfNeeded = useCallback(async (): Promise<boolean> => {
    if (typeof window === "undefined") return false;
    if (!window.isSecureContext) {
      setSupport("insecure");
      return false;
    }
    try {
      const dm = window.DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<"granted" | "denied">;
      };
      if (dm && typeof dm.requestPermission === "function") {
        const res = await dm.requestPermission();
        if (res !== "granted") {
          setSupport("denied");
          return false;
        }
      }
      const doEvt = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<"granted" | "denied">;
      };
      if (doEvt && typeof doEvt.requestPermission === "function") {
        const res = await doEvt.requestPermission();
        if (res !== "granted") {
          setSupport("denied");
          return false;
        }
      }
      setSupport("ready");
      return true;
    } catch {
      setSupport("denied");
      return false;
    }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    const ok = await requestPermissionIfNeeded();
    if (!ok) return false;
    lastOriRef.current = null;
    gotMotionRateRef.current = false;
    accumRef.current = { dx: 0, dy: 0 };
    activeRef.current = true;
    setActive(true);
    return true;
  }, [requestPermissionIfNeeded]);

  const stop = useCallback(() => {
    activeRef.current = false;
    lastOriRef.current = null;
    accumRef.current = { dx: 0, dy: 0 };
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setActive(false);
  }, []);

  const recenter = useCallback(() => {
    lastOriRef.current = null;
    accumRef.current = { dx: 0, dy: 0 };
  }, []);

  useEffect(() => {
    const onMotion = (e: DeviceMotionEvent) => {
      if (!activeRef.current) return;
      const rr = e.rotationRate;
      if (!rr) return;
      const alpha = rr.alpha ?? 0; // yaw (left/right twist)
      const beta = rr.beta ?? 0; // pitch (up/down tilt)
      const gamma = rr.gamma ?? 0; // roll
      if (rr.alpha !== null || rr.beta !== null || rr.gamma !== null) {
        gotMotionRateRef.current = true;
      }

      // Holding phone like a TV remote: yaw left/right maps to X (blend alpha & gamma smoothly)
      const deadzone = 1.6;
      const rawYaw = Math.abs(alpha) > Math.abs(gamma) * 0.6 ? alpha : gamma;
      const yaw = Math.abs(rawYaw) < deadzone ? 0 : rawYaw;
      const pitch = Math.abs(beta) < deadzone ? 0 : beta;
      if (yaw === 0 && pitch === 0) return;

      const scale = 0.28 * sensRef.current;
      const dx = -yaw * scale;
      const dy = (invertYRef.current ? pitch : -pitch) * scale;
      scheduleMove(dx, dy);
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (!activeRef.current || gotMotionRateRef.current) return;
      if (e.beta === null || e.gamma === null) return;
      const cur = { alpha: e.alpha ?? 0, beta: e.beta, gamma: e.gamma };
      if (!lastOriRef.current) {
        lastOriRef.current = cur;
        return;
      }
      let dAlpha = cur.alpha - lastOriRef.current.alpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;
      const dBeta = cur.beta - lastOriRef.current.beta;
      lastOriRef.current = cur;

      const dead = 0.18;
      const x = Math.abs(dAlpha) < dead ? 0 : dAlpha;
      const y = Math.abs(dBeta) < dead ? 0 : dBeta;
      if (x === 0 && y === 0) return;

      const scale = 6.5 * sensRef.current;
      const dx = -x * scale;
      const dy = (invertYRef.current ? y : -y) * scale;
      scheduleMove(dx, dy);
    };

    window.addEventListener("devicemotion", onMotion, true);
    window.addEventListener("deviceorientation", onOrientation, true);
    return () => {
      window.removeEventListener("devicemotion", onMotion, true);
      window.removeEventListener("deviceorientation", onOrientation, true);
    };
  }, [scheduleMove]);

  return {
    active,
    support,
    start,
    stop,
    recenter,
    requestPermissionIfNeeded,
  };
}
