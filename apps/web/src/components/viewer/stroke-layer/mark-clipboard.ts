import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import type { AnnotationPoint } from "@/lib/annotation-mutation";
import { unionPickBox, type PickBox } from "../selection/pick-move";
import { calloutTip } from "./callout-leader";
import { canonicalGeometry, visibleGeometry, type CanonicalAnnotationStroke } from "./geometry-eraser";

/**
 * Copy, cut, paste and duplicate for saved marks (Survey's right-click menu
 * on a mark). The clipboard lives in memory for this tab only: Survey's does
 * too, and a mark pasted into another app would mean nothing there.
 */

/** A copy lands this far down and right of its source, in points (Survey's familyClipboard.js). */
export const MARK_COPY_STEP_PT = 16;

export type PagePoints = { width: number; height: number };
const LETTER: PagePoints = { width: 612, height: 792 };

export type CopiedMark = {
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
};

export type CopiedMarks = {
  marks: CopiedMark[];
  /** Page they came from: a paste there steps off them instead of covering them. */
  pageKey: string;
  /** The marks where they were copied: pastedMarks steps `marks` along. */
  original?: CopiedMark[];
};

/** Text highlights belong to the words under them, so they never copy. */
export function markCanCopy(stroke: Pick<CanonicalAnnotationStroke, "textMarkup">) {
  return !stroke.textMarkup;
}

function allPoints(stroke: CanonicalAnnotationStroke): AnnotationPoint[] {
  const geometry = visibleGeometry(stroke);
  if (geometry?.type === "centerline") return geometry.segments.flat();
  if (geometry?.type === "outline") return geometry.polygons.flat(2);
  return stroke.points;
}

