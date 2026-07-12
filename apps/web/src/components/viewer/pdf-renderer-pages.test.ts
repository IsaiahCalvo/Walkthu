import { describe, expect, it } from "vitest";
import {
  PDF_VIRTUALIZATION_PAGE_THRESHOLD,
  virtualPdfPageItems,
} from "./pdf-renderer-pages-model";

describe("virtualPdfPageItems", () => {
  it("keeps every page mounted for small PDFs", () => {
    expect(
      virtualPdfPageItems({
        pages: 4,
        mountedPageIndices: new Set([0]),
        pageThreshold: 4,
      }),
    ).toEqual([
      { type: "page", pageIndex: 0 },
      { type: "page", pageIndex: 1 },
      { type: "page", pageIndex: 2 },
      { type: "page", pageIndex: 3 },
    ]);
  });

  it("groups far-away pages into spacers for large PDFs", () => {
    expect(
      virtualPdfPageItems({
        pages: 10,
        mountedPageIndices: new Set([0, 5]),
        pageThreshold: 4,
        radius: 1,
      }),
    ).toEqual([
      { type: "page", pageIndex: 0 },
      { type: "page", pageIndex: 1 },
      { type: "spacer", startPageIndex: 2, pageCount: 2 },
      { type: "page", pageIndex: 4 },
      { type: "page", pageIndex: 5 },
      { type: "page", pageIndex: 6 },
      { type: "spacer", startPageIndex: 7, pageCount: 2 },
      { type: "page", pageIndex: 9 },
    ]);
  });

  it("virtualizes medium PDFs by default", () => {
    expect(PDF_VIRTUALIZATION_PAGE_THRESHOLD).toBe(16);
    expect(
      virtualPdfPageItems({
        pages: 20,
        mountedPageIndices: new Set([0, 1]),
      }),
    ).toEqual([
      { type: "page", pageIndex: 0 },
      { type: "page", pageIndex: 1 },
      { type: "page", pageIndex: 2 },
      { type: "spacer", startPageIndex: 3, pageCount: 16 },
      { type: "page", pageIndex: 19 },
    ]);
  });
});
