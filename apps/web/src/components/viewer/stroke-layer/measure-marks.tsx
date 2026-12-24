import type { ReactNode } from "react";
import {
  DIMENSION_EXTENSION_PT,
  dimensionLine,
  sideCaptions,
} from "@/lib/measure/measure-marks";
import { measureScaleBar, type MeasureKind, type MeasureScale } from "@/lib/measure/measure-scale";
import { placeMeasureLabel, type pageWordBoxes } from "./measure-label-place";
import { toPtPoints, type MeasurementLabel, type PageSizePt } from "./measure-tool";
import type { StrokePoint } from "./stroke-path";

type PageRect = { w: number; h: number };
type Pt = { x: number; y: number };

const FONT = "Helvetica, Arial, sans-serif";

/** A straight Length's drawing in page px: the line's own path, and what goes round it. */
export function dimensionPaths({
  points,
  size,
  pageRect,
  widthPx,
  scale,
}: {
  points: ReadonlyArray<StrokePoint>;
  size: PageSizePt;
  pageRect: PageRect;
  widthPx: number;
  scale: MeasureScale | undefined;
}) {
  const k = pageRect.w / size.width;
  const line = dimensionLine(toPtPoints(points, size), widthPx / k, scale);
  if (!line) return null;
  const path = (run: readonly Pt[]) => `M ${run.map((p) => `${p.x * k} ${p.y * k}`).join(" L ")}`;
  const { geo } = line;
  return {
    line: geo.segments.map(path).join(" "),
    extensions: geo.extensions.map(path).join(" "),
    arrows: geo.chevrons.map(path).join(" "),
    extensionWidth: DIMENSION_EXTENSION_PT * k,
    caption: {
      x: geo.caption.x * k,
      y: geo.caption.y * k,
      angle: geo.caption.angle,
      fontSize: line.fontPt * k,
      text: line.text,
    },
  };
}

function InkCaption({
  x,
  y,
  angle,
  fontSize,
  text,
  color,
  halo = false,
}: { x: number; y: number; angle: number; fontSize: number; text: string; color: string; halo?: boolean }) {
  return (
    <text
      x={x}
      y={y}
      transform={`rotate(${angle} ${x} ${y})`}
      textAnchor="middle"
      dominantBaseline="central"
      fontFamily={FONT}
      fontSize={fontSize}
      fill={color}
      {...(halo ? { stroke: "white", strokeWidth: fontSize * 0.4, strokeLinejoin: "round", paintOrder: "stroke" } : {})}
      style={{ userSelect: "none" }}
    >
      {text}
    </text>
  );
}

/** Survey's dimension line. `line` is the inked line itself, drawn by the caller. */
export function DimensionMark({
  paths,
  color,
  opacity,
  widthPx,
  id,
  line,
}: {
  paths: NonNullable<ReturnType<typeof dimensionPaths>>;
  color: string;
  opacity: number;
  widthPx: number;
  id?: string;
  line: ReactNode;
}) {
  return (
    <>
      <path d={paths.extensions} fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={paths.extensionWidth} pointerEvents="none" />
      {line}
      <path
        data-dimension-arrows={id}
        d={paths.arrows}
        fill="none"
        stroke={color}
        strokeOpacity={opacity}
        strokeWidth={widthPx}
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="none"
      />
      <g data-measure-label={id} opacity={opacity} pointerEvents="none">
        <InkCaption {...paths.caption} color={color} />
      </g>
    </>
  );
}

/** Each side's own length, on a run of several sides. */
export function SideCaptions({
  points,
  size,
  pageRect,
  scale,
  color,
  id,
}: {
  points: ReadonlyArray<StrokePoint>;
  size: PageSizePt;
  pageRect: PageRect;
  scale: MeasureScale | undefined;
  color: string;
  id?: string;
}) {
  const k = pageRect.w / size.width;
  return (
    <g data-measure-sides={id} pointerEvents="none">
      {sideCaptions(toPtPoints(points, size), scale).map((side, index) => (
        <InkCaption
          key={index}
          x={side.x * k}
          y={side.y * k}
          angle={side.angle}
          fontSize={side.fontPt * k}
          text={side.text}
          color={color}
          halo
        />
      ))}
    </g>
  );
}

