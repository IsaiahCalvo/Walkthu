import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { RestackMove } from "@/lib/annotation-mutation";
import { getMarkupPageSize } from "../markups/markups-store";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";
import type { CanvasMenuAction } from "../canvas-context-menu";
import { marksBounds, shiftMark, shortcutModifier } from "./mark-clipboard";
import { clampPickMove, unionPickBox, type PickBox } from "../selection/pick-move";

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

/**
 * Focused controls that move with the arrow keys keep them from the nudge. The
 * bar over a pick has none of its own, so its buttons leave the arrows to the
 * pick (Survey); a card or menu opened from it still keeps them.
 */
export function ownsArrowKeys(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  const owner = target.closest(
    '[role="menu"],[role="menuitem"],[role="listbox"],[role="option"],[role="slider"],[role="tablist"],[role="tab"],[role="radiogroup"],[role="radio"],[role="toolbar"],[role="dialog"],[role="tree"],[role="grid"]',
  );
  return owner !== null && !owner.matches("[data-selection-quick-bar]");
}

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
 * Survey's turn and scale keys (selectionProperties.js turnScaleKeyStep,
 * Drawboard's Ctrl + arrows): with one mark picked, Cmd/Ctrl + Left / Right
 * turn it 1° (5° with Shift) and Cmd/Ctrl + Up / Down make it 10% bigger or
 * smaller. Each press is one save.
 */
export const KEY_TURN_STEP_DEG = 1;
export const KEY_TURN_STEP_LARGE_DEG = 5;
export const KEY_SCALE_STEP = 1.1;
export type TurnScaleStep = { op: "turn"; by: number } | { op: "scale"; factor: number };
export function turnScaleKeyStep(event: KeyLike): TurnScaleStep | null {
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;
  const turn = event.shiftKey ? KEY_TURN_STEP_LARGE_DEG : KEY_TURN_STEP_DEG;
  switch (event.key) {
    case "ArrowLeft":
      return { op: "turn", by: -turn };
    case "ArrowRight":
      return { op: "turn", by: turn };
    case "ArrowUp":
      return event.shiftKey ? null : { op: "scale", factor: KEY_SCALE_STEP };
    case "ArrowDown":
      return event.shiftKey ? null : { op: "scale", factor: 1 / KEY_SCALE_STEP };
    default:
      return null;
  }
}

/** A nudge in points as page fractions, cut short so the box stays on its page. */
export function nudgeShift(pageKey: string, box: PickBox | null, nudge: { dxPt: number; dyPt: number }) {
  const size = getMarkupPageSize(pageKey) ?? { width: 612, height: 792 };
  if (!box || !(size.width > 0) || !(size.height > 0)) return null;
  const { dx, dy } = clampPickMove(box, nudge.dxPt / size.width, nudge.dyPt / size.height);
  return Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9 ? null : { dx, dy };
}

/**
 * Where nudged marks land: each page's marks move together by the nudge in
 * points, cut short at the page edge so the group stays whole. The Nodes
 * picked with them (their box per page) count as part of the group.
 */
export function nudgedStrokes<
  T extends { id: string; floor_id: string | null; pageIndex: number; stroke: AnnotationStroke },
>(
  marks: readonly T[],
  nudge: { dxPt: number; dyPt: number },
  pageKeyOf: (mark: T) => string,
  nodeBoxes?: ReadonlyMap<string, PickBox>,
): Map<string, AnnotationStroke> {
  const moved = new Map<string, AnnotationStroke>();
  for (const [pageKey, group] of marksByPage(marks, pageKeyOf)) {
    const shift = nudgeShift(pageKey, unionPickBox([marksBox(group), nodeBoxes?.get(pageKey)]), nudge);
    if (!shift) continue;
    for (const mark of group) {
      const stroke = shiftMark(mark.stroke as CanonicalAnnotationStroke, shift.dx, shift.dy);
      if (stroke) moved.set(mark.id, stroke as AnnotationStroke);
    }
  }
  return moved;
}

export function marksByPage<T>(marks: readonly T[], pageKeyOf: (mark: T) => string) {
  const byPage = new Map<string, T[]>();
  for (const mark of marks) {
    const key = pageKeyOf(mark);
    byPage.set(key, [...(byPage.get(key) ?? []), mark]);
  }
  return byPage;
}

export const marksBox = (marks: readonly { stroke: AnnotationStroke }[]) =>
  marksBounds(marks.map((mark) => mark.stroke as CanonicalAnnotationStroke));

/** True when the boxes of two marks touch: "forward" and "backward" step past such a mark (Survey). */
export function marksOverlap(a: { stroke: AnnotationStroke }, b: { stroke: AnnotationStroke }): boolean {
  const one = marksBox([a]);
  const two = marksBox([b]);
  if (!one || !two) return false;
  return one.left <= two.right && two.left <= one.right && one.top <= two.bottom && two.top <= one.bottom;
}

/** Arrange ▸ for drawn marks: Drawboard's four rows and keys, as on imported shapes. */
export function arrangeStackItems({ can, run }: {
  can: (move: RestackMove) => boolean;
  run: (command: RestackMove) => void;
}): CanvasMenuAction[] {
  const mod = shortcutModifier();
  return [
    { label: "Bring to front", shortcut: mod + "Shift+]", disabled: !can("front"), onSelect: () => run("front") },
    { label: "Bring forward", shortcut: mod + "]", disabled: !can("forward"), onSelect: () => run("forward") },
    { label: "Send backward", shortcut: mod + "[", disabled: !can("backward"), onSelect: () => run("backward") },
    { label: "Send to back", shortcut: mod + "Shift+[", disabled: !can("back"), onSelect: () => run("back") },
  ];
}
