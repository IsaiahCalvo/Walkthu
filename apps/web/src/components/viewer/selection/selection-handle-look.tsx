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

/*
 * Survey's own numbers for the grabbers on the
 * selection frame (SVGSelectionOverlay.jsx, getSelectionHandleVisualMetrics):
 * they draw a 1px ring, not 1.5. A centred 1px SVG stroke on an r=5.5 dot is
 * 12px outside and 10px white; the 28x8 pill (rx 4) is 29x9 outside with an
 * outer radius of 4.5; the r=10 rotate dot is 21px outside. Point handles
 * (line ends, corners of a polygon, a callout's tip and knee) and the bend
 * handle keep their 1.5px ring, as in Survey.
 */
export const SUITE_FRAME_RING_PX = 1;
const SUITE_CORNER_SIZE_PX = HANDLE_RADIUS * 2 + SUITE_FRAME_RING_PX; // 12 outer, 10 white
const SUITE_PILL_LONG_PX = 28 + SUITE_FRAME_RING_PX; // 29
const SUITE_PILL_SHORT_PX = 8 + SUITE_FRAME_RING_PX; // 9
const SUITE_ROTATE_SIZE_PX = ROTATE_RADIUS * 2 + SUITE_FRAME_RING_PX; // 21
// Survey's "+": r = 0.75 * 5.5 with a 1px ring, a 1px cross reaching
// 0.35 * 5.5 = 1.925px each way, and no shadow.
const SUITE_ADD_VERTEX_SIZE_PX = ADD_VERTEX_RADIUS * 2 + SUITE_FRAME_RING_PX; // 9.25 outer, 7.25 white
const SUITE_ADD_VERTEX_ARM_PX = HANDLE_RADIUS * 0.35;
/*
 * Drawboard's pick look (owner 2026-12-21, KAL-968, "copy it everywhere"), as
 * Survey's SVGSelectionOverlay draws it: white frame grabbers with a soft grey
 * edge and a stronger shadow instead of the blue ring, a light blue wash in
 * the frame, and the rotate grabber below the frame, on phone, web and
 * desktop alike. Only the sizes differ: a phone's grabbers are larger (a 16px
 * corner dot, 28 x 10 pills, a 24px rotate dot); elsewhere they keep Survey's
 * desk sizes. Point grabbers (line ends, polygon corners) keep the blue ring.
 */
export const PICK_FRAME_FILL = "rgba(74, 144, 226, 0.16)";
export const HANDLE_EDGE = "rgba(0, 0, 0, 0.16)";
const PICK_SHADOW = (scale: number) => `0 ${scale}px ${4 * scale}px rgba(0,0,0,0.28)`;
const PICK_ROTATE_SHADOW = (scale: number) => `0 ${scale}px ${5 * scale}px rgba(0,0,0,0.25)`;
const PHONE_CORNER_SIZE_PX = 16 + SUITE_FRAME_RING_PX;
const PHONE_PILL_LONG_PX = 28 + SUITE_FRAME_RING_PX;
const PHONE_PILL_SHORT_PX = 10 + SUITE_FRAME_RING_PX;
const PHONE_ROTATE_SIZE_PX = 24 + SUITE_FRAME_RING_PX;

/** Survey svgTransformMath MAX_VISUAL_INVERSE_SCALE, in page points per screen px. */
export const SUITE_MAX_INVERSE_SCALE_PT = 3;

/**
 * The page units per screen pixel used to size annotation grabbers.
 * Survey caps its inverse scale at 3 page points per screen px, so below 33%
 * zoom its grabbers shrink with the page. Walkthru lays a page out at its
 * zoom (one local unit is a screen px at rest), so the same cap reads as
 * 3 * the page's px per point. Without a page size (a photo) it keeps
 * Walkthru's own cap.
 */
export function suiteHandleScale(screenToLocal: number, pxPerPt: number | null): number {
  if (!Number.isFinite(screenToLocal) || screenToLocal <= 0) return 1;
  if (pxPerPt === null || !Number.isFinite(pxPerPt) || pxPerPt <= 0) {
    return clampHandleScale(screenToLocal);
  }
  return Math.min(screenToLocal, SUITE_MAX_INVERSE_SCALE_PT * pxPerPt);
}

