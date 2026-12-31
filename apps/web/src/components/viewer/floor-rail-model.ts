import {
  addedPages,
  blankPagePaper,
  blankPageSizePt,
  orderPages,
  pageRotations,
  type PageOrderReference,
  type PageRotationDegrees,
} from "@/lib/page-order";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import type { KeptBookmark } from "./bookmarks/bookmark-rows";

export type SheetEntry = {
  key: string;
  floorId: string;
  pageIndex: number;
  sheetNumber: number;
  title: string;
  nodeCount: number;
  thumbnailHint: string;
  assetFormat: string;
  signedUrl: string | null | undefined;
  /** Identify the asset's bytes for the on-device cache. */
  assetId?: string;
  assetStoragePath?: string;
  /** Clockwise view turn (Rotate page). */
  rotation?: PageRotationDegrees;
  /** An added empty page, sized like its source page of the file. */
  blank?: true;
  /** For an added page (blank or copy), the file page it shows or is sized from. */
  sourcePageIndex?: number;
  /** A blank page's picked size in PDF points (else its source's size). */
  widthPt?: number;
  heightPt?: number;
  /** A blank page's printed lines (Survey's Template page). */
  paper?: string;
};

export type RailBookmark = {
  id: string;
  name: string;
  type: "bookmark" | "folder";
  sheetNumber?: number;
  sheetKey?: string;
  floorId?: string;
  pageIndex?: number;
  parentId: string | null;
  order: number;
};

export type SearchRectangle = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SearchBounds = SearchRectangle & {
  centerX: number;
  centerY: number;
};

export type RailSearchResult = {
  id: string;
  sheetKey: string;
  floorId: string;
  pageIndex: number;
  sheetNumber: number;
  matchIndex: number;
  length: number;
  snippet: string;
  snippetMatchIndex: number;
  /** The match's length in the snippet, where runs of spaces are one space. */
  snippetMatchLength?: number;
  /** Height of the matched line of text, in PDF points. */
  lineHeight?: number | null;
  rectangles: SearchRectangle[];
  bounds: SearchBounds | null;
};

export function storageKeyForWalkthrough(walkthroughId: string) {
  return `walkthrough:leftRail:bookmarks:${walkthroughId}`;
}

export function generateBookmarkId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export function parseStoredBookmarks(
  raw: string | null,
  createId = generateBookmarkId,
): KeptBookmark[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, index): KeptBookmark | null => {
        if (!item || typeof item !== "object") return null;
        const record = item as Partial<KeptBookmark>;
        const id = typeof record.id === "string" ? record.id : createId();
        const name = typeof record.name === "string" ? record.name.trim() : "";
        if (!name) return null;
        return {
          id,
          name,
          type: record.type === "folder" ? "folder" : "bookmark",
          sheetNumber: typeof record.sheetNumber === "number" ? record.sheetNumber : undefined,
          sheetKey: typeof record.sheetKey === "string" ? record.sheetKey : undefined,
          floorId: typeof record.floorId === "string" ? record.floorId : undefined,
          pageIndex: typeof record.pageIndex === "number" ? record.pageIndex : undefined,
          parentId: typeof record.parentId === "string" ? record.parentId : null,
          order: typeof record.order === "number" ? record.order : index,
          ...(record.edit === true ? { edit: true as const } : null),
          ...(record.own === true ? { own: true as const } : null),
          ...(record.gone === true ? { gone: true as const } : null),
        };
      })
      .filter((bookmark): bookmark is KeptBookmark => bookmark !== null);
  } catch {
    return [];
  }
}

export function safeReadBookmarks(walkthroughId: string): KeptBookmark[] {
  if (typeof window === "undefined") return [];
  try {
    return parseStoredBookmarks(
      window.localStorage.getItem(storageKeyForWalkthrough(walkthroughId)),
    );
  } catch {
    return [];
  }
}

export function findBookmarkEntry(bookmark: RailBookmark, entries: SheetEntry[]) {
  return (
    (bookmark.sheetKey
      ? entries.find((entry) => entry.key === bookmark.sheetKey)
      : null) ??
    (bookmark.sheetNumber
      ? entries.find((entry) => entry.sheetNumber === bookmark.sheetNumber)
      : null) ??
    null
  );
}

