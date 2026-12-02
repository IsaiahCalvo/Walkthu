/** How far a finger or mouse may drift and still count as a tap, in screen px. */
export const ERASER_TAP_SLOP_PX = 8;

export function isEraserTap(
  start: { x: number; y: number },
  endX: number,
  endY: number,
): boolean {
  return Math.hypot(endX - start.x, endY - start.y) <= ERASER_TAP_SLOP_PX;
}

/** The Node drawn at a screen point, even when a drawing layer covers it. */
export function nodeUnderPoint(clientX: number, clientY: number): HTMLElement | null {
  if (typeof document === "undefined" || typeof document.elementsFromPoint !== "function") {
    return null;
  }
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const node = el.closest<HTMLElement>("[data-pin-id]");
    if (node) return node;
  }
  return null;
}
