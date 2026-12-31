import { countWrappedLines } from "@/components/viewer/stroke-layer/text-box-layout";
import { ANNOTATION_MUTATION_LIMITS, normalizeAnnotationStroke, type AnnotationPoint, type CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { LINK_FILL } from "@/lib/link-marks";
import { cleanMarkWords } from "@/lib/mark-words";
import { bentLineAsPolyline, bentLineMeasure } from "@/lib/measure/bent-line";
import type { AnnotationMeasure } from "@/lib/measure/measure-scale";
import type { LinkRect, MarkCounter } from "@/lib/survey-tool-marks";
import { textBoxPaddingPx, type TextFormat } from "@/lib/text-format";
import { quadFromRect, turnToward, type SavedTextMarkupKind } from "@/lib/text-markup";
import { uprightSpot } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";

type Spot = { x: number; y: number };
type Shape = NonNullable<CanonicalAnnotationStroke["shape"]>;

/** How a mark is painted, in points (walkMarkup.js). Every field may be missing. */
type Look = {
  width?: number;
  opacity?: number;
  dash?: CanonicalAnnotationStroke["lineStyle"];
  cloud?: number;
  fill?: string;
  fillOpacity?: number;
  hatch?: Shape["hatch"];
  startHead?: Shape["startArrowheadStyle"];
  endHead?: Shape["arrowheadStyle"];
  midpoint?: Spot;
  splineStep?: number;
  highlighter?: boolean;
  penType?: CanonicalAnnotationStroke["penType"];
  penWidths?: number[];
  blend?: "uniform";
  link?: "box" | "dashed" | "underline" | "none";
  fontSize?: number;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: TextFormat["textAlign"];
  valign?: TextFormat["verticalAlign"];
  padding?: number;
  border?: string;
  borderOpacity?: number;
  borderWidth?: number;
  stamp?: boolean;
  /** Survey's sticky note: the colour of its little square. */
  sticky?: string;
};

/** A mark as Walkthru writes it in a job file (walkMarkup.js, `walkMarkups`), and Survey (surveyMarkup.js). */
export type WalkMarkup = {
  id: string;
  pageId: string;
  shape: string;
  points: Spot[];
  style: Look;
  color?: string;
  text?: string;
  subject?: string;
  note?: string;
  groupId?: string;
  locked?: boolean;
  rotationDeg?: number;
  outline?: string;
  box?: Spot[];
  boxes?: LinkRect[];
  quads?: Spot[][];
  rings?: Spot[][];
  image?: CanonicalAnnotationStroke["image"];
  audio?: CanonicalAnnotationStroke["audio"];
  counter?: MarkCounter;
  measure?: AnnotationMeasure;
  link?: { kind: "url"; href: string } | { kind: "page"; pageId: string } | { kind: "area"; pageId: string; rect: LinkRect };
};

/** id: its id in the file. */
export type ImportMark = { id?: string; kind: "pen" | "highlighter"; stroke: CanonicalAnnotationStroke };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const areSpots = (value: unknown): value is Spot[] => Array.isArray(value) && value.length > 0 &&
  value.every((spot) => isRecord(spot) && Number.isFinite(spot.x) && Number.isFinite(spot.y));

/** True for a mark that carries Walkthru's own look. The rest is checked when the mark is made. */
export function isWalkMarkup(value: unknown): value is WalkMarkup {
  return isRecord(value) && value.kind === "markup" && typeof value.id === "string" && typeof value.pageId === "string" &&
    typeof value.shape === "string" && isRecord(value.style) && areSpots(value.points) &&
    (value.box === undefined || areSpots(value.box)) &&
    (value.rings === undefined || (Array.isArray(value.rings) && value.rings.every(areSpots)));
}

/** The mark a piece came from: the eraser can cut one mark in several. */
export const walkMarkId = ({ id }: Pick<WalkMarkup, "id">) => id.replace(/:(?:run|outline):\d+$/, "");

/** The same object without its empty fields. */
const only = <T extends object>(fields: T): T =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null)) as T;
const px = (pt: number) => Math.round((pt / 0.75) * 1000) / 1000;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Survey leaves the last corner of a box or a polygon out; Walkthru saves the ring closed. */
const closed = (points: AnnotationPoint[]) => {
  const [first, last] = [points[0]!, points[points.length - 1]!];
  return points.length < 3 || (first.xPct === last.xPct && first.yPct === last.yPct) ? points : [...points, first];
};
/** Survey names a group `grp-` and an id. */
const groupOf = (id: string | undefined) =>
  id?.match(/^(?:grp-)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i)?.[1];

