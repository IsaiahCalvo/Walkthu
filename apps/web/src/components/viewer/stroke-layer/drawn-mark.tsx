import { cloneElement, type ReactElement, type SVGProps } from "react";
import { createPortal } from "react-dom";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { DEFAULT_LAYER_ID } from "@/lib/annotation-layers";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { imageMatrix } from "@/lib/inserted-image";
import { dashCap, isClosedShape, lineDashPx } from "@/lib/line-dash";
import { calloutHeadParts, calloutHeadStroke, calloutLeaderBody } from "@/lib/markup-geometry/arrowheads";
import { HATCH_LINE_WIDTH_PT } from "@/lib/markup-geometry/hatch";
import { variableWidthPreviewD } from "@/lib/markup-geometry/pen-types";
import { stampLayout } from "@/lib/stamp-layout";
import { markFontVars, textBoxFrame, textBoxPaddingPx, textBoxPaddingYPx, textFormatStyle, textLineHeight, textVerticalStyle } from "@/lib/text-format";
import {
  REDACTION_OUTLINE,
  screenHighlightOpacity,
  solidHighlightGroups,
  textMarkupBoxes,
  textMarkupDrawing,
  textMarkupPathData,
  textTurnOf,
  type SavedTextMarkupKind,
  type TextMarkupBox,
  type TextTurn,
} from "@/lib/text-markup";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { PX_PER_PT } from "./callout-leader";
import { outlineGeometryToSvgPath, visibleGeometry, type CanonicalAnnotationStroke } from "./geometry-eraser";
import { hatchSvgPath, strokeHatchSegments } from "./hatch-path";
import { DimensionMark } from "./measure-marks";
import type { PageSizePt } from "./measure-tool";
import { strokeDimension } from "./measured-mark";
import {
  ArrowheadMarks,
  cloudFillSvgPath,
  cloudSvgPath,
  hasArrowheads,
  shaftSvgPath,
  shapeFill,
  textBoxCloudFillSvgPath,
  textBoxCloudSvgPath,
} from "./shape-decor";
import { CounterPin } from "../counter/counter-pin";
import { LinkBox } from "../insert-tools/link-box";
import { ellipseSvgPath, rectSvgPath, segmentsToSvgPath } from "./stroke-path";
import { textBoxRingFrame, withFittedTextBoxHeight } from "./text-box-layout";
import { useLightInkPictures } from "@/vendor/survey-look/lightInkPictures.js";

/**
 * A black signature or symbol on Dark pages: the same picture in soft white,
 * right over the black one, as Survey shows it. The mark's own picture stays
 * under it, so a page picture taken from the screen leaves this one out and
 * keeps the black (live-thumbnail-capture.ts). So does print, and a page's small
 * picture in the Pages panel, which is on light paper.
 */
function LightInk({ src, matrix, opacity }: { src: string; matrix: string; opacity: number }) {
  const light = useLightInkPictures()({ src });
  if (!light) return null;
  return (
    <image
      data-light-ink=""
      href={light.href}
      width={1}
      height={1}
      preserveAspectRatio="none"
      transform={matrix}
      opacity={opacity}
      style={{ pointerEvents: "none" }}
    />
  );
}

type DrawnMarkProps = {
  annotation: Pick<AnnotationRecord, "id" | "kind">;
  /** The mark as it is to be drawn: saved, or as a move leaves it. */
  stroke: AnnotationStroke;
  /** The page as it is drawn. */
  pageRect: { w: number; h: number };
  pageSizePt: PageSizePt | null;
  /** Page drawing units in one PDF point. */
  unitScale: number;
  picked?: boolean;
  /** Its words are open in the text box over the page. */
  editing?: boolean;
  /** Only a picture of the mark, such as a page thumbnail's. */
  plain?: boolean;
  /**
   * The page's box that mixes with the page, for a highlight's ink
   * (page-tint.tsx). The mark itself stays here, unseen, to be found and picked.
   */
  tint?: SVGSVGElement | null;
};

/** A highlight in its page's own box, with the mark unseen in its place. */
function tinted(mark: ReactElement, ink: ReactElement, box: SVGSVGElement) {
  return (
    <>
      <g opacity={0}>{mark}</g>
      {createPortal(ink, box)}
    </>
  );
}

