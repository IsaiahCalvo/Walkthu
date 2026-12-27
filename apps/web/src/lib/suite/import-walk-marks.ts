import { withCalloutLeader } from "@/components/viewer/stroke-layer/callout-leader";
import { normalizeAnnotationStroke, type AnnotationPoint, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { quadFromRect } from "@/lib/text-markup";
import type { TextFormat } from "@/lib/text-format";
import { uprightSpot } from "@/vendor/survey-viewer/src/suite/walkMarkup";
import { z } from "zod";

/**
 * A mark a job file says how to paint (its `style`, in points), read back as
 * the mark it was: walkMarkup.js in reverse (KAL-1018). Without this, opening a
 * walk's own job file kept a mark's shape and colour and dropped the rest.
 */
const spot = z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) });
const box = z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().finite(), height: z.number().finite() });
const number = z.number().finite().nullish();
const text = z.string().max(20_000).nullish();
const flag = z.boolean().nullish();
const loose = z.record(z.string(), z.unknown());

export const paintedMarkup = z.object({
  kind: z.literal("markup"),
  id: z.string().max(200).nullish(),
  pageId: z.string().min(1),
  shape: z.enum([
    "line", "arrow", "polyline", "polygon", "pen", "rectangle", "ellipse", "cloud", "text", "callout",
    "highlight", "underline", "strikeout", "squiggly", "link", "counter", "image",
  ]),
  outline: z.enum(["rectangle", "ellipse", "polygon", "polyline"]).nullish(),
  points: z.array(spot).min(1).max(10_000),
  box: z.array(spot).length(4).nullish(),
  boxes: z.array(box).max(32).nullish(),
  rings: z.array(z.array(spot)).max(32).nullish(),
  text,
  color: z.string().max(100).nullish(),
  subject: text,
  note: text,
  groupId: text,
  locked: flag,
  rotationDeg: number,
  measure: loose.nullish(),
  image: loose.nullish(),
  audio: loose.nullish(),
  counter: loose.nullish(),
  link: z.union([
    z.object({ kind: z.literal("url"), href: z.string() }),
    z.object({ kind: z.literal("page"), pageId: z.string() }),
    z.object({ kind: z.literal("area"), pageId: z.string(), rect: box }),
  ]).nullish(),
  style: z.object({
    width: number, opacity: number, dash: text, cloud: number, highlighter: flag, ink: flag,
    fill: text, fillOpacity: number, hatch: text, startHead: text, endHead: text, midpoint: spot.nullish(), splineStep: number,
    penType: text, penWidths: z.array(z.number()).nullish(), blend: text, link: text,
    fontSize: number, fontFamily: text, bold: flag, italic: flag, underline: flag, strike: flag, align: text, valign: text,
    padding: number, border: text, borderOpacity: number, borderWidth: number, stamp: flag,
  }),
});
export type PaintedMarkup = z.infer<typeof paintedMarkup>;

export type PaintedPage = {
  /** The page's size in points, as it shows. */
  width: number;
  height: number;
  /** The turn saved in its PDF: a job file counts from the page with no turn. */
  turn: number;
  /** The page a link goes to, by its name in the job file; null when it did not come along. */
  linkPage: (pageId: string) => { floorId: string; turn: number } | null;
};

const PX_PER_PT = 4 / 3;
const HEX = /^#[0-9a-f]{6}$/i;
const px = (points: number) => Math.round(points * PX_PER_PT * 1000) / 1000;
const round6 = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const unit = (value: number) => Math.min(1, Math.max(0, round6(value)));
const hex = (value: string | null | undefined) => (value && HEX.test(value) ? value : undefined);
const TEXT_KINDS = new Set(["highlight", "underline", "strikeout", "squiggly"]);

/** The same object without its empty fields. */
const only = <T extends object>(fields: T): T =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null)) as T;

const shownSpot = ({ x, y }: { x: number; y: number }, turn: number): AnnotationPoint => {
  const at = uprightSpot({ x, y }, 360 - turn);
  return { xPct: unit(at.x), yPct: unit(at.y) };
};

