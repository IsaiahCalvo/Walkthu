import type { PointerEventHandler, PointerEvent } from "react";
import { GRAB_HANDLE_CURSOR, resizeHandleCursor } from "./handle-cursors";
import {
  cornerHandleStyle,
  edgeHandleStyle,
  pointHandleStyle,
  secondaryHandleStyle,
  type HandleLook,
} from "./selection-handle-look";
import { turnPoint } from "./rotation";
import type { SelectionBBox } from "./stroke-selection-model";
import {
  resizeCornerPoints,
  resizeEdgePoints,
  type ResizeCorner,
  type ResizeEdge,
  type ResizeHandle,
} from "./stroke-transform-interaction";

const edgeLabels: Record<ResizeEdge, string> = {
  mt: "Stretch top",
  mb: "Stretch bottom",
  ml: "Stretch left",
  mr: "Stretch right",
};

export function StrokeResizeHandles({
  box,
  scale,
  angle,
  corners,
  edges,
  edgeHandleShape = "pill",
  edgeDotOutset = { x: 0, y: 0 },
  loneOutset = 0,
  captured,
  look,
  hidden = false,
  onStart,
  ...events
}: {
  box: SelectionBBox;
  scale: number;
  angle: number;
  corners: ResizeCorner[];
  edges: boolean;
  edgeHandleShape?: "pill" | "dot";
  edgeDotOutset?: { x: number; y: number };
  /** Moves a small mark's one grabber (bottom right) out from its corner. */
  loneOutset?: number;
  captured?: ResizeHandle;
  look?: HandleLook;
  /**
   * Survey's rule 11: while the mark is moved, resized or turned the
   * grabbers step out of sight. Opacity only, so the held one keeps its
   * pointer capture.
   */
  hidden?: boolean;
  onStart: (event: PointerEvent<HTMLButtonElement>, key: ResizeHandle) => void;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
}) {
  const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const positions = { ...resizeCornerPoints(box), ...resizeEdgePoints(box) };
  const edgeAsDot = edgeHandleShape === "dot";
  return (Object.keys(positions) as ResizeHandle[]).map((handle) => {
    const edge = handle in edgeLabels ? (handle as ResizeEdge) : null;
    // Removing the active handle would lose pointer capture as the box shrinks.
    if (
      captured !== handle &&
      (edge ? !edges : !corners.includes(handle as ResizeCorner))
    )
      return null;
    let unrotated = positions[handle];
    if (handle === "br") unrotated = { x: unrotated.x + loneOutset, y: unrotated.y + loneOutset };
    if (edge && edgeAsDot) {
      if (edge === "mt") unrotated = { x: unrotated.x, y: unrotated.y - edgeDotOutset.y };
      else if (edge === "mb") unrotated = { x: unrotated.x, y: unrotated.y + edgeDotOutset.y };
      else if (edge === "ml") unrotated = { x: unrotated.x - edgeDotOutset.x, y: unrotated.y };
      else if (edge === "mr") unrotated = { x: unrotated.x + edgeDotOutset.x, y: unrotated.y };
    }
    const point = turnPoint(unrotated, center, angle);
    const cursor = resizeHandleCursor(handle, angle);
    return (
      <button
        key={handle}
        type="button"
        aria-label={edge ? edgeLabels[edge] : `Resize stroke ${handle}`}
        data-selection-handle={handle}
        data-pan-interactive="true"
        data-edge-handle-shape={edge && edgeAsDot ? "dot" : undefined}
        data-tip=""
        data-suite-handle={look?.suite ? "" : undefined}
        className="selection-handle-hit"
        style={{
          ...(edge && !edgeAsDot
            ? {
                ...edgeHandleStyle(
                  point,
                  edge === "mt" || edge === "mb" ? "h" : "v",
                  scale,
                  cursor,
                  look,
                ),
                rotate: angle + "deg",
              }
            : cornerHandleStyle(point, scale, cursor, look)),
          ...(hidden ? { opacity: 0 } : null),
        }}
        {...events}
        onPointerDown={(event) => onStart(event, handle)}
      />
    );
  });
}

const pointHandles = {
  line: [["p1", "Move line start"], ["p2", "Move line end"], ["midpoint", "Drag to bend"]],
  callout: [["tip", "Move callout arrow"], ["knee", "Move callout knee"]],
} as const;

export function StrokePointHandles({
  kind,
  points,
  scale,
  look,
  hidden = false,
  onStart,
  ...events
}: {
  kind: keyof typeof pointHandles;
  points: { x: number; y: number }[];
  scale: number;
  look?: HandleLook;
  /** Opacity 0 while the mark is held (Survey hides a callout's handles then). */
  hidden?: boolean;
  onStart: (event: PointerEvent<HTMLButtonElement>, index: number) => void;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
}) {
  return points.map((point, index) => {
    const handleId = pointHandles[kind][index]![0];
    const isSecondary = kind === "line" && handleId === "midpoint";
    return (
      <button
        key={index}
        type="button"
        data-selection-handle={handleId}
        data-pan-interactive="true"
        aria-label={pointHandles[kind][index]![1]}
        data-tip=""
        className="selection-handle-hit"
        style={{
          ...(isSecondary
            ? secondaryHandleStyle(point, scale, GRAB_HANDLE_CURSOR, look)
            : pointHandleStyle(point, scale, GRAB_HANDLE_CURSOR, {
                ...look,
                // Survey: a line's grabbers have square pads, a callout's discs.
                pad: kind === "callout" ? "round" : "square",
              })),
          ...(hidden ? { opacity: 0 } : null),
        }}
        {...events}
        onPointerDown={(event) => onStart(event, index)}
      />
    );
  });
}
