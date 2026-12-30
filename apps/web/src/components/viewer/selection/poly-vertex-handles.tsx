import { useCallback, useMemo, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { polySideMidpoint, type EditablePoly } from "../stroke-layer/poly-edit";
import { isBrowserFingerPress, useTouchLongPress, type LongPress } from "../touch-long-press";
import { GRAB_HANDLE_CURSOR } from "./handle-cursors";
import {
  AddVertexGlyph,
  addVertexHandleStyle,
  clampHandleScale,
  HANDLE_FILL,
  HANDLE_RING,
  pointHandleStyle,
} from "./selection-handle-look";

/** How near a side a press counts as on it, screen px (Survey: two corner dots). */
export const POLY_SIDE_REACH_PX = 11;

type HandlePress = ReactPointerEvent<HTMLButtonElement>;

/** Corner and "add corner" handles for one selected polygon or polyline. */
export function PolyVertexHandles({
  poly,
  dragging,
  scale,
  suite = false,
  hideAdd = false,
  focusedIndex,
  onCornerDown,
  onCornerMenu,
  onAddDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: {
  poly: EditablePoly;
  dragging: boolean;
  scale: number;
  /** Nightly "suite-match": Survey's "+", round pads and hover grow. */
  suite?: boolean;
  /** Cmd / Ctrl held (Survey w58): no "+" on the sides. */
  hideAdd?: boolean;
  focusedIndex: number | null;
  onCornerDown: (event: HandlePress, index: number) => void;
  /** Right-click, or a long press by touch, on a corner. */
  onCornerMenu: (point: { x: number; y: number; touch: boolean }, index: number) => void;
  onAddDown: (event: HandlePress, side: number) => void;
  onPointerMove: (event: HandlePress) => void;
  onPointerUp: (event: HandlePress) => void;
  onPointerCancel: (event: HandlePress) => void;
}) {
  const clampedScale = suite ? scale : clampHandleScale(scale);
  // Survey SVGAnnotationLayer: hide "+" when segment length < vHandleR * 6 (33 * scale).
  const minSegmentForAdd = 33 * clampedScale;
  // Survey: a corner's pad (and the "+" disc) shrinks to the shortest side.
  const look = useMemo(() => {
    if (!suite) return undefined;
    let gap = Infinity;
    const count = poly.points.length;
    for (let index = 0; index < count; index += 1) {
      const a = poly.points[index]!;
      const b = poly.points[(index - 1 + count) % count]!;
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (span > 0 && span < gap) gap = span;
    }
    return { suite: true, spacingPx: Number.isFinite(gap) ? gap / clampedScale : undefined };
  }, [clampedScale, poly.points, suite]);
  // iPad Safari sends no contextmenu for a held finger (Survey: long-press on
  // a corner opens Delete point).
  const pressedCornerRef = useRef<number | null>(null);
  const longPress = useTouchLongPress(
    useCallback(
      (press: LongPress) => {
        const index = pressedCornerRef.current;
        if (index !== null) onCornerMenu({ x: press.x, y: press.y, touch: true }, index);
      },
      [onCornerMenu],
    ),
  );
  const sides = poly.kind === "polygon" ? poly.points.length : poly.points.length - 1;
  const passthrough = { onPointerMove, onPointerUp, onPointerCancel };
  return (
    <>
      {Array.from({ length: sides }, (_, side) => {
        const a = poly.points[side]!;
        const b = poly.points[(side + 1) % poly.points.length]!;
        // Short sides get no "+": it would cover the corners. A drag in
        // progress keeps every handle so the pressed one stays mounted.
        const hidden = !dragging && Math.hypot(b.x - a.x, b.y - a.y) < minSegmentForAdd;
        const mid = polySideMidpoint(poly, side);
        return (
          <button
            key={`add-${side}`}
            type="button"
            aria-label={`Add point on side ${side + 1}`}
            data-tip=""
            data-add-vertex={side}
            data-pan-interactive="true"
            data-suite-handle={suite ? "" : undefined}
            className="selection-handle-hit"
            style={{
              ...addVertexHandleStyle(mid, scale, look),
              visibility: hidden || dragging || hideAdd ? "hidden" : "visible",
            }}
            onPointerDown={(event) => onAddDown(event, side)}
            {...passthrough}
          >
            <AddVertexGlyph suite={suite} />
          </button>
        );
      })}
      {poly.points.map((point, index) => (
        <button
          key={`corner-${index}`}
          type="button"
          aria-label={`Move point ${index + 1}`}
          data-tip=""
          data-poly-vertex={index}
          data-pan-interactive="true"
          data-focused={focusedIndex === index ? "true" : undefined}
          data-suite-handle={suite ? "" : undefined}
          className="selection-handle-hit"
          style={{
            ...pointHandleStyle(point, scale, GRAB_HANDLE_CURSOR, look && { ...look, pad: "round" }),
            background: focusedIndex === index ? HANDLE_RING : HANDLE_FILL,
            opacity: dragging ? 0 : undefined,
            zIndex: 67,
          }}
          onPointerDown={(event) => {
            pressedCornerRef.current = index;
            longPress.onPointerDown(event);
            onCornerDown(event, index);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (isBrowserFingerPress(event.nativeEvent)) return;
            longPress.cancelForNativeMenu();
            const pointerType = (event.nativeEvent as PointerEvent).pointerType;
            onCornerMenu(
              {
                x: event.clientX,
                y: event.clientY,
                touch: pointerType === "touch" || pointerType === "pen",
              },
              index,
            );
          }}
          {...passthrough}
        />
      ))}
    </>
  );
}
