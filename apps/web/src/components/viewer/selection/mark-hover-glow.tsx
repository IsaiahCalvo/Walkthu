import { counterDrawing } from "@/lib/counter-marks";
import { pathArrowheads } from "@/lib/markup-geometry/arrowheads";
import { markupLinePlacement, squigglyPoints } from "@/lib/text-markup";
import { measurePill, pillUnit } from "../stroke-layer/measure-marks";
import { savedMeasureMark, strokeDimension } from "../stroke-layer/measured-mark";
import { visibleGeometry, type CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { withFittedTextBoxHeight } from "../stroke-layer/text-box-layout";
import { markBounds } from "../stroke-layer/mark-clipboard";
import { cloudSvgPath, hasArrowheads } from "../stroke-layer/shape-decor";

/** Survey's hover glow: the selection blue at 40%, behind the mark. */
export const HOVER_GLOW_COLOR = "#4a90e2";
export const HOVER_GLOW_OPACITY = 0.4;
/** Survey: max(6, width + 4) in points; marks here are in page px (0.75 pt). */
export const GLOW_MIN_PX = 8;
export const GLOW_EXTRA_PX = 16 / 3;
/** On an arrow's head, Survey: max(3, width + 2) in points. */
const HEAD_GLOW_MIN_PX = 4;
const HEAD_GLOW_EXTRA_PX = 8 / 3;
const TEXT_MARKUP_HIT_PAD_PX = 3;

const pointsAttr = (points: ReadonlyArray<{ xPct: number; yPct: number }>, w: number, h: number) =>
  points.map((point) => `${point.xPct * w},${point.yPct * h}`).join(" ");

type TextMarkupCandidate = {
  id: string;
  stroke: Pick<CanonicalAnnotationStroke, "textMarkup">;
};

/**
 * Hit-tests a normalized page point `(u, v)` against each text-markup annotation's
 * exact word-run quads (never a fat multi-line bounding box) so hovering highlighted,
 * underlined, struck-through, or squiggled text in Text Selection mode shows hover
 * feedback without blocking native text selection.
 */
export function findHoveredTextMarkupId({
  annotations,
  u,
  v,
  pageWidth,
  pageHeight,
  screenToLocal = 1,
}: {
  annotations: ReadonlyArray<TextMarkupCandidate>;
  u: number;
  v: number;
  pageWidth: number;
  pageHeight: number;
  screenToLocal?: number;
}): string | null {
  if (
    !Number.isFinite(u) ||
    !Number.isFinite(v) ||
    !(pageWidth > 0) ||
    !(pageHeight > 0)
  ) {
    return null;
  }
  const px = u * pageWidth;
  const py = v * pageHeight;
  const pad = TEXT_MARKUP_HIT_PAD_PX * (Number.isFinite(screenToLocal) && screenToLocal > 0 ? screenToLocal : 1);
  // Check topmost (last rendered) annotations first.
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const candidate = annotations[i];
    const quads = candidate?.stroke.textMarkup?.quads;
    if (!quads || quads.length === 0) continue;
    for (const quad of quads) {
      if (!quad || quad.length < 4) continue;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of quad) {
        const x = pt.xPct * pageWidth;
        const y = pt.yPct * pageHeight;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      if (
        px >= minX - pad &&
        px <= maxX + pad &&
        py >= minY - pad &&
        py <= maxY + pad
      ) {
        return candidate.id;
      }
    }
  }
  return null;
}