/** How a grabber is drawn. Without `suite` everything stays as before. */
export type HandleLook = {
  /** Survey's rings and hit pads. */
  suite?: boolean;
  /**
   * Suite only: the centre-to-centre gap to the nearest other grabber, in
   * handle px (local units / the handle scale), so pads tile instead of
   * overlapping (Survey handleHitPad.js resolveHandleHitPadSize).
   */
  spacingPx?: number;
  /** Suite only: the phone layout's larger grabbers (PHONE_* above). */
  phone?: boolean;
};

/** Survey handleHitPad.js: mouse pad floor, pen pad, finger pad (CSS px). */
export const SUITE_HIT_PAD_MOUSE_PX = 20;
export const SUITE_HIT_PAD_TOUCH_PX = 44;
const SUITE_HIT_PAD_MARGIN_PX = 4;

/**
 * Survey resolveHandleHitPadPageSize, in handle px: a mouse gets the grabber
 * plus 4px each side and never less than 20, a pen 32, a finger 44; each
 * shrinks to the gap to the next grabber but never below the grabber you see.
 */
export function suiteHitPadSize(
  kind: "mouse" | "pen" | "touch",
  floorPx: number,
  spacingPx?: number,
): number {
  const floor = Math.max(0, floorPx);
  const base =
    kind === "touch"
      ? SUITE_HIT_PAD_TOUCH_PX
      : Math.max(
          kind === "pen" ? HANDLE_HIT_PAD_PEN_PX : SUITE_HIT_PAD_MOUSE_PX,
          floor + SUITE_HIT_PAD_MARGIN_PX * 2,
        );
  if (spacingPx === undefined || !Number.isFinite(spacingPx) || spacingPx <= 0) {
    return Math.max(base, floor);
  }
  return Math.max(floor, Math.min(base, spacingPx));
}

/**
 * Survey's pad: one square (corner radius a quarter of its side) or disc,
 * centred on the grabber, per pointer kind. It rides the same CSS variables
 * as the old pad, each the reach past the drawn grabber's edge (negative
 * where the pad is narrower than a pill), plus a corner radius.
 */
function suiteHitPadVars(
  widthPx: number,
  heightPx: number,
  floorPx: number,
  scale: number,
  shape: "square" | "round",
  spacingPx?: number,
): Record<string, string> {
  const vars: Record<string, string> = {};
  const kinds = [
    ["", "mouse"],
    ["coarse-", "touch"],
    ["pen-", "pen"],
  ] as const;
  for (const [prefix, kind] of kinds) {
    const size = suiteHitPadSize(kind, floorPx, spacingPx);
    vars[`--handle-hit-pad-${prefix}x`] = `${((size - widthPx) / 2) * scale}px`;
    vars[`--handle-hit-pad-${prefix}y`] = `${((size - heightPx) / 2) * scale}px`;
    vars[`--handle-hit-radius${prefix ? `-${prefix.slice(0, -1)}` : ""}`] = `${
      (shape === "round" ? size / 2 : size / 4) * scale
    }px`;
  }
  return vars;
}

function lookScale(rawScale: number, look?: HandleLook): number {
  if (!look?.suite) return clampHandleScale(rawScale);
  return Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
}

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

/**
 * A grabber's cursor, also as a variable: with Pan the page's hand is forced on
 * everything over it, and markup-chrome.css puts the grabber's own back.
 */
function ownCursor(cursor: string | undefined): CSSProperties {
  return { cursor, ["--handle-cursor" as string]: cursor };
}

