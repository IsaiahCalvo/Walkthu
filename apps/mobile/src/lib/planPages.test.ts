import { describe, expect, it } from "vitest";
import { pageCountFor, pageIsPhoto, pagesFor, pickRaster } from "./planPages";

const row = (id: string, source: string, name: string) => ({
  id,
  storage_path: `p/${id}.jpg`,
  source_asset_id: source,
  original_filename: name,
});

describe("pagesFor", () => {
  it("lists the active drawing's pages in page order", () => {
    const rows = [
      row("c", "pdf-2", "page-3.jpg"),
      row("old", "pdf-1", "first-page.jpg"),
      row("b", "pdf-2", "page-2.jpg"),
      row("a", "pdf-2", "first-page.jpg"),
      row("old2", "pdf-1", "page-2.jpg"),
    ];
    expect(pagesFor(rows, "pdf-2").map((p) => [p.id, p.page])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
  });

  it("keeps the newest picture when a page was saved twice", () => {
    const rows = [row("new", "pdf", "page-2.jpg"), row("old", "pdf", "page-2.jpg"), row("a", "pdf", "first-page.jpg")];
    expect(pagesFor(rows, "pdf").map((p) => p.id)).toEqual(["a", "new"]);
  });

  it("is empty with no first page, and never picks a later page as the plan", () => {
    const rows = [row("b", "pdf", "page-2.jpg")];
    expect(pagesFor(rows, "pdf")).toEqual([]);
    expect(pickRaster(rows, "pdf")).toBeNull();
  });
});

describe("pageCountFor", () => {
  it("offers every page with a picture and every page a node sits on", () => {
    expect(pageCountFor(0, [])).toBe(1);
    expect(pageCountFor(3, [{ page_index: 0 }])).toBe(3);
    expect(pageCountFor(1, [{ page_index: 4 }])).toBe(5);
  });
});

// KAL-951: a page list saved before the `photo` flag still tells a picture
// plan from a PDF by where its picture sits in Storage.
describe("pageIsPhoto", () => {
  it("takes the flag, else the Storage kind and ending", () => {
    expect(pageIsPhoto({ storage_path: "x", photo: true })).toBe(true);
    expect(pageIsPhoto({ storage_path: "owner/walk/source/asset/v1/plan.PNG" })).toBe(true);
    expect(pageIsPhoto({ storage_path: "owner/walk/source/asset/v2/plan.jpeg" })).toBe(true);
    expect(pageIsPhoto({ storage_path: "owner/walk/raster/asset/v1/first-page.jpg" })).toBe(false);
    expect(pageIsPhoto({ storage_path: "owner/walk/source/asset/v1/plan.pdf" })).toBe(false);
    expect(pageIsPhoto({ storage_path: "first.jpg" })).toBe(false);
  });
});
