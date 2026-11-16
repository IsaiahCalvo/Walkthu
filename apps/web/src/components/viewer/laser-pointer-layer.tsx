"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  LASER_COLOR,
  LASER_HEAD_RADIUS,
  LASER_WIDTH,
  addLaserPoint,
  laserGone,
  laserOpacity,
  laserPath,
  type LaserStroke,
} from "./laser-trail";

// While the laser is on, a press on the drawing draws a glowing red line that
// follows the pointer and fades soon after you let go. It is drawn in screen
// space over everything and is never saved or sent, so it leaves no mark and
// no Undo step. A second finger ends the stroke so the page can still pinch.

const CONTROL =
  'button, input, textarea, select, a[href], [role="menu"], [role="dialog"], [role="toolbar"], [contenteditable="true"]';

const LASER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><circle cx='8' cy='8' r='5' fill='${LASER_COLOR}' stroke='white' stroke-width='1.5'/></svg>`,
)}") 8 8, crosshair`;

export function LaserPointerLayer({
  active,
  hostRef,
}: {
  active: boolean;
  hostRef: RefObject<HTMLElement | null>;
}) {
  const [strokes, setStrokes] = useState<LaserStroke[]>([]);
  const strokesRef = useRef(strokes);
  const liveRef = useRef<{ id: string; pointerId: number } | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    if (!active) return;
    const host = hostRef.current;
    if (!host) return;
    const previousCursor = host.style.cursor;
    host.style.cursor = LASER_CURSOR;
    host.setAttribute("data-laser-pointer", "true");
    let seq = 0;
    const touchIds = new Set<number>();

    const endLive = () => {
      const live = liveRef.current;
      if (!live) return;
      liveRef.current = null;
      const endedAt = performance.now();
      setStrokes((list) =>
        list.map((s) => (s.id === live.id ? { ...s, endedAt } : s)),
      );
    };
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") touchIds.add(event.pointerId);
      if (touchIds.size > 1) {
        endLive(); // pinch: let the page zoom
        return;
      }
      if (event.button !== 0) return;
      const raw = event.target as Node | null;
      const target = raw && raw.nodeType === 1 ? (raw as Element) : raw?.parentElement;
      if (target?.closest(CONTROL)) return;
      // Capture on the viewport, so the page's own tools never see a laser
      // press (no selection box, no pan, no mark).
      event.preventDefault();
      event.stopPropagation();
      endLive();
      seq += 1;
      const id = `laser-${Date.now()}-${seq}`;
      liveRef.current = { id, pointerId: event.pointerId };
      setStrokes((list) => [
        ...list,
        { id, points: addLaserPoint([], event.clientX, event.clientY), endedAt: null },
      ]);
    };
    const onMove = (event: PointerEvent) => {
      const live = liveRef.current;
      if (!live || live.pointerId !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      const samples =
        typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
      const list = samples.length ? samples : [event];
      setStrokes((all) =>
        all.map((s) => {
          if (s.id !== live.id) return s;
          let points = s.points;
          for (const e of list) points = addLaserPoint(points, e.clientX, e.clientY);
          return points === s.points ? s : { ...s, points };
        }),
      );
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerType === "touch") touchIds.delete(event.pointerId);
      const live = liveRef.current;
      if (!live || live.pointerId !== event.pointerId) return;
      event.stopPropagation();
      endLive();
    };
    host.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      host.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      host.style.cursor = previousCursor;
      host.removeAttribute("data-laser-pointer");
      liveRef.current = null;
      // Turning the laser off clears the screen at once.
      setStrokes([]);
    };
  }, [active, hostRef]);

  // Fade clock: runs only while something is on screen.
  const hasStrokes = strokes.length > 0;
  useEffect(() => {
    if (!hasStrokes) return;
    let frame = requestAnimationFrame(function tick() {
      const t = performance.now();
      setNow(t);
      if (strokesRef.current.some((s) => laserGone(s.endedAt, t))) {
        setStrokes((list) => list.filter((s) => !laserGone(s.endedAt, t)));
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [hasStrokes]);

  if (!hasStrokes || typeof document === "undefined") return null;
  return createPortal(
    <svg
      data-laser-layer="true"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 2147483000,
        overflow: "visible",
      }}
    >
      <defs>
        <filter id="walkthrough-laser-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {strokes.map((stroke) => {
        const head = stroke.points[stroke.points.length - 1];
        return (
          <g
            key={stroke.id}
            opacity={laserOpacity(stroke.endedAt, now)}
            filter="url(#walkthrough-laser-glow)"
          >
            <path
              d={laserPath(stroke.points)}
              fill="none"
              stroke={LASER_COLOR}
              strokeWidth={LASER_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {head ? (
              <circle cx={head.x} cy={head.y} r={LASER_HEAD_RADIUS} fill={LASER_COLOR} />
            ) : null}
          </g>
        );
      })}
    </svg>,
    document.body,
  );
}
