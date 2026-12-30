import { textBoxSizeForContent } from "@/components/viewer/stroke-layer/text-box-layout";
import { withCalloutLeader } from "@/components/viewer/stroke-layer/callout-leader";
import { normalizeAnnotationStroke, type AnnotationPoint, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { z } from "zod";

const position = z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) });

/** A drawn mark as the three apps write it in a job package (packageMarkup's reverse). */
export const importMarkup = z.object({
  kind: z.literal("markup"),
  /** Its id in the job file, kept so the app that sent it knows it again. */
  id: z.string().min(1).max(200).optional().catch(undefined),
  pageId: z.string().min(1),
  shape: z.enum(["line", "arrow", "polyline", "polygon", "pen", "rectangle", "ellipse", "cloud", "text", "callout"]),
  points: z.array(position).min(1).max(10_000),
  text: z.string().max(20_000).nullish(),
  color: z.string().max(100).nullish(),
});
export type ImportMarkup = z.infer<typeof importMarkup>;

const RED = "#ef4444";
const LINE_WIDTH_PX = 2;
const FONT_SIZE_PX = 14;
const ELLIPSE_STEPS = 32;

/** Six decimals is finer than a pixel on any page, and keeps a long pen line under the save limit. */
const round6 = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const same = (a: AnnotationPoint, b: AnnotationPoint) => a.xPct === b.xPct && a.yPct === b.yPct;
const closed = (points: AnnotationPoint[]) => points.length > 2 && same(points[0], points[points.length - 1]);
const ringOf = (points: AnnotationPoint[]) => (closed(points) ? points : [...points, points[0]]);

/** Two opposite corners as a box's four corners, back to the start. */
function boxOf([a, b]: AnnotationPoint[]): AnnotationPoint[] {
  const [left, right] = [Math.min(a.xPct, b.xPct), Math.max(a.xPct, b.xPct)];
  const [top, bottom] = [Math.min(a.yPct, b.yPct), Math.max(a.yPct, b.yPct)];
  return [
    { xPct: left, yPct: top }, { xPct: right, yPct: top },
    { xPct: right, yPct: bottom }, { xPct: left, yPct: bottom }, { xPct: left, yPct: top },
  ];
}

function ellipseIn([a, b]: AnnotationPoint[]): AnnotationPoint[] {
  const ring = Array.from({ length: ELLIPSE_STEPS }, (_, step) => {
    const angle = (step / ELLIPSE_STEPS) * Math.PI * 2;
    return {
      xPct: Math.min(1, Math.max(0, (a.xPct + b.xPct) / 2 + (Math.abs(b.xPct - a.xPct) / 2) * Math.cos(angle))),
      yPct: Math.min(1, Math.max(0, (a.yPct + b.yPct) / 2 + (Math.abs(b.yPct - a.yPct) / 2) * Math.sin(angle))),
    };
  });
  return [...ring, ring[0]];
}

function textBox(origin: AnnotationPoint, value: string, kind: "text" | "callout", page: { width: number; height: number }) {
  const { widthPct, heightPct } = textBoxSizeForContent({
    pageWidth: page.width, pageHeight: page.height, fontSizePx: FONT_SIZE_PX, value, kind,
  });
  const left = Math.max(0, Math.min(origin.xPct, 1 - widthPct));
  const top = Math.max(0, Math.min(origin.yPct, 1 - heightPct));
  return boxOf([{ xPct: left, yPct: top }, { xPct: Math.min(1, left + widthPct), yPct: Math.min(1, top + heightPct) }]);
}

/**
 * A package's mark as a mark Walkthru can save, or null when it can't be one.
 * Plot gives a rectangle and a cloud as two corners, Survey an ellipse too;
 * Walkthru gives each as its drawn ring. `page` is the page's size in points.
 */
export function strokeFromMarkup(
  mark: ImportMarkup,
  page: { width: number; height: number },
  sourceApp?: string,
): CanonicalAnnotationStroke | null {
  const given = mark.points.map(({ x, y }) => ({ xPct: round6(x), yPct: round6(y) }));
  const color = mark.color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(mark.color) ? mark.color : RED;
  const base = { color, opacity: 1, widthPx: LINE_WIDTH_PX };
  const drawn = (points: AnnotationPoint[], rest: Partial<CanonicalAnnotationStroke> = {}) =>
    ({ ...base, points, geometry: { type: "centerline", segments: [points] }, ...rest }) as CanonicalAnnotationStroke;

  const build = (): CanonicalAnnotationStroke | null => {
    if (mark.shape === "text" || mark.shape === "callout") {
      const value = mark.text?.trim().slice(0, 4000);
      if (!value) return null;
      const callout = mark.shape === "callout" && given.length >= 2;
      const kind = callout ? "callout" : "text";
      const box = textBox(callout ? given[given.length - 1] : given[0], value, kind, page);
      const stroke = drawn(box, { widthPx: 1, text: { kind, value, fontSizePx: FONT_SIZE_PX } });
      return callout
        ? withCalloutLeader(stroke, given[0], page.width, page.height, given.length > 2 ? given[1] : undefined)
        : stroke;
    }
    if (given.length < 2) return null;
    if (mark.shape === "pen") return drawn(given);
    if (mark.shape === "line") return drawn([given[0], given[given.length - 1]], { shape: { kind: "line" } });
    if (mark.shape === "arrow") {
      return drawn([given[0], given[given.length - 1]], { shape: { kind: "arrow", arrowheadStyle: "solidTriangle" } });
    }
    if (mark.shape === "polyline") return drawn(given, { shape: { kind: "polyline" } });
    if (mark.shape === "ellipse") {
      return drawn(given.length === 2 ? ellipseIn(given) : ringOf(given), { shape: { kind: "ellipse" } });
    }
    const cloud = mark.shape === "cloud" ? { lineStyle: "cloud" as const } : {};
    // Only Walkthru draws a cloud along an open line; the others leave the last side out.
    if (mark.shape === "cloud" && sourceApp === "walkthru" && !closed(given)) {
      return drawn(given, { shape: { kind: "polyline" }, ...cloud });
    }
    const ring = given.length === 2 ? boxOf(given) : ringOf(given);
    const kind = mark.shape !== "polygon" && ring.length === 5 ? "rect" : "polygon";
    return drawn(ring, { shape: { kind }, ...cloud });
  };

  const stroke = build();
  const checked = stroke && normalizeAnnotationStroke(stroke);
  return checked?.ok ? checked.value : null;
}
