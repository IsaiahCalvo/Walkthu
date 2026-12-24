import { describe, expect, it } from "vitest";
import { linkBorder, linkUnderline, numberedLink, savedLink, type LinkPages } from "./link-marks";

const floorId = "00000000-0000-4000-8000-000000000020";
const pages: LinkPages = {
  numberOf: (floor, index) => (floor === floorId && index < 3 ? index + 1 : 0),
  placeAt: (page) => (page <= 3 ? { floorId, pageIndex: page - 1 } : null),
  sizeOf: (page) => (page <= 3 ? { width: 600, height: 800 } : null),
};

describe("hyperlink marks", () => {
  it("draws the border its style asks for", () => {
    const url = { kind: "url", href: "https://example.com" } as const;
    expect(linkBorder({ widthPx: 4 })).toBeNull();
    expect(linkBorder({ link: url, widthPx: 4 })).toEqual({ style: "box" });
    expect(linkBorder({ link: { ...url, style: "dashed" }, widthPx: 4 })).toEqual({ style: "dashed", dash: "16 8" });
    expect(linkUnderline(["a", "b", "c", "d", "a"])).toEqual(["d", "c"]);
    expect(linkUnderline(["a", "b"])).toBeNull();
  });

  it("keeps an area as a share of its page, and reads it back in points", () => {
    const area = { kind: "area", page: 2, rect: { x: 60, y: 80, width: 300, height: 400 } } as const;
    const saved = savedLink(area, "underline", pages);
    expect(saved).toEqual({
      kind: "area", floorId, pageIndex: 1, rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, style: "underline",
    });
    expect(numberedLink(saved!, pages)).toEqual(area);
  });

  it("cuts an area at the page's edge and saves none that is off it", () => {
    expect(savedLink({ kind: "area", page: 1, rect: { x: 540, y: 0, width: 300, height: 80 } }, undefined, pages)).toMatchObject({
      rect: { x: 0.9, width: expect.closeTo(0.1) },
    });
    expect(savedLink({ kind: "area", page: 1, rect: { x: 700, y: 0, width: 50, height: 80 } }, undefined, pages)).toBeNull();
  });

  it("opens nothing for a page that isn't there", () => {
    expect(savedLink({ kind: "page", page: 9 }, undefined, pages)).toBeNull();
    expect(numberedLink({ kind: "page", floorId, pageIndex: 7 }, pages)).toBeNull();
  });
});
