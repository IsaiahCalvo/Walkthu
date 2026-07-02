import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";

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
): RailBookmark[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, index): RailBookmark | null => {
        if (!item || typeof item !== "object") return null;
        const record = item as Partial<RailBookmark>;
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
        };
      })
      .filter((bookmark): bookmark is RailBookmark => bookmark !== null);
  } catch {
    return [];
  }
}

export function safeReadBookmarks(walkthroughId: string): RailBookmark[] {
  if (typeof window === "undefined") return [];
  try {
    return parseStoredBookmarks(
      window.localStorage.getItem(storageKeyForWalkthrough(walkthroughId)),
    );
  } catch {
    return [];
  }
}

export function deriveSheetEntries(
  floors: FloorRecord[],
  nodes: NodeRecord[],
  pdfPageCounts: Record<string, number>,
): SheetEntry[] {
  const entries: SheetEntry[] = [];
  let sheetNumber = 1;

  for (const floor of floors) {
    const activeAsset =
      floor.floor_assets.find((asset) => asset.id === floor.active_asset_id) ??
      floor.floor_assets.find((asset) => asset.signedUrl) ??
      floor.floor_assets[0];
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
        title: `Sheet ${sheetNumber}`,
        nodeCount,
        thumbnailHint: isPdf ? "PDF" : formatLabel,
        assetFormat: activeAsset.format,
        signedUrl: activeAsset.signedUrl,
      });
      sheetNumber += 1;
    }
  }

  return entries;
}

export function normalizeBookmarkSheetInput(value: string, maxSheetNumber: number) {
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) return "";
  const numberValue = Number.parseInt(digits, 10);
  if (!Number.isFinite(numberValue) || numberValue < 1) return "";
  if (maxSheetNumber > 0 && numberValue > maxSheetNumber) {
    return String(maxSheetNumber);
  }
  return String(numberValue);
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
