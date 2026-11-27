import type { PointerEventHandler, PointerEvent } from "react";
import { GRAB_HANDLE_CURSOR, resizeHandleCursor } from "./handle-cursors";
import {
  cornerHandleStyle,
  edgeHandleStyle,
  secondaryHandleStyle,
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
  captured,
  onStart,
  ...events
}: {
  box: SelectionBBox;
  scale: number;
  angle: number;
  corners: ResizeCorner[];
  edges: boolean;
  captured?: ResizeHandle;
  onStart: (event: PointerEvent<HTMLButtonElement>, key: ResizeHandle) => void;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
}) {
  const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const positions = { ...resizeCornerPoints(box), ...resizeEdgePoints(box) };
  return (Object.keys(positions) as ResizeHandle[]).map((handle) => {
    const edge = handle in edgeLabels ? (handle as ResizeEdge) : null;
    // Removing the active handle would lose pointer capture as the box shrinks.
    if (
      captured !== handle &&
      (edge ? !edges : !corners.includes(handle as ResizeCorner))
    )
      return null;
    const point = turnPoint(positions[handle], center, angle);
    const cursor = resizeHandleCursor(handle, angle);
    return (
      <button
        key={handle}
        type="button"
        aria-label={edge ? edgeLabels[edge] : `Resize stroke ${handle}`}
        data-selection-handle={handle}
        data-tip=""
        className="selection-handle-hit"
        style={
          edge
            ? {
                ...edgeHandleStyle(
                  point,
                  edge === "mt" || edge === "mb" ? "h" : "v",
                  scale,
                  cursor,
                ),
                rotate: angle + "deg",
              }
            : cornerHandleStyle(point, scale, cursor)
        }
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
  onStart,
  ...events
}: {
  kind: keyof typeof pointHandles;
  points: { x: number; y: number }[];
  scale: number;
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
        aria-label={pointHandles[kind][index]![1]}
        className="selection-handle-hit"
        style={
          isSecondary
            ? secondaryHandleStyle(point, scale, GRAB_HANDLE_CURSOR)
            : cornerHandleStyle(point, scale, GRAB_HANDLE_CURSOR)
        }
        {...events}
        onPointerDown={(event) => onStart(event, index)}
      />
    );
  });
}