export function cornerHandleStyle(
  point: Point,
  rawScale: number,
  cursor?: string,
  look?: HandleLook,
): CSSProperties {
  const scale = lookScale(rawScale, look);
  const phone = Boolean(look?.suite && look.phone);
  const sizePx = phone ? PHONE_CORNER_SIZE_PX : look?.suite ? SUITE_CORNER_SIZE_PX : CORNER_SIZE_PX;
  const ringPx = look?.suite ? SUITE_FRAME_RING_PX : HANDLE_RING_WIDTH_PX;
  const size = sizePx * scale;
  return {
    position: "absolute",
    left: point.x - size / 2,
    top: point.y - size / 2,
    width: size,
    height: size,
    padding: 0,
    boxSizing: "border-box",
    border: `${ringPx * scale}px solid ${look?.suite ? HANDLE_EDGE : HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    boxShadow: look?.suite ? PICK_SHADOW(scale) : `0 ${scale}px ${3 * scale}px rgba(0,0,0,0.15)`,
    ...ownCursor(cursor),
    touchAction: "none",
    zIndex: 66,
    ...((look?.suite
      ? suiteHitPadVars(sizePx, sizePx, phone ? 16 : HANDLE_RADIUS * 2, scale, "square", look.spacingPx)
      : hitPadVars(4, 4, CORNER_SIZE_PX, CORNER_SIZE_PX, scale)) as CSSProperties),
  };
}

/** Primary point handle (line ends, callout tip/knee, polygon/polyline vertices) with Survey's 1.5px blue ring. */
export function pointHandleStyle(
  point: Point,
  rawScale: number,
  cursor?: string,
  look?: HandleLook & { pad?: "square" | "round" },
): CSSProperties {
  const scale = lookScale(rawScale, look);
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
    ...ownCursor(cursor),
    touchAction: "none",
    zIndex: 66,
    ...((look?.suite
      ? suiteHitPadVars(POINT_SIZE_PX, POINT_SIZE_PX, HANDLE_RADIUS * 2, scale, look.pad ?? "square", look.spacingPx)
      : hitPadVars(4, 4, POINT_SIZE_PX, POINT_SIZE_PX, scale)) as CSSProperties),
  };
}

export function secondaryHandleStyle(
  point: Point,
  rawScale: number,
  cursor?: string,
  look?: HandleLook,
): CSSProperties {
  const scale = lookScale(rawScale, look);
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
    ...ownCursor(cursor),
    touchAction: "none",
    zIndex: 66,
    // Survey sizes the bend handle's pad like a line end's (floor 11px).
    ...((look?.suite
      ? suiteHitPadVars(SECONDARY_SIZE_PX, SECONDARY_SIZE_PX, HANDLE_RADIUS * 2, scale, "square", look.spacingPx)
      : hitPadVars(5.25, 5.25, SECONDARY_SIZE_PX, SECONDARY_SIZE_PX, scale)) as CSSProperties),
  };
}

/** Mid-segment "+" insert-vertex handle matching Survey SVGAnnotationLayer (r = 0.75 * HANDLE_RADIUS, crosshair cursor). */
export function addVertexHandleStyle(
  point: Point,
  rawScale: number,
  look?: HandleLook,
): CSSProperties {
  const scale = lookScale(rawScale, look);
  const sizePx = look?.suite ? SUITE_ADD_VERTEX_SIZE_PX : ADD_VERTEX_SIZE_PX;
  const size = sizePx * scale;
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
    border: `${(look?.suite ? SUITE_FRAME_RING_PX : HANDLE_RING_WIDTH_PX) * scale}px solid ${HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    color: HANDLE_RING,
    ...ownCursor("crosshair"),
    touchAction: "none",
    zIndex: 66,
    // Survey: the "+" catches presses on a disc as big as a corner's pad.
    ...((look?.suite
      ? suiteHitPadVars(sizePx, sizePx, HANDLE_RADIUS * 2, scale, "round", look.spacingPx)
      : hitPadVars(5.5, 5.5, ADD_VERTEX_SIZE_PX, ADD_VERTEX_SIZE_PX, scale)) as CSSProperties),
  };
}

export function AddVertexGlyph({ suite = false }: { suite?: boolean } = {}) {
  if (suite) {
    // Drawn in handle px: the white core is 7.25 across, the arms 1.925 long.
    const core = SUITE_ADD_VERTEX_SIZE_PX - SUITE_FRAME_RING_PX * 2;
    const c = core / 2;
    const at = (value: number) => Math.round(value * 1000) / 1000;
    const arm = SUITE_ADD_VERTEX_ARM_PX;
    return (
      <svg
        viewBox={`0 0 ${core} ${core}`}
        aria-hidden="true"
        data-add-vertex-glyph="suite"
        style={{ width: "100%", height: "100%", display: "block", pointerEvents: "none" }}
        fill="none"
      >
        <path
          d={`M${at(c - arm)} ${c} H${at(c + arm)} M${c} ${at(c - arm)} V${at(c + arm)}`}
          stroke="currentColor"
          strokeWidth={SUITE_FRAME_RING_PX}
          strokeLinecap="butt"
        />
      </svg>
    );
  }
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
  look?: HandleLook,
): CSSProperties {
  const scale = lookScale(rawScale, look);
  const phone = Boolean(look?.suite && look.phone);
  const longPx = phone ? PHONE_PILL_LONG_PX : look?.suite ? SUITE_PILL_LONG_PX : PILL_LONG_PX;
  const shortPx = phone ? PHONE_PILL_SHORT_PX : look?.suite ? SUITE_PILL_SHORT_PX : PILL_SHORT_PX;
  const width = (axis === "h" ? longPx : shortPx) * scale;
  const height = (axis === "h" ? shortPx : longPx) * scale;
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
    border: `${(look?.suite ? SUITE_FRAME_RING_PX : HANDLE_RING_WIDTH_PX) * scale}px solid ${look?.suite ? HANDLE_EDGE : HANDLE_RING}`,
    borderRadius: (shortPx / 2) * scale,
    background: HANDLE_FILL,
    boxShadow: look?.suite ? PICK_SHADOW(scale) : `0 ${2 * scale}px ${4 * scale}px rgba(0,0,0,0.15)`,
    ...ownCursor(cursor ?? (axis === "h" ? "ns-resize" : "ew-resize")),
    touchAction: "none",
    zIndex: 66,
    // Survey: an edge pill shares the corners' square pad.
    ...((look?.suite
      ? suiteHitPadVars(width / scale, height / scale, HANDLE_RADIUS * 2, scale, "square", look.spacingPx)
      : hitPadVars(padX, padY, width / scale, height / scale, scale)) as CSSProperties),
  };
}

