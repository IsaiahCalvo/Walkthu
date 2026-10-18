// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  pageViewPoint,
  pageViewSize,
  type PageViewTransform,
} from "@/lib/page-view-transform";
import {
  tapToCanonical,
  canonicalToDisplayFraction,
} from "./pin-layer/pin-coords";
import { screenBoundsToLocalBounds } from "./pin-layer/marquee-selection";
import { planHighFidelityTiles } from "./pdf-high-fidelity-tiles";
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
const views: PageViewTransform[] = [];
for (const rotation of [undefined, 90, 180, 270] as const)
  for (const mirrorH of [undefined, true] as const)
    for (const mirrorV of [undefined, true] as const)
      views.push({ rotation, mirrorH, mirrorV });
it("places nodes at the same canonical point through every page turn, mirror and intrinsic PDF rotation", () => {
  const wrapper = document.createElement("div");
  wrapper.dataset.pageKey = "floor:1000001";
  document.body.append(wrapper);
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: () => wrapper,
  });
  for (const view of views)
    for (const intrinsic of [0, 90, 180, 270] as const) {
      const size = pageViewSize(800, 600, view),
        rect = {
          left: 30,
          top: 50,
          width: size.width * 2,
          height: size.height * 2,
        };
      wrapper.getBoundingClientRect = () => rect as DOMRect;
      wrapper.dataset.viewRotation = String(view.rotation ?? 0);
      wrapper.dataset.mirrorH = String(Boolean(view.mirrorH));
      wrapper.dataset.mirrorV = String(Boolean(view.mirrorV));
      wrapper.dataset.pageRotation = String(intrinsic);
      const display = canonicalToDisplayFraction(
          { xPct: 0.2, yPct: 0.3 },
          intrinsic,
        ),
        point = pageViewPoint({ x: display.xPct, y: display.yPct }, view),
        actual = tapToCanonical(
          rect.left + point.x * rect.width,
          rect.top + point.y * rect.height,
        );
      expect(actual).toMatchObject({ floorId: "floor", pageIndex: 1000001 });
      expect(actual?.xPct).toBeCloseTo(0.2);
      expect(actual?.yPct).toBeCloseTo(0.3);
    }
});
it("keeps marquee hit bounds in page coordinates for every turn and mirror", () => {
  for (const view of views) {
    const size = pageViewSize(800, 600, view),
      rect = {
        left: 30,
        top: 50,
        width: size.width * 2,
        height: size.height * 2,
      };
    const corners = [
      { x: 0.2, y: 0.3 },
      { x: 0.5, y: 0.3 },
      { x: 0.5, y: 0.7 },
      { x: 0.2, y: 0.7 },
    ].map((p) => pageViewPoint(p, view));
    const actual = screenBoundsToLocalBounds({
      overlayRect: rect,
      localWidth: 800,
      localHeight: 600,
      view,
      bounds: {
        left: rect.left + Math.min(...corners.map((p) => p.x)) * rect.width,
        right: rect.left + Math.max(...corners.map((p) => p.x)) * rect.width,
        top: rect.top + Math.min(...corners.map((p) => p.y)) * rect.height,
        bottom: rect.top + Math.max(...corners.map((p) => p.y)) * rect.height,
      },
    });
    expect(actual.left).toBeCloseTo(160);
    expect(actual.right).toBeCloseTo(400);
    expect(actual.top).toBeCloseTo(180);
    expect(actual.bottom).toBeCloseTo(420);
  }
});
it("renders the same sharp PDF region after every page turn and mirror", () => {
  const base = planHighFidelityTiles({
    pageRect: {
      left: 0,
      top: 0,
      right: 1200,
      bottom: 800,
      width: 1200,
      height: 800,
    },
    viewportRect: {
      left: 300,
      top: 200,
      right: 600,
      bottom: 450,
      width: 300,
      height: 250,
    },
    pageNaturalWidth: 600,
    userScale: 2,
    settledRasterScale: 1,
  });
  expect(base.kind).toBe("tiles");
  if (base.kind !== "tiles") return;
  for (const view of views) {
    const size = pageViewSize(1200, 800, view),
      corners = [
        { x: 300 / 1200, y: 200 / 800 },
        { x: 600 / 1200, y: 200 / 800 },
        { x: 600 / 1200, y: 450 / 800 },
        { x: 300 / 1200, y: 450 / 800 },
      ].map((p) => pageViewPoint(p, view)),
      left = 100 + Math.min(...corners.map((p) => p.x)) * size.width,
      right = 100 + Math.max(...corners.map((p) => p.x)) * size.width,
      top = 50 + Math.min(...corners.map((p) => p.y)) * size.height,
      bottom = 50 + Math.max(...corners.map((p) => p.y)) * size.height;
    const result = planHighFidelityTiles({
      pageRect: {
        left: 100,
        top: 50,
        right: 100 + size.width,
        bottom: 50 + size.height,
        ...size,
      },
      viewportRect: {
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
      },
      pageNaturalWidth: 600,
      pageNaturalHeight: 400,
      view,
      userScale: 2,
      settledRasterScale: 1,
    });
    expect(result.kind).toBe("tiles");
    if (result.kind === "tiles") {
      expect(result.displayedScale).toBe(2);
      for (const field of [
        "naturalLeft",
        "naturalTop",
        "naturalWidth",
        "naturalHeight",
        "rasterScale",
      ] as const)
        expect(result.tiles[0][field]).toBeCloseTo(base.tiles[0][field]);
    }
  }
});
