"use client";

import { useEffect, type RefObject } from "react";

/**
 * Shows the eraser's real size as a ring under the mouse, pen or finger.
 * `radiusPx` is in screen pixels, the same unit the partial eraser hits with.
 * A DOM ring (not a CSS cursor image) because touch has no cursor and
 * browsers cap cursor images at 128px.
 */
export function useEraserRing(
  ref: RefObject<SVGSVGElement | null>,
  enabled: boolean,
  radiusPx: number,
) {
  useEffect(() => {
    const surface = ref.current;
    if (!surface || !enabled || !(radiusPx > 0)) return;
    const ring = document.createElement("div");
    ring.dataset.eraserRing = "";
    ring.setAttribute("aria-hidden", "true");
    const size = radiusPx * 2;
    Object.assign(ring.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: `${size}px`,
      height: `${size}px`,
      pointerEvents: "none",
      borderRadius: "50%",
      border: "1px solid #111827",
      boxShadow: "0 0 0 1px white, inset 0 0 0 1px white",
      background: "rgba(255,255,255,.18)",
      boxSizing: "border-box",
      zIndex: "2147483647",
      display: "none",
    });
    document.body.appendChild(ring);
    const hide = () => {
      ring.style.display = "none";
    };
    const move = (event: PointerEvent) => {
      ring.style.display = "block";
      ring.style.transform = `translate(${event.clientX - radiusPx}px,${event.clientY - radiusPx}px)`;
    };
    // A lifted finger or pen leaves nothing under it; a mouse still hovers.
    const release = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") hide();
    };
    surface.addEventListener("pointerenter", move);
    surface.addEventListener("pointerdown", move);
    surface.addEventListener("pointermove", move);
    surface.addEventListener("pointerleave", hide);
    surface.addEventListener("pointercancel", hide);
    surface.addEventListener("pointerup", release);
    window.addEventListener("blur", hide);
    return () => {
      ring.remove();
      surface.removeEventListener("pointerenter", move);
      surface.removeEventListener("pointerdown", move);
      surface.removeEventListener("pointermove", move);
      surface.removeEventListener("pointerleave", hide);
      surface.removeEventListener("pointercancel", hide);
      surface.removeEventListener("pointerup", release);
      window.removeEventListener("blur", hide);
    };
  }, [ref, enabled, radiusPx]);
}
