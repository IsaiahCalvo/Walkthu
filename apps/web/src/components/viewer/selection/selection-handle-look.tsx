import type { CSSProperties } from "react";
import { ROTATE_HANDLE_CURSOR } from "./handle-cursors";

/*
 * The picked mark's grabbers, drawn as Survey draws them (Survey
 * src/utils/handleStyle.js, src/utils/selectionHandleVisibility.js,
 * src/utils/handleCursors.js and src/components/SVGSelectionOverlay.jsx):
 * white dots / pills with a blue ring and generous invisible hit pads.
 * Selection stays blue in every app so it stands off coral marks.
 * Sizes are screen pixels; `scale` turns them into page pixels.
 *
 * Survey renders handles as SVG strokes centered on the shape edge (so an
 * r=5.5 circle with strokeWidth=1 has 10px white core and 12px outer width).
 * HTML buttons use border-box, so we add the ring width to the box size to
 * match Survey's rendered outer diameter and white core pixel-for-pixel.
 */
export const HANDLE_FILL = "#ffffff";
export const HANDLE_RING = "#4a90e2";
/** Ring width in screen pixels, as Survey handleStyle.js HANDLE_RING_WIDTH. */
export const HANDLE_RING_WIDTH_PX = 1.5;
export const HANDLE_RING_WIDTH = HANDLE_RING_WIDTH_PX;
export const HANDLE_RADIUS = 5.5;
export const HANDLE_RADIUS_SECONDARY = 4;
const CORNER_SIZE_PX = HANDLE_RADIUS * 2 + HANDLE_RING_WIDTH_PX; // 12.5 outer, 9.5 white core
const POINT_SIZE_PX = HANDLE_RADIUS * 2 + HANDLE_RING_WIDTH_PX; // 12.5 outer, 9.5 white core
const SECONDARY_SIZE_PX = HANDLE_RADIUS_SECONDARY * 2 + HANDLE_RING_WIDTH_PX; // 9.5 outer, 6.5 white core
const ADD_VERTEX_RADIUS = HANDLE_RADIUS * 0.75; // 4.125
const ADD_VERTEX_SIZE_PX = ADD_VERTEX_RADIUS * 2 + HANDLE_RING_WIDTH_PX; // 9.75 outer
const PILL_LONG_PX = 28 + HANDLE_RING_WIDTH_PX; // 29.5 outer
const PILL_SHORT_PX = 8 + HANDLE_RING_WIDTH_PX; // 9.5 outer
const ROTATE_RADIUS = 10;
const ROTATE_SIZE_PX = ROTATE_RADIUS * 2 + HANDLE_RING_WIDTH_PX; // 21.5 outer
/** How far the turn grabber floats above the frame, with no line to it. */
export const SELECTION_ROTATE_OFFSET_PX = 36;
/** Extreme zoom-out cap matching Survey svgTransformMath.clampInverseScale. */
export const MAX_HANDLE_INVERSE_SCALE = 4;

export function clampHandleScale(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.min(scale, MAX_HANDLE_INVERSE_SCALE);
}

type Point = { x: number; y: number };

/** Survey handleHitPad.js HANDLE_HIT_PAD_PEN_PX: a pen's grab area, CSS px. */
export const HANDLE_HIT_PAD_PEN_PX = 32;
/** Survey handleHitPad.js HANDLE_HIT_PAD_FINE_MARGIN_PX. */
const HANDLE_HIT_PAD_MARGIN_PX = 4;

/**
 * The CSS variables behind a grabber's invisible hit pad (markup-chrome.css
 * `.selection-handle-hit::after`), each the distance the pad reaches past the
 * drawn grabber's edge. `padX` / `padY` are the mouse pad; a finger gets at
 * least 16px each side, and a pen enough for 32px across (Survey
 * handleHitPad.js), never less than the mouse pad or 4px of margin.
 */
function hitPadVars(
  padX: number,
  padY: number,
  widthPx: number,
  heightPx: number,
  scale: number,
): Record<string, string> {
  const penPad = (sizePx: number, mousePad: number) =>
    Math.max(mousePad, (HANDLE_HIT_PAD_PEN_PX - sizePx) / 2, HANDLE_HIT_PAD_MARGIN_PX);
  return {
    "--handle-hit-pad-x": `${padX * scale}px`,
    "--handle-hit-pad-y": `${padY * scale}px`,
    "--handle-hit-pad-coarse-x": `${Math.max(padX, 16) * scale}px`,
    "--handle-hit-pad-coarse-y": `${Math.max(padY, 16) * scale}px`,
    "--handle-hit-pad-pen-x": `${penPad(widthPx, padX) * scale}px`,
    "--handle-hit-pad-pen-y": `${penPad(heightPx, padY) * scale}px`,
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
    ...(hitPadVars(4, 4, CORNER_SIZE_PX, CORNER_SIZE_PX, scale) as CSSProperties),
  };
}

