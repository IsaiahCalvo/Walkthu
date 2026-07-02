"use client";

// SVG selection overlay: dashed bounding box, 4 shadowed corner circles,
// 4 edge pills, and a rotation handle on a connector stem. Ported from
// Survey's SVGSelectionOverlay.jsx (callout/counter special cases dropped).
//
// All handle sizes multiply by sqrt(clamped inverseScale) so they hold a
// constant visual pixel size regardless of zoom. The tier logic keeps the
// RAW inverseScale so crowded handles still hide as you zoom out.

import { memo, type PointerEvent as ReactPointerEvent } from "react";
import { HANDLE_FILL, HANDLE_RING } from "./handle-style";
import { getHandlePositions } from "./selection-bbox";
import {
  getAdaptiveSelectionHandleSpec,
  getSelectionHandleVisualMetrics,
} from "./selection-handle-visibility";
import {
  clampInverseScale,
  getCursorForHandle,
  type BBox,
  type HandleId,
  type ResizeHandleId,
} from "./selection-transform-math";

export type SelectionOverlayProps = {
  bbox: BBox;
  /** Live rotation of the frame in degrees (0 when idle for strokes). */
  angle?: number;
  inverseScale: number;
  onHandlePointerDown?: (
    e: ReactPointerEvent<SVGElement>,
    handleId: HandleId,
  ) => void;
  /** Multi-select union frame renders its dashes softer, like Survey. */
  isGroupSelection?: boolean;
  padding?: number;
  hideHandles?: boolean;
  hideRotationHandle?: boolean;
  /** Hover-intent hook for the rotation input pill. */
  onRotationHandleHover?: (hovered: boolean) => void;
};

const CORNER_HANDLES: ResizeHandleId[] = ["tl", "tr", "bl", "br"];