function shownBox(area: z.infer<typeof box>, turn: number) {
  const a = shownSpot(area, turn);
  const b = shownSpot({ x: area.x + area.width, y: area.y + area.height }, turn);
  const [left, right] = [Math.min(a.xPct, b.xPct), Math.max(a.xPct, b.xPct)];
  const [top, bottom] = [Math.min(a.yPct, b.yPct), Math.max(a.yPct, b.yPct)];
  return { left, top, right, bottom };
}

const ringOf = (points: AnnotationPoint[]) => {
  const [first, last] = [points[0], points[points.length - 1]];
  return points.length > 2 && first.xPct === last.xPct && first.yPct === last.yPct ? points : [...points, first];
};

function textFormat(mark: PaintedMarkup): TextFormat {
  const { style, shape } = mark;
  const callout = shape === "callout";
  // A callout nobody styled starts white with a thin line in its own colour,
  // and its words sit closer to the edge. Saying so again would move them.
  const plainFill = callout && style.fill?.toLowerCase() === "#ffffff" && style.fillOpacity === 0.92;
  const plainBorder = callout && (style.padding ?? 0) < 6;
  return only({
    bold: style.bold || undefined,
    italic: style.italic || undefined,
    underline: style.underline || undefined,
    strike: style.strike || undefined,
    fontFamily: style.fontFamily,
    textAlign: style.align,
    verticalAlign: style.valign,
    ...(plainFill ? {} : hex(style.fill) ? { fillColor: style.fill, fillOpacity: style.fillOpacity } : callout ? { fillColor: "transparent" } : {}),
    ...(plainBorder || !hex(style.border) ? {} : {
      borderColor: style.border, borderOpacity: style.borderOpacity, borderWidth: Math.max(1, px(style.borderWidth ?? 0.75)),
    }),
    lineStyle: style.cloud ? "cloud" : style.dash,
    cloudIntensity: style.cloud,
    arrowheadStyle: callout ? style.endHead : undefined,
  }) as TextFormat;
}

