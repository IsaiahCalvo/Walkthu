import { extractPdfOutlineBookmarks } from "@/vendor/survey-viewer/src/utils/bookmarkOutline";
import type { RailBookmark, SheetEntry } from "./floor-rail-model";
import { loadRailPdf, type PdfDocumentLike } from "./floor-rail-pdf";

// The bookmarks a PDF carries, read by Survey's own reader. They join the
// walk's bookmarks once per file, so one that is renamed, moved or deleted
// stays that way. Each has the same id on every device, so two that read the
// file at the same moment make one list.

type OutlineItem = {
  id: string;
  name: string;
  type: "bookmark" | "folder";
  parentId: string | null;
  order: number;
  pageIds: number[];
};

/** One page of each PDF whose own bookmarks the walk has not taken in. */
export function filesToRead(read: ReadonlySet<string>, entries: readonly SheetEntry[]): SheetEntry[] {
  const seen = new Set(read);
  return entries.filter((entry) => {
    if (entry.assetFormat !== "pdf" || !entry.assetId || !entry.signedUrl || seen.has(entry.assetId)) return false;
    seen.add(entry.assetId);
    return true;
  });
}

/** The file's own bookmarks, or null when the file would not open. */
export async function readOutline(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
): Promise<OutlineItem[] | null> {
  try {
    const pdf = await loadRailPdf(entry, pdfCache);
    return pdf ? ((await extractPdfOutlineBookmarks(pdf)) as OutlineItem[]) : [];
  } catch {
    return null;
  }
}

/** A file's own bookmarks as rows after `rows`, in the file's order and folders. */
export function outlineRows(rows: readonly RailBookmark[], outline: readonly OutlineItem[], file: SheetEntry): RailBookmark[] {
  const ids = new Map(outline.map((item, index) => [item.id, `${file.assetId}:${index}`]));
  const after = Math.max(-1, ...rows.filter((row) => row.parentId === null).map((row) => row.order)) + 1;
  return outline.map((item): RailBookmark => {
    const parentId = item.parentId ? (ids.get(item.parentId) ?? null) : null;
    const pageIndex = item.type === "bookmark" && item.pageIds[0] ? item.pageIds[0] - 1 : null;
    return {
      id: ids.get(item.id)!,
      name: item.name,
      type: item.type,
      ...(pageIndex === null ? null : { sheetKey: `${file.floorId}:${pageIndex}`, floorId: file.floorId, pageIndex }),
      parentId,
      order: parentId ? item.order : after + item.order,
    };
  });
}
