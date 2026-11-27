/**
 * Survey-exact selection handle cursors (ported from Survey src/utils/handleCursors.js).
 *
 * - Resize handles (corners and edge midpoints) show a black double-headed arrow
 *   with a white outline rotated to the exact screen pull angle (handle angle + mark rotation).
 * - Point handles (line ends, curve bend, callout tip/knee, polygon vertices) and
 *   the rotation handle show the pointing hand (`pointer`).
 */

export const GRAB_HANDLE_CURSOR = "pointer";
export const ROTATE_HANDLE_CURSOR = "pointer";

const RESIZE_HANDLE_ANGLE: Record<string, number> = {
  mr: 0,
  br: 45,
  mb: 90,
  bl: 135,
  ml: 180,
  tl: 225,
  mt: 270,
  tr: 315,
};

const COMPASS_TO_HANDLE: Record<string, string> = {
  e: "mr",
  se: "br",
  s: "mb",
  sw: "bl",
  w: "ml",
  nw: "tl",
  n: "mt",
  ne: "tr",
};

const CURSOR_SIZE = 18;
const cursorCache = new Map<string, string>();
const ARROW_PATH =
  "M3 15H27M3 15L8.5 10M3 15L8.5 20M27 15L21.5 10M27 15L21.5 20";

function arrowSvg(angle: number): string {
  const stroke = (color: string, width: number) =>
    `<path d='${ARROW_PATH}' stroke='${color}' stroke-width='${width}' stroke-linecap='round' stroke-linejoin='round' fill='none' transform='rotate(${angle} 15 15)'/>`;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${CURSOR_SIZE}' height='${CURSOR_SIZE}' viewBox='0 0 30 30'>${stroke("white", 6)}${stroke("black", 2.5)}</svg>`;
}

function fallbackResizeKeyword(angleDeg: number): string {
  const normalized = ((Math.round(angleDeg) % 180) + 180) % 180;
  if (normalized < 22.5 || normalized >= 157.5) return "ew-resize";
  if (normalized < 67.5) return "nwse-resize";
  if (normalized < 112.5) return "ns-resize";
  return "nesw-resize";
}

export function resizeArrowCursor(angleDeg: number, fallback?: string): string {
  const raw = Number(angleDeg);
  const folded = Number.isFinite(raw) ? ((Math.round(raw) % 180) + 180) % 180 : 0;
  const resolvedFallback = fallback ?? fallbackResizeKeyword(folded);
  const key = `${folded}|${resolvedFallback}`;
  let cursor = cursorCache.get(key);
  if (!cursor) {
    const half = CURSOR_SIZE / 2;
    cursor = `url("data:image/svg+xml,${encodeURIComponent(arrowSvg(folded))}") ${half} ${half}, ${resolvedFallback}`;
    cursorCache.set(key, cursor);
  }
  return cursor;
}

/**
 * Returns the angle-aware CSS cursor for any resize/rotate handle id
 * (`tl`/`mt`/`tr`/`mr`/`br`/`mb`/`bl`/`ml`, compass `n`/`ne`..., or imported `resize-nw`...).
 */
export function resizeHandleCursor(handleId: string, rotationDeg = 0): string {
  if (handleId === "mtr" || handleId === "rotate") return ROTATE_HANDLE_CURSOR;
  const stripped = handleId.startsWith("resize-") ? handleId.slice(7) : handleId;
  const id = COMPASS_TO_HANDLE[stripped] ?? stripped;
  const base = RESIZE_HANDLE_ANGLE[id];
  if (base === undefined) return "default";
  const rotation = Number(rotationDeg) || 0;
  return resizeArrowCursor(base + rotation);
}
