import type { CSSProperties } from "react";
import { ROTATE_HANDLE_CURSOR } from "./handle-cursors";

/*
 * The picked mark's grabbers, drawn as Survey draws them (Survey
 * src/utils/handleStyle.js, src/utils/selectionHandleVisibility.js,
 * src/utils/handleCursors.js and src/components/SVGSelectionOverlay.jsx):
 * white dots / pills with a blue ring and generous invisible hit pads.
 * Selection stays blue in every app so it stands off coral marks.
 * Sizes are screen pixels; `scale` turns them into page pixels.
 */
export const HANDLE_FILL = "#ffffff";
export const HANDLE_RING = "#4a90e2";
/** Ring width in screen pixels, as Survey handleStyle.js HANDLE_RING_WIDTH. */
export const HANDLE_RING_WIDTH_PX = 1.5;
export const HANDLE_RADIUS = 5.5;
export const HANDLE_RADIUS_SECONDARY = 4;
const CORNER_SIZE_PX = HANDLE_RADIUS * 2; // 11
const SECONDARY_SIZE_PX = HANDLE_RADIUS_SECONDARY * 2; // 8
const PILL_LONG_PX = 28;
const PILL_SHORT_PX = 8;
const ROTATE_SIZE_PX = 20;
/** How far the turn grabber floats above the frame, with no line to it. */
export const SELECTION_ROTATE_OFFSET_PX = 36;
/** Extreme zoom-out cap matching Survey svgTransformMath.clampInverseScale. */
export const MAX_HANDLE_INVERSE_SCALE = 4;

export function clampHandleScale(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.min(scale, MAX_HANDLE_INVERSE_SCALE);
}

type Point = { x: number; y: number };

function hitPadVars(padX: number, padY: number, scale: number): Record<string, string> {
  return {
    "--handle-hit-pad-x": `${padX * scale}px`,
    "--handle-hit-pad-y": `${padY * scale}px`,
    "--handle-hit-pad-coarse-x": `${Math.max(padX, 16.5) * scale}px`,
    "--handle-hit-pad-coarse-y": `${Math.max(padY, 16.5) * scale}px`,
  };
}

export function cornerHandleStyle(
  point: Point,
  rawScale: number,
  cursor?: string,
): CSSProperties {
  const scale = clampHandleScale(rawScale);
  const size = CORNER_SIZE_PX * scale;
  return {
    position: "absolute",
    left: point.x - size / 2,
    top: point.y - size / 2,
    width: size,
    height: size,
    padding: 0,
    boxSizing: "border-box",
    border: `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    boxShadow: `0 ${scale}px ${3 * scale}px rgba(0,0,0,0.15)`,
    cursor,
    touchAction: "none",
    zIndex: 57,
    ...(hitPadVars(4.5, 4.5, scale) as CSSProperties),
  };
}

export function secondaryHandleStyle(
  point: Point,
  rawScale: number,
  cursor?: string,
): CSSProperties {
  const scale = clampHandleScale(rawScale);
  const size = SECONDARY_SIZE_PX * scale;
  return {
    position: "absolute",
    left: point.x - size / 2,
    top: point.y - size / 2,
    width: size,
    height: size,
    padding: 0,
    boxSizing: "border-box",
    border: `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    boxShadow: `0 ${scale}px ${3 * scale}px rgba(0,0,0,0.15)`,
    cursor,
    touchAction: "none",
    zIndex: 57,
    ...(hitPadVars(6, 6, scale) as CSSProperties),
  };
}

export function edgeHandleStyle(
  point: Point,
  axis: "h" | "v",
  rawScale: number,
  cursor?: string,
): CSSProperties {
  const scale = clampHandleScale(rawScale);
  const width = (axis === "h" ? PILL_LONG_PX : PILL_SHORT_PX) * scale;
  const height = (axis === "h" ? PILL_SHORT_PX : PILL_LONG_PX) * scale;
  const padX = axis === "h" ? 4 : 6;
  const padY = axis === "h" ? 6 : 4;
  return {
    position: "absolute",
    left: point.x - width / 2,
    top: point.y - height / 2,
    width,
    height,
    padding: 0,
    boxSizing: "border-box",
    border: `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`,
    borderRadius: 4 * scale,
    background: HANDLE_FILL,
    boxShadow: `0 ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.15)`,
    cursor: cursor ?? (axis === "h" ? "ns-resize" : "ew-resize"),
    touchAction: "none",
    zIndex: 57,
    ...(hitPadVars(padX, padY, scale) as CSSProperties),
  };
}

export function rotateHandleStyle(center: Point, rawScale: number): CSSProperties {
  const scale = clampHandleScale(rawScale);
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
    border: `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    color: "#000000",
    boxShadow: `0 ${2 * scale}px ${5 * scale}px rgba(0,0,0,0.1)`,
    cursor: ROTATE_HANDLE_CURSOR,
    touchAction: "none",
    zIndex: 57,
    // The glyph is 70% of the circle, as Survey draws it.
    ["--rotate-glyph" as string]: `${14 * scale}px`,
    ...(hitPadVars(4, 4, scale) as CSSProperties),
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