export function deriveSheetEntries(
  floors: FloorRecord[],
  nodes: NodeRecord[],
  pdfPageCounts: Record<string, number>,
  pageOrder: readonly PageOrderReference[] = [],
  orderDisplay = true,
): SheetEntry[] {
  const entries: SheetEntry[] = [];
  let sheetNumber = 1;

  for (const floor of floors) {
    const activeAsset = resolveActiveFloorAsset(floor);
    if (!activeAsset) continue;

    const isPdf = activeAsset.format === "pdf";
    const pageCount = isPdf ? pdfPageCounts[floor.id] ?? 1 : 1;

    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      const nodeCount = nodes.filter(
        (node) => node.floor_id === floor.id && node.pageIndex === pageIndex,
      ).length;
      const formatLabel =
        activeAsset.format === "jpeg" ? "JPG" : activeAsset.format.toUpperCase();

      entries.push({
        key: `${floor.id}:${pageIndex}`,
        floorId: floor.id,
        pageIndex,
        sheetNumber,
        title: `Page ${sheetNumber}`,
        nodeCount,
        thumbnailHint: isPdf ? "PDF" : formatLabel,
        assetFormat: activeAsset.format,
        signedUrl: activeAsset.signedUrl,
        assetId: activeAsset.id,
        assetStoragePath: activeAsset.storage_path,
      });
      sheetNumber += 1;
    }

    // Blank pages and copies the salesperson added to this floor's file.
    if (!isPdf) continue;
    for (const added of addedPages(floor.id, activeAsset.id, pageOrder)) {
      if (added.sourcePageIndex >= pageCount) continue;
      entries.push({
        key: `${floor.id}:${added.pageIndex}`,
        floorId: floor.id,
        pageIndex: added.pageIndex,
        sheetNumber,
        title: `Page ${sheetNumber}`,
        nodeCount: nodes.filter(
          (node) => node.floor_id === floor.id && node.pageIndex === added.pageIndex,
        ).length,
        thumbnailHint: added.blank ? "Blank" : "PDF",
        assetFormat: activeAsset.format,
        signedUrl: activeAsset.signedUrl,
        assetId: activeAsset.id,
        assetStoragePath: activeAsset.storage_path,
        ...(added.blank ? { blank: true as const } : {}),
        ...(blankPageSizePt(added) ?? {}),
        ...(blankPagePaper(added) ?? {}),
        sourcePageIndex: added.sourcePageIndex,
      });
      sheetNumber += 1;
    }
  }

  // Sheet numbers follow the display order; deleted pages get none.
  if (!orderDisplay || !pageOrder.length) return entries;
  const rotations = pageRotations(entries, pageOrder);
  return orderPages(entries, pageOrder).map((entry, index) => ({
    ...entry,
    sheetNumber: index + 1,
    title: `Page ${index + 1}`,
    ...(rotations[entry.key] ? { rotation: rotations[entry.key] } : {}),
  }));
}

/** Every page with a known source, deleted ones included, in natural order. */
export function deriveAllPageEntries(
  floors: FloorRecord[],
  pdfPageCounts: Record<string, number>,
  pageOrder: readonly PageOrderReference[] = [],
) {
  return deriveSheetEntries(floors, [], pdfPageCounts, pageOrder, false);
}

export function resolveActiveFloorAsset(floor: FloorRecord) {
  return (
    floor.floor_assets.find((asset) => asset.id === floor.active_asset_id) ??
    floor.floor_assets.find((asset) => asset.signedUrl) ??
    floor.floor_assets[0] ??
    null
  );
}

export function createSnippet(
  text: string,
  start: number,
  end: number,
  radius = 60,
): { snippet: string; matchIndex: number } {
  if (!text) return { snippet: "", matchIndex: -1 };
  const snippetStart = Math.max(0, start - radius);
  const snippetEnd = Math.min(text.length, end + radius);
  const prefix = snippetStart > 0 ? "..." : "";
  const suffix = snippetEnd < text.length ? "..." : "";
  const snippet = `${prefix}${text.slice(snippetStart, snippetEnd)}${suffix}`;
  return {
    snippet,
    matchIndex: (prefix ? 3 : 0) + (start - snippetStart),
  };
}

export function calculateSearchBounds(
  rectangles: SearchRectangle[],
): SearchBounds | null {
  if (rectangles.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const rect of rectangles) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

/**
 * On a phone, does the hub sheet stay up after a pick in this panel?
 * Survey (PDFSidebar.jsx) passes its sheet's close only to Search,
 * Annotations and Comments: a page or a bookmark picked there moves the
 * page above the sheet and leaves the sheet up to pick again.
 */
export function phoneKeepsSheetOpen(panel: string): boolean {
  return panel === "sheets" || panel === "bookmarks";
}
