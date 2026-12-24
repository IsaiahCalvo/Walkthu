import { extractPdfOutlineBookmarks } from "@/vendor/survey-viewer/src/utils/bookmarkOutline";
import {
  generateBookmarkId,
  storageKeyForWalkthrough,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import { loadRailPdf, type PdfDocumentLike } from "./floor-rail-pdf";

// The bookmarks a PDF carries, read by Survey's own reader. They join this
// browser's bookmarks once per file, so one that is renamed, moved or deleted
// here stays that way.

type OutlineItem = {
  id: string;
  name: string;
  type: "bookmark" | "folder";
  parentId: string | null;
  order: number;
  pageIds: number[];
};

const readKey = (walkthroughId: string) => `${storageKeyForWalkthrough(walkthroughId)}:files-read`;

function filesRead(walkthroughId: string): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(readKey(walkthroughId)) ?? "[]");
    return Array.isArray(saved) ? saved.map(String) : [];
  } catch {
    return [];
  }
}

/** One page of each PDF whose own bookmarks this browser has not taken in. */
export function filesToRead(walkthroughId: string, entries: readonly SheetEntry[]): SheetEntry[] {
  const seen = new Set(filesRead(walkthroughId));
  return entries.filter((entry) => {
    if (entry.assetFormat !== "pdf" || !entry.assetId || !entry.signedUrl || seen.has(entry.assetId)) return false;
    seen.add(entry.assetId);
    return true;
  });
}

export function noteFileRead(walkthroughId: string, entry: SheetEntry) {
  if (!entry.assetId) return;
  try {
    window.localStorage.setItem(readKey(walkthroughId), JSON.stringify([...filesRead(walkthroughId), entry.assetId]));
  } catch {
    // Browser storage can be unavailable; the bookmarks then last this visit.
  }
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

/** The rows with a file's own bookmarks after them, in the file's order and folders. */
export function addOutline(rows: RailBookmark[], outline: readonly OutlineItem[], floorId: string): RailBookmark[] {
  const ids = new Map(outline.map((item) => [item.id, generateBookmarkId()]));
  const after = Math.max(-1, ...rows.filter((row) => row.parentId === null).map((row) => row.order)) + 1;
  return [
    ...rows,
    ...outline.map((item): RailBookmark => {
      const parentId = item.parentId ? (ids.get(item.parentId) ?? null) : null;
      const pageIndex = item.type === "bookmark" && item.pageIds[0] ? item.pageIds[0] - 1 : null;
      return {
        id: ids.get(item.id)!,
        name: item.name,
        type: item.type,
        ...(pageIndex === null ? null : { sheetKey: `${floorId}:${pageIndex}`, floorId, pageIndex }),
        parentId,
        order: parentId ? item.order : after + item.order,
      };
    }),
  ];
}
