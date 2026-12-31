// Properties panel (Nightly, flag "properties-panel"), after Survey's
// utils/selectionProperties.js: the pure part. What the Transform boxes read
// and how a typed value turns into new marks.
//
// Units are page points from the page's top-left, Y down. X and Y are the
// top-left of the box round the picked marks; W and H are that box's size.
// On a phone W and H are always the box's own, and "Turn" turns the picked
// marks by the typed degrees, clockwise, round their middle.
import { parseTypedNumber } from "@/vendor/survey-viewer/src/utils/typedNumber.js";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { CommentPerson } from "@/lib/annotation-comments";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import { markupKindLabel } from "../markups/markups-model";
import { colourKey } from "../selection/mark-colours";
import { unionPickBox, type PickBox, type PickedMarkFacts } from "../selection/pick-move";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { marksBounds, shiftMark } from "../stroke-layer/mark-clipboard";
import { annotationPageKey } from "../stroke-layer/stroke-layer-model";
import { transformStroke, type StrokeTransform } from "../selection/stroke-selection-model";
import type { PageSizePt } from "../stroke-layer/measure-tool";

export const MIN_TYPED_SIZE = 1;
const WHOLE_WITHIN = 0.05;

export type TransformField = "x" | "y" | "w" | "h" | "turn";
export type TransformRead = { x: number; y: number; w: number; h: number };
export type PlannedChange = { annotationId: string; stroke: CanonicalAnnotationStroke };

