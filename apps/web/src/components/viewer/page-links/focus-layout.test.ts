import { describe, expect, it } from "vitest";
import { PAGE_SIDES } from "@/lib/indoor-page-links";
import { getPageLinkFocusLayout, type FocusLayout, type FocusRect } from "./focus-layout";

function within(rect: FocusRect, width: number, height: number) {
  for (const value of [rect.x, rect.y, rect.width, rect.height]) expect(Number.isFinite(value)).toBe(true);
  expect(rect.x).toBeGreaterThanOrEqual(-1e-8);
  expect(rect.y).toBeGreaterThanOrEqual(-1e-8);
  expect(rect.width).toBeGreaterThanOrEqual(0);
  expect(rect.height).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1e-8);
  expect(rect.y + rect.height).toBeLessThanOrEqual(height + 1e-8);
}

function validate(layout: FocusLayout, width: number, height: number) {
  within(layout.page, width, height);
  if (layout.picker) within(layout.picker, width, height);
  for (const control of Object.values(layout.controls)) {
    within({ x: control.x - control.hitSize/2, y: control.y - control.hitSize/2,
      width: control.hitSize, height: control.hitSize }, width, height);
    expect(control.visibleSize).toBeLessThanOrEqual(control.hitSize);
  }
  expect(Number.isFinite(layout.scale)).toBe(true);
  expect(layout.scale).toBeGreaterThanOrEqual(0);
}

function overlap(a: FocusRect, b: FocusRect) {
  return a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
}

describe("getPageLinkFocusLayout", () => {
  it("fits portrait and landscape pages by available container dimensions", () => {
    for (const [pageWidth, pageHeight] of [[612, 792], [1600, 900]]) {
      const layout = getPageLinkFocusLayout({ viewportWidth: 1200, viewportHeight: 800,
        pageWidth, pageHeight });
      validate(layout, 1200, 800);
      expect(layout.page.width/layout.page.height).toBeCloseTo(pageWidth/pageHeight);
      expect(layout.picker).toBeNull();
      expect(layout.compact).toBe(false);
      for (const control of Object.values(layout.controls)) {
        expect(control.hitSize).toBe(44);
        expect(control.visibleSize).toBe(28);
      }
      expect(layout.page.height).toBeGreaterThan(400);
    }
  });

  it("keeps four full hit areas outside the fitted page", () => {
    const layout = getPageLinkFocusLayout({ viewportWidth: 1000, viewportHeight: 700,
      pageWidth: 1000, pageHeight: 800 });
    for (const control of Object.values(layout.controls)) {
      expect(overlap(layout.page, { x: control.x-22, y: control.y-22, width: 44, height: 44 })).toBe(false);
    }
  });

  it("reserves a non-overlapping anchored picker for every selected desktop edge", () => {
    for (const selectedSide of PAGE_SIDES) {
      const layout = getPageLinkFocusLayout({ viewportWidth: 1400, viewportHeight: 1000,
        pageWidth: 1200, pageHeight: 900, selectedSide });
      validate(layout, 1400, 1000);
      expect(layout.picker?.mode).toBe("anchored");
      expect(layout.picker?.side).toBe(selectedSide);
      expect(overlap(layout.page, layout.picker!)).toBe(false);
      for (const control of Object.values(layout.controls)) {
        expect(overlap({ x: control.x-22, y: control.y-22, width: 44, height: 44 }, layout.picker!)).toBe(false);
      }
    }
  });

  it("uses a bottom sheet on narrow screens without covering the focus controls", () => {
    for (const selectedSide of PAGE_SIDES) {
      const layout = getPageLinkFocusLayout({ viewportWidth: 390, viewportHeight: 700,
        pageWidth: 1600, pageHeight: 900, selectedSide });
      validate(layout, 390, 700);
      expect(layout.picker?.mode).toBe("sheet");
      for (const control of Object.values(layout.controls)) {
        expect(control.y + control.hitSize/2).toBeLessThan(layout.picker!.y);
      }
    }
  });

  it("uses the resized viewport rather than a constant percentage scale", () => {
    const input = { pageWidth: 1000, pageHeight: 1000 };
    const small = getPageLinkFocusLayout({ ...input, viewportWidth: 500, viewportHeight: 500 });
    const large = getPageLinkFocusLayout({ ...input, viewportWidth: 1000, viewportHeight: 1000 });
    expect(large.page.width).toBeGreaterThan(small.page.width * 2);
    expect(large.scale).toBeGreaterThan(small.scale);
  });

  it("degrades finite geometry for a genuinely tiny or zero viewport", () => {
    for (const [width, height] of [[0, 0], [1, 1], [20, 30], [40, 60], [100, 40]]) {
      for (const selectedSide of [null, ...PAGE_SIDES]) {
        const layout = getPageLinkFocusLayout({ viewportWidth: width, viewportHeight: height,
          pageWidth: 612, pageHeight: 792, selectedSide });
        validate(layout, width, height);
        expect(layout.compact).toBe(true);
      }
    }
  });

  it("handles extreme valid source dimensions without overflow or negative fits", () => {
    for (const [pageWidth, pageHeight] of [[1e308, 1e308], [1e-308, 1e-308], [1e308, 1e-308],
      [1e-308, 1e308], [1, 1e6], [1e6, 1]]) {
      validate(getPageLinkFocusLayout({ viewportWidth: 900, viewportHeight: 600,
        pageWidth, pageHeight, selectedSide: "right" }), 900, 600);
    }
  });

  it("treats invalid dimensions as unavailable rather than emitting NaN rectangles", () => {
    const zero = getPageLinkFocusLayout({ viewportWidth: NaN, viewportHeight: -1,
      pageWidth: Infinity, pageHeight: 0 });
    validate(zero, 0, 0);
    expect(zero.page.width).toBe(0);
    expect(zero.scale).toBe(0);
  });

  it("keeps geometry inside a deterministic matrix of viewport/page orientations", () => {
    for (const width of [120, 320, 768, 1024, 1920]) {
      for (const height of [100, 360, 640, 900]) {
        for (const [pageWidth, pageHeight] of [[612, 792], [1600, 900]]) {
          for (const selectedSide of [null, ...PAGE_SIDES]) {
            validate(getPageLinkFocusLayout({ viewportWidth: width, viewportHeight: height,
              pageWidth, pageHeight, selectedSide }), width, height);
          }
        }
      }
    }
  });
});
