import type { PersistedImportedPdfAnnotationEdit } from "@/lib/imported-pdf-annotation-edit-contract";
import type { SheetEntry } from "./floor-rail-model";
import { loadRailPdfPage, renderPdfThumbnail, THUMBNAIL_JPEG_QUALITY, thumbnailDpr, type PdfDocumentLike, type PdfPageLike } from "./floor-rail-pdf";
import type { SheetThumbnailRecord } from "./floor-rail-sheets-panel";
import { livePagePdfMarks, loadPagePdfMarks, paintPagePdfMarks, withoutPdfMarks } from "./pdf-marks-picture";
import { uprightPdfPage } from "./survey-engine/upright-pdf-page";
import type { PreviewCache } from "./use-floor-rail-thumbnails";

/** Page px in one point: the size the viewer reads the marks at. */
const MARKS_SCALE = 96 / 72;

const upright = (page: PdfPageLike) => {
  const source = page as unknown as Parameters<typeof uprightPdfPage>[0] & { rotate?: number };
  return uprightPdfPage(source, source.rotate ?? 0);
};

async function unmarkedPage(
  source: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
  previewCache: PreviewCache,
) {
  const key =
    source.assetId && source.assetStoragePath
      ? { assetId: source.assetId, storagePath: source.assetStoragePath, rail: thumbnailDpr(), unmarked: true }
      : null;
  const kept = key && (await previewCache.load(key, source.pageIndex));
  if (kept) return kept;
  const drawn = await renderPdfThumbnail(source, pdfCache, (page) => withoutPdfMarks(upright(page)));
  if (drawn && key) void previewCache.store(key, source.pageIndex, drawn);
  return drawn;
}

/**
 * A page's picture with the PDF's own marks as they are after their changes:
 * the page without them, and the marks over it. The viewer lends the marks of
 * a page it shows; the rest are read from the file.
 */
export async function drawEditedPdfPage({
  shown,
  source,
  edits,
  pdfCache,
  previewCache,
  isCurrent,
}: {
  shown: SheetEntry;
  /** The file page it shows: its own, or the one it is a copy of. */
  source: SheetEntry;
  edits: readonly PersistedImportedPdfAnnotationEdit[];
  pdfCache: Map<string, Promise<PdfDocumentLike>>;
  previewCache: PreviewCache;
  /** False once a newer change is being drawn. */
  isCurrent: () => boolean;
}): Promise<SheetThumbnailRecord | null> {
  const unmarked = await unmarkedPage(source, pdfCache, previewCache);
  if (!unmarked || !isCurrent()) return null;
  const image = new Image();
  image.src = unmarked.src;
  await image.decode();
  let marks = livePagePdfMarks(shown.key).marks;
  let free: (() => void) | undefined;
  if (!marks) {
    const page = await loadRailPdfPage(source, pdfCache);
    if (!page || !isCurrent()) return null;
    const read = await loadPagePdfMarks(upright(page), shown.key, edits, MARKS_SCALE);
    marks = read;
    free = read.free;
  }
  const canvas = document.createElement("canvas");
  try {
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.drawImage(image, 0, 0);
    paintPagePdfMarks(context, marks, canvas.width, canvas.height);
    return { src: canvas.toDataURL("image/jpeg", THUMBNAIL_JPEG_QUALITY), width: unmarked.width, height: unmarked.height };
  } finally {
    canvas.width = canvas.height = 0;
    free?.();
  }
}
