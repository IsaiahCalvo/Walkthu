import { describe, expect, it } from "vitest";
import type { SheetEntry } from "./floor-rail-model";
import { pageRasterBackfillTargets } from "./use-page-raster-backfill";

function entry(over: Partial<SheetEntry>): SheetEntry {
  return {
    key: "k",
    floorId: "f1",
    pageIndex: 0,
    sheetNumber: 1,
    title: "Sheet 1",
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: "https://files.example/a.pdf",
    assetId: "a1",
    assetStoragePath: "u/walkthroughs/w/floors/a1/plan.pdf",
    ...over,
  };
}

describe("pageRasterBackfillTargets", () => {
  it("gives one target per PDF drawing, with its page count", () => {
    const targets = pageRasterBackfillTargets([
      entry({ pageIndex: 0 }),
      entry({ pageIndex: 2 }),
      entry({ pageIndex: 1 }),
      entry({ floorId: "f2", assetId: "a2", pageIndex: 0 }),
      entry({ floorId: "f2", assetId: "a2", pageIndex: 1 }),
    ]);
    expect(targets).toEqual([
      expect.objectContaining({ floorId: "f1", assetId: "a1", pageCount: 3 }),
      expect.objectContaining({ floorId: "f2", assetId: "a2", pageCount: 2 }),
    ]);
  });

  it("leaves out one-page PDFs, pictures, added blank pages and drawings with no link", () => {
    expect(
      pageRasterBackfillTargets([
        entry({ pageIndex: 0 }),
        entry({ assetId: "img", assetFormat: "png", pageIndex: 3 }),
        entry({ assetId: "b", blank: true, pageIndex: 4 }),
        entry({ assetId: "nolink", signedUrl: null, pageIndex: 5 }),
      ]),
    ).toEqual([]);
  });

  it("counts a copied page by the file page it shows", () => {
    const [target] = pageRasterBackfillTargets([entry({ pageIndex: 0, sourcePageIndex: 4 })]);
    expect(target.pageCount).toBe(5);
  });
});
