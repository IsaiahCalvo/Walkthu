"use client";

import { useEffect, type RefObject } from "react";
import { eraserCursor } from "./eraser-cursor";
import { svgScreenTransform } from "./svg-screen-transform";

// Touch and pen input need a DOM ring; browsers also cap native mouse cursors
// for larger nibs. Keep the visible diameter equal to the painted eraser size.
export function useEraserCursor(ref: RefObject<SVGSVGElement | HTMLCanvasElement | null>, enabled: boolean, radius: number) {
  useEffect(() => {
    const surface = ref.current;
    if (!surface || !enabled) return;
    const ring = document.createElement("div");
    ring.dataset.eraserCursor = "";
    ring.setAttribute("aria-hidden", "true");
    Object.assign(ring.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none", borderRadius: "50%", border: "1px solid #111827", boxShadow: "0 0 0 1px white, inset 0 0 0 1px white", background: "rgba(255,255,255,.18)", zIndex: "2147483647", display: "none", boxSizing: "border-box" });
    document.body.appendChild(ring);
    const hide = () => { ring.style.display = "none"; };
    const move = (event: PointerEvent) => {
      const rect = surface.getBoundingClientRect();
      const width = surface instanceof HTMLCanvasElement ? surface.width : surface.clientWidth;
      const matrix = surface instanceof HTMLCanvasElement ? null : svgScreenTransform(surface);
      const matrixScale = matrix ? Math.hypot(matrix.a, matrix.b) : 0;
      const screenRadius = radius * (matrixScale > 0 ? matrixScale : rect.width / (width || rect.width || 1));
      if (screenRadius <= 60 && event.pointerType === "mouse") {
        hide();
        surface.style.cursor = eraserCursor(screenRadius);
      } else {
        surface.style.cursor = "none";
        Object.assign(ring.style, { display: "block", width: `${screenRadius * 2}px`, height: `${screenRadius * 2}px`, transform: `translate(${event.clientX - screenRadius}px,${event.clientY - screenRadius}px)` });
      }
    };
    surface.addEventListener("pointerenter", move as EventListener);
    surface.addEventListener("pointerdown", move as EventListener);
    surface.addEventListener("pointermove", move as EventListener);
    surface.addEventListener("pointerleave", hide);
    surface.addEventListener("pointercancel", hide);
    const release = (event: PointerEvent) => { if (event.pointerType !== "mouse") hide(); };
    surface.addEventListener("pointerup", release as EventListener);
    window.addEventListener("blur", hide);
    return () => {
      ring.remove();
      surface.removeEventListener("pointerenter", move as EventListener);
      surface.removeEventListener("pointerdown", move as EventListener);
      surface.removeEventListener("pointermove", move as EventListener);
      surface.removeEventListener("pointerleave", hide);
      surface.removeEventListener("pointercancel", hide);
      surface.removeEventListener("pointerup", release as EventListener);
      window.removeEventListener("blur", hide);
    };
  }, [ref, enabled, radius]);
}
