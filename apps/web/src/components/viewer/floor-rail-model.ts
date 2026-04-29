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