/**
 * One saved mark, drawn: on the page, and in a thumbnail of the page. A
 * measurement's words go over every mark, apart (measured-mark.tsx).
 */
export function DrawnMark({
  annotation,
  stroke,
  pageRect,
  pageSizePt,
  unitScale,
  picked = false,
  editing = false,
  plain = false,
  tint = null,
}: DrawnMarkProps) {
  const geometry = visibleGeometry(stroke);
  const pickedInk = picked ? "" : undefined;
  // A picture of the page carries no names: the viewer finds its own marks by them.
  const id = plain ? undefined : annotation.id;
  const markLayer = plain ? undefined : stroke.layerId || DEFAULT_LAYER_ID;
  if (stroke.textMarkup) {
    // A Solid highlight is painted with its like, under every mark (SolidHighlights).
    const solid = stroke.textMarkup.overlapMode === "uniform";
    const ink = solid ? null : (
      <TextMarkupShape
        kind={stroke.textMarkup.kind}
        boxes={textMarkupBoxes(stroke.textMarkup.quads, pageRect.w, pageRect.h)}
        turn={textTurnOf(stroke)}
        color={stroke.color}
        opacity={stroke.opacity}
        unitScale={unitScale}
      />
    );
    const blend = stroke.textMarkup.kind === "highlight" && !solid ? { mixBlendMode: "multiply" as const } : undefined;
    const mark = (
      <g
        data-mark-layer={markLayer}
        data-annotation-id={id}
        data-picked-ink={pickedInk}
        data-text-highlight={id}
        data-text-markup-kind={stroke.textMarkup.kind}
        data-annotation-points={strokePointsDataAttribute(stroke.points)}
        pointerEvents="none"
        style={blend}
      >
        {ink}
      </g>
    );
    return tint && ink ? tinted(mark, <g data-mark-layer={markLayer} style={blend}>{ink}</g>, tint) : mark;
  }
  if (stroke.text && geometry?.type === "centerline") {
    const fittedStroke = withFittedTextBoxHeight(
      stroke as CanonicalAnnotationStroke,
      pageRect.w,
      pageRect.h,
    );
    const fittedGeometry =
      fittedStroke.geometry?.type === "centerline" ? fittedStroke.geometry : geometry;
    const boxPoints = fittedGeometry.segments[0] ?? [];
    const extent = textBoxRingFrame(boxPoints, pageRect.w, pageRect.h);
    if (!extent) return null;
    const { x: left, y: top, w: width, h: height } = extent;
    const stamp =
      stroke.text.kind === "stamp" && !stroke.text.format
        ? stampLayout(stroke.text.value, width, height, stroke.text.fontSizePx, stroke.widthPx)
        : null;
    const leader =
      stroke.text.kind === "callout" && fittedGeometry.segments[1]?.length === 3
        ? fittedGeometry.segments[1].map((point) => ({
            x: point.xPct * pageRect.w,
            y: point.yPct * pageRect.h,
          }))
        : null;
    const frame =
      stamp
        ? null
        : textBoxFrame(stroke.text.kind, stroke.color, stroke.text.format);
    const textFormatExtra = stroke.text.format as
      | {
          lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
          cloudIntensity?: number;
          arrowheadStyle?: string;
        }
      | undefined;
    const boxLineStyle = textFormatExtra?.lineStyle;
    const boxBorderWidth = frame?.border?.widthPx ?? 0;
    const boxCloudPath =
      frame?.border && boxLineStyle === "cloud" && boxBorderWidth > 0
        ? textBoxCloudSvgPath(
            { x: left, y: top, w: width, h: height },
            textFormatExtra?.cloudIntensity,
            boxBorderWidth,
            unitScale,
          )
        : null;
    const boxCloudFill =
      boxCloudPath && frame?.fill
        ? textBoxCloudFillSvgPath(
            { x: left, y: top, w: width, h: height },
            textFormatExtra?.cloudIntensity,
            boxBorderWidth,
            unitScale,
          )
        : null;
    const boxBorderDash =
      frame?.border && boxLineStyle && boxLineStyle !== "solid" && boxLineStyle !== "cloud"
        ? svgStrokeDasharray(boxLineStyle, boxBorderWidth)
        : undefined;
    return (
      <g
        data-mark-layer={markLayer}
        data-annotation-id={id}
        data-picked-ink={pickedInk}
        data-annotation-points={strokePointsDataAttribute(stroke.points)}
        data-annotation-stroke-width={stroke.widthPx}
        pointerEvents="none"
      >
        {leader ? (
          <CalloutLeader
            points={leader}
            color={frame?.border?.color ?? stroke.color}
            opacity={frame?.border?.opacity ?? stroke.opacity}
            widthPx={frame?.border ? frame.linePx : stroke.widthPx}
            arrowheadStyle={textFormatExtra?.arrowheadStyle}
            lineStyle={boxLineStyle}
          />
        ) : null}
        <g transform={stroke.rotationDeg ? `rotate(${stroke.rotationDeg} ${left} ${top})` : undefined}>
        {frame && boxCloudPath ? (
          <>
            {boxCloudFill && frame.fill ? (
              <path
                data-text-frame-cloud-fill=""
                d={boxCloudFill}
                fill={frame.fill.color}
                fillOpacity={frame.fill.opacity}
                stroke="none"
              />
            ) : null}
            <path
              data-text-frame=""
              data-cloud=""
              d={boxCloudPath}
              fill="none"
              stroke={frame.border!.color}
              strokeOpacity={frame.border!.opacity}
              strokeWidth={boxBorderWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : frame && (frame.fill || frame.border) ? (
          <rect
            data-text-frame=""
            x={left}
            y={top}
            width={width}
            height={height}
            fill={frame.fill?.color ?? "none"}
            fillOpacity={frame.fill?.opacity}
            stroke={frame.border?.color ?? "none"}
            strokeOpacity={frame.border?.opacity}
            strokeWidth={boxBorderWidth}
            strokeDasharray={boxBorderDash}
            strokeLinecap={dashCap(boxLineStyle, true)}
          />
        ) : stamp ? (
          <rect
            data-stamp-frame=""
            x={left + stamp.inset}
            y={top + stamp.inset}
            width={Math.max(1, width - stamp.inset * 2)}
            height={Math.max(1, height - stamp.inset * 2)}
            fill="none"
            stroke={stroke.color}
            strokeOpacity={stroke.opacity}
            strokeWidth={stamp.border}
          />
        ) : null}
        <foreignObject
          x={left}
          y={top}
          width={width}
          height={height}
          visibility={editing ? "hidden" : undefined}
        >
          <div
            data-mark-font=""
            data-words-on-paper={frame?.fill ? undefined : ""}
            style={{
              ...markFontVars(stroke.text.format, stamp?.letterSpacing),
              boxSizing: "border-box",
              width: "100%",
              height: "100%",
              padding: `${textBoxPaddingYPx(stroke.text.kind, stroke.text.format)}px ${textBoxPaddingPx(stroke.text.kind, stroke.text.format)}px`,
              color: stroke.color,
              opacity: stroke.opacity,
              fontFamily: "Helvetica, Arial, sans-serif",
              fontSize: `${stroke.text.fontSizePx}px`,
              lineHeight: textLineHeight(stroke.text.kind),
              whiteSpace: "pre-wrap",
              overflowWrap: "break-word",
              wordBreak: "break-word",
              overflow: "hidden",
              // Double-click edits the words; it must not select them.
              userSelect: "none",
              ...textFormatStyle(stroke.text.format),
              ...textVerticalStyle(stroke.text.format),
              ...(stamp
                ? {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 0,
                    textAlign: "center" as const,
                    whiteSpace: "pre" as const,
                    fontWeight: stamp.bold ? 700 : 400,
                    fontSize: `${stamp.fontSize}px`,
                    lineHeight: `${stamp.lineStep}px`,
                    letterSpacing: `${stamp.letterSpacing}px`,
                  }
                : {}),
            }}
          >
            {stamp ? stamp.lines.join("\n") : stroke.text.value}
          </div>
        </foreignObject>
        </g>
      </g>
    );
  }
  if ((stroke.counter || stroke.link) && geometry?.type === "centerline") {
    return (
      <g data-mark-layer={markLayer} data-picked-ink={pickedInk}>
        {stroke.link ? (
          <LinkBox stroke={stroke} width={pageRect.w} height={pageRect.h} />
        ) : (
          <CounterPin stroke={stroke} width={pageRect.w} height={pageRect.h} annotationId={id} />
        )}
        <path
          data-annotation-id={id}
          data-annotation-points={strokePointsDataAttribute(stroke.points)}
          data-annotation-stroke-width={stroke.widthPx}
          d={segmentsToSvgPath(geometry.segments, pageRect.w, pageRect.h)}
          stroke="none"
          fill="none"
          style={{ pointerEvents: "none" }}
        />
      </g>
    );
  }
  if (stroke.image && geometry?.type === "centerline") {
    const matrix = imageMatrix(geometry.segments[0] ?? [], pageRect.w, pageRect.h);
    return (
      <g data-mark-layer={markLayer} data-picked-ink={pickedInk}>
        {matrix ? (
          <>
            <image
              data-mark-image={id}
              href={stroke.image.src}
              width={1}
              height={1}
              preserveAspectRatio="none"
              transform={matrix}
              opacity={stroke.opacity}
              style={{ pointerEvents: "none" }}
            />
            {plain ? null : <LightInk src={stroke.image.src} matrix={matrix} opacity={stroke.opacity} />}
          </>
        ) : null}
        <path
          data-annotation-id={id}
          data-annotation-points={strokePointsDataAttribute(stroke.points)}
          data-annotation-stroke-width={stroke.widthPx}
          d={segmentsToSvgPath(geometry.segments, pageRect.w, pageRect.h)}
          stroke="none"
          fill="none"
          style={{ pointerEvents: "none" }}
        />
      </g>
    );
  }
  const outline =
    geometry?.type === "outline" ? geometry.polygons : null;
  const variablePenPath =
    !outline &&
    !stroke.shape &&
    geometry?.type === "centerline" &&
    Array.isArray(stroke.penWidths) &&
    geometry.segments[0] &&
    stroke.penWidths.length === geometry.segments[0].length
      ? variableWidthPreviewD(
          geometry.segments[0].map((pt) => ({
            x: pt.xPct * pageRect.w,
            y: pt.yPct * pageRect.h,
          })),
          stroke.penWidths.map((f) => Math.max(0.25, (stroke.widthPx * f) / 2)),
        )
      : null;
  const filledOutline = Boolean(outline || variablePenPath);
  const cloud = filledOutline
    ? null
    : cloudSvgPath(stroke, pageRect.w, pageRect.h, unitScale);
  const fillPaint = filledOutline ? null : shapeFill(stroke);
  const square = !filledOutline && !cloud && stroke.shape?.kind === "rect";
  const path = outline
    ? outlineGeometryToSvgPath(outline, pageRect.w, pageRect.h)
    : variablePenPath
      ? variablePenPath
      : cloud
        ? cloud
        : geometry?.type === "centerline"
          ? (stroke.shape?.kind === "ellipse"
              ? ellipseSvgPath(geometry.segments, pageRect.w, pageRect.h)
              : square
              ? rectSvgPath(geometry.segments, pageRect.w, pageRect.h)
              : shaftSvgPath(stroke, pageRect.w, pageRect.h)) ??
            segmentsToSvgPath(geometry.segments, pageRect.w, pageRect.h)
          : "";
  const dimension = strokeDimension(stroke, pageSizePt, pageRect.w);
  const inkPath = (
    <path
      data-annotation-id={id}
      data-picked-ink={pickedInk}
      data-pen-type={stroke.penType}
      data-annotation-points={strokePointsDataAttribute(
        stroke.shape?.midpoint && geometry?.type === "centerline" ? geometry.segments[0]! : stroke.points,
      )}
      data-annotation-stroke-width={stroke.widthPx}
      d={dimension ? dimension.line : path}
      stroke={filledOutline ? "none" : stroke.color}
      strokeOpacity={stroke.opacity}
      strokeWidth={stroke.widthPx}
      data-cloud={cloud ? "" : undefined}
      strokeDasharray={
        stroke.shape ? svgStrokeDasharray(stroke.lineStyle, stroke.widthPx) : undefined
      }
      strokeLinecap={dimension && stroke.lineStyle !== "dotted" ? "butt" : dashCap(stroke.lineStyle, isClosedShape(stroke.shape?.kind))}
      strokeLinejoin={square ? "miter" : "round"}
      fill={filledOutline ? stroke.color : !cloud && fillPaint ? fillPaint.fill : "none"}
      fillOpacity={filledOutline ? stroke.opacity : !cloud && fillPaint ? fillPaint.fillOpacity : undefined}
      fillRule={outline ? "evenodd" : variablePenPath ? "nonzero" : undefined}
      // Ink width is in page px (1 px = 0.75 pt), so it grows with
      // zoom, as in Survey and in the exported PDF.
      style={{
        pointerEvents: "none",
        ...(annotation.kind === "highlighter" && !stroke.text && !stroke.image && !stroke.measure
          ? { mixBlendMode: "multiply" as const }
          : {}),
      }}
    />
  );
  const cloudFill =
    cloud ? cloudFillSvgPath(stroke, pageRect.w, pageRect.h, unitScale) : null;
  const fillUnder =
    cloudFill && fillPaint ? (
      <path
        data-cloud-fill={id}
        d={cloudFill}
        fill={fillPaint.fill}
        fillOpacity={fillPaint.fillOpacity}
        stroke="none"
        style={{ pointerEvents: "none" }}
      />
    ) : null;
  const heads =
    !outline && hasArrowheads(stroke) ? (
      <ArrowheadMarks
        stroke={stroke}
        pageWidth={pageRect.w}
        pageHeight={pageRect.h}
        annotationId={id}
      />
    ) : null;
  const hatchLines = outline
    ? []
    : strokeHatchSegments(
        stroke,
        pageSizePt?.width ?? pageRect.w,
        pageSizePt?.height ?? pageRect.h,
      );
  const hatch =
    hatchLines.length > 0 ? (
      <path
        data-hatch={id}
        d={hatchSvgPath(hatchLines, pageRect.w, pageRect.h)}
        stroke={stroke.color}
        strokeOpacity={stroke.opacity}
        // Page-bound like Survey's: 0.75 pt, growing with zoom.
        strokeWidth={HATCH_LINE_WIDTH_PT * unitScale}
        strokeLinecap="butt"
        fill="none"
        style={{ pointerEvents: "none" }}
      />
    ) : null;
  if (dimension) {
    return (
      <g data-mark-layer={markLayer} data-picked-ink={pickedInk}>
        <DimensionMark
          id={id}
          drawing={dimension}
          color={stroke.color}
          opacity={stroke.opacity}
          widthPx={stroke.widthPx}
          line={inkPath}
        />
      </g>
    );
  }
  if (!heads && !fillUnder && !hatch) {
    const mark = cloneElement<Record<string, unknown>>(inkPath, { "data-mark-layer": markLayer });
    if (!tint) return mark;
    const { d, stroke: ink, strokeOpacity, strokeWidth, strokeLinecap, strokeLinejoin, fill, fillOpacity, fillRule, style } =
      inkPath.props as SVGProps<SVGPathElement>;
    const copy = { d, stroke: ink, strokeOpacity, strokeWidth, strokeLinecap, strokeLinejoin, fill, fillOpacity, fillRule, style };
    return tinted(mark, <path data-mark-layer={markLayer} {...copy} />, tint);
  }
  return (
    <g data-mark-layer={markLayer} data-picked-ink={pickedInk}>
      {fillUnder}
      {inkPath}
      {hatch}
      {heads}
    </g>
  );
}

/** A callout's leader with Survey-parity arrowhead endings and dash style. */
export function CalloutLeader({
  points,
  color,
  opacity,
  widthPx,
  arrowheadStyle = "solidTriangle",
  lineStyle,
  preview = false,
}: {
  points: ReadonlyArray<{ x: number; y: number }>;
  color: string;
  opacity: number;
  widthPx: number;
  arrowheadStyle?: string;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
  preview?: boolean;
}) {
  const [tip, next] = points;
  if (!tip || !next) return null;
  const lineWidth = Math.max(1.25, widthPx);
  const headStyle = (arrowheadStyle || "solidTriangle") as ArrowheadStyle;
  const parts = calloutHeadParts(headStyle, tip, next, lineWidth, PX_PER_PT);
  const body = calloutLeaderBody([...points], headStyle, lineWidth, PX_PER_PT);
  const headLine = calloutHeadStroke(points, lineWidth, PX_PER_PT);
  const dash = preview
    ? "4 3"
    : lineStyle && lineStyle !== "solid" && lineStyle !== "cloud"
      ? svgStrokeDasharray(lineStyle, lineWidth)
      : undefined;
  return (
    <g
      data-callout-leader={preview ? "preview" : ""}
      data-callout-arrowhead-style={headStyle}
      opacity={opacity}
    >
      <polyline
        points={body.map((point) => `${point.x},${point.y}`).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={lineWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash}
      />
      {parts.map((part, index) =>
        part.type === "circle" ? (
          <circle
            key={index}
            data-callout-arrowhead=""
            cx={part.cx}
            cy={part.cy}
            r={part.r}
            fill="none"
            stroke={color}
            strokeWidth={headLine}
          />
        ) : (
          <path
            key={index}
            data-callout-arrowhead=""
            d={`M ${part.points.map((pt) => `${pt.x} ${pt.y}`).join(" L ")}${part.closed ? " Z" : ""}`}
            fill={part.filled ? color : "none"}
            stroke={part.filled ? "none" : color}
            strokeWidth={headLine}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ),
      )}
    </g>
  );
}

/** A page's Solid highlights: one shape for each paint, so none is darker where two cross. */
export function SolidHighlights({
  marks,
  pageRect,
  unitScale,
}: {
  marks: readonly { stroke: AnnotationStroke }[];
  pageRect: { w: number; h: number };
  unitScale: number;
}) {
  return solidHighlightGroups(marks.map(({ stroke }) => stroke)).map(({ color, opacity, quads }) => (
    <g key={`${color}:${opacity}`} data-solid-highlights="" pointerEvents="none">
      <TextMarkupShape
        kind="highlight"
        boxes={textMarkupBoxes(quads, pageRect.w, pageRect.h)}
        color={color}
        opacity={opacity}
        unitScale={unitScale}
      />
    </g>
  ));
}

/** A text mark over its words: a colour band, a line, or a redaction's outline. */
export function TextMarkupShape({
  kind,
  boxes,
  turn,
  color,
  opacity,
  unitScale,
}: {
  kind: SavedTextMarkupKind;
  boxes: readonly TextMarkupBox[];
  /** The way the words read, when they aren't level. */
  turn?: TextTurn;
  color: string;
  opacity: number;
  unitScale: number;
}) {
  const drawing = textMarkupDrawing(kind, boxes, unitScale, turn);
  const d = textMarkupPathData(drawing);
  if (drawing.lineWidth === null) {
    return <path d={d} fill={color} fillOpacity={screenHighlightOpacity(opacity)} />;
  }
  // Nothing is covered yet: a redaction's outline only says what would be cut out.
  const redact = kind === "redact";
  return (
    <path
      data-text-markup-line={redact ? undefined : kind}
      d={d}
      fill="none"
      stroke={redact ? REDACTION_OUTLINE.color : color}
      strokeOpacity={redact ? 1 : opacity}
      strokeWidth={drawing.lineWidth}
      strokeLinecap={redact ? undefined : "round"}
      strokeLinejoin={redact ? undefined : "round"}
    />
  );
}

/** The SVG strokeDasharray for a line style, or none for a solid or cloud line. */
export function svgStrokeDasharray(lineStyle: AnnotationStroke["lineStyle"], widthPx: number): string | undefined {
  return lineDashPx(lineStyle, widthPx).join(" ") || undefined;
}

function strokePointsDataAttribute(
  points: ReadonlyArray<{ xPct: number; yPct: number }>,
) {
  return points
    .filter(
      (point) => Number.isFinite(point.xPct) && Number.isFinite(point.yPct),
    )
    .map((point) => `${point.xPct},${point.yPct}`)
    .join(" ");
}
