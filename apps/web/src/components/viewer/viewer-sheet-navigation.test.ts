import { describe, expect, it } from "vitest";
import type { RailSearchResult, SheetEntry } from "./floor-rail-model";
import {
  deriveFormatLabel,
  findSheetEntryByPageNumber,
  getActiveSheetEntry,
  groupSearchResultsByPage,
  updatePdfPageCounts,
} from "./viewer-sheet-navigation";

function sheet(
  overrides: Partial<SheetEntry> & Pick<SheetEntry, "key" | "floorId" | "sheetNumber">,
): SheetEntry {
  return {
    key: overrides.key,
    floorId: overrides.floorId,
    pageIndex: overrides.pageIndex ?? 0,
    sheetNumber: overrides.sheetNumber,
    title: overrides.title ?? `Sheet ${overrides.sheetNumber}`,
    nodeCount: overrides.nodeCount ?? 0,
    thumbnailHint: overrides.thumbnailHint ?? "PDF",
    assetFormat: overrides.assetFormat ?? "pdf",
    signedUrl: overrides.signedUrl ?? "https://example.com/sheet.pdf",
  };
}

function searchResult(
  id: string,
  sheetKey: string,
  overrides: Partial<RailSearchResult> = {},
): RailSearchResult {
  return {
    id,
    sheetKey,
    floorId: sheetKey.split(":")[0] ?? "floor-1",
    pageIndex: Number(sheetKey.split(":")[1] ?? 0),
    sheetNumber: 1,
    matchIndex: 0,
    length: 4,
    snippet: "Door opening",
    snippetMatchIndex: 0,
    rectangles: [],
    bounds: null,
    ...overrides,
  };
}

describe("viewer sheet navigation helpers", () => {
  it("derives an upload format label across all floor assets", () => {
    expect(deriveFormatLabel({ floors: [] })).toBe("");
    expect(
      deriveFormatLabel({
        floors: [
          {
            floor_assets: [{ format: "jpeg" }, { format: "jpeg" }],
          },
        ],
      }),
    ).toBe("JPG");
    expect(
      deriveFormatLabel({
        floors: [
          {
            floor_assets: [{ format: "pdf" }],
          },
          {
            floor_assets: [{ format: "png" }],
          },
        ],
      }),
    ).toBe("Mixed");
  });

  it("groups search results by sheet key without reordering matches", () => {
    const first = searchResult("first", "floor-1:0");
    const second = searchResult("second", "floor-2:0");
    const third = searchResult("third", "floor-1:0");

    expect(groupSearchResultsByPage([first, second, third])).toEqual({
      "floor-1:0": [first, third],
      "floor-2:0": [second],
    });
  });

  it("selects the active sheet entry with a first-sheet fallback", () => {
    const entries = [
      sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 }),
      sheet({ key: "floor-2:0", floorId: "floor-2", sheetNumber: 2 }),
    ];

    expect(getActiveSheetEntry(entries, "floor-2:0")).toBe(entries[1]);
    expect(getActiveSheetEntry(entries, "missing")).toBe(entries[0]);
    expect(getActiveSheetEntry([], "missing")).toBeNull();
  });

  it("updates PDF page counts only when the count changes", () => {
    const previous = { "floor-1": 2 };

    expect(updatePdfPageCounts(previous, "floor-1", 2)).toBe(previous);
    expect(updatePdfPageCounts(previous, "floor-1", 3)).toEqual({
      "floor-1": 3,
    });
    expect(updatePdfPageCounts(previous, "floor-2", 1)).toEqual({
      "floor-1": 2,
      "floor-2": 1,
    });
  });

  it("looks up sheet entries by visible page number", () => {
    const entries = [
      sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 }),
      sheet({ key: "floor-1:1", floorId: "floor-1", sheetNumber: 2, pageIndex: 1 }),
    ];

    expect(findSheetEntryByPageNumber(entries, 2)).toBe(entries[1]);
    expect(findSheetEntryByPageNumber(entries, 99)).toBeNull();
  });

  it("maps visible page 20 to zero-based PDF page index 19", () => {
    const entries = Array.from({ length: 36 }, (_, pageIndex) =>
      sheet({
        key: `floor-1:${pageIndex}`,
        floorId: "floor-1",
        sheetNumber: pageIndex + 1,
        pageIndex,
      }),
    );

    expect(findSheetEntryByPageNumber(entries, 20)).toBe(entries[19]);
    expect(entries[19]?.pageIndex).toBe(19);
  });
});
