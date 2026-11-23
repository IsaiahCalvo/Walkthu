import { visibleGeometry, type CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { markBounds } from "../stroke-layer/mark-clipboard";

/** Survey's hover glow: the selection blue at 40%, behind the mark. */
export const HOVER_GLOW_COLOR = "#4a90e2";
export const HOVER_GLOW_OPACITY = 0.4;
/** Survey: max(6, width + 4) in points; marks here are in page px (0.75 pt). */
const GLOW_MIN_PX = 8;
const GLOW_EXTRA_PX = 16 / 3;

const pointsAttr = (points: ReadonlyArray<{ xPct: number; yPct: number }>, w: number, h: number) =>
  points.map((point) => `${point.xPct * w},${point.yPct * h}`).join(" ");

export function MarkHoverGlow({
  stroke,
  pageWidth,
  pageHeight,
  screenToLocal,
}: {
  stroke: CanonicalAnnotationStroke;
  pageWidth: number;
  pageHeight: number;
  screenToLocal: number;
}) {
  const geometry = visibleGeometry(stroke);
  const boxed = Boolean(stroke.text || stroke.image || stroke.measure || stroke.textMarkup);
  if (!boxed && geometry?.type === "centerline") {
    const width = Math.max(GLOW_MIN_PX, stroke.widthPx + GLOW_EXTRA_PX);
    const closed = stroke.shape?.kind === "rect" || stroke.shape?.kind === "polygon";
    return (
      <g data-mark-hover-glow="" opacity={HOVER_GLOW_OPACITY} pointerEvents="none">
        {geometry.segments.map((segment, index) =>
          closed ? (
            <polygon
              key={index}
              points={pointsAttr(segment, pageWidth, pageHeight)}
              fill="none"
              stroke={HOVER_GLOW_COLOR}
              strokeWidth={width}
              strokeLinejoin="miter"
            />
          ) : (
            <polyline
              key={index}
              points={pointsAttr(segment, pageWidth, pageHeight)}
              fill="none"
              stroke={HOVER_GLOW_COLOR}
              strokeWidth={width}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
        )}
      </g>
    );
  }
  if (!boxed && geometry?.type === "outline") {
    // Pen ink is a filled outline: the glow is its rim plus a light body.
    const d = geometry.polygons
      .flatMap((polygon) =>
        polygon.map(
          (ring) =>
            `M${ring.map((point) => `${point.xPct * pageWidth},${point.yPct * pageHeight}`).join("L")}Z`,
        ),
      )
      .join("");
    return (
      <g data-mark-hover-glow="" opacity={HOVER_GLOW_OPACITY} pointerEvents="none">
        <path
          d={d}
          fill={HOVER_GLOW_COLOR}
          fillOpacity={0.3}
          fillRule="evenodd"
          stroke={HOVER_GLOW_COLOR}
          strokeWidth={GLOW_MIN_PX * 0.75}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  const bounds = markBounds(stroke);
  if (!bounds) return null;
  const pad = 2 * screenToLocal;
  return (
    <rect
      data-mark-hover-glow=""
      x={bounds.left * pageWidth - pad}
      y={bounds.top * pageHeight - pad}
      width={(bounds.right - bounds.left) * pageWidth + 2 * pad}
      height={(bounds.bottom - bounds.top) * pageHeight + 2 * pad}
      fill="none"
      stroke={HOVER_GLOW_COLOR}
      strokeOpacity={HOVER_GLOW_OPACITY}
      strokeWidth={GLOW_MIN_PX * 0.75}
      pointerEvents="none"
    />
  );
}
