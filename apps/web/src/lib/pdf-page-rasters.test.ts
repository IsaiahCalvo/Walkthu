import { describe, expect, it } from "vitest";
import {
  MAX_PAGE_RASTERS,
  pageNumberFromRasterFilename,
  pageRasterFilename,
  pagesNeedingRasters,
} from "./pdf-page-rasters";

describe("page picture filenames", () => {
  it("names later pages by their 1-based number", () => {
    expect(pageRasterFilename(2)).toBe("page-2.jpg");
    expect(pageNumberFromRasterFilename("page-2.jpg")).toBe(2);
    expect(pageNumberFromRasterFilename("page-37.jpg")).toBe(37);
  });

  it("reads the upload preview as page 1 and nothing else as a page", () => {
    expect(pageNumberFromRasterFilename("first-page.jpg")).toBe(1);
    expect(pageNumberFromRasterFilename("page-1.jpg")).toBeNull();
    expect(pageNumberFromRasterFilename("page-2.png")).toBeNull();
    expect(pageNumberFromRasterFilename("plan.jpg")).toBeNull();
    expect(pageNumberFromRasterFilename(null)).toBeNull();
  });
});

describe("pagesNeedingRasters", () => {
  it("asks for every page after the first", () => {
    expect(pagesNeedingRasters(4, ["first-page.jpg"])).toEqual([2, 3, 4]);
    expect(pagesNeedingRasters(1, [])).toEqual([]);
  });

  it("skips pages that already have a picture", () => {
    expect(pagesNeedingRasters(4, ["first-page.jpg", "page-3.jpg", null])).toEqual([2, 4]);
  });

  it("stops at the page cap", () => {
    const pages = pagesNeedingRasters(MAX_PAGE_RASTERS + 50, []);
    expect(pages[0]).toBe(2);
    expect(pages.at(-1)).toBe(MAX_PAGE_RASTERS);
  });
});
