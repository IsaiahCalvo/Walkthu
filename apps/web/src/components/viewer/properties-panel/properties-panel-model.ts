// Properties panel (Nightly, flag "properties-panel"), after Survey's
// utils/selectionProperties.js: the pure part. What the Transform boxes read
// and how a typed value turns into new marks.
//
// Units are page points from the page's top-left, Y down. X and Y are the
// top-left of the box round the picked marks; W and H are that box's size.
// Walkthru keeps no turn on a mark (a turn moves its points), so "Turn"
// turns the picked marks by the typed degrees, clockwise, round their middle.
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { marksBounds, shiftMark } from "../stroke-layer/mark-clipboard";
import { annotationPageKey } from "../stroke-layer/stroke-layer-model";
import { transformStroke } from "../selection/stroke-selection-model";
import type { PageSizePt } from "../stroke-layer/measure-tool";

export const MIN_TYPED_SIZE = 1;

export type TransformField = "x" | "y" | "w" | "h" | "turn";
export type TransformRead = { x: number; y: number; w: number; h: number };
export type PlannedChange = { annotationId: string; stroke: CanonicalAnnotationStroke };

/** Up to 2 decimals, no trailing zeros ("300.71", "72", "0.5"). */
export function formatPt(value: number): string {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** A typed number, or null when the box holds no number. */
export function parseTyped(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function headerCountText(count: number): string {
  const n = Math.max(0, Math.floor(count) || 0);
  return `${n} annotation${n === 1 ? "" : "s"} selected`;
}

const SHAPE_NAMES: Record<string, string> = {
  line: "Line",
  arrow: "Arrow",
  rect: "Rectangle",
  ellipse: "Ellipse",
  polyline: "Polyline",
  polygon: "Polygon",
};
const TEXT_NAMES: Record<string, string> = { text: "Text", callout: "Callout", stamp: "Stamp" };

/** What one mark reads as in the header, in the tool bar's words. */
export function kindLabel(annotation: Pick<AnnotationRecord, "kind" | "stroke">): string {
  const stroke = annotation.stroke;
  if (stroke.textMarkup) return "Text highlight";
  if (stroke.measure) return "Measurement";
  if (stroke.text) return TEXT_NAMES[stroke.text.kind] ?? "Text";
  if (stroke.shape) return SHAPE_NAMES[stroke.shape.kind] ?? "Shape";
  return annotation.kind === "highlighter" ? "Highlighter" : "Pen";
}

/** One kind for several marks, or "Mixed". */
export function selectionKindLabel(
  annotations: ReadonlyArray<Pick<AnnotationRecord, "kind" | "stroke">>,
): string {
  const kinds = new Set(annotations.map(kindLabel));
  if (kinds.size === 0) return "";
  return kinds.size === 1 ? [...kinds][0]! : "Mixed";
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

/**
 * The marks after a typed value: X / Y move the box, W / H stretch it from
 * its top-left corner, Turn turns it round its middle. Returns no change
 * when the value would do nothing or cannot apply.
 */
export function planTypedChange(
  annotations: readonly AnnotationRecord[],
  page: PageSizePt | null | undefined,
  field: TransformField,
  value: number,
): PlannedChange[] {
  if (!Number.isFinite(value) || !page) return [];
  const marks = changeableMarks(annotations);
  const read = readTransform(marks, page);
  if (!read) return [];
  const out: PlannedChange[] = [];
  const push = (annotation: AnnotationRecord, stroke: CanonicalAnnotationStroke | null) => {
    if (stroke) out.push({ annotationId: annotation.id, stroke });
  };
  if (field === "x" || field === "y") {
    const delta = field === "x" ? value - read.x : value - read.y;
    if (Math.abs(delta) < 0.005) return [];
    const dx = field === "x" ? delta / page.width : 0;
    const dy = field === "y" ? delta / page.height : 0;
    for (const a of marks) push(a, shiftMark(a.stroke as CanonicalAnnotationStroke, dx, dy));
    return out;
  }
  if (field === "w" || field === "h") {
    const size = Math.max(MIN_TYPED_SIZE, value);
    const current = field === "w" ? read.w : read.h;
    // A flat line has no width (or height) to stretch.
    if (current < 0.01 || Math.abs(size - current) < 0.005) return [];
    const scale = size / current;
    for (const a of marks) {
      push(
        a,
        transformStroke(
          a.stroke as CanonicalAnnotationStroke,
          {
            kind: "resize",
            anchorX: read.x,
            anchorY: read.y,
            scaleX: field === "w" ? scale : 1,
            scaleY: field === "h" ? scale : 1,
          },
          page.width,
          page.height,
        ),
      );
    }
    return out;
  }
  // Turn: text boxes stay level, as with the turn handle.
  if (marks.some((a) => a.stroke.text)) return [];
  const turn = ((value % 360) + 360) % 360;
  if (turn < 0.005) return [];
  const cx = read.x + read.w / 2;
  const cy = read.y + read.h / 2;
  for (const a of marks) {
    push(
      a,
      transformStroke(
        a.stroke as CanonicalAnnotationStroke,
        { kind: "rotate", angleDeg: turn, cx, cy },
        page.width,
        page.height,
      ),
    );
  }
  return out;
}

/** True when every picked mark sits on the same page. */
export function onePage(annotations: readonly AnnotationRecord[]): boolean {
  return new Set(annotations.map(annotationPageKey)).size <= 1;
}