type Where = {
  /** The turn saved in a page's PDF. */
  turnOf: (pageId: string) => number;
  /** The id a page a link goes to will have. */
  floorOf: (pageId: string) => string | undefined;
  /** A page's size as it shows. */
  sizeOf: (pageId: string) => { width: number; height: number } | undefined;
  sourceApp?: string;
};

/**
 * One Walkthru mark from the pieces that stand for it in a job file: what
 * `walkMarkups` wrote, read back, so a walk opened again looks as it did, or
 * what Survey wrote. Null when it is no mark Walkthru can save.
 */
export function strokeFromWalkMarkup(
  pieces: readonly WalkMarkup[],
  { turnOf, floorOf, sizeOf, sourceApp }: Where,
): ImportMark | null {
  const [mark] = pieces;
  if (!mark) return null;
  const look = mark.style;
  // A job file counts from the page with no turn; Walkthru saves a mark from the page as it shows.
  const spotOn = (pageId: string, spot: Spot): Spot => uprightSpot(spot, 360 - turnOf(pageId));
  const at = (spot: Spot): AnnotationPoint => {
    const { x, y } = spotOn(mark.pageId, spot);
    return { xPct: clamp(x), yPct: clamp(y) };
  };
  const boxOn = (pageId: string, { x, y, width, height }: LinkRect): LinkRect => {
    const a = spotOn(pageId, { x, y });
    const b = spotOn(pageId, { x: x + width, y: y + height });
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
  };
  const ringOf = (spots: Spot[]) => {
    const ring = spots.slice(0, 4).map(at);
    return [...ring, ring[0]!];
  };
  // Survey gives a turned box of words or a turned picture as its corners alone.
  const turnOfBox = ([from, to]: AnnotationPoint[]) => {
    const size = sizeOf(mark.pageId);
    if (mark.rotationDeg !== undefined || !size || !from || !to) return mark.rotationDeg;
    const degrees = Math.atan2((to.yPct - from.yPct) * size.height, (to.xPct - from.xPct) * size.width) * 180 / Math.PI;
    const turned = Math.round(((degrees + 360) % 360) * 100) / 100;
    return turned > 0.05 && turned < 359.95 ? turned : undefined;
  };

  const base = only({
    // A picture has no colour of its own.
    color: mark.color ?? "#000000",
    opacity: look.opacity ?? 1,
    widthPx: look.width ? Math.min(px(look.width), ANNOTATION_MUTATION_LIMITS.maxWidthPx) : 1,
    subject: mark.subject,
    note: mark.note,
    groupId: groupOf(mark.groupId),
    locked: mark.locked,
    rotationDeg: mark.rotationDeg,
  });
  const drawn = (segments: AnnotationPoint[][], rest: Partial<CanonicalAnnotationStroke> = {}): CanonicalAnnotationStroke =>
    ({ ...base, points: segments[0]!, geometry: { type: "centerline", segments }, ...only(rest) });

  const shapeLook = (kind: Shape["kind"]): Shape => only({
    kind,
    cloudIntensity: look.cloud,
    fillColor: look.fill,
    fillOpacity: look.fill === undefined ? undefined : look.fillOpacity,
    hatch: look.hatch,
    startArrowheadStyle: look.startHead,
    arrowheadStyle: look.endHead ?? (kind === "arrow" ? "none" : undefined),
    midpoint: look.midpoint && at(look.midpoint),
    spline: look.splineStep ? { step: look.splineStep } : undefined,
  });

  /** Survey's sticky note is a small square whose words show when it is picked, as a mark's note does here. */
  const stickyNote = (color: string) => mark.box ? drawn([ringOf(mark.box)], {
    shape: { kind: "rect", fillColor: color, fillOpacity: 1, sticky: true }, note: mark.note ?? (cleanMarkWords({ note: mark.text ?? "" }).note || undefined),
  }) : null;

  /**
   * Another app may keep its words nearer the side of the box than Walkthru does, as Plot does round a
   * measurement ("94.4°"). Where that would break a line, the box grows by the difference and the words stay put.
   * Survey keeps them further off. Words with no border or fill would then step up and left on every trip, so
   * their unseen box shrinks by the difference.
   */
  const roomForWords = (box: AnnotationPoint[], kind: "text" | "callout" | "stamp", value: string, fontSizePx: number, format: TextFormat) => {
    const size = sizeOf(mark.pageId);
    const [from, to] = box;
    if (!size || !from || !to || look.padding === undefined || kind === "stamp") return box;
    const [across, down] = [px((to.xPct - from.xPct) * size.width), px((to.yPct - from.yPct) * size.height)];
    const width = Math.hypot(across, down);
    const grow = textBoxPaddingPx(kind, format) - px(look.padding);
    if (!(width > 0) || grow === 0) return box;
    const lines = (inner: number) => countWrappedLines(value, inner, fontSizePx, format);
    if (grow < 0) {
      const cut = grow + 0.05; // a hair of room, so rounding never breaks a snug line
      const low = box[3];
      if (kind !== "text" || format.borderColor || format.fillColor || !low) return box;
      const [over, drop] = [px((low.xPct - from.xPct) * size.width), px((low.yPct - from.yPct) * size.height)];
      const height = Math.hypot(over, drop);
      if (height + 2 * cut < fontSizePx || width + 2 * cut < fontSizePx) return box;
      return box.map(({ xPct, yPct }, corner) => {
        const side = corner === 1 || corner === 2 ? cut / width : -cut / width;
        const end = corner === 2 || corner === 3 ? cut / height : -cut / height;
        return {
          xPct: clamp(xPct + (side * across + end * over) / px(size.width)),
          yPct: clamp(yPct + (side * down + end * drop) / px(size.height)),
        };
      });
    }
    if (lines(width - 2 * px(look.padding)) >= lines(width - 2 * textBoxPaddingPx(kind, format))) return box;
    const [dx, dy] = [(across / width) * grow / px(size.width), (down / width) * grow / px(size.height)];
    return box.map(({ xPct, yPct }, corner) => {
      const side = corner === 1 || corner === 2 ? 1 : -1;
      return { xPct: clamp(xPct + side * dx), yPct: clamp(yPct + side * dy) };
    });
  };

  const words = (): CanonicalAnnotationStroke | null => {
    if (!mark.text || !mark.box || !look.fontSize) return null;
    const callout = mark.shape === "callout";
    const kind: "text" | "callout" | "stamp" = look.stamp ? "stamp" : callout ? "callout" : "text";
    // A callout with no colors of its own is white with a line in its own color.
    const plainFill = callout && look.fill === "#ffffff" && look.fillOpacity === 0.92;
    const ownBorder = !callout || look.padding === 6;
    const format = only<TextFormat>({
      bold: look.bold, italic: look.italic, underline: look.underline, strike: look.strike,
      fontFamily: look.fontFamily, textAlign: look.align,
      // Survey sets a callout's words in the middle unless told otherwise, Walkthru at the top.
      verticalAlign: look.valign ?? (callout && sourceApp === "survey" ? "middle" : undefined),
      fillColor: plainFill ? undefined : look.fill ?? (callout ? "transparent" : undefined),
      fillOpacity: plainFill || look.fill === undefined || look.fillOpacity === 1 ? undefined : look.fillOpacity,
      borderColor: ownBorder ? look.border : undefined,
      borderOpacity: look.border === undefined || look.borderOpacity === 1 ? undefined : look.borderOpacity,
      borderWidth: look.border === undefined || !look.borderWidth || px(look.borderWidth) === 1 ? undefined : px(look.borderWidth),
      lineStyle: look.cloud ? "cloud" : look.dash,
      cloudIntensity: look.cloud,
      arrowheadStyle: callout ? look.endHead : undefined,
    });
    const value = mark.text.slice(0, ANNOTATION_MUTATION_LIMITS.maxTextLength);
    const fontSizePx = Math.min(200, Math.max(6, px(look.fontSize)));
    const box = roomForWords(ringOf(mark.box), kind, value, fontSizePx, format);
    const [tip, knee] = mark.points.map(at);
    // The leader ends at the middle of the side of the box that is nearer the knee.
    const [left, right] = [Math.min(box[0]!.xPct, box[2]!.xPct), Math.max(box[0]!.xPct, box[2]!.xPct)];
    const leader = callout && mark.points.length > 2 && tip && knee
      ? [[tip, knee, {
          xPct: Math.abs(knee.xPct - left) <= Math.abs(knee.xPct - right) ? left : right,
          yPct: (box[0]!.yPct + box[2]!.yPct) / 2,
        }]] : [];
    return drawn([box, ...leader], {
      widthPx: look.stamp && look.borderWidth ? px(look.borderWidth) : 1,
      rotationDeg: callout ? mark.rotationDeg : turnOfBox(box),
      text: only({ kind, value, fontSizePx, format: Object.keys(format).length ? format : undefined }),
    });
  };

  const build = (): CanonicalAnnotationStroke | null => {
    const points = mark.points.map(at);
    switch (mark.shape) {
      case "text":
      case "callout":
        return look.sticky ? stickyNote(look.sticky) : words();
      case "highlight":
      case "underline":
      case "strikeout":
      case "squiggly": {
        const quads = (mark.boxes ?? []).map((box) => {
          const { x, y, width, height } = boxOn(mark.pageId, box);
          return quadFromRect({ left: clamp(x), top: clamp(y), right: clamp(x + width), bottom: clamp(y + height) });
        });
        // Which way the words read, off their own corners as they lie on this page.
        const [from, to] = (mark.quads?.[0] ?? mark.points).map(at);
        const turn = from && to ? turnToward(to.xPct - from.xPct, to.yPct - from.yPct) : 0;
        // The corners come from the words' own top left; the mark here is an upright box from the page's.
        const corners = mark.points.map(at);
        const [xs, ys] = [corners.map(({ xPct }) => xPct), corners.map(({ yPct }) => yPct)];
        const [left, top, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        const box = [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]].map(([xPct, yPct]) => ({ xPct: xPct!, yPct: yPct! }));
        return drawn([box], {
          rotationDeg: turn || undefined,
          textMarkup: only({ kind: mark.shape as SavedTextMarkupKind, text: mark.text ?? "", quads, overlapMode: mark.shape === "highlight" ? look.blend : undefined }),
        });
      }
      case "image": {
        const box = ringOf(mark.points);
        return drawn([box], { rotationDeg: turnOfBox(box), shape: { kind: "rect" }, image: mark.image, audio: mark.audio });
      }
      case "link": {
        const { link } = mark;
        const floorId = link && link.kind !== "url" ? floorOf(link.pageId) : undefined;
        const target = link?.kind === "url" ? { kind: link.kind, href: link.href }
          : link?.kind === "page" && floorId ? { kind: link.kind, floorId, pageIndex: 0 }
          : link?.kind === "area" && floorId ? { kind: link.kind, floorId, pageIndex: 0, rect: boxOn(link.pageId, link.rect) }
          : null;
        // The page it goes to didn't come along: the box still shows.
        return drawn([ringOf(mark.points)], {
          shape: { kind: "rect", ...(target ? LINK_FILL : {}) }, lineStyle: look.dash,
          ...(target ? { link: only({ ...target, style: look.link === "box" ? undefined : look.link }) } : {}),
        });
      }
      case "counter": {
        if (!mark.counter) return null;
        const { numberColor, pointerAngle, ...counter } = mark.counter;
        return drawn([points], {
          color: numberColor ?? "#ffffff",
          opacity: 1,
          shape: only({ kind: "ellipse" as const, fillColor: mark.color, fillOpacity: look.opacity }),
          counter: { ...counter, pointerAngle: (pointerAngle + turnOf(mark.pageId)) % 360 },
        });
      }
      case "pen":
        return drawn(pieces.map((piece) => piece.points.map(at)), {
          lineStyle: look.dash, penType: look.penType, penWidths: pieces.length === 1 ? look.penWidths : undefined,
        });
    }
    // Older Plot files have the pieces of an erased ink with no rings.
    if (mark.rings || (mark.shape === "polygon" && pieces.length > 1)) {
      const polygons = pieces.map((piece) => (piece.rings ?? [piece.points]).map((ring) => ring.map(at)));
      return { ...base, points: polygons[0]![0]!, geometry: { type: "outline", polygons }, ...only({ penType: look.penType }) };
    }
    const cloud = mark.shape === "cloud";
    const name = cloud ? mark.outline ?? "rectangle" : mark.shape;
    const kind = (name === "rectangle" ? "rect" : name) as Shape["kind"];
    // An arrow with no ending of its own is one with its head taken off.
    return drawn([kind === "rect" || kind === "polygon" || kind === "ellipse" ? closed(points) : points], { shape: shapeLook(kind), lineStyle: cloud ? "cloud" : look.dash, measure: mark.measure });
  };

  const stroke = build();
  const save = (each: CanonicalAnnotationStroke) => {
    const checked = normalizeAnnotationStroke(each);
    return checked.ok ? checked.value : null;
  };
  // Survey also measures a hatched area, an arrow and a bent line. Here the area and
  // the arrow keep the measurement, and the bent line is a polyline that keeps both.
  const { hatch: _hatch, startArrowheadStyle: _start, arrowheadStyle: _end, ...plain } = stroke?.shape ?? { kind: "line" as const };
  const measured = stroke?.measure && (plain.midpoint && stroke.measure.kind === "length"
    ? bentAndMeasured(stroke, plain.midpoint)
    : { ...stroke, shape: { ...plain, kind: plain.kind === "arrow" ? "line" as const : plain.kind } });
  const kept = stroke && (save(stroke) ?? (measured && save(measured)) ?? save({ ...stroke, measure: undefined }));
  if (!kept) return null;
  const onWords = ["highlight", "underline", "strikeout", "squiggly"].includes(mark.shape);
  return { kind: look.highlighter || onWords ? "highlighter" : "pen", stroke: kept };
}

function bentAndMeasured(stroke: CanonicalAnnotationStroke, middle: AnnotationPoint): CanonicalAnnotationStroke {
  const spot = ({ xPct, yPct }: AnnotationPoint) => ({ x: xPct, y: yPct });
  const points = bentLineAsPolyline(spot(stroke.points[0]!), spot(stroke.points.at(-1)!), spot(middle))
    .map(({ x, y }) => ({ xPct: clamp(x), yPct: clamp(y) }));
  return {
    ...stroke, points, geometry: { type: "centerline", segments: [points] },
    shape: { kind: "polyline" }, measure: stroke.measure && bentLineMeasure(stroke.measure),
  };
}
