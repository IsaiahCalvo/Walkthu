import type { ReactNode } from "react";
import {
  DIMENSION_CAPTION_BG_PAD_PT,
  DIMENSION_EXTENSION_PT,
  type DimensionPoint,
} from "@/vendor/survey-viewer/src/utils/measure/dimensionLine";
import {
  buildMeasureLabel,
  layoutMeasureLabel,
  type SurveyMeasureMark,
  type SurveyMeasurePill,
} from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import { measureScaleBar, type MeasureScale } from "@/lib/measure/measure-scale";
import {
  measureDimension,
  measureReading,
  measureSides,
  type MeasureDimensionLayout,
} from "@/lib/measure/survey-measure";
import type { PageSizePt } from "./measure-tool";

/** Survey's words on the page; the fallbacks are for a computer without Helvetica. */
const FONT = "Helvetica, Arial, sans-serif";

const run = (points: readonly DimensionPoint[], k = 1) =>
  `M ${points.map((p) => `${p.x * k} ${p.y * k}`).join(" L ")}`;

export type DimensionDrawing = {
  layout: MeasureDimensionLayout;
  /** Page px in one point. */
  k: number;
  /** The inked line itself, in page px. */
  line: string;
};

/** A straight Length's drawing, or null for every other measurement. */
export function dimensionDrawing(mark: SurveyMeasureMark | null, k: number): DimensionDrawing | null {
  const layout = measureDimension(mark);
  return layout ? { layout, k, line: layout.geo.segments.map((segment) => run(segment, k)).join(" ") } : null;
}

function CaptionLines({ lines, x, y, lineHeight }: { lines: readonly string[]; x: number; y: number; lineHeight: number }) {
  if (lines.length === 1) return <>{lines[0]}</>;
  return (
    <>
      {lines.map((line, index) => (
        <tspan key={index} x={x} y={y + (index - (lines.length - 1) / 2) * lineHeight}>
          {line}
        </tspan>
      ))}
    </>
  );
}

/** Survey's dimension line. `line` is the inked line itself, drawn by the caller. */
export function DimensionMark({
  drawing: { layout, k },
  color,
  opacity,
  widthPx,
  id,
  line,
}: {
  drawing: DimensionDrawing;
  color: string;
  opacity: number;
  widthPx: number;
  id?: string;
  line: ReactNode;
}) {
  const { geo, lines, style, fontPt, lineHeight, captionWidth, captionHeight } = layout;
  const { x, y, angle } = geo.caption;
  const turn = `rotate(${angle} ${x} ${y})`;
  const thin = { fill: "none", stroke: color, strokeOpacity: opacity, strokeWidth: DIMENSION_EXTENSION_PT } as const;
  return (
    <>
      <path d={geo.extensions.map((extension) => run(extension)).join(" ")} transform={`scale(${k})`} {...thin} pointerEvents="none" />
      {line}
      <g transform={`scale(${k})`} pointerEvents="none">
        {geo.elbow ? <path data-dimension-elbow="" d={run(geo.elbow)} {...thin} /> : null}
        <path
          data-dimension-arrows={id}
          d={geo.chevrons.map((chevron) => run(chevron)).join(" ")}
          {...thin}
          strokeWidth={widthPx / k}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {lines.length > 0 ? (
          <g data-measure-label={id} opacity={opacity}>
            {style.bg ? (
              <rect
                data-dimension-caption-bg={style.bg}
                x={x - captionWidth / 2 - DIMENSION_CAPTION_BG_PAD_PT}
                y={y - captionHeight / 2 - DIMENSION_CAPTION_BG_PAD_PT / 2}
                width={captionWidth + DIMENSION_CAPTION_BG_PAD_PT * 2}
                height={captionHeight + DIMENSION_CAPTION_BG_PAD_PT}
                transform={turn}
                fill={style.bg}
                fillOpacity={style.bgOpacity}
              />
            ) : null}
            <text
              x={x}
              y={y}
              transform={turn}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={FONT}
              fontSize={fontPt}
              fill={style.color || color}
              style={{ userSelect: "none" }}
            >
              <CaptionLines lines={lines} x={x} y={y} lineHeight={lineHeight} />
            </text>
          </g>
        ) : null}
      </g>
    </>
  );
}