function build(parts: readonly PaintedMarkup[], page: PaintedPage): CanonicalAnnotationStroke | null {
  const [mark] = parts;
  const { style, shape } = mark;
  const shown = (points: readonly z.infer<typeof spot>[]) => points.map((at) => shownSpot(at, page.turn));
  const points = shown(mark.points);
  const base = {
    color: hex(mark.color) ?? "#ff0000",
    opacity: style.opacity ?? 1,
    widthPx: px(style.width ?? 0.75) || 1,
    ...only({
      subject: mark.subject, note: mark.note, groupId: mark.groupId, locked: mark.locked || undefined, rotationDeg: mark.rotationDeg || undefined,
    }),
  };
  const drawn = (line: AnnotationPoint[], rest: object) =>
    ({ ...base, points: line, geometry: { type: "centerline", segments: [line] }, ...rest }) as CanonicalAnnotationStroke;
  const rect = (rest: object) => drawn(ringOf(points.slice(0, 4)), rest);

  if (TEXT_KINDS.has(shape)) {
    const quads = (mark.boxes ?? []).map((area) => quadFromRect(shownBox(area, page.turn)));
    if (!quads.length) return null;
    const line = [quads[0][0], quads[0][3]];
    return drawn(line, { textMarkup: only({ kind: shape, text: mark.text ?? "", quads, overlapMode: style.blend === "uniform" ? "uniform" : undefined }) });
  }
  if (shape === "image") return rect({ shape: { kind: "rect" }, image: mark.image, ...(mark.audio ? { audio: mark.audio } : {}) });
  if (shape === "link") {
    let link: object | null = null;
    if (mark.link?.kind === "url") link = mark.link;
    else if (mark.link) {
      const target = page.linkPage(mark.link.pageId);
      if (target && mark.link.kind === "area") {
        const { left, top, right, bottom } = shownBox(mark.link.rect, target.turn);
        link = { kind: "area", floorId: target.floorId, pageIndex: 0, rect: { x: left, y: top, width: round6(right - left), height: round6(bottom - top) } };
      } else if (target) link = { kind: "page", floorId: target.floorId, pageIndex: 0 };
    }
    // The page it went to is not here, so the box has nowhere to go, but still shows.
    return rect({ shape: { kind: "rect" }, ...(link ? { link: { ...link, ...only({ style: style.link }) } } : {}) });
  }
  if (shape === "counter") {
    const { numberColor, ...counter } = mark.counter ?? {};
    return drawn(ringOf(points), {
      color: typeof numberColor === "string" ? numberColor : "#ffffff",
      opacity: 1,
      shape: { kind: "ellipse", fillColor: base.color, fillOpacity: style.opacity ?? 1 },
      counter: { ...counter, numberColor, pointerAngle: ((Number(counter.pointerAngle) || 0) + page.turn) % 360 },
    });
  }
  if (shape === "text" || shape === "callout") {
    const value = mark.text?.trim().slice(0, 4000);
    if (!value || !mark.box || !style.fontSize) return null;
    const format = textFormat(mark);
    const kind = shape === "callout" ? "callout" : style.stamp ? "stamp" : "text";
    const stroke = drawn(ringOf(shown(mark.box)), {
      widthPx: 1, text: { kind, value, fontSizePx: px(style.fontSize), ...(Object.keys(format).length ? { format } : {}) },
    });
    return shape === "callout" && points.length > 2
      ? withCalloutLeader(stroke, points[0], page.width * PX_PER_PT, page.height * PX_PER_PT, points[1])
      : stroke;
  }

  const lineStyle = style.cloud ? "cloud" : style.dash;
  if (shape === "pen") {
    const segments = parts.map((part) => shown(part.points));
    return {
      ...base, points: segments[0], geometry: { type: "centerline", segments },
      ...only({ lineStyle, penType: style.penType, penWidths: style.penWidths }),
    } as CanonicalAnnotationStroke;
  }
  if (style.ink) {
    const polygons = parts.map((part) => (part.rings ?? [part.points]).map(shown));
    return { ...base, points: polygons[0][0], geometry: { type: "outline", polygons }, ...only({ lineStyle }) } as CanonicalAnnotationStroke;
  }

  const outline = shape === "cloud" ? mark.outline ?? "rectangle" : shape;
  const kind = outline === "rectangle" ? "rect" : outline;
  const closed = kind === "rect" || kind === "ellipse" || kind === "polygon";
  const ends = kind === "line" || kind === "arrow";
  const [midpoint] = style.midpoint ? shown([style.midpoint]) : [];
  return drawn(closed ? ringOf(points) : ends ? [points[0], points[points.length - 1]] : points, only({
    lineStyle,
    measure: mark.measure,
    shape: only({
      kind,
      cloudIntensity: style.cloud,
      ...(closed && hex(style.fill) ? { fillColor: style.fill, fillOpacity: style.fillOpacity } : {}),
      hatch: style.hatch,
      startArrowheadStyle: style.startHead,
      arrowheadStyle: style.endHead ?? (kind === "arrow" ? "solidTriangle" : undefined),
      midpoint,
      spline: style.splineStep ? { step: style.splineStep } : undefined,
    }),
  }));
}

/** One mark from the markups that stand for it (the eraser can leave several), or null when Walkthru can't hold it. */
export function strokeFromPaintedMarkup(parts: readonly PaintedMarkup[], page: PaintedPage): CanonicalAnnotationStroke | null {
  const stroke = build(parts, page);
  const checked = stroke && normalizeAnnotationStroke(stroke);
  return checked?.ok ? checked.value : null;
}

/** The mark a markup is a piece of: walkMarkup.js numbers the pieces of one that the eraser cut. */
export const markOfPiece = (id: string) => id.replace(/:(?:run|outline):\d+$/, "");