export function MarkHoverGlow({
  stroke,
  pageWidth,
  pageHeight,
  screenToLocal,
  cloudUnitScale = 1,
  selected = false,
}: {
  stroke: CanonicalAnnotationStroke;
  pageWidth: number;
  pageHeight: number;
  screenToLocal: number;
  cloudUnitScale?: number;
  selected?: boolean;
}) {
  if (stroke.textMarkup) {
    const { kind, quads } = stroke.textMarkup;
    if (!quads.length) return null;
    const line = markupLinePlacement(kind);
    if (!line) {
      return (
        <g
          data-mark-hover-glow=""
          data-hover-glow={`text-markup-${kind}`}
          pointerEvents="none"
        >
          {quads.map((quad, index) => {
            const left = quad[0].xPct * pageWidth;
            const top = quad[0].yPct * pageHeight;
            const width = Math.max(1, (quad[1].xPct - quad[0].xPct) * pageWidth);
            const height = Math.max(1, (quad[2].yPct - quad[0].yPct) * pageHeight);
            return (
              <rect
                key={index}
                x={left}
                y={top}
                width={width}
                height={height}
                fill="none"
                stroke={HOVER_GLOW_COLOR}
                strokeOpacity={selected ? 0.7 : 0.55}
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            );
          })}
        </g>
      );
    }
    return (
      <g
        data-mark-hover-glow=""
        data-hover-glow={`text-markup-${kind}`}
        pointerEvents="none"
      >
        {quads.map((quad, index) => {
          const left = quad[0].xPct * pageWidth;
          const top = quad[0].yPct * pageHeight;
          const width = Math.max(1, (quad[1].xPct - quad[0].xPct) * pageWidth);
          const height = Math.max(1, (quad[2].yPct - quad[0].yPct) * pageHeight);
          const thickness = Math.max(1, height * line.thickness);
          const y = top + height * line.at;
          const glowWidth = Math.max(4.5, thickness + 3.5);
          if (kind === "squiggly") {
            const points = squigglyPoints(
              { x: left, y },
              { x: left + width, y },
              { x: 0, y: Math.max(2, height * 0.12) },
              Math.max(2, height * 0.18),
            );
            return (
              <polyline
                key={index}
                points={points.map((point) => `${point.x},${point.y}`).join(" ")}
                fill="none"
                stroke={HOVER_GLOW_COLOR}
                strokeOpacity={selected ? 0.6 : 0.45}
                strokeWidth={glowWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          return (
            <line
              key={index}
              x1={left}
              y1={y}
              x2={left + width}
              y2={y}
              stroke={HOVER_GLOW_COLOR}
              strokeOpacity={selected ? 0.6 : 0.45}
              strokeWidth={glowWidth}
              strokeLinecap="round"
            />
          );
        })}
      </g>
    );
  }
  const pin = stroke.counter ? counterDrawing(stroke, { width: pageWidth, height: pageHeight }) : null;
  if (pin) {
    return (
      <g data-mark-hover-glow="" data-hover-glow="counter" opacity={HOVER_GLOW_OPACITY} pointerEvents="none">
        <path
          d={pin.pathD}
          fill="none"
          stroke={HOVER_GLOW_COLOR}
          strokeWidth={Math.max(GLOW_MIN_PX, GLOW_EXTRA_PX)}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  const fittedStroke = withFittedTextBoxHeight(stroke, pageWidth, pageHeight);
  const geometry = visibleGeometry(fittedStroke);
  const boxed = Boolean(fittedStroke.text || fittedStroke.image);
  if (!boxed && geometry?.type === "centerline") {
    const width = Math.max(GLOW_MIN_PX, stroke.widthPx + GLOW_EXTRA_PX);
    const cloud = cloudSvgPath(stroke, pageWidth, pageHeight, cloudUnitScale);
    if (cloud) {
      return (
        <g data-mark-hover-glow="" data-hover-glow="cloud" opacity={HOVER_GLOW_OPACITY} pointerEvents="none">
          <path
            d={cloud}
            fill="none"
            stroke={HOVER_GLOW_COLOR}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }
    const measured = geometry.segments[0];
    const size = { width: pageWidth / cloudUnitScale, height: pageHeight / cloudUnitScale };
    if (stroke.measure?.kind === "length") {
      // A Length glows along its dimension line, not between its two points.
      const line = strokeDimension(stroke, size, pageWidth);
      if (line) {
        const { a, b, extensions } = line.layout.geo;
        return (
          <g data-mark-hover-glow="" data-hover-glow="dimension" opacity={HOVER_GLOW_OPACITY} pointerEvents="none">
            <path
              d={[[a, b], ...extensions]
                .map(([p, q]) => `M ${p!.x * cloudUnitScale} ${p!.y * cloudUnitScale} L ${q!.x * cloudUnitScale} ${q!.y * cloudUnitScale}`)
                .join(" ")}
              fill="none"
              stroke={HOVER_GLOW_COLOR}
              strokeWidth={width}
              strokeLinecap="round"
            />
          </g>
        );
      }
    }
    const closed = stroke.shape?.kind === "rect" || stroke.shape?.kind === "polygon";
    const heads = measured && hasArrowheads(stroke)
      ? pathArrowheads(
          measured.map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight })),
          stroke.shape?.startArrowheadStyle,
          stroke.shape?.arrowheadStyle,
          stroke.widthPx,
        )
      : [];
    const headWidth = Math.max(HEAD_GLOW_MIN_PX, stroke.widthPx + HEAD_GLOW_EXTRA_PX);
    // A measurement's reading is outlined with its line.
    const reading = savedMeasureMark(stroke, size, pageWidth);
    const pill = reading ? measurePill(reading, size, cloudUnitScale, screenToLocal) : null;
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
        {pill ? (
          <rect
            data-hover-glow="measure-label"
            x={pill.cx - pill.width / 2}
            y={pill.cy - pill.height / 2}
            width={pill.width}
            height={pill.height}
            rx={pill.radius}
            transform={`scale(${cloudUnitScale})${pill.angle ? ` rotate(${pill.angle} ${pill.cx} ${pill.cy})` : ""}`}
            fill="none"
            stroke={HOVER_GLOW_COLOR}
            strokeWidth={pill.fontSize / 12 + 4 * pillUnit(cloudUnitScale, screenToLocal)}
          />
        ) : null}
        {heads.map((part, index) =>
          part.type === "circle" ? (
            <circle key={`head-${index}`} cx={part.cx} cy={part.cy} r={part.r} fill="none" stroke={HOVER_GLOW_COLOR} strokeWidth={headWidth} />
          ) : (
            <path
              key={`head-${index}`}
              data-hover-glow="arrowhead"
              d={`M${part.points.map(({ x, y }) => `${x} ${y}`).join("L")}${part.closed ? "Z" : ""}`}
              fill="none"
              stroke={HOVER_GLOW_COLOR}
              strokeWidth={headWidth}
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
  if (stroke.text?.kind === "callout" && geometry?.type === "centerline" && geometry.segments[0]?.length) {
    const boxSeg = geometry.segments[0];
    const leaderSeg = geometry.segments[1];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of boxSeg) {
      const x = pt.xPct * pageWidth;
      const y = pt.yPct * pageHeight;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    const pad = 2 * screenToLocal;
    const leaderWidth = Math.max(GLOW_MIN_PX, stroke.widthPx + GLOW_EXTRA_PX);
    return (
      <g data-mark-hover-glow="" data-hover-glow="callout" opacity={HOVER_GLOW_OPACITY} pointerEvents="none">
        {leaderSeg && leaderSeg.length >= 2 ? (
          <polyline
            points={pointsAttr(leaderSeg, pageWidth, pageHeight)}
            fill="none"
            stroke={HOVER_GLOW_COLOR}
            strokeWidth={leaderWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        <rect
          x={minX - pad}
          y={minY - pad}
          width={Math.max(1, maxX - minX) + 2 * pad}
          height={Math.max(1, maxY - minY) + 2 * pad}
          rx={3}
          fill="none"
          stroke={HOVER_GLOW_COLOR}
          strokeWidth={GLOW_MIN_PX * 0.75}
        />
      </g>
    );
  }
  const bounds = markBounds(fittedStroke);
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
