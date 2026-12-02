// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";

// Walkthru #559: picking Grid or Across moved every page away from the
// height the view was scrolled to, so the viewer showed no page at all.

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

type Box = { left: number; top: number; width: number; height: number };

function rect(element: HTMLElement, box: () => Box) {
  element.getBoundingClientRect = () => {
    const { left, top, width, height } = box();
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
  };
}

/** Two 1000 x 600 pages, the view scrolled down to the second. */
function setup() {
  const size = { w: 1000, h: 1224 };
  const pagesAt: Record<string, Box> = {
    p0: { left: 0, top: -700, width: 1000, height: 600 },
    p1: { left: 0, top: -76, width: 1000, height: 600 },
  };
  const viewport = document.createElement("div");
  viewport.dataset.activePageKey = "p1";
  const layer = document.createElement("div");
  const wrap = document.createElement("div");
  wrap.dataset.pageSpread = "single";
  wrap.dataset.pageScroll = "down";
  for (const key of ["p0", "p1"]) {
    const page = document.createElement("div");
    page.dataset.pageKey = key;
    rect(page, () => pagesAt[key]);
    wrap.append(page);
  }
  layer.append(wrap);
  viewport.append(layer);
  document.body.append(viewport);
  Object.defineProperties(viewport, { clientWidth: { value: 900 }, clientHeight: { value: 640 } });
  Object.defineProperties(layer, {
    offsetWidth: { get: () => size.w },
    offsetHeight: { get: () => size.h },
  });
  rect(viewport, () => ({ left: 0, top: 0, width: 900, height: 640 }));
  rect(layer, () => ({ left: 0, top: -700, width: size.w, height: size.h }));

  let resized = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resized = callback; }
    observe() {}
    disconnect() {}
  });
  const setTransform = vi.fn();
  const transformRef = { current: { tx: -50, ty: -700, scale: 1 } };
  renderHook(() => useViewerInitialCentering({
    viewportRef: { current: viewport }, zoomLayerRef: { current: layer },
    layerNaturalRef: { current: { w: 0, h: 0 } }, viewportSizeRef: { current: { w: 0, h: 0 } },
    transformRef, userMovedRef: { current: true }, setTransform,
  }));
  setTransform.mockClear();
  return { size, pagesAt, wrap, transformRef, setTransform, resize: () => act(() => resized()) };
}

it("Across: shows the page the user was on, at the same zoom", () => {
  const { size, pagesAt, wrap, transformRef, resize } = setup();
  wrap.dataset.pageScroll = "across";
  size.w = 2024;
  size.h = 600;
  pagesAt.p0 = { left: 0, top: -700, width: 1000, height: 600 };
  pagesAt.p1 = { left: 1024, top: -700, width: 1000, height: 600 };
  resize();
  // Page 2 centred across (450 - 1524) and down ((640 - 600) / 2).
  expect(transformRef.current).toEqual({ tx: -1074, ty: 20, scale: 1 });
});

it("Grid: a row wider than the viewer shows the page, not the gap between pages", () => {
  const { size, pagesAt, wrap, transformRef, resize } = setup();
  wrap.dataset.pageSpread = "grid";
  wrap.style.gridTemplateColumns = "repeat(2, max-content)";
  size.w = 2024;
  size.h = 600;
  pagesAt.p1 = { left: 1024, top: -700, width: 1000, height: 600 };
  resize();
  expect(transformRef.current).toEqual({ tx: -1074, ty: 20, scale: 1 });
});

it("a plain resize still keeps the height the user scrolled to", () => {
  const { size, transformRef, setTransform, resize } = setup();
  size.w = 800;
  resize();
  expect(transformRef.current.ty).toBe(-700);
  expect(setTransform).toHaveBeenCalledWith({ tx: 50, ty: -700, scale: 1 });
});

it("keeps showing the same page when pages take their sizes a frame later", () => {
  const { size, pagesAt, wrap, transformRef, resize } = setup();
  wrap.dataset.pageScroll = "across";
  size.w = 2024;
  size.h = 600;
  pagesAt.p1 = { left: 1024, top: -700, width: 1000, height: 600 };
  resize();
  // The pages grow; same layout, so only the late sizes changed.
  size.w = 2224;
  pagesAt.p1 = { left: 1124, top: -700, width: 1100, height: 600 };
  resize();
  expect(transformRef.current).toEqual({ tx: -1224, ty: 20, scale: 1 });
});

it("stops following the page once the user moves the view", () => {
  const { size, pagesAt, wrap, transformRef, resize } = setup();
  wrap.dataset.pageScroll = "across";
  size.w = 2024;
  size.h = 600;
  pagesAt.p1 = { left: 1024, top: -700, width: 1000, height: 600 };
  resize();
  transformRef.current = { tx: -300, ty: 20, scale: 1 };
  size.w = 2224;
  pagesAt.p1 = { left: 1124, top: -700, width: 1100, height: 600 };
  resize();
  expect(transformRef.current).toEqual({ tx: -300, ty: 20, scale: 1 });
});