export function rotateHandleStyle(
  center: Point,
  rawScale: number,
  look?: HandleLook,
): CSSProperties {
  const scale = lookScale(rawScale, look);
  const phone = Boolean(look?.suite && look.phone);
  const sizePx = phone ? PHONE_ROTATE_SIZE_PX : look?.suite ? SUITE_ROTATE_SIZE_PX : ROTATE_SIZE_PX;
  const size = sizePx * scale;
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
    border: `${(look?.suite ? SUITE_FRAME_RING_PX : HANDLE_RING_WIDTH_PX) * scale}px solid ${look?.suite ? HANDLE_EDGE : HANDLE_RING}`,
    borderRadius: "999px",
    background: HANDLE_FILL,
    color: "#000000",
    boxShadow: look?.suite ? PICK_ROTATE_SHADOW(scale) : `0 ${2 * scale}px ${5 * scale}px rgba(0,0,0,0.1)`,
    ...ownCursor(ROTATE_HANDLE_CURSOR),
    touchAction: "none",
    zIndex: 66,
    // The glyph is 70% of the circle, as Survey draws it.
    ["--rotate-glyph" as string]: `${(phone ? 15 : 14) * scale}px`,
    // Survey caps the rotate pad at the gap to the frame (floor: the 20px dot).
    ...((look?.suite
      ? suiteHitPadVars(sizePx, sizePx, ROTATE_RADIUS * 2, scale, "square", look.spacingPx)
      : hitPadVars(4, 4, ROTATE_SIZE_PX, ROTATE_SIZE_PX, scale)) as CSSProperties),
  };
}

/** Survey's rotate glyph (src/assets/rotate-icon.svg). */
/** The turn arrows; they turn with the frame, as in Survey. */
export function RotateGlyph({ angle = 0 }: { angle?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{
        width: "var(--rotate-glyph)",
        height: "var(--rotate-glyph)",
        pointerEvents: "none",
        transform: angle ? `rotate(${angle}deg)` : undefined,
      }}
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
        zIndex: 66,
      }}
    >
      <SelectionLockBadge x={center} y={center} scale={clamped} />
    </svg>
  );
}
