/**
 * What the settings row shows for a pick of several marks, as Survey's
 * (src/utils/selectionRestyle.js summarizeSelectionRestyle): each control shows
 * when at least one mark takes it, starts from the first mark that does, and
 * reads "Mixed" where they differ. Marks with no paint of their own (a
 * picture) and locked ones are left out.
 */
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { withStampFormat } from "@/lib/stamp-layout";
import type { TextFormat } from "@/lib/text-format";
import type { PenType } from "@/lib/markup-geometry/pen-types";
import { showsFillOpacity } from "../suite-opacity";
import type { ColourChange, ColourChangeMeta } from "../markup-style-controls";
import { takesEndings } from "../stroke-layer/shape-geometry";
import { hasRoomUpDown, quickBarPick, type PickedMark } from "./quick-bar-pick";
import type { QuickBarMark } from "./selection-quick-bar";

export type GroupStyle = {
  look: QuickBarMark;
  width: boolean;
  /** The line's opacity pill; "border" beside a fill. */
  opacity: "opacity" | "border" | null;
  fillOpacity: { value: number; mixed: boolean } | null;
  lineStyle: boolean;
  cloud: boolean;
  /** Set while every clouded mark shows Cloud and none shows another line. */
  cloudIntensity: number | null;
  /** Free pen strokes only; null type = they differ. */
  penType: { value: PenType | null } | null;
  /** From the lines and arrows of the pick; the other marks have none. */
  ends: { start: ArrowheadStyle; end: ArrowheadStyle; mixed: boolean } | null;
  /** All text boxes, or all callouts: the words' own row, from the first one. */
  words: { kind: "text" | "callout"; color: string; opacity: number; fontSizePx: number; format: TextFormat | undefined; alignMixed: boolean; canMoveUpDown: boolean } | null;
};

/** The marks of a pick that take a style change. */
export function takesStyle(stroke: AnnotationStroke): boolean {
  return !stroke.locked && !stroke.image && !stroke.counter;
}

const differ = <T>(values: readonly T[]) => values.some((value) => value !== values[0]);

export function groupStyle(
  picked: readonly PickedMark[],
  /** What the bar shows for each of the PDF's own marks in the pick. */
  pdfPaint: readonly QuickBarMark[] = [],
): GroupStyle | null {
  const marks = picked.filter(({ stroke }) => takesStyle(stroke));
  const pdf = pdfPaint.filter((mark) => !mark.locked);
  const look = quickBarPick(marks, { count: pdf.length, paint: pdf });
  if (!look) return null;
  const bars = [
    ...marks.map((mark) => ({ measure: Boolean(mark.stroke.measure), bar: quickBarPick([mark])! })),
    ...pdf.map((bar) => ({ measure: false, bar })),
  ];
  const strokes = marks.map(({ stroke }) => withStampFormat(stroke));
  const styled = bars.filter(({ bar }) => bar.lineStyles.length > 0);
  const filled = bars.filter(({ bar }) => bar.fillable);
  const inked = strokes.some((stroke) => !stroke.textMarkup) || pdf.some((mark) => !mark.colourOnly);
  const fills = filled.map(({ bar }) =>
    !bar.fillColor || bar.fillColor === "none" ? 0 : Math.round((bar.fillOpacity ?? 1) * 100));
  const fillsDiffer = differ(fills);
  const clouded = strokes.find((stroke) => (stroke.text ? stroke.text.format?.lineStyle : stroke.lineStyle) === "cloud");
  const pens = pdf.length === 0 && marks.every(({ kind, stroke }) =>
    (kind === "pen" || kind === "highlighter") && !stroke.shape && !stroke.text && !stroke.textMarkup && stroke.geometry?.type !== "outline");
  const penTypes = strokes.map((stroke) => stroke.penType ?? "basic");
  const ends = bars.flatMap(({ bar, measure }) => (measure || !bar.ends ? [] : [bar.ends]));
  // One measurement alone shows its ends too, though the small bar leaves them out.
  const only = bars.length === 1 ? strokes[0] : undefined;
  if (only?.measure && takesEndings(only.shape?.kind, only.measure.kind)) {
    ends.push({ start: only.shape?.startArrowheadStyle ?? "none", end: only.shape?.arrowheadStyle ?? "none" });
  }
  const firstEnds = ends[0];
  const firstText = pdf.length === 0 ? strokes[0]!.text : undefined;
  const oneTool = !differ(bars.map(({ bar }) => bar.tool));
  // A clouded mark picked first has its line style in `look`; one picked later does not.
  const firstStyled = styled[0]?.bar;
  return {
    look: { ...look, lineStyle: firstStyled?.lineStyle ?? look.lineStyle },
    width: inked,
    opacity: inked || pdf.length > 0 ? (look.fillable ? "border" : "opacity") : null,
    fillOpacity:
      filled.length > 0 && (fillsDiffer || showsFillOpacity(look.fillColor, look.fillOpacity ?? 1))
        ? { value: (fills[0] ?? 100) / 100, mixed: fillsDiffer }
        : null,
    lineStyle: styled.length > 0,
    cloud: styled.some(({ bar }) => bar.lineStyles.includes("cloud")),
    cloudIntensity:
      clouded && !look.mixed?.lineStyle
        ? (clouded.text ? clouded.text.format?.cloudIntensity : clouded.shape?.cloudIntensity) ?? DEFAULT_CLOUD_INTENSITY
        : null,
    penType: pens ? { value: differ(penTypes) ? null : penTypes[0]! } : null,
    ends:
      firstEnds
        ? { ...firstEnds, mixed: differ(ends.map((end) => end.start)) || differ(ends.map((end) => end.end)) }
        : null,
    words:
      oneTool && firstText
        ? {
            kind: firstText.kind === "callout" ? "callout" : "text",
            color: strokes[0]!.color,
            opacity: strokes[0]!.opacity,
            fontSizePx: firstText.fontSizePx,
            format: firstText.format,
            alignMixed: differ(strokes.map(({ text }) => `${text?.format?.verticalAlign ?? "top"} ${text?.format?.textAlign ?? "left"}`)),
            canMoveUpDown: marks.some(hasRoomUpDown),
          }
        : null,
  };
}

const PAINTS = ["color", "opacity", "fillColor", "fillOpacity"] as const;
type Paint = { [Key in (typeof PAINTS)[number]]?: string | number };

/**
 * What one write of the colour picker does to several marks (Survey's
 * resolveGroupPaintWrite). The picker always sends the colour AND its opacity,
 * so the one the user left alone comes back unchanged; writing it to every mark
 * would flatten marks that differ. An unchanged value is dropped, but for a
 * clicked colour, which makes them all that colour. `shown` is what the row
 * showed before the drag began. Null: nothing to write.
 */
export function groupPaintChange(
  change: ColourChange,
  shown: Paint,
  phase: ColourChangeMeta["phase"],
): ColourChange | null {
  const next: Paint = {};
  for (const key of PAINTS) {
    const value = change[key];
    if (value === undefined) continue;
    const isColour = key === "color" || key === "fillColor";
    const same = String(value).toLowerCase() === String(shown[key] ?? (key === "fillColor" ? "none" : "")).toLowerCase();
    if (same && !(isColour && !phase)) continue;
    next[key] = isColour ? String(value).toLowerCase() : value;
  }
  return Object.keys(next).length > 0 ? (next as ColourChange) : null;
}
