import type { CSSProperties } from "react";
import { handleHitPadSidePx } from "./selection-handle-hit-pad";

/*
 * The picked mark's grabbers, drawn as Survey draws them (Survey
 * src/utils/handleStyle.js, src/utils/selectionHandleVisibility.js and
 * src/components/SVGSelectionOverlay.jsx): white dots with a blue ring.
 * Selection stays blue in every app so it stands off coral marks.
 * Sizes are screen pixels; `scale` turns them into page pixels.
 * The button that owns the pointer is the invisible hit pad; the visible
 * grabber sits inside it.
 */
export const HANDLE_FILL = "#ffffff";
export const HANDLE_RING = "#4a90e2";
export const HANDLE_RING_WIDTH_PX = 1.5;
export const CORNER_SIZE_PX = 11;
export const PILL_LONG_PX = 28;
export const PILL_SHORT_PX = 8;
export const ROTATE_SIZE_PX = 20;
/** How far the turn grabber floats above the frame, with no line to it. */
export const SELECTION_ROTATE_OFFSET_PX = 36;

type Point = { x: number; y: number };

function ring(scale: number): string {
  return `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`;
}

/** Invisible catch box around a visible grabber. The drawn handle sits inside. */
export function handleHitPadStyle(
  point: Point,
  visualWidthPx: number,
  visualHeightPx: number,
  scale: number,
  extra?: CSSProperties,
): CSSProperties {
  const hitW = Math.max(visualWidthPx, handleHitPadSidePx(Math.min(visualWidthPx, visualHeightPx), "mouse")) * scale;
  const hitH = Math.max(visualHeightPx, handleHitPadSidePx(Math.min(visualWidthPx, visualHeightPx), "mouse")) * scale;
  return {
    position: "absolute",
    left: point.x - hitW / 2,
    top: point.y - hitH / 2,
    width: hitW,
    height: hitH,
    padding: 0,
    margin: 0,
    border: "none",
    background: "transparent",
    display: "grid",
    placeItems: "center",
    boxSizing: "border-box",
    zIndex: 57,
    ...extra,
  };
}

export function cornerHandleVisualStyle(scale: number): CSSProperties {
  const size = CORNER_SIZE_PX * scale;
  return {
    width: size,
    height: size,
    boxSizing: "border-box",
    border: ring(scale),
    borderRadius: "999px",
    background: HANDLE_FILL,
    boxShadow: `0 ${scale}px ${3 * scale}px rgba(0,0,0,0.15)`,
    pointerEvents: "none",
  };
}

export function edgeHandleVisualStyle(axis: "h" | "v", scale: number): CSSProperties {
  return {
    width: (axis === "h" ? PILL_LONG_PX : PILL_SHORT_PX) * scale,
    height: (axis === "h" ? PILL_SHORT_PX : PILL_LONG_PX) * scale,
    boxSizing: "border-box",
    border: ring(scale),
    borderRadius: 4 * scale,
    background: HANDLE_FILL,
    boxShadow: `0 ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.15)`,
    pointerEvents: "none",
  };
}

export function rotateHandleVisualStyle(scale: number): CSSProperties {
  const size = ROTATE_SIZE_PX * scale;
  return {
    width: size,
    height: size,
    display: "grid",
    placeItems: "center",
    boxSizing: "border-box",
    border: ring(scale),
    borderRadius: "999px",
    background: HANDLE_FILL,
    color: "#000000",
    boxShadow: `0 ${2 * scale}px ${5 * scale}px rgba(0,0,0,0.1)`,
    pointerEvents: "none",
    ["--rotate-glyph" as string]: `${14 * scale}px`,
  };
}

export function cornerHandleStyle(point: Point, scale: number): CSSProperties {
  return handleHitPadStyle(point, CORNER_SIZE_PX, CORNER_SIZE_PX, scale);
}

export function edgeHandleStyle(point: Point, axis: "h" | "v", scale: number): CSSProperties {
  return handleHitPadStyle(
    point,
    axis === "h" ? PILL_LONG_PX : PILL_SHORT_PX,
    axis === "h" ? PILL_SHORT_PX : PILL_LONG_PX,
    scale,
    { cursor: axis === "h" ? "ns-resize" : "ew-resize" },
  );
}

export function rotateHandleStyle(center: Point, scale: number): CSSProperties {
  return handleHitPadStyle(center, ROTATE_SIZE_PX, ROTATE_SIZE_PX, scale, {
    zIndex: 57,
  });
}

/** Survey's rotate glyph (src/assets/rotate-icon.svg). */
export function RotateGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ width: "var(--rotate-glyph)", height: "var(--rotate-glyph)", pointerEvents: "none" }}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 12l-3 3-3-3" />
      <path d="M2 12l3-3 3 3" />
      <path d="M19.016 14v-1.95A7.05 7.05 0 0 0 8 6.22" />
      <path d="M16.016 17.845A7.05 7.05 0 0 1 5 12.015V10" />
      <path d="M5 10V9" />
      <path d="M19 15v-1" />
    </svg>
  );
}
