import { useRef, useState } from "react";
import { MousePointer2 } from "lucide-react";
import { haptic } from "../storage";

interface Props {
  sensitivity: number;
  sendRaw: (payload: Record<string, unknown>) => boolean;
}

export function TouchpadSurface({ sensitivity, sendRaw }: Props) {
  const lastPos = useRef<{ x: number; y: number } | null>(null);
  const startTime = useRef(0);
  const movedDist = useRef(0);
  const lastTapTime = useRef(0);
  const longPressTimer = useRef<number | null>(null);
  const dragging = useRef(false);
  const scrollLastY = useRef<number | null>(null);
  const [draggingUi, setDraggingUi] = useState(false);

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPos.current = { x: e.clientX, y: e.clientY };
    startTime.current = Date.now();
    movedDist.current = 0;

    longPressTimer.current = window.setTimeout(() => {
      if (movedDist.current < 8) {
        dragging.current = true;
        setDraggingUi(true);
        haptic(22);
        sendRaw({ type: "mouse_button", button: "left", state: "down" });
      }
    }, 420);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!lastPos.current) return;
    const dx = e.clientX - lastPos.current.x;
    const dy = e.clientY - lastPos.current.y;
    movedDist.current += Math.abs(dx) + Math.abs(dy);
    lastPos.current = { x: e.clientX, y: e.clientY };
    sendRaw({ type: "mouse_move", dx: dx * sensitivity, dy: dy * sensitivity });
  };

  const onUp = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (dragging.current) {
      dragging.current = false;
      setDraggingUi(false);
      sendRaw({ type: "mouse_button", button: "left", state: "up" });
      lastPos.current = null;
      return;
    }
    if (movedDist.current < 10 && Date.now() - startTime.current < 280) {
      const now = Date.now();
      const isDouble = now - lastTapTime.current < 300;
      lastTapTime.current = isDouble ? 0 : now;
      haptic(10);
      sendRaw({ type: "mouse_click", button: "left", double: isDouble });
    }
    lastPos.current = null;
  };

  const onScrollDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollLastY.current = e.clientY;
  };

  const onScrollMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (scrollLastY.current === null) return;
    const dy = scrollLastY.current - e.clientY;
    scrollLastY.current = e.clientY;
    sendRaw({ type: "mouse_scroll", dy });
  };

  const onScrollUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    scrollLastY.current = null;
  };

  return (
    <div>
      <div
        className="touchpad"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, pointerEvents: "none", paddingRight: 36 }}>
          <MousePointer2 size={22} />
          <span>{draggingUi ? "Release to drop" : "Slide to move · Tap to click"}</span>
        </div>
        <div
          className="touchpad-scroll"
          onPointerDown={onScrollDown}
          onPointerMove={onScrollMove}
          onPointerUp={onScrollUp}
          onPointerCancel={onScrollUp}
        >
          SCROLL
        </div>
      </div>
      <div className="tp-click-row">
        <button className="btn" onClick={() => { haptic(10); sendRaw({ type: "mouse_click", button: "left" }); }}>
          Left Click
        </button>
        <button className="btn" onClick={() => { haptic(10); sendRaw({ type: "mouse_click", button: "right" }); }}>
          Right Click
        </button>
      </div>
    </div>
  );
}
