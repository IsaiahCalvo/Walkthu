import { stretchedMark } from "@/lib/imported-mark-shape";
import { withMarkWords } from "@/lib/mark-words";
import { PT_PER_PAGE_PX } from "../markup-units";
import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import {
  importedAnnotationPickBox,
  isImportedTextMarkup,
  normalizedRotation,
} from "../pdf-imported-annotation-overlay-model";
import type { BoxPaint } from "../pdf-imported-shape-source-paint";
import { importedMarkKindLabel } from "../markups/markups-model";
import {
  importedQuickBarMark,
  patchImportedPaint,
  resolveImportedPaint,
} from "./imported-mark-paint";
import { paintColours, recolourPatch } from "./mark-colours";
import type { PickedMarkFacts, PickEdit } from "./pick-move";

type Page = { width: number; height: number };
type OriginalPaint = Partial<BoxPaint> | undefined;

/** A PDF's date ("D:20261224093000-05'00'") as an ISO one, or null. */
export function pdfDateToIso(raw: string | null | undefined): string | null {
  const parts = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:Z|([+-])(\d{2})'?(\d{2})?'?)?/.exec(raw?.trim() ?? "");
  if (!parts) return null;
  const [, year, month = "01", day = "01", hour = "00", minute = "00", second = "00", sign, offHour, offMinute = "00"] = parts;
  const zone = sign && offHour ? `${sign}${offHour}:${offMinute}` : "Z";
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${zone}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Marks sized by their own box; a line or a drawing is sized by its frame on the page. */
const isSizable = (annotation: PdfImportedAnnotation) => /^(square|circle|stamp|freetext)$/i.test(annotation.subtype);

type Box = { left: number; top: number; width: number; height: number };

/**
 * A box given a new size with its own top left corner held where it sits on
 * the page, so an upright mark's X and Y stay (Survey's resizeObjectTo). `box`
 * is the mark before its turn, about its middle; `angleDeg` is the turn.
 */
function resizedAboutOwnCorner(box: Box, angleDeg: number, size: { width: number; height: number }): Box {
  const angle = (angleDeg * Math.PI) / 180;
  // The middle goes half of what was added, along the mark's own two sides.
  const dx = (size.width - box.width) / 2;
  const dy = (size.height - box.height) / 2;
  const x = box.left + box.width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle);
  const y = box.top + box.height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle);
  return { left: x - size.width / 2, top: y - size.height / 2, ...size };
}

/** How far a box's or an ellipse's line sits inside the PDF's rectangle, in overlay px (importedPaintPaths). */
function lineInset(annotation: PdfImportedAnnotation, original: OriginalPaint): number {
  if (!/^(square|circle)$/i.test(annotation.subtype)) return 0;
  const width = resolveImportedPaint(annotation, original).widthPx * PT_PER_PAGE_PX * (annotation.metadata.viewportScale ?? 1);
  return Math.min(width, annotation.width, annotation.height) / 2;
}

/** The mark by the shape its line follows, as Survey's panel reads it: the PDF's rectangle also holds half the line's width. */
function shapeInside(annotation: PdfImportedAnnotation, original: OriginalPaint): PdfImportedAnnotation {
  const drawn = isImportedTextMarkup(annotation.subtype) ? [] : stretchedMark(annotation).paths.flat();
  const inset = lineInset(annotation, original);
  const xs = drawn.length > 1 ? drawn.map(({ x }) => x) : [inset, annotation.width - inset];
  const ys = drawn.length > 1 ? drawn.map(({ y }) => y) : [inset, annotation.height - inset];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // It turns about the rectangle's middle, so its own middle goes round that one.
  const turn = (annotation.rotation * Math.PI) / 180;
  const dx = (left + right - annotation.width) / 2;
  const dy = (top + bottom - annotation.height) / 2;
  const x = annotation.left + annotation.width / 2 + dx * Math.cos(turn) - dy * Math.sin(turn);
  const y = annotation.top + annotation.height / 2 + dx * Math.sin(turn) + dy * Math.cos(turn);
  const [width, height] = [right - left, bottom - top];
  return { ...annotation, left: x - width / 2, top: y - height / 2, width, height };
}

/** What the Properties panel reads of one of the PDF's own marks. */
export function importedMarkFacts(
  annotation: PdfImportedAnnotation,
  original: OriginalPaint,
  page: Page,
  /** False on a mark whose picture can't be written again: it stays as it is. */
  editable: boolean,
): PickedMarkFacts {
  const bar = importedQuickBarMark(annotation, original);
  const placed = shapeInside(annotation, original);
  const locked = Boolean(annotation.style?.locked);
  const movable = editable && !locked && !isImportedTextMarkup(annotation.subtype);
  return {
    id: annotation.id,
    kind: importedMarkKindLabel(annotation.subtype, {
      lineStyle: bar?.lineStyle,
      startArrowheadStyle: bar?.ends?.start,
      arrowheadStyle: bar?.ends?.end,
    }),
    locked,
    movable,
    box: importedAnnotationPickBox(placed, page.width, page.height),
    width: placed.width / page.width,
    height: placed.height / page.height,
    turn: normalizedRotation(placed.rotation),
    sizable: movable && isSizable(annotation),
    turnable: movable,
    colours: editable && bar ? paintColours(bar.colourOnly ? { color: bar.color } : bar) : [],
    takesWords: editable,
    subject: annotation.style?.subject,
    note: annotation.style?.note,
    author: annotation.metadata.title?.trim() || null,
    created: pdfDateToIso(annotation.metadata.creationDate),
  };
}

/** One of the PDF's own marks after a change from the Properties panel; the same object when it takes none. */
export function editedImportedMark(
  annotation: PdfImportedAnnotation,
  change: PickEdit,
  original: OriginalPaint,
  page: Page,
): PdfImportedAnnotation {
  switch (change.kind) {
    case "words": {
      const style = withMarkWords(annotation.style ?? {}, change.words);
      return style === annotation.style || (!annotation.style && Object.keys(style).length === 0)
        ? annotation
        : { ...annotation, style };
    }
    case "recolour": {
      const bar = importedQuickBarMark(annotation, original);
      const patch = bar && recolourPatch(bar.colourOnly ? { color: bar.color } : bar, change.from, change.to);
      return patch ? patchImportedPaint(annotation, original, patch) : annotation;
    }
    case "size": {
      if (!isSizable(annotation)) return annotation;
      const line = 2 * lineInset(annotation, original);
      const size = {
        width: change.field === "w" ? change.value * page.width + line : annotation.width,
        height: change.field === "h" ? change.value * page.height + line : annotation.height,
      };
      const next = { ...annotation, ...resizedAboutOwnCorner(annotation, annotation.rotation, size) };
      return onPage(next, page) ? next : annotation;
    }
    case "turn": {
      const next = { ...annotation, rotation: normalizedRotation(change.angle) };
      return onPage(next, page) ? next : annotation;
    }
  }
}

const EDGE = 1e-6;
function onPage(annotation: PdfImportedAnnotation, page: Page): boolean {
  const box = importedAnnotationPickBox(annotation, page.width, page.height);
  return box.left >= -EDGE && box.top >= -EDGE && box.right <= 1 + EDGE && box.bottom <= 1 + EDGE;
}
