import type { CSSProperties } from "react";

/*
 * The picked mark's grabbers, drawn as Survey draws them (Survey
 * src/utils/handleStyle.js, src/utils/selectionHandleVisibility.js and
 * src/components/SVGSelectionOverlay.jsx): white dots with a blue ring.
 * Selection stays blue in every app so it stands off coral marks.
 * Sizes are screen pixels; `scale` turns them into page pixels.
 */
export const HANDLE_FILL = "#ffffff";
export const HANDLE_RING = "#4a90e2";
const CORNER_SIZE_PX = 11;
const PILL_LONG_PX = 28;
const PILL_SHORT_PX = 8;
const ROTATE_SIZE_PX = 20;
/** How far the turn grabber floats above the frame, with no line to it. */
export const SELECTION_ROTATE_OFFSET_PX = 36;

type Point = { x: number; y: number };

export function cornerHandleStyle(point: Point, scale: number): CSSProperties {
  const size = CORNER_SIZE_PX * scale;
  return {
    position: "absolute",
    left: point.x - size / 2,
    top: point.y - size / 2,
    width: size,
    height: size,
    padding: 0,
    boxSizing: "border-box",
    border: `${scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    boxShadow: `0 ${scale}px ${3 * scale}px rgba(0,0,0,0.15)`,
    zIndex: 57,
  };
}

export function edgeHandleStyle(point: Point, axis: "h" | "v", scale: number): CSSProperties {
  const width = (axis === "h" ? PILL_LONG_PX : PILL_SHORT_PX) * scale;
  const height = (axis === "h" ? PILL_SHORT_PX : PILL_LONG_PX) * scale;
  return {
    position: "absolute",
    left: point.x - width / 2,
    top: point.y - height / 2,
    width,
    height,
    padding: 0,
    boxSizing: "border-box",
    border: `${scale}px solid ${HANDLE_RING}`,
    borderRadius: 4 * scale,
    background: HANDLE_FILL,
    boxShadow: `0 ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.15)`,
    cursor: axis === "h" ? "ns-resize" : "ew-resize",
    zIndex: 57,
  };
}

export function rotateHandleStyle(center: Point, scale: number): CSSProperties {
  const size = ROTATE_SIZE_PX * scale;
  return {
    position: "absolute",
    left: center.x - size / 2,
    top: center.y - size / 2,
    width: size,
    height: size,
    padding: 0,
    display: "grid",
    placeItems: "center",
    boxSizing: "border-box",
    border: `${scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    color: "#000000",
    boxShadow: `0 ${2 * scale}px ${5 * scale}px rgba(0,0,0,0.1)`,
    zIndex: 57,
    // The glyph is 70% of the circle, as Survey draws it.
    ["--rotate-glyph" as string]: `${14 * scale}px`,
  };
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