/** Up to 2 decimals, no trailing zeros ("300.71", "72", "0.5"). A hair off a whole number reads as it. */
export function formatPt(value: number): string {
  if (!Number.isFinite(value)) return "";
  const whole = Math.round(value);
  const rounded = Math.abs(value - whole) <= WHOLE_WITHIN ? whole : Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** A typed number, or null when the box holds no number. */
/** The number typed, "2,5" as well as "2.5". */
export const parseTyped: (text: string) => number | null = parseTypedNumber;

export function headerCountText(count: number): string {
  const n = Math.max(0, Math.floor(count) || 0);
  return `${n} annotation${n === 1 ? "" : "s"} selected`;
}

/** One kind for several marks, or "Mixed subjects", in the Annotations panel's words. */
export function selectionKindLabel(annotations: readonly AnnotationRecord[], pdfKinds: readonly string[] = []): string {
  const kinds = new Set([...annotations.map(markupKindLabel), ...pdfKinds]);
  if (kinds.size === 0) return "";
  return kinds.size === 1 ? [...kinds][0]! : "Mixed subjects";
}

/** Marks the boxes can change: not locked, not a text highlight. */
export function changeableMarks(annotations: readonly AnnotationRecord[]): AnnotationRecord[] {
  return annotations.filter((a) => !a.stroke.locked && !a.stroke.textMarkup);
}

/** The Transform boxes for the picked marks, or null when there is nothing to read. */
export function readTransform(
  annotations: readonly AnnotationRecord[],
  page: PageSizePt | null | undefined,
): TransformRead | null {
  if (!page || !(page.width > 0) || !(page.height > 0) || annotations.length === 0) return null;
  const box = marksBounds(annotations.map((a) => a.stroke as CanonicalAnnotationStroke));
  if (!box) return null;
  return {
    x: box.left * page.width,
    y: box.top * page.height,
    w: (box.right - box.left) * page.width,
    h: (box.bottom - box.top) * page.height,
  };
}

/** The box round your own picked marks and the PDF's own ones, in page points. */
export function joinTransform(a: TransformRead | null, b: TransformRead | null): TransformRead | null {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** What a typed value does to the box, in page points, or null when it does nothing. */
export function typedTransform(read: TransformRead, field: TransformField, value: number): StrokeTransform | null {
  if (!Number.isFinite(value)) return null;
  if (field === "x" || field === "y") {
    const delta = value - read[field];
    if (Math.abs(delta) < 0.005) return null;
    return { kind: "move", dx: field === "x" ? delta : 0, dy: field === "y" ? delta : 0 };
  }
  if (field === "w" || field === "h") {
    const size = Math.max(MIN_TYPED_SIZE, value);
    // A flat line has no width (or height) to stretch.
    if (read[field] < 0.01 || Math.abs(size - read[field]) < 0.005) return null;
    const scale = size / read[field];
    return {
      kind: "resize",
      anchorX: read.x,
      anchorY: read.y,
      scaleX: field === "w" ? scale : 1,
      scaleY: field === "h" ? scale : 1,
    };
  }
  const turn = ((value % 360) + 360) % 360;
  if (turn < 0.005) return null;
  return { kind: "rotate", angleDeg: turn, cx: read.x + read.w / 2, cy: read.y + read.h / 2 };
}

/**
 * The marks after a typed value: X / Y move the box, W / H stretch it from
 * its top-left corner, Turn turns it round its middle. Returns no change
 * when the value would do nothing or cannot apply. `whole` is the box when
 * the PDF's own marks are picked too.
 */
export function planTypedChange(
  annotations: readonly AnnotationRecord[],
  page: PageSizePt | null | undefined,
  field: TransformField,
  value: number,
  whole?: TransformRead,
): PlannedChange[] {
  if (!page) return [];
  const marks = changeableMarks(annotations);
  const read = whole ?? readTransform(marks, page);
  const change = read && typedTransform(read, field, value);
  // Turn: text boxes stay level, as with the turn handle.
  if (!change || (change.kind === "rotate" && marks.some((a) => a.stroke.text))) return [];
  return marks.flatMap((a) => {
    const stroke = a.stroke as CanonicalAnnotationStroke;
    const next = change.kind === "move"
      ? shiftMark(stroke, change.dx / page.width, change.dy / page.height)
      : transformStroke(stroke, change, page.width, page.height);
    return next ? [{ annotationId: a.id, stroke: next }] : [];
  });
}

/** Degrees into 0 to 359.99: 400 reads 40, -30 reads 330. */
export function wrapDegrees(value: number): number {
  const wrapped = Math.round((((value % 360) + 360) % 360) * 100) / 100;
  return wrapped === 360 ? 0 : wrapped;
}

/** The panel's X Y W H R boxes, in page points and degrees. A null R is a pick of marks that differ. */
export type PanelTransform = TransformRead & {
  /** The marks that can move, in page fractions. */
  box: PickBox;
  r: number | null;
  movable: boolean;
  sizable: boolean;
  turnable: boolean;
};

/**
 * X and Y are the top left of the box round the marks as they sit on the page.
 * W, H and R are one mark's own size and turn; for several, the box's size and
 * the turn they share, neither to be typed (Survey's readTransform).
 */
export function readPanelTransform(marks: readonly PickedMarkFacts[], page: PageSizePt): PanelTransform | null {
  const moving = marks.filter(({ movable }) => movable);
  const box = unionPickBox((moving.length > 0 ? moving : marks).map((mark) => mark.box));
  if (!box) return null;
  const lone = marks.length === 1 ? marks[0]! : null;
  const turns = marks.map(({ turn }) => wrapDegrees(turn));
  return {
    box,
    x: box.left * page.width,
    y: box.top * page.height,
    w: (lone ? lone.width : box.right - box.left) * page.width,
    h: (lone ? lone.height : box.bottom - box.top) * page.height,
    r: turns.every((turn) => turn === turns[0]) ? turns[0]! : null,
    movable: moving.length > 0,
    sizable: Boolean(lone?.sizable),
    turnable: Boolean(lone?.turnable),
  };
}

/** Up to 12 colours the pick shows, each once however it was written. */
export function selectedColours(marks: readonly PickedMarkFacts[]): string[] {
  const byKey = new Map(marks.flatMap(({ colours }) => colours.map((colour) => [colourKey(colour), colour] as const)));
  return [...byKey.values()].slice(0, 12);
}

/** The Subject or Note every mark has ("" for none), or null when they differ. */
export function sharedWords(marks: readonly PickedMarkFacts[], key: "subject" | "note"): string | null {
  const first = marks[0]?.[key] ?? "";
  return marks.every((mark) => (mark[key] ?? "") === first) ? first : null;
}

/** Who made one of your marks, as Survey's authorLabel. */
export function authorLabel(authorId: string | null | undefined, viewerId: string | null, people: readonly CommentPerson[]): string {
  if (!authorId) return "Unknown";
  if (authorId === OWN_AUTHOR || authorId === viewerId) return "You";
  const person = people.find(({ id }) => id === authorId);
  return person?.name || person?.email?.split("@")[0] || "Someone";
}

/** "Dec 24, 2026", in this computer's own way of writing dates. */
export function formatMarkDate(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : "";
}

/** True when every picked mark sits on the same page. */
export function onePage(annotations: readonly AnnotationRecord[]): boolean {
  return new Set(annotations.map(annotationPageKey)).size <= 1;
}
