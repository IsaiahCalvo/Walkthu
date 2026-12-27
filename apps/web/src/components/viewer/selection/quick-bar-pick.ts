/**
 * What the small bar over a pick shows, and what its buttons write, as Survey
 * decides both (src/utils/selectionQuickBar.js planSelectionQuickBar and
 * src/utils/selectionRestyle.js summarizeSelectionRestyle): the bar goes by the
 * kind of mark, and a pick of several shows the parts every one of them takes.
 */
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  ARROWHEAD_SHAPE_KINDS,
  CLOUD_SHAPE_KINDS,
  FILL_SHAPE_KINDS,
  type ArrowheadStyle,
  type CanonicalAnnotationStroke,
} from "@/lib/annotation-mutation";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { COUNTER_PIN_COLOR } from "@/lib/counter-marks";
import { canHoldHatch } from "@/lib/markup-geometry/hatch";
import { withStampFormat } from "@/lib/stamp-layout";
import { patchTextFormat, textBoxFrame, textFont, type TextFormatPatch } from "@/lib/text-format";
import type { WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import { pagePxToPt, ptToPagePx } from "../markup-units";
import { getMarkupPageSize } from "../markups/markups-store";
import { pageKeyFor } from "../stroke-layer/stroke-layer-model";
import { stampBoxPx, textCanMoveUpDown, withRefittedTextBox } from "../stroke-layer/text-box-layout";
import { restyledStroke } from "../stroke-layer/shape-geometry";
import type { QuickBarMark, QuickBarStylePatch } from "./selection-quick-bar";

type LineStyle = NonNullable<WalkthroughStrokeStylePatch["lineStyle"]>;
export type PickedMark = {
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
  /** The page it is on. */
  floor_id?: string | null;
  pageIndex?: number;
};

const LINE_STYLES: readonly LineStyle[] = ["solid", "dashed", "dotted", "longDash", "dashDot"];
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const holds = (kinds: readonly string[], kind: string | undefined) => Boolean(kind && kinds.includes(kind));

/** A text box, a callout or a stamp: words in a box with its own line and fill. A stamp is a text box to the bar, as Survey's. */
function boxedText(stroke: AnnotationStroke) {
  const text = withStampFormat(stroke).text;
  return text ? { ...text, kind: text.kind === "callout" ? ("callout" as const) : ("text" as const) } : null;
}

/** False when the box is no taller than its words, so they can't sit higher or lower in it. */
export function hasRoomUpDown({ stroke, floor_id, pageIndex }: PickedMark): boolean {
  const page = pageIndex === undefined ? undefined : getMarkupPageSize(pageKeyFor(floor_id ?? null, pageIndex));
  return !page || textCanMoveUpDown(withStampFormat(stroke), ptToPagePx(page.width), ptToPagePx(page.height));
}

/** The bar for one picked mark. A picture has no paint to set. */
export function quickBarMark(mark: PickedMark): QuickBarMark | undefined {
  const { kind, stroke } = mark;
  if (stroke.image) return undefined;
  const locked = Boolean(stroke.locked);
  const text = boxedText(stroke);
  if (text) {
    const stamp = stroke.text?.kind === "stamp";
    const frame = textBoxFrame(text.kind, stroke.color, text.format);
    return {
      tool: text.kind,
      color: frame.border?.color ?? text.format?.borderColor ?? stroke.color,
      opacity: frame.border?.opacity ?? 0,
      minOpacity: 0,
      widthPx: text.format?.borderWidth ?? 1,
      lineStyle: text.format?.lineStyle ?? "solid",
      fillable: true,
      fillColor: frame.fill?.color ?? "none",
      fillOpacity: frame.fill?.opacity ?? 0,
      // A callout takes Survey's four; a text box takes them all.
      lineStyles: text.kind === "callout" ? ["solid", "dashed", "dotted", "cloud"] : [...LINE_STYLES, "cloud"],
      // On the small bar a stamp has its one swatch alone, as Survey's.
      ...(stamp ? { lineCard: false, fillEach: false } : {
        text: {
          color: stroke.color,
          sizePt: pagePxToPt(text.fontSizePx),
          fontFamily: textFont(text.format).value,
          bold: Boolean(text.format?.bold),
          textAlign: text.format?.textAlign ?? "left",
          verticalAlign: text.format?.verticalAlign ?? "top",
          canMoveUpDown: hasRoomUpDown(mark),
        },
      }),
      locked,
    };
  }
  if (stroke.counter) {
    // Survey's bar for a pin: its two colours, no line and no fill card.
    return {
      tool: "counter",
      color: stroke.color,
      opacity: 1,
      widthPx: stroke.widthPx,
      lineStyle: "solid",
      fillable: true,
      fillEach: false,
      lineCard: false,
      fillColor: stroke.shape?.fillColor ?? COUNTER_PIN_COLOR,
      fillOpacity: stroke.shape?.fillOpacity ?? 1,
      lineStyles: [],
      locked,
    };
  }
  if (stroke.textMarkup) {
    // Quick colours alone; a redaction takes no paint.
    if (stroke.textMarkup.kind === "redact") return undefined;
    return {
      tool: "pen",
      color: stroke.color,
      opacity: stroke.opacity,
      widthPx: stroke.widthPx,
      fillable: false,
      lineStyles: [],
      colourOnly: true,
      locked,
    };
  }
  const shape = stroke.shape;
  const plain = shape && !stroke.measure && !stroke.link;
  return {
    tool: kind === "highlighter" ? "highlighter" : stroke.link ? "hyperlink" : shape ? `shape-${shape.kind}` : "pen",
    color: stroke.color,
    opacity: stroke.opacity,
    widthPx: stroke.widthPx,
    lineStyle: stroke.lineStyle ?? "solid",
    // A measurement's bar holds its colour and its own card, as Survey's: no
    // Line, no Fill, no ends. A closed one keeps the Border and fill swatch.
    // A hyperlink's line is on its own card.
    fillable: Boolean(shape && holds(FILL_SHAPE_KINDS, shape.kind)),
    ...(stroke.measure || stroke.link ? { lineCard: false, fillEach: false } : {}),
    fillColor: shape?.fillColor ?? "none",
    fillOpacity: shape?.fillOpacity,
    ...(plain && canHoldHatch(shape.kind) ? { hatch: shape.hatch ?? ("none" as const) } : {}),
    lineStyles: shape
      ? plain && holds(CLOUD_SHAPE_KINDS, shape.kind)
        ? [...LINE_STYLES, "cloud"]
        : LINE_STYLES
      : [],
    ends:
      plain && holds(ARROWHEAD_SHAPE_KINDS, shape.kind)
        ? {
            start: (shape.startArrowheadStyle ?? "none") as ArrowheadStyle,
            end: (shape.arrowheadStyle ?? "none") as ArrowheadStyle,
          }
        : undefined,
    locked,
  };
}

const allSame = <T>(values: readonly T[]) => values.every((value) => value === values[0]);

/**
 * The bar for a pick of several marks. Undefined when one of them takes no
 * paint (a picture), as Survey: then the bar holds its actions alone.
 */
export function quickBarPick(
  picked: readonly PickedMark[],
  /** The PDF's own marks in the pick: how many, and what the bar shows for each. */
  pdf?: { count: number; paint: readonly QuickBarMark[] },
): QuickBarMark | undefined {
  if (pdf && pdf.paint.length < pdf.count) return undefined;
  const marks: QuickBarMark[] = [];
  const several = picked.length + (pdf?.count ?? 0) > 1;
  for (const mark of picked) {
    // Pins take no paint with other marks, as in Survey: each count has its own.
    if (several && mark.stroke.counter) continue;
    const bar = quickBarMark(mark);
    if (!bar) return undefined;
    marks.push(bar);
  }
  marks.push(...(pdf?.paint ?? []));
  const first = marks[0];
  if (!first) return undefined;
  if (marks.length === 1) return first;
  const filled = marks.filter((mark) => mark.fillable);
  const styled = marks.filter((mark) => mark.lineStyles.length > 0);
  // Marks of more than one kind show the colour control of the one that takes
  // most: a fill, else a line style, else plain ink.
  const tool = allSame(marks.map((mark) => mark.tool))
    ? first.tool
    : filled.length > 0
      ? "shape-rect"
      : styled.length > 0
        ? "shape-line"
        : "pen";
  const cloud = marks.some((mark) => mark.lineStyles.includes("cloud"));
  const hatched = marks.every((mark) => mark.hatch !== undefined);
  const fillOf = (mark: QuickBarMark) => (mark.fillOpacity === 0 ? "none" : mark.fillColor?.toLowerCase());
  return {
    ...first,
    tool,
    fillable: filled.length > 0,
    fillEach: filled.length === marks.length && marks.every((mark) => mark.fillEach !== false),
    lineCard: marks.every((mark) => mark.lineCard !== false),
    fillColor: (filled[0] ?? first).fillColor,
    fillOpacity: (filled[0] ?? first).fillOpacity,
    hatch: hatched ? first.hatch : undefined,
    lineStyles:
      styled.length === marks.length ? [...LINE_STYLES, ...(cloud ? (["cloud"] as const) : [])] : [],
    // Survey names the two ends of one line only.
    ends: undefined,
    text:
      first.text && marks.every((mark) => mark.text)
        ? { ...first.text, canMoveUpDown: marks.some((mark) => mark.text?.canMoveUpDown) }
        : undefined,
    minOpacity: marks.every((mark) => mark.minOpacity === 0) ? 0 : undefined,
    mixed: {
      color: !allSame(marks.map((mark) => mark.color.toLowerCase())),
      opacity: !allSame(marks.map((mark) => mark.opacity)),
      width: !allSame(marks.map((mark) => pagePxToPt(mark.widthPx))),
      lineStyle: !allSame(styled.map((mark) => mark.lineStyle ?? "solid")),
      fill: !allSame(filled.map(fillOf)),
      hatch: (hatched && !allSame(marks.map((mark) => mark.hatch))) || undefined,
      align: !allSame(marks.map((mark) => mark.text && `${mark.text.verticalAlign} ${mark.text.textAlign}`)) || undefined,
    },
    colourOnly: marks.some((mark) => mark.colourOnly) || undefined,
    locked: marks.some((mark) => mark.locked),
  };
}

/** The bar's paint is a text box's frame; its words have their own colour. */
function textPatch(stroke: AnnotationStroke, patch: QuickBarStylePatch): WalkthroughStrokeStylePatch {
  const text = boxedText(stroke)!;
  const format: TextFormatPatch = { ...patch.textFormat };
  if (patch.color) format.borderColor = patch.color;
  if (patch.opacity !== undefined) format.borderOpacity = patch.opacity;
  if (patch.fillColor !== undefined) format.fillColor = patch.fillColor === "none" ? "transparent" : patch.fillColor;
  if (patch.fillOpacity !== undefined) format.fillOpacity = patch.fillOpacity;
  if (patch.widthPx !== undefined || patch.opacity || patch.lineStyle) {
    // A line on a box that shows none asks for one.
    if (!patch.color && !textBoxFrame(text.kind, stroke.color, text.format).border) {
      format.borderColor = text.format?.borderColor ?? stroke.color;
    }
  }
  if (patch.widthPx !== undefined) format.borderWidth = patch.widthPx;
  if (patch.lineStyle) {
    const fits = text.kind === "text" || ["solid", "dashed", "dotted", "cloud"].includes(patch.lineStyle);
    if (fits) format.lineStyle = patch.lineStyle;
    if (patch.lineStyle === "cloud" && !text.format?.cloudIntensity) format.cloudIntensity = DEFAULT_CLOUD_INTENSITY;
  }
  if (patch.cloudIntensity !== undefined) format.cloudIntensity = patch.cloudIntensity;
  return {
    ...(patch.textColor ? { color: patch.textColor } : {}),
    ...(patch.fontSizePx !== undefined ? { fontSizePx: patch.fontSizePx } : {}),
    textFormat: format,
  };
}

const inRange = (value: number | undefined, min: number, max: number) =>
  Number.isFinite(value) && Number(value) >= min && Number(value) <= max;

/** A mark with a style change on it. Values out of range are left out. */
export function restyledMark(
  stroke: AnnotationStroke,
  patch: WalkthroughStrokeStylePatch,
  pageSize: { width: number; height: number } | undefined,
): AnnotationStroke {
  // One saved without a format gets it with its first change.
  if (patch.textFormat || pageSize) stroke = withStampFormat(
    stroke,
    pageSize && stampBoxPx(stroke, ptToPagePx(pageSize.width), ptToPagePx(pageSize.height)),
  );
  const next = restyledStroke(
    {
      ...stroke,
      color: typeof patch.color === "string" && HEX.test(patch.color) ? patch.color : stroke.color,
      widthPx: inRange(patch.widthPx, Number.MIN_VALUE, 200) ? Number(patch.widthPx) : stroke.widthPx,
      opacity: inRange(patch.opacity, 0, 1) ? Number(patch.opacity) : stroke.opacity,
    },
    patch,
    pageSize,
  );
  const text = next.text;
  if (!text) return next;
  let nextText = text;
  if (inRange(patch.fontSizePx, 6, 200)) nextText = { ...nextText, fontSizePx: Number(patch.fontSizePx) };
  if (patch.textFormat) {
    const { format, ...rest } = nextText;
    const nextFormat = patchTextFormat(format, patch.textFormat);
    // A stamp with every default is still one with a look of its own.
    const kept = nextFormat ?? (text.kind === "stamp" ? ({ textAlign: "left" } as const) : undefined);
    nextText = { ...rest, ...(kept ? { format: kept } : {}) };
  }
  if (nextText === text) return next;
  const restyled = { ...next, text: nextText };
  const { fontFamily, bold, italic } = patch.textFormat ?? {};
  const refont = [patch.fontSizePx, fontFamily, bold, italic].some((value) => value !== undefined);
  return refont && pageSize
    ? withRefittedTextBox(
        stroke as CanonicalAnnotationStroke,
        restyled as CanonicalAnnotationStroke,
        ptToPagePx(pageSize.width),
        ptToPagePx(pageSize.height),
      )
    : restyled;
}

/** A mark with a change from the bar on it. */
export function restyledByBar(
  stroke: AnnotationStroke,
  patch: QuickBarStylePatch,
  pageSize: { width: number; height: number } | undefined,
): AnnotationStroke {
  if (boxedText(stroke)) return restyledMark(stroke, textPatch(stroke, patch), pageSize);
  const { textColor: _words, textFormat: _format, fontSizePx: _size, ...paint } = patch;
  void [_words, _format, _size];
  return restyledMark(stroke, paint, pageSize);
}
