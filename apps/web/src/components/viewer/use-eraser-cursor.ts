"use client";

import { useEffect, type RefObject } from "react";
import { eraserCursor } from "./eraser-cursor";

// Native image cursors are capped by browsers. Survey switches larger nibs
// to a DOM ring so its visible diameter still matches the page-space eraser.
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
      if (event.pointerType === "touch") { hide(); return; }
      const rect = surface.getBoundingClientRect();
      const width = surface instanceof HTMLCanvasElement ? surface.width : surface.clientWidth;
      const matrix = surface instanceof HTMLCanvasElement ? null : surface.getScreenCTM?.();
      const matrixScale = matrix ? Math.hypot(matrix.a, matrix.b) : 0;
      const screenRadius = radius * (matrixScale > 0 ? matrixScale : rect.width / (width || rect.width || 1));
      if (screenRadius <= 60) {
        hide();
        surface.style.cursor = eraserCursor(screenRadius);
      } else {
        surface.style.cursor = "none";
        Object.assign(ring.style, { display: "block", width: `${screenRadius * 2}px`, height: `${screenRadius * 2}px`, transform: `translate(${event.clientX - screenRadius}px,${event.clientY - screenRadius}px)` });
      }
    };
    surface.addEventListener("pointerenter", move as EventListener);
    surface.addEventListener("pointermove", move as EventListener);
    surface.addEventListener("pointerleave", hide);
    surface.addEventListener("pointercancel", hide);
    window.addEventListener("blur", hide);
    return () => {
      ring.remove();
      surface.removeEventListener("pointerenter", move as EventListener);
      surface.removeEventListener("pointermove", move as EventListener);
      surface.removeEventListener("pointerleave", hide);
      surface.removeEventListener("pointercancel", hide);
      window.removeEventListener("blur", hide);
    };
  }, [ref, enabled, radius]);
}
