"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  RULER_WIDTH,
  readoutAngle,
  setRulerOn,
  setRulerPlace,
  settleAngle,
  startingPlace,
  useRulerPlace,
  type RulerPlace,
} from "./ruler";

// A see-through straight edge over the pages, in screen space:
//   - drag it to move it (it is a tool on the screen, not a mark, so a finger
//     on it moves it);
//   - turn it with two fingers, the round grabber at its right end, or the
//     mouse wheel over it (Shift turns 15° a step); it settles on 0°, 15°,
//     30° ... when close; a double click on the angle sets it level;
//   - a pen or highlighter line started just outside a long edge runs along
//     that edge (the stroke layer reads ruler.ts), so it is straight.
// It is never saved and leaves no Undo step.

const MINOR = 8; // px between small ticks
const MAJOR_EVERY = 5; // every fifth tick is long

function Ticks({ length }: { length: number }) {
  const lines: string[] = [];
  for (let i = 1, x = MINOR; x < length - 2; i += 1, x += MINOR) {
    const h = i % MAJOR_EVERY === 0 ? 13 : 7;
    lines.push(`M${x} 0v${h}M${x} ${RULER_WIDTH}v${-h}`);
  }
  return (
    <svg
      className="pointer-events-none absolute inset-0 overflow-visible"
      width={length}
      height={RULER_WIDTH}
      aria-hidden="true"
    >
      <path d={lines.join("")} stroke="currentColor" strokeWidth={1} fill="none" shapeRendering="crispEdges" />
    </svg>
  );
}