/** Survey's white pill: a reading at one screen size at any zoom. */
function ReadingPill({ pill }: { pill: SurveyMeasurePill }) {
  return (
    <g transform={pill.angle ? `rotate(${pill.angle} ${pill.cx} ${pill.cy})` : undefined}>
      <rect
        x={pill.cx - pill.width / 2}
        y={pill.cy - pill.height / 2}
        width={pill.width}
        height={pill.height}
        rx={pill.radius}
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
        <CaptionLines lines={pill.lines} x={pill.cx} y={pill.cy} lineHeight={pill.lineHeight} />
      </text>
    </g>
  );
}

/** The most page units one screen pixel may take, as Survey's: past this a pill stops growing. */
const MAX_UNITS_PER_PX = 3;

/** Points in one screen pixel, for a pill. */
export function pillUnit(k: number, screenToLocal: number) {
  return Math.min(screenToLocal / k, MAX_UNITS_PER_PX);
}

/** A measurement's pill in points, held inside the page; null when it shows none. */
export function measurePill(mark: SurveyMeasureMark, size: PageSizePt, k: number, screenToLocal: number, draft = false) {
  if (!draft && measureDimension(mark)) return null;
  const label = draft ? buildMeasureLabel(mark, mark.data.measure.scale) : measureReading(mark);
  return label ? layoutMeasureLabel(label, pillUnit(k, screenToLocal), size) : null;
}

/** What a measurement that is no dimension line writes: its reading, and each side's own length. */
export function MeasureReadings({
  mark,
  size,
  k,
  color,
  screenToLocal,
  id,
  draft = false,
}: {
  mark: SurveyMeasureMark;
  size: PageSizePt;
  /** Page px in one point. */
  k: number;
  color: string;
  /** Page px in one screen px. */
  screenToLocal: number;
  id?: string;
  /** Still being drawn: the total alone, in the run's middle. */
  draft?: boolean;
}) {
  const sides = draft ? [] : measureSides(mark);
  const pill = measurePill(mark, size, k, screenToLocal, draft);
  if (!pill && sides.length === 0) return null;
  return (
    <g transform={`scale(${k})`} pointerEvents="none">
      {sides.length > 0 ? (
        <g data-measure-sides={id}>
          {sides.map((side) => (
            <text
              key={side.index}
              x={side.x}
              y={side.y}
              transform={side.angle ? `rotate(${side.angle} ${side.x} ${side.y})` : undefined}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={FONT}
              fontSize={side.fontPt}
              fill={color}
              stroke="white"
              strokeWidth={side.fontPt * 0.4}
              strokeLinejoin="round"
              paintOrder="stroke"
              style={{ userSelect: "none" }}
            >
              {side.text}
            </text>
          ))}
        </g>
      ) : null}
      {pill ? (
        <g data-measure-label={draft ? "draft" : id} data-measure-kind={mark.data.measure.kind}>
          <ReadingPill pill={pill} />
        </g>
      ) : null}
    </g>
  );
}

/** One line of words in the pill, its middle at x, y (page px), or clear above it. */
function WordsPill({ x, y, text, unit, over = false }: { x: number; y: number; text: string; unit: number; over?: boolean }) {
  const pill = layoutMeasureLabel({ kind: over ? "length" : "area", text, x, y, angle: 0 }, unit);
  return pill ? <ReadingPill pill={pill} /> : null;
}

/** The length and angle beside the pointer while a Length is drawn. */
export function DrawReadoutPill({ x, y, text, unit }: { x: number; y: number; text: string; unit: number }) {
  return (
    <g data-measure-draw-readout="" pointerEvents="none">
      <WordsPill x={x} y={y} text={text} unit={unit} over />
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
  pageRect: { w: number; h: number };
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
      <WordsPill x={(x0 + x1) / 2} y={y - 16 * unit} text={bar.text} unit={unit} />
    </g>
  );
}
