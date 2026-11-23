import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { RestackMove } from "@/lib/annotation-mutation";
import { getMarkupPageSize } from "../markups/markups-store";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";
import { marksBounds, shiftMark } from "./mark-clipboard";

/**
 * Survey's keys for picked marks (utils/annotationFamilyRules.js and the
 * shortcuts sheet): arrow keys nudge, Cmd/Ctrl + brackets change the draw
 * order.
 */

export const NUDGE_STEP_PT = 1;
export const NUDGE_STEP_LARGE_PT = 10;
/** A burst saves this long after its last arrow key is let go. */
export const NUDGE_IDLE_COMMIT_MS = 400;
/** ...or this long after its last key-down, if the key-up never came. */
export const NUDGE_HELD_GRACE_MS = 2500;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export const isArrowKey = (key: string) => Object.hasOwn(ARROWS, key);

type KeyLike = {
  key: string;
  code?: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
};

/** Points to move for an arrow key: 1, or 10 with Shift. Null for other keys. */
export function nudgeDeltaForKey(event: KeyLike) {
  if (!isArrowKey(event.key)) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const step = event.shiftKey ? NUDGE_STEP_LARGE_PT : NUDGE_STEP_PT;
  const [ux, uy] = ARROWS[event.key]!;
  return { dx: ux * step, dy: uy * step };
}

/** Cmd/Ctrl + ] forward, + [ backward; with Shift, to the front or back. */
export function restackKeyMove(event: KeyLike): RestackMove | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const right = event.code === "BracketRight" || event.key === "]" || event.key === "}";
  const left = event.code === "BracketLeft" || event.key === "[" || event.key === "{";
  if (right) return event.shiftKey ? "front" : "forward";
  if (left) return event.shiftKey ? "back" : "backward";
  return null;
}

/**
 * Where nudged marks land: each page's marks move together by the nudge in
 * points, cut short at the page edge so the group stays whole.
 */
export function nudgedStrokes<
  T extends { id: string; floor_id: string | null; pageIndex: number; stroke: AnnotationStroke },
>(
  marks: readonly T[],
  nudge: { dxPt: number; dyPt: number },
  pageKeyOf: (mark: T) => string,
): Map<string, AnnotationStroke> {
  const byPage = new Map<string, T[]>();
  for (const mark of marks) {
    const key = pageKeyOf(mark);
    byPage.set(key, [...(byPage.get(key) ?? []), mark]);
  }
  const moved = new Map<string, AnnotationStroke>();
  for (const [pageKey, group] of byPage) {
    const size = getMarkupPageSize(pageKey) ?? { width: 612, height: 792 };
    const bounds = marksBounds(group.map((mark) => mark.stroke as CanonicalAnnotationStroke));
    if (!bounds || !(size.width > 0) || !(size.height > 0)) continue;
    const dx = Math.max(-bounds.left, Math.min(1 - bounds.right, nudge.dxPt / size.width));
    const dy = Math.max(-bounds.top, Math.min(1 - bounds.bottom, nudge.dyPt / size.height));
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) continue;
    for (const mark of group) {
      const stroke = shiftMark(mark.stroke as CanonicalAnnotationStroke, dx, dy);
      if (stroke) moved.set(mark.id, stroke as AnnotationStroke);
    }
  }
  return moved;
}