export function RulerLayer({
  active,
  hostRef,
}: {
  active: boolean;
  hostRef: RefObject<HTMLElement | null>;
}) {
  const place = useRulerPlace();
  const placeRef = useRef<RulerPlace | null>(place);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    placeRef.current = place;
  }, [place]);

  // First show: across the middle of the viewer.
  useEffect(() => {
    if (!active || placeRef.current) return;
    const rect = hostRef.current?.getBoundingClientRect();
    setRulerPlace(startingPlace(rect));
  }, [active, hostRef]);

  // Wheel turns it (a non-passive listener, so the page does not scroll).
  const showing = active && place !== null;
  useEffect(() => {
    const body = bodyRef.current;
    if (!showing || !body) return;
    const onWheel = (event: WheelEvent) => {
      const current = placeRef.current;
      if (!current) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 15 : 1;
      const turn = (event.deltaY || event.deltaX) > 0 ? step : -step;
      const raw = current.angle + turn;
      setRulerPlace({
        ...current,
        angle: event.shiftKey ? Math.round(raw / 15) * 15 : raw,
      });
    };
    body.addEventListener("wheel", onWheel, { passive: false });
    return () => body.removeEventListener("wheel", onWheel);
  }, [showing]);

  if (!showing || !place || typeof document === "undefined") return null;

  const startMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const target = event.target as Element | null;
    if (target?.closest?.("button, [data-ruler-turn], [data-ruler-readout]")) return;
    event.preventDefault();
    event.stopPropagation();
    const el = event.currentTarget;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // Capture can fail in synthetic environments.
    }
    const pointers = new Map<number, { x: number; y: number }>();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    let last = new Map(pointers);
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = new Map(pointers);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      e.preventDefault();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const current = placeRef.current;
      if (!current) return;
      const ids = [...pointers.keys()].filter((id) => last.has(id));
      if (ids.length >= 2) {
        // Two fingers: move with their middle, turn with the line between them.
        const [p0, p1] = ids.slice(0, 2).map((id) => pointers.get(id)!);
        const [q0, q1] = ids.slice(0, 2).map((id) => last.get(id)!);
        const turn =
          ((Math.atan2(p1!.y - p0!.y, p1!.x - p0!.x) -
            Math.atan2(q1!.y - q0!.y, q1!.x - q0!.x)) *
            180) /
          Math.PI;
        setRulerPlace({
          ...current,
          cx: current.cx + (p0!.x + p1!.x - (q0!.x + q1!.x)) / 2,
          cy: current.cy + (p0!.y + p1!.y - (q0!.y + q1!.y)) / 2,
          angle: current.angle + turn,
        });
      } else if (ids.length === 1) {
        const p = pointers.get(ids[0]!)!;
        const q = last.get(ids[0]!)!;
        setRulerPlace({ ...current, cx: current.cx + p.x - q.x, cy: current.cy + p.y - q.y });
      }
      last = new Map(pointers);
    };
    const onEnd = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      last = new Map(pointers);
      if (pointers.size > 0) return;
      const current = placeRef.current;
      if (current) setRulerPlace({ ...current, angle: settleAngle(current.angle) });
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onEnd);
      el.removeEventListener("pointercancel", onEnd);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onEnd);
    el.addEventListener("pointercancel", onEnd);
  };

  const startTurn = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    event.stopPropagation();
    const el = event.currentTarget;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // Capture can fail in synthetic environments.
    }
    const onMove = (e: PointerEvent) => {
      const current = placeRef.current;
      if (!current) return;
      const angle = (Math.atan2(e.clientY - current.cy, e.clientX - current.cx) * 180) / Math.PI;
      setRulerPlace({ ...current, angle });
    };
    const onEnd = () => {
      const current = placeRef.current;
      if (current) setRulerPlace({ ...current, angle: settleAngle(current.angle) });
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onEnd);
      el.removeEventListener("pointercancel", onEnd);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onEnd);
    el.addEventListener("pointercancel", onEnd);
  };

  const angle = readoutAngle(place.angle);
  return createPortal(
    <div
      ref={bodyRef}
      data-ruler="true"
      data-ruler-angle={angle}
      role="group"
      aria-label={`Ruler, ${angle} degrees`}
      className="fixed left-0 top-0 z-[60] box-border cursor-grab touch-none select-none rounded-md border border-[var(--border-2)] bg-[color-mix(in_srgb,var(--bg-elev-2)_72%,transparent)] text-[var(--text-secondary)] shadow-[0_2px_10px_rgba(0,0,0,0.18)] backdrop-blur-[2px] active:cursor-grabbing"
      style={{
        width: place.length,
        height: RULER_WIDTH,
        transformOrigin: "50% 50%",
        transform: `translate(${place.cx - place.length / 2}px, ${place.cy - RULER_WIDTH / 2}px) rotate(${place.angle}deg)`,
      }}
      onPointerDown={startMove}
    >
      <Ticks length={place.length} />
      <span
        data-ruler-readout=""
        onDoubleClick={() => setRulerPlace({ ...place, angle: 0 })}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-default rounded-full bg-[var(--bg-elev-3)] px-2 py-0.5 text-xs leading-[18px] text-[var(--text-primary)] tabular-nums"
      >
        {angle}°
      </span>
      <button
        type="button"
        aria-label="Put the ruler away"
        title="Put the ruler away"
        data-ruler-close=""
        onClick={() => setRulerOn(false)}
        className="absolute left-2 top-1/2 -mt-3 grid h-6 w-6 place-items-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      <span
        data-ruler-turn=""
        role="slider"
        tabIndex={0}
        aria-label="Turn the ruler"
        aria-valuemin={0}
        aria-valuemax={179}
        aria-valuenow={angle}
        title="Drag to turn"
        onPointerDown={startTurn}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 15 : 1;
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            setRulerPlace({ ...place, angle: place.angle + step });
          }
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            setRulerPlace({ ...place, angle: place.angle - step });
          }
        }}
        className="absolute right-2 top-1/2 -mt-2.5 box-border h-5 w-5 cursor-alias rounded-full border-[1.5px] border-current bg-[var(--bg-elev-2)]"
      />
    </div>,
    document.body,
  );
}
