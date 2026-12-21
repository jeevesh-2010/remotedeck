import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Fingerprint,
  MousePointer2,
} from "lucide-react";
import { haptic } from "../storage";
import type { GyroSupportState } from "../useGyroMouse";
import type { TileAction } from "../types";

interface Props {
  size: "compact" | "standard" | "large";
  defaultMode: "dpad" | "touchpad";
  gyroSupport: GyroSupportState;
  onStartHoldGyro: () => Promise<boolean>;
  onStopHoldGyro: () => void;
  onOpenAirMouseFallback: () => void;
  onAction: (action: TileAction) => void;
  sendRaw: (payload: Record<string, unknown>) => boolean;
}

export function DpadRing({
  size,
  defaultMode,
  gyroSupport,
  onStartHoldGyro,
  onStopHoldGyro,
  onOpenAirMouseFallback,
  onAction,
  sendRaw,
}: Props) {
  const [mode, setMode] = useState<"dpad" | "touchpad">(defaultMode);
  const [holdingGyro, setHoldingGyro] = useState(false);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  // Hold-OK for LG-style instant gyro pointing
  const holdTimer = useRef<number | null>(null);
  const holdTriggered = useRef(false);

  const onOkDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    holdTriggered.current = false;

    holdTimer.current = window.setTimeout(async () => {
      holdTriggered.current = true;
      if (gyroSupport === "insecure") {
        haptic(20);
        onOpenAirMouseFallback();
        return;
      }
      const ok = await onStartHoldGyro();
      if (ok) {
        haptic(22);
        setHoldingGyro(true);
      } else {
        onOpenAirMouseFallback();
      }
    }, 240);
  };

  const onOkUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (holdingGyro) {
      setHoldingGyro(false);
      onStopHoldGyro();
      haptic(8);
      return;
    }
    if (!holdTriggered.current) {
      haptic(12);
      onAction({ type: "key", key: "enter" });
    }
  };

  // Built-in swipe touchpad inside the circular ring
  const swipeStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const swipeLast = useRef<{ x: number; y: number } | null>(null);
  const swipeDist = useRef(0);
  const lastTap = useRef(0);

  const onSwipeDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    swipeStart.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    swipeLast.current = { x: e.clientX, y: e.clientY };
    swipeDist.current = 0;
  };

  const onSwipeMove = (e: React.PointerEvent) => {
    if (!swipeLast.current) return;
    const dx = e.clientX - swipeLast.current.x;
    const dy = e.clientY - swipeLast.current.y;
    swipeDist.current += Math.abs(dx) + Math.abs(dy);
    swipeLast.current = { x: e.clientX, y: e.clientY };
    sendRaw({ type: "mouse_move", dx: dx * 1.9, dy: dy * 1.9 });
  };

  const onSwipeUp = () => {
    if (swipeStart.current && swipeDist.current < 10 && Date.now() - swipeStart.current.t < 260) {
      const now = Date.now();
      const dbl = now - lastTap.current < 280;
      lastTap.current = dbl ? 0 : now;
      haptic(10);
      sendRaw({ type: "mouse_click", button: "left", double: dbl });
    }
    swipeStart.current = null;
    swipeLast.current = null;
  };

  const pressDir = (key: string) => {
    haptic(10);
    onAction({ type: "key", key });
  };

  return (
    <div className="dpad-stage">
      <div className={`dpad-ring ${size} ${holdingGyro ? "gyro-hold" : ""}`}>
        {mode === "dpad" ? (
          <>
            <button className="dpad-dir up" onClick={() => pressDir("up")} aria-label="Up">
              <ChevronUp size={24} />
            </button>
            <button className="dpad-dir left" onClick={() => pressDir("left")} aria-label="Left">
              <ChevronLeft size={24} />
            </button>
            <button
              className={`dpad-ok ${holdingGyro ? "gyro-hold" : ""}`}
              onPointerDown={onOkDown}
              onPointerUp={onOkUp}
              onPointerCancel={onOkUp}
              aria-label="OK — hold to point with gyro"
            >
              {holdingGyro ? (
                <>
                  <MousePointer2 size={18} />
                  <span style={{ fontSize: 9 }}>POINT</span>
                </>
              ) : (
                <span>OK</span>
              )}
            </button>
            <button className="dpad-dir right" onClick={() => pressDir("right")} aria-label="Right">
              <ChevronRight size={24} />
            </button>
            <button className="dpad-dir down" onClick={() => pressDir("down")} aria-label="Down">
              <ChevronDown size={24} />
            </button>
          </>
        ) : (
          <div
            className="dpad-swipe-surface"
            onPointerDown={onSwipeDown}
            onPointerMove={onSwipeMove}
            onPointerUp={onSwipeUp}
            onPointerCancel={onSwipeUp}
          >
            <Fingerprint size={26} />
            <span>SWIPE · TAP TO CLICK</span>
          </div>
        )}

        <button
          className={`dpad-mode-chip ${mode === "touchpad" ? "active" : ""}`}
          onClick={() => {
            haptic(8);
            setMode((m) => (m === "dpad" ? "touchpad" : "dpad"));
          }}
          aria-label="Toggle D-pad and Swipe mode"
          title="Switch D-Pad / Touchpad"
        >
          {mode === "dpad" ? <Fingerprint size={13} /> : <CircleDot size={13} />}
        </button>
      </div>

      <div className="dpad-hint">
        {holdingGyro
          ? "Tilt phone to steer cursor · release to stop"
          : mode === "dpad"
          ? "Hold OK to point with gyro"
          : "Tap ring icon for D-pad"}
      </div>
    </div>
  );
}