function SelectionOverlayComponent({
  bbox,
  angle = 0,
  inverseScale,
  onHandlePointerDown,
  isGroupSelection = false,
  padding = 2,
  hideHandles = false,
  hideRotationHandle = false,
  onRotationHandleHover,
}: SelectionOverlayProps) {
  const { left, top, width, height } = bbox;
  const visualInverseScale = clampInverseScale(inverseScale);
  // sqrt curve softens handle sizing at extreme zooms so handles don't
  // balloon at low zoom or vanish at high zoom.
  const is = Math.sqrt(visualInverseScale);
  const handleMetrics = getSelectionHandleVisualMetrics(visualInverseScale);
  const handleSpec = getAdaptiveSelectionHandleSpec({
    bboxWidth: width,
    bboxHeight: height,
    inverseScale,
    padding,
  });
  const visibleResizeHandles = new Set(handleSpec.resizeHandles);
  const baseHandles = getHandlePositions(bbox, padding);
  const handles = {
    ...baseHandles,
    mtr: {
      x: baseHandles.mt.x,
      y: baseHandles.mt.y - handleSpec.rotationOffset,
    },
  };

  const cx = left + width / 2;
  const cy = top + height / 2;

  const boxX = left - padding;
  const boxY = top - padding;
  const boxW = width + padding * 2;
  const boxH = height + padding * 2;

  const cornerShadow = `drop-shadow(0 ${1 * is}px ${3 * is}px rgba(0,0,0,0.15))`;
  const pillShadow = `drop-shadow(0 ${2 * is}px ${4 * is}px rgba(0,0,0,0.15))`;
  const rotationShadow = `drop-shadow(0 ${2 * is}px ${5 * is}px rgba(0,0,0,0.1))`;

  const { hPillW, hPillH, vPillW, vPillH, pillRx } = handleMetrics;

  const handleDown =
    (handleId: HandleId) => (e: ReactPointerEvent<SVGElement>) => {
      e.stopPropagation();
      onHandlePointerDown?.(e, handleId);
    };

  return (
    <g
      data-stroke-selection-overlay=""
      transform={angle ? `rotate(${angle}, ${cx}, ${cy})` : undefined}
      style={{ pointerEvents: "none" }}
    >
      <rect
        x={boxX}
        y={boxY}
        width={boxW}
        height={boxH}
        fill="none"
        stroke={HANDLE_RING}
        strokeOpacity={isGroupSelection ? 0.6 : 1}
        strokeWidth={2}
        strokeDasharray="4,4"
        vectorEffect="non-scaling-stroke"
        style={{ pointerEvents: "none" }}
      />

      {!hideHandles && (
        <>
          {CORNER_HANDLES.filter((id) => visibleResizeHandles.has(id)).map(
            (id) => {
              const pos = handles[id];
              return (
                <circle
                  key={`corner-${id}`}
                  data-resize-handle={id}
                  cx={pos.x}
                  cy={pos.y}
                  r={handleMetrics.cornerR}
                  fill={HANDLE_FILL}
                  stroke={HANDLE_RING}
                  strokeWidth={handleMetrics.cornerStrokeWidth}
                  style={{
                    filter: cornerShadow,
                    cursor: getCursorForHandle(id, angle),
                    pointerEvents: "auto",
                  }}
                  onPointerDown={handleDown(id)}
                />
              );
            },
          )}

          {(["mt", "mb"] as ResizeHandleId[])
            .filter((id) => visibleResizeHandles.has(id))
            .map((id) => {
              const pos = handles[id];
              return (
                <rect
                  key={`pill-${id}`}
                  data-resize-handle={id}
                  x={pos.x - hPillW / 2}
                  y={pos.y - hPillH / 2}
                  width={hPillW}
                  height={hPillH}
                  rx={pillRx}
                  fill={HANDLE_FILL}
                  stroke={HANDLE_RING}
                  strokeWidth={1 * is}
                  style={{
                    filter: pillShadow,
                    cursor: getCursorForHandle(id, angle),
                    pointerEvents: "auto",
                  }}
                  onPointerDown={handleDown(id)}
                />
              );
            })}

          {(["ml", "mr"] as ResizeHandleId[])
            .filter((id) => visibleResizeHandles.has(id))
            .map((id) => {
              const pos = handles[id];
              return (
                <rect
                  key={`pill-${id}`}
                  data-resize-handle={id}
                  x={pos.x - vPillW / 2}
                  y={pos.y - vPillH / 2}
                  width={vPillW}
                  height={vPillH}
                  rx={pillRx}
                  fill={HANDLE_FILL}
                  stroke={HANDLE_RING}
                  strokeWidth={1 * is}
                  style={{
                    filter: pillShadow,
                    cursor: getCursorForHandle(id, angle),
                    pointerEvents: "auto",
                  }}
                  onPointerDown={handleDown(id)}
                />
              );
            })}

          {!hideRotationHandle && (
            <g data-rotation-handle="mtr">
              {/* Connector stem from top-center of the bbox to the handle. */}
              <line
                x1={handles.mt.x}
                y1={handles.mt.y}
                x2={handles.mtr.x}
                y2={handles.mtr.y}
                stroke="#d1d1d1"
                strokeWidth={1 * is}
                style={{ pointerEvents: "none" }}
              />
              <circle
                cx={handles.mtr.x}
                cy={handles.mtr.y}
                r={handleMetrics.rotationR}
                fill={HANDLE_FILL}
                stroke={HANDLE_RING}
                strokeWidth={1 * is}
                style={{
                  filter: rotationShadow,
                  cursor: "crosshair",
                  pointerEvents: "auto",
                }}
                onPointerDown={handleDown("mtr")}
                onPointerEnter={() => onRotationHandleHover?.(true)}
                onPointerLeave={() => onRotationHandleHover?.(false)}
              />
              {/* Inline rotate glyph (circular arrow) — Survey loads an asset
                  file; drawing it keeps the module dependency-free. */}
              <RotateGlyph
                cx={handles.mtr.x}
                cy={handles.mtr.y}
                size={handleMetrics.rotationIconSize}
              />
            </g>
          )}
        </>
      )}
    </g>
  );
}

function RotateGlyph({
  cx,
  cy,
  size,
}: {
  cx: number;
  cy: number;
  size: number;
}) {
  const r = size / 2 - size * 0.08;
  // Open arc from 45° to 315° (gap at top-right) with an arrowhead at the end.
  const startAngle = (-45 * Math.PI) / 180;
  const endAngle = (200 * Math.PI) / 180;
  const sx = cx + r * Math.cos(startAngle);
  const sy = cy + r * Math.sin(startAngle);
  const ex = cx + r * Math.cos(endAngle);
  const ey = cy + r * Math.sin(endAngle);
  const arrow = size * 0.28;
  return (
    <g style={{ pointerEvents: "none" }}>
      <path
        d={`M ${sx} ${sy} A ${r} ${r} 0 1 0 ${ex} ${ey}`}
        fill="none"
        stroke={HANDLE_RING}
        strokeWidth={Math.max(size * 0.12, 0.75)}
        strokeLinecap="round"
      />
      <path
        d={`M ${sx - arrow} ${sy - arrow * 0.2} L ${sx} ${sy} L ${sx + arrow * 0.2} ${sy - arrow}`}
        fill="none"
        stroke={HANDLE_RING}
        strokeWidth={Math.max(size * 0.12, 0.75)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

export const SelectionOverlay = memo(SelectionOverlayComponent);
