// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { FIT_MARGIN_PX, findFitPageRect, fitScaleForPage, fitTransformForPage } from "./viewer-fit";
import { MIN_SCALE } from "./viewer-transform";

const sheet = { w: 3456, h: 2304 }; // 36 x 24 in at 96 px/in
const viewport = { w: 1344, h: 852 };

describe("fitScaleForPage", () => {
  it("fits the whole page, the width or the height", () => {
    const page = fitScaleForPage("fit-page", viewport, sheet)!;
    const width = fitScaleForPage("fit-width", viewport, sheet)!;
    const height = fitScaleForPage("fit-height", viewport, sheet)!;
    expect(width).toBeCloseTo((viewport.w - FIT_MARGIN_PX * 2) / sheet.w);
    expect(height).toBeCloseTo((viewport.h - FIT_MARGIN_PX * 2) / sheet.h);
    expect(page).toBe(Math.min(width, height));
  });

  it("fits a drawing sheet on a phone", () => {
    const scale = fitScaleForPage("fit-page", { w: 390, h: 700 }, sheet)!;
    expect(scale).toBeGreaterThanOrEqual(MIN_SCALE);
    expect(sheet.w * scale).toBeLessThanOrEqual(390);
  });

  it("returns null with nothing to measure", () => {
    expect(fitScaleForPage("fit-page", viewport, { w: 0, h: 10 })).toBeNull();
    expect(fitScaleForPage("fit-page", { w: 0, h: 0 }, sheet)).toBeNull();
  });
});

describe("fitTransformForPage", () => {
  it("centres a page that fits", () => {
    const layer = { w: 3456, h: 2304 * 3 + 48 };
    const page = { x: 0, y: 2304 + 24, w: 3456, h: 2304 };
    const next = fitTransformForPage("fit-page", viewport, layer, page)!;
    const top = next.ty + page.y * next.scale;
    const bottom = top + page.h * next.scale;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(viewport.h);
    expect(top).toBeCloseTo(viewport.h - bottom, 0);
    expect(next.tx + (page.w * next.scale) / 2).toBeCloseTo(viewport.w / 2);
  });

  it("puts a page taller than the view at the top for fit width", () => {
    const layer = { w: 816, h: 1056 * 2 + 24 };
    const page = { x: 0, y: 1056 + 24, w: 816, h: 1056 };
    const next = fitTransformForPage("fit-width", viewport, layer, page)!;
    expect(next.ty + page.y * next.scale).toBeCloseTo(FIT_MARGIN_PX);
  });
});

describe("findFitPageRect", () => {
  function box(el: HTMLElement, rect: { left: number; top: number; width: number; height: number }) {
    el.getBoundingClientRect = () =>
      ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => rect }) as DOMRect;
  }

  it("measures the active page in unscaled layer px, using the drawn scale", () => {
    const viewportEl = document.createElement("div");
    const layer = document.createElement("div");
    const first = document.createElement("div");
    const second = document.createElement("div");
    first.dataset.pageKey = "f:0";
    second.dataset.pageKey = "f:1";
    layer.append(first, second);
    viewportEl.append(layer);
    Object.defineProperty(layer, "offsetWidth", { value: 1000 });
    box(viewportEl, { left: 0, top: 0, width: 800, height: 600 });
    box(layer, { left: 100, top: 50, width: 500, height: 1000 });
    box(first, { left: 100, top: 50, width: 500, height: 400 });
    box(second, { left: 100, top: 470, width: 500, height: 400 });
    // The stale scale passed in (1) is ignored for the drawn 0.5.
    expect(findFitPageRect(viewportEl, layer, 1, "f:1")).toEqual({ x: 0, y: 840, w: 1000, h: 800 });
    // No active page: the one nearest the middle of the viewer.
    expect(findFitPageRect(viewportEl, layer, 1, null)).toEqual({ x: 0, y: 0, w: 1000, h: 800 });
  });

  it("fits the whole row in a Double page view", () => {
    const viewportEl = document.createElement("div");
    const layer = document.createElement("div");
    const grid = document.createElement("div");
    grid.dataset.pageSpread = "double";
    const left = document.createElement("div");
    const right = document.createElement("div");
    const below = document.createElement("div");
    left.dataset.pageKey = "f:0";
    right.dataset.pageKey = "f:1";
    below.dataset.pageKey = "f:2";
    grid.append(left, right, below);
    layer.append(grid);
    viewportEl.append(layer);
    Object.defineProperty(layer, "offsetWidth", { value: 1000 });
    box(viewportEl, { left: 0, top: 0, width: 800, height: 600 });
    box(layer, { left: 0, top: 0, width: 1000, height: 1000 });
    box(left, { left: 0, top: 0, width: 400, height: 300 });
    box(right, { left: 424, top: 0, width: 400, height: 500 });
    box(below, { left: 0, top: 524, width: 400, height: 300 });
    expect(findFitPageRect(viewportEl, layer, 1, "f:1")).toEqual({ x: 0, y: 0, w: 824, h: 500 });
  });
});
