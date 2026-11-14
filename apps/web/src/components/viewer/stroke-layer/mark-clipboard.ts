import type { AnnotationPoint } from "@/lib/annotation-mutation";
import { canonicalGeometry, type CanonicalAnnotationStroke } from "./geometry-eraser";

/**
 * Copy, cut, paste and duplicate for saved marks (Survey's right-click menu
 * on a mark). The clipboard lives in memory for this tab only: Survey's does
 * too, and a mark pasted into another app would mean nothing there.
 */

/** A copy lands this far down and right of its source (share of the page). */
export const MARK_PASTE_OFFSET_PCT = 0.02;

export type CopiedMark = {
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
  /** Page it came from: a paste there steps off it instead of covering it. */
  pageKey: string;
};

/** Text highlights belong to the words under them, so they never copy. */
export function markCanCopy(stroke: Pick<CanonicalAnnotationStroke, "textMarkup">) {
  return !stroke.textMarkup;
}

function allPoints(stroke: CanonicalAnnotationStroke): AnnotationPoint[] {
  const geometry = canonicalGeometry(stroke);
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
  const clamp = (shift: number, low: number, high: number) =>
    high - low >= 1 ? -low : Math.max(-low, Math.min(1 - high, shift));
  const sx = clamp(dx, bounds.left, bounds.right);
  const sy = clamp(dy, bounds.top, bounds.bottom);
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
  return { ...stroke, points: stroke.points.map(move), geometry };
}

/** The mark moved so the middle of its box sits on a point. */
export function markCenteredAt(
  stroke: CanonicalAnnotationStroke,
  at: AnnotationPoint,
): CanonicalAnnotationStroke | null {
  const bounds = markBounds(stroke);
  if (!bounds) return null;
  return shiftMark(
    stroke,
    at.xPct - (bounds.left + bounds.right) / 2,
    at.yPct - (bounds.top + bounds.bottom) / 2,
  );
}

let copied: CopiedMark | null = null;
const listeners = new Set<() => void>();

export function copyMark(mark: CopiedMark) {
  if (!markCanCopy(mark.stroke)) return false;
  copied = mark;
  for (const listener of listeners) listener();
  return true;
}

export function readCopiedMark() {
  return copied;
}

export function subscribeCopiedMark(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The stroke a paste onto a page makes. At a point: centred there. With no
 * point: on the source page it steps down and right of the last paste (so
 * pasting again fans the copies out, like Survey); elsewhere it keeps its spot.
 */
export function pastedMarkStroke(pageKey: string, at?: AnnotationPoint | null) {
  const mark = copied;
  if (!mark) return null;
  if (at) return markCenteredAt(mark.stroke, at);
  if (mark.pageKey !== pageKey) return shiftMark(mark.stroke, 0, 0);
  const stroke = shiftMark(mark.stroke, MARK_PASTE_OFFSET_PCT, MARK_PASTE_OFFSET_PCT);
  // The next paste steps from this one.
  if (stroke) copied = { ...mark, stroke };
  return stroke;
}

/** Test hook. */
export function clearCopiedMark() {
  copied = null;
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

/** "⌘" on Apple devices, "Ctrl+" elsewhere. */
export function shortcutModifier() {
  if (typeof navigator === "undefined") return "Ctrl+";
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+";
}