/** Primary point handle (line ends, callout tip/knee, polygon/polyline vertices) with Survey's 1.5px blue ring. */
export function pointHandleStyle(
  point: Point,
  rawScale: number,
  cursor?: string,
): CSSProperties {
  const scale = clampHandleScale(rawScale);
  const size = POINT_SIZE_PX * scale;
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
    ...(hitPadVars(4, 4, POINT_SIZE_PX, POINT_SIZE_PX, scale) as CSSProperties),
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
    ...(hitPadVars(5.25, 5.25, SECONDARY_SIZE_PX, SECONDARY_SIZE_PX, scale) as CSSProperties),
  };
}

/** Mid-segment "+" insert-vertex handle matching Survey SVGAnnotationLayer (r = 0.75 * HANDLE_RADIUS, crosshair cursor). */
export function addVertexHandleStyle(
  point: Point,
  rawScale: number,
): CSSProperties {
  const scale = clampHandleScale(rawScale);
  const size = ADD_VERTEX_SIZE_PX * scale;
  return {
    position: "absolute",
    left: point.x - size / 2,
    top: point.y - size / 2,
    width: size,
    height: size,
    padding: 0,
    display: "grid",
    placeItems: "center",
    boxSizing: "border-box",
    border: `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    color: HANDLE_RING,
    cursor: "crosshair",
    touchAction: "none",
    zIndex: 57,
    ...(hitPadVars(5.5, 5.5, ADD_VERTEX_SIZE_PX, ADD_VERTEX_SIZE_PX, scale) as CSSProperties),
  };
}

export function AddVertexGlyph() {
  return (
    <svg
      viewBox="0 0 10 10"
      aria-hidden="true"
      style={{ width: "100%", height: "100%", display: "block", pointerEvents: "none" }}
      fill="none"
    >
      <path
        d="M2.4 5 H7.6 M5 2.4 V7.6"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="butt"
      />
    </svg>
  );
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
  const padX = axis === "h" ? 4 : 5.5;
  const padY = axis === "h" ? 5.5 : 4;
  return {
    position: "absolute",
    left: point.x - width / 2,
    top: point.y - height / 2,
    width,
    height,
    padding: 0,
    boxSizing: "border-box",
    border: `${HANDLE_RING_WIDTH_PX * scale}px solid ${HANDLE_RING}`,
    borderRadius: (PILL_SHORT_PX / 2) * scale,
    background: HANDLE_FILL,
    boxShadow: `0 ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.15)`,
    cursor: cursor ?? (axis === "h" ? "ns-resize" : "ew-resize"),
    touchAction: "none",
    zIndex: 57,
    ...(hitPadVars(padX, padY, width / scale, height / scale, scale) as CSSProperties),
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
    ...(hitPadVars(4, 4, ROTATE_SIZE_PX, ROTATE_SIZE_PX, scale) as CSSProperties),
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

/**
 * Survey's lock badge on a selected user-locked mark (SVGSelectionOverlay.jsx
 * SelectionLockBadge): white circle with blue ring and hollow outlined padlock.
 */
export function SelectionLockBadge({
  x,
  y,
  scale,
}: {
  x: number;
  y: number;
  scale: number;
}) {
  const r = ROTATE_RADIUS * clampHandleScale(scale);
  const glyph = r * 1.25;
  return (
    <g data-selection-lock-badge="true" data-lock-badge="" style={{ pointerEvents: "none" }}>
      <circle cx={x} cy={y} r={r} fill={HANDLE_FILL} stroke={HANDLE_RING} strokeWidth={r / 7} />
      <svg
        x={x - glyph / 2}
        y={y - glyph / 2}
        width={glyph}
        height={glyph}
        viewBox="0 0 24 24"
        fill="none"
        overflow="visible"
      >
        <rect x="4" y="11" width="16" height="10" rx="1.11" stroke={HANDLE_RING} strokeWidth="2.2" />
        <path d="M8 11V7A4 4 0 0 1 16 7V11" stroke={HANDLE_RING} strokeWidth="2.2" />
      </svg>
    </g>
  );
}

/** HTML-layer wrapper for Survey's SelectionLockBadge (used by imported PDF annotations). */
export function LockBadgeOverlay({
  x,
  y,
  scale,
}: {
  x: number;
  y: number;
  scale: number;
}) {
  const clamped = clampHandleScale(scale);
  const r = ROTATE_RADIUS * clamped;
  const strokeW = r / 7;
  const size = (r + strokeW) * 2;
  const center = size / 2;
  return (
    <svg
      data-selection-lock-badge="true"
      data-lock-badge=""
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      overflow="visible"
      style={{
        position: "absolute",
        left: x - center,
        top: y - center,
        pointerEvents: "none",
        zIndex: 58,
      }}
    >
      <SelectionLockBadge x={center} y={center} scale={clamped} />
    </svg>
  );
}