type Pill = { cx: number; cy: number; width: number; height: number; fontSize: number; angle: number };

/** Survey's white pill: a reading at one screen size at any zoom. */
function ReadingPill({ pill, text }: { pill: Pill; text: string }) {
  return (
    <g transform={pill.angle ? `rotate(${pill.angle} ${pill.cx} ${pill.cy})` : undefined}>
      <rect
        x={pill.cx - pill.width / 2}
        y={pill.cy - pill.height / 2}
        width={pill.width}
        height={pill.height}
        rx={pill.height / 2}
        fill="#ffffff"
        fillOpacity={0.95}
        stroke="#d1d5db"
        strokeWidth={pill.fontSize / 12}
      />
      <text
        x={pill.cx}
        y={pill.cy}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily={FONT}
        fontSize={pill.fontSize}
        fontWeight={600}
        fill="#1f2937"
      >
        {text}
      </text>
    </g>
  );
}

function pillAt(cx: number, cy: number, text: string, unit: number): Pill {
  return { cx, cy, width: (text.length * 7.2 + 12) * unit, height: 18 * unit, fontSize: 12 * unit, angle: 0 };
}

/** The length and angle beside the pointer while a Length is drawn. */
export function DrawReadoutPill({ x, y, text, unit }: { x: number; y: number; text: string; unit: number }) {
  return (
    <g data-measure-draw-readout="" pointerEvents="none">
      <ReadingPill pill={pillAt(x, y, text, unit)} text={text} />
    </g>
  );
}

/** A measurement's reading, clear of its line and of the plan's own words. */
export function MeasureLabelText({
  label,
  kind,
  points,
  pageRect,
  screenToLocal,
  words,
  annotationId,
}: {
  label: MeasurementLabel;
  kind: MeasureKind;
  points: ReadonlyArray<StrokePoint>;
  pageRect: PageRect;
  screenToLocal: number;
  words: ReturnType<typeof pageWordBoxes>;
  annotationId?: string;
}) {
  const xs = points.map((point) => point.xPct * pageRect.w);
  const ys = points.map((point) => point.yPct * pageRect.h);
  const room =
    kind === "length"
      ? points.length === 2 ? Math.hypot(xs[1]! - xs[0]!, ys[1]! - ys[0]!) : 0
      : Math.max(...ys) - Math.min(...ys);
  const pill = placeMeasureLabel({ label, kind, unitsPerPx: screenToLocal, page: pageRect, room, words });
  return (
    <g data-measure-label={annotationId ?? "draft"} pointerEvents="none">
      <ReadingPill pill={pill} text={label.text} />
    </g>
  );
}

/**
 * Survey's live scale bar: while a measure tool is armed on a page with a
 * scale, a round real length at the page's bottom left, so a wrong scale
 * shows at a glance.
 */
export function MeasureScaleBar({
  scale,
  size,
  pageRect,
  unit,
}: {
  scale: MeasureScale;
  size: PageSizePt;
  pageRect: PageRect;
  /** Page px in one screen px. */
  unit: number;
}) {
  const k = pageRect.w / size.width;
  const bar = measureScaleBar(scale, unit / k);
  if (!bar) return null;
  const x0 = 16 * unit;
  const x1 = x0 + bar.lengthPt * k;
  const y = pageRect.h - 16 * unit;
  const tick = 5 * unit;
  const d = `M ${x0} ${y - tick} V ${y} H ${x1} V ${y - tick}`;
  return (
    <g data-measure-scale-bar={bar.text} pointerEvents="none">
      <path d={d} fill="none" stroke="#ffffff" strokeWidth={4 * unit} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#1f2937" strokeWidth={1.5 * unit} strokeLinecap="round" strokeLinejoin="round" />
      <ReadingPill pill={pillAt((x0 + x1) / 2, y - 16 * unit, bar.text, unit)} text={bar.text} />
    </g>
  );
}
