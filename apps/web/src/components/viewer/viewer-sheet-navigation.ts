import type { RailSearchResult, SheetEntry } from "./floor-rail-model";

type FormatDetails = {
  floors: Array<{
    floor_assets: Array<{
      format: string;
    }>;
  }>;
};

export type PdfPageCounts = Record<string, number>;

export function deriveFormatLabel(details: FormatDetails): string {
  const formats = new Set<string>();
  for (const floor of details.floors) {
    for (const asset of floor.floor_assets) {
      formats.add(asset.format);
    }
  }
  if (formats.size === 0) return "";
  if (formats.size === 1) {
    const only = [...formats][0]?.toUpperCase() ?? "";
    return only === "JPEG" ? "JPG" : only;
  }
  return "Mixed";
}

export function groupSearchResultsByPage(
  searchResults: RailSearchResult[],
): Record<string, RailSearchResult[]> {
  const grouped: Record<string, RailSearchResult[]> = {};
  for (const result of searchResults) {
    (grouped[result.sheetKey] ??= []).push(result);
  }
  return grouped;
}

export function getActiveSheetEntry(
  sheetEntries: SheetEntry[],
  activePageKey: string | null,
): SheetEntry | null {
  return (
    sheetEntries.find((entry) => entry.key === activePageKey) ??
    sheetEntries[0] ??
    null
  );
}

export function updatePdfPageCounts(
  previous: PdfPageCounts,
  floorId: string,
  pageCount: number,
): PdfPageCounts {
  return previous[floorId] === pageCount
    ? previous
    : { ...previous, [floorId]: pageCount };
}

export function findSheetEntryByPageNumber(
  sheetEntries: SheetEntry[],
  pageNumber: number,
): SheetEntry | null {
  return sheetEntries.find((entry) => entry.sheetNumber === pageNumber) ?? null;
}
