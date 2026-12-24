import type { PersistedImportedPdfAnnotationEdit } from "@/lib/imported-pdf-annotation-edit-contract";
import { sortedImportedMarks } from "@/lib/imported-shape-order";
import { REDACTION_OUTLINE } from "@/lib/text-markup";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import {
  annotationOperationRanges,
  isControlledImportedPdfAnnotation,
  isWaitingRedaction,
  PDF_ANNOTATION_MODE_ENABLE,
  PDF_OP_DEPENDENCY,
  renderImportedPdfAnnotationAppearances,
  type PdfImportedAnnotationAppearance,
} from "./pdf-imported-annotation-rendering";
import { ptToPagePx } from "./markup-units";
import { mapPdfAnnotation, type PdfImportedAnnotation } from "./pdf-imported-annotations";
import { hasImportedPaint, resolveImportedPaint, supportsImportedPaint } from "./selection/imported-mark-paint";
import { atImportedMark, paintImportedMark } from "./selection/paint-imported-mark";
import { asPictured, type PdfAnnotationPage } from "./use-pdf-imported-annotations";

/** A page's PDF marks as they are now, with the pictures of those that keep the file's own look. */
export type PagePdfMarks = {
  marks: readonly PdfImportedAnnotation[];
  appearances: ReadonlyMap<string, PdfImportedAnnotationAppearance>;
  /** The page, in the marks' own units. */
  width: number;
  height: number;
};

/** What the viewer holds of the pages near the screen: its marks, and the notes and fields it only shows. */
type LivePage = { marks?: PagePdfMarks; fixed?: PagePdfMarks };
const live = new Map<string, LivePage>();

/** The viewer hands over one page's marks; the returned call takes them back. */
export function publishPagePdfMarks(pageKey: string, part: keyof LivePage, marks: PagePdfMarks) {
  live.set(pageKey, { ...live.get(pageKey), [part]: marks });
  return () => {
    const page = live.get(pageKey);
    if (page?.[part] !== marks) return;
    const rest = { ...page };
    delete rest[part];
    if (rest.marks || rest.fixed) live.set(pageKey, rest);
    else live.delete(pageKey);
  };
}

/** The marks the viewer is showing on a page now, or none when the page is far from the screen. */
export const livePagePdfMarks = (pageKey: string): LivePage => live.get(pageKey) ?? {};

/** Changes when a mark on the page does. */
export function pdfMarksSignature({ marks }: Pick<PagePdfMarks, "marks">) {
  return JSON.stringify(
    marks.map((mark) => [mark.id, mark.left, mark.top, mark.width, mark.height, mark.rotation, mark.hidden, mark.style]),
  );
}

/** Paints a page's PDF marks over its picture, `width` by `height` canvas px. */
export function paintPagePdfMarks(ctx: CanvasRenderingContext2D, page: PagePdfMarks, width: number, height: number) {
  ctx.save();
  ctx.scale(width / page.width, height / page.height);
  // A mark's picture is far bigger than here: the quick way of making it small drops its thin lines.
  ctx.imageSmoothingQuality = "high";
  for (const { annotation: mark } of sortedImportedMarks(page.marks)) {
    const appearance = mark.copyOrigin ? undefined : page.appearances.get(mark.copySourceId ?? mark.id);
    const picture = appearance?.canvas.width && appearance.canvas.height ? appearance.canvas : null;
    // The words under a highlight stay readable.
    ctx.globalCompositeOperation = /^highlight$/i.test(mark.subtype) ? "multiply" : "source-over";
    if (isWaitingRedaction(mark.subtype)) {
      atImportedMark(ctx, mark, () => {
        const line = ptToPagePx(REDACTION_OUTLINE.widthPt);
        ctx.strokeStyle = REDACTION_OUTLINE.color;
        ctx.lineWidth = line;
        ctx.strokeRect(line / 2, line / 2, mark.width - line, mark.height - line);
      });
    } else if (supportsImportedPaint(mark) && (!picture || hasImportedPaint(mark.style))) {
      paintImportedMark(ctx, mark, resolveImportedPaint(mark, appearance?.originalPaint));
    } else if (picture) {
      atImportedMark(ctx, mark, () => ctx.drawImage(picture, 0, 0, mark.width, mark.height));
    }
  }
  ctx.restore();
}

type SourcePage = PdfAnnotationPage & Parameters<typeof mapPdfAnnotation>[2];

/** Reads the marks of a page the viewer isn't showing. `free` lets their pictures go. */
export async function loadPagePdfMarks(
  page: SourcePage,
  pageKey: string,
  edits: readonly PersistedImportedPdfAnnotationEdit[],
  viewportScale: number,
): Promise<PagePdfMarks & { free: () => void }> {
  const viewport = page.getViewport({ scale: viewportScale });
  const { width = 0, height = 0 } = viewport;
  const raw = (await page.getAnnotations({ intent: "display" })).filter((mark) => isControlledImportedPdfAnnotation(mark.subtype));
  const mapped = raw.flatMap((mark, index) => mapPdfAnnotation(mark, index, page, pageKey, viewportScale) ?? []);
  const { appearances } = await renderImportedPdfAnnotationAppearances({
    page, annotations: mapped.filter((mark) => !isWaitingRedaction(mark.subtype)),
  });
  const marks = applyImportedPdfAnnotationEdits(mapped, edits, width, height).map((mark) => {
    const appearance = appearances.get(mark.copySourceId ?? mark.id);
    return asPictured({ ...mark, metadata: { ...mark.metadata, viewportScale } }, appearance?.reading, appearance?.sourceFrame);
  });
  return {
    marks,
    appearances,
    width,
    height,
    free: () => {
      for (const { canvas } of appearances.values()) canvas.width = canvas.height = 0;
    },
  };
}

/** Which of a page's drawing steps to run so its editable marks stay off it, or undefined when it has none. */
export async function withoutPdfMarks(page: SourcePage) {
  const ids = (await page.getAnnotations({ intent: "display" }))
    .filter((mark) => isControlledImportedPdfAnnotation(mark.subtype))
    .map((mark) => mark.id);
  if (!ids.length) return undefined;
  const { fnArray, argsArray } = await page.getOperatorList({ intent: "display", annotationMode: PDF_ANNOTATION_MODE_ENABLE });
  const ranges = annotationOperationRanges(fnArray, argsArray);
  const skip = new Uint8Array(fnArray.length);
  for (const id of ids) {
    const range = id === undefined ? undefined : ranges.get(id);
    if (range) skip.fill(1, range.start, range.end + 1);
  }
  return (index: number) => !skip[index] || fnArray[index] === PDF_OP_DEPENDENCY;
}