export function markBounds(stroke: CanonicalAnnotationStroke) {
  const points = allPoints(stroke);
  if (points.length === 0) return null;
  const xs = points.map((point) => point.xPct);
  const ys = points.map((point) => point.yPct);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** What moves when a mark does: all of it, or only a callout's box (its arrow keeps its spot). */
export function movingBounds(stroke: CanonicalAnnotationStroke) {
  const geometry = canonicalGeometry(stroke);
  const box = geometry?.type === "centerline" ? geometry.segments[0] : undefined;
  return box && calloutTip(stroke)
    ? markBounds({ ...stroke, points: box, geometry: { type: "centerline", segments: [box] } })
    : markBounds(stroke);
}

/** The box around several marks. */
export function marksBounds(strokes: readonly CanonicalAnnotationStroke[]) {
  const boxes = strokes.flatMap((stroke) => {
    const bounds = markBounds(stroke);
    return bounds ? [bounds] : [];
  });
  if (boxes.length === 0) return null;
  return {
    left: Math.min(...boxes.map((box) => box.left)),
    top: Math.min(...boxes.map((box) => box.top)),
    right: Math.max(...boxes.map((box) => box.right)),
    bottom: Math.max(...boxes.map((box) => box.bottom)),
  };
}

/** A shift cut short so a box from low to high stays on the page. */
function clampShift(shift: number, low: number, high: number) {
  return high - low >= 1 ? -low : Math.max(-low, Math.min(1 - high, shift));
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * Moves every point of a mark (a callout's arrow too: the copy points at its
 * own spot). The shift is cut short at the page edge so the copy stays whole.
 */
export function shiftMark(
  stroke: CanonicalAnnotationStroke,
  dx: number,
  dy: number,
): CanonicalAnnotationStroke | null {
  if (!markCanCopy(stroke)) return null;
  const source = canonicalGeometry(stroke);
  const bounds = markBounds(stroke);
  if (!source || !bounds) return null;
  const sx = clampShift(dx, bounds.left, bounds.right);
  const sy = clampShift(dy, bounds.top, bounds.bottom);
  const move = (point: AnnotationPoint): AnnotationPoint => ({
    ...point,
    xPct: round6(point.xPct + sx),
    yPct: round6(point.yPct + sy),
  });
  const geometry: CanonicalAnnotationStroke["geometry"] =
    source.type === "centerline"
      ? {
          type: "centerline",
          segments: source.segments.map((segment) => segment.map(move)),
        }
      : {
          type: "outline",
          polygons: source.polygons.map((polygon) =>
            polygon.map((ring) => ring.map(move)),
          ),
        };
  return { ...stroke, ...(stroke.shape?.midpoint ? { shape: { ...stroke.shape, midpoint: move(stroke.shape.midpoint) } } : {}), points: stroke.points.map(move), geometry };
}

/**
 * Several marks moved together, so they keep their places to each other. The
 * shift is cut short where the group would leave the page.
 */
export function shiftMarks<T extends CopiedMark>(marks: readonly T[], dx: number, dy: number): T[] {
  const bounds = marksBounds(marks.map((mark) => mark.stroke));
  if (!bounds) return [];
  const sx = clampShift(dx, bounds.left, bounds.right);
  const sy = clampShift(dy, bounds.top, bounds.bottom);
  return marks.flatMap((mark) => {
    const stroke = shiftMark(mark.stroke, sx, sy);
    return stroke ? [{ ...mark, stroke }] : [];
  });
}

/** One axis of a duplicate's step: the other way at the page's far edge, else as far as fits. */
function duplicateShift(step: number, low: number, high: number) {
  if (high + step <= 1 + 1e-9) return step;
  if (low - step >= -1e-9) return -step;
  return Math.max(-low, Math.min(step, 1 - high));
}

/** How far Duplicate moves the copies of what is in a box. */
export function duplicateStep(bounds: PickBox, page: PagePoints = LETTER) {
  return {
    dx: duplicateShift(MARK_COPY_STEP_PT / page.width, bounds.left, bounds.right),
    dy: duplicateShift(MARK_COPY_STEP_PT / page.height, bounds.top, bounds.bottom),
  };
}

/** The copies Duplicate makes: one step right and down, kept whole on the page. */
export function duplicatedMarks<T extends CopiedMark>(
  marks: readonly T[],
  page: PagePoints = LETTER,
  /** Where the PDF's own marks in the same pick lie, so all the copies take one step. */
  pdfBox: PickBox | null = null,
): T[] {
  const bounds = unionPickBox([marksBounds(marks.map((mark) => mark.stroke)), pdfBox]);
  if (!bounds) return [];
  const { dx, dy } = duplicateStep(bounds, page);
  return shiftMarks(marks, dx, dy);
}

let lastPaste: { pageKey: string; at: AnnotationPoint; count: number } | null = null;

/**
 * How far past the pressed point a paste lands: nothing the first time, one
 * more step for each paste at the same spot, so copies never hide each other.
 */
export function pasteRepeatPt(pageKey: string, at: AnnotationPoint, page: PagePoints = LETTER) {
  const same =
    lastPaste?.pageKey === pageKey &&
    Math.abs(lastPaste.at.xPct - at.xPct) * page.width <= 2 &&
    Math.abs(lastPaste.at.yPct - at.yPct) * page.height <= 2;
  lastPaste = { pageKey, at, count: same ? lastPaste!.count + 1 : 0 };
  return lastPaste.count * MARK_COPY_STEP_PT;
}

let copied: CopiedMarks | null = null;
// Imported copies reference a PDF object in its original asset and page.
export const IMPORTED_PASTE_HINT = "Paste on any page of this PDF.";
type ImportedClipboard = { origin?: import("@/lib/imported-copy-origin").ImportedCopyOrigin; paint?: import("@/lib/imported-pdf-annotation-style").ImportedPdfAnnotationStyle; explicit: boolean; scope: string; walkthroughId: string; pageKey: string; annotation: PdfImportedAnnotation };
let imported: ImportedClipboard | null = null;
export function copyImportedMark(entry: ImportedClipboard) {
  copied = null;
  imported = { ...entry, annotation: structuredClone(entry.annotation) };
  for (const listener of listeners) listener();
}
export function readCopiedImportedMark() {
  return imported;
}
const listeners = new Set<() => void>();

/** Copies the marks that can be copied; false when none can. */
export function copyMarks(marks: readonly CopiedMark[], pageKey: string) {
  const copyable = marks.filter((mark) => markCanCopy(mark.stroke));
  if (copyable.length === 0) return false;
  imported = null;
  copied = { marks: copyable, pageKey, original: copyable };
  for (const listener of listeners) listener();
  return true;
}

export function readCopiedMarks() {
  return copied;
}

export function subscribeCopiedMarks(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The marks a paste onto a page makes. At a point: the top left corner of
 * their box lands there, as in Survey. With no point: on the source page they step down and right of the last paste (so
 * pasting again fans the copies out, like Survey); elsewhere they keep their
 * spots.
 */
export function pastedMarks(pageKey: string, at?: AnnotationPoint | null, page: PagePoints = LETTER): CopiedMark[] | null {
  const clip = copied;
  if (!clip) return null;
  if (at) {
    const bounds = marksBounds(clip.marks.map((mark) => mark.stroke));
    if (!bounds) return [];
    const past = pasteRepeatPt(pageKey, at, page);
    return shiftMarks(
      clip.marks,
      at.xPct + past / page.width - bounds.left,
      at.yPct + past / page.height - bounds.top,
    );
  }
  if (clip.pageKey !== pageKey) return shiftMarks(clip.marks, 0, 0);
  const marks = shiftMarks(clip.marks, MARK_COPY_STEP_PT / page.width, MARK_COPY_STEP_PT / page.height);
  // The next paste steps from this one.
  if (marks.length > 0) copied = { ...clip, marks };
  return marks;
}

/** The copied marks at the very spots they were copied from (Survey's Paste in place). */
export function marksPastedInPlace(): CopiedMark[] | null {
  return copied ? shiftMarks(copied.original ?? copied.marks, 0, 0) : null;
}

/**
 * Copies for Apply to pages (Survey): the same spot and size, in points, on
 * a page that may be another size, held whole on that page.
 */
export function marksForPage<T extends CopiedMark>(
  marks: readonly T[],
  from: PagePoints | undefined,
  to: PagePoints | undefined,
): T[] {
  if (!from || !to || (Math.abs(from.width - to.width) < 0.01 && Math.abs(from.height - to.height) < 0.01)) {
    return shiftMarks(marks, 0, 0);
  }
  const kx = from.width / to.width;
  const ky = from.height / to.height;
  const box = marksBounds(marks.map((mark) => mark.stroke));
  if (!box) return [];
  // Slid in from the far edge when the new page is smaller.
  const dx = clampShift(0, box.left * kx, box.right * kx);
  const dy = clampShift(0, box.top * ky, box.bottom * ky);
  const place = (point: AnnotationPoint): AnnotationPoint => ({
    ...point,
    xPct: round6(Math.min(1, Math.max(0, point.xPct * kx + dx))),
    yPct: round6(Math.min(1, Math.max(0, point.yPct * ky + dy))),
  });
  return marks.flatMap((mark) => {
    const source = markCanCopy(mark.stroke) ? canonicalGeometry(mark.stroke) : null;
    if (!source) return [];
    const geometry: CanonicalAnnotationStroke["geometry"] =
      source.type === "centerline"
        ? { type: "centerline", segments: source.segments.map((segment) => segment.map(place)) }
        : { type: "outline", polygons: source.polygons.map((polygon) => polygon.map((ring) => ring.map(place))) };
    const { shape } = mark.stroke;
    return [{
      ...mark,
      stroke: {
        ...mark.stroke,
        ...(shape?.midpoint ? { shape: { ...shape, midpoint: place(shape.midpoint) } } : {}),
        points: mark.stroke.points.map(place),
        geometry,
      },
    }];
  });
}

/** Test hook. */
export function clearCopiedMarks() {
  imported = null;
  copied = null;
  lastPaste = null;
  for (const listener of listeners) listener();
}

export type MarkClipboardCommand = "copy" | "cut" | "paste" | "duplicate";

/** ⌘/Ctrl + C, X, V or D. */
export function markClipboardCommand(event: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): MarkClipboardCommand | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return null;
  const key = event.key.toLowerCase();
  const is = (letter: string) => key === letter || event.code === `Key${letter.toUpperCase()}`;
  if (is("c")) return "copy";
  if (is("x")) return "cut";
  if (is("v")) return "paste";
  if (is("d")) return "duplicate";
  return null;
}

/** ⌘/Ctrl + Shift + V: paste in place (Survey: utils/pasteInPlaceKey.js). */
export function isPasteInPlaceKey(event: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return false;
  return event.code === "KeyV" || event.key.toLowerCase() === "v";
}

/** "⌘+" on Apple devices, "Ctrl+" elsewhere, as Survey's menu prints it. */
export function shortcutModifier() {
  if (typeof navigator === "undefined") return "Ctrl+";
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? "⌘+" : "Ctrl+";
}
