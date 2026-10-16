// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { canonicalPdfPageSize } from "../pdf-page-pin-rotation";
import { trackingMarkerInViewport, trackingMovementInViewport, trackingPageAtPoint } from "./page-location";

import { movementEstimateFixture } from "./movement-estimate-fixture";

function fixture(rotation = 0) {
  const viewport = document.createElement("div");
  const page = document.createElement("div");
  page.dataset.pageKey = "upload:2"; page.dataset.pageRotation = String(rotation);
  page.dataset.pageSourceWidth = "800"; page.dataset.pageSourceHeight = "400";
  viewport.append(page); document.body.append(viewport);
  viewport.getBoundingClientRect = () => new DOMRect(10, 20, 600, 500);
  page.getBoundingClientRect = () => new DOMRect(110, 120, 400, 200);
  return { viewport, page };
}
afterEach(() => { document.body.replaceChildren(); });
describe("physical location viewer boundary", () => {
  it.each([0, 90, 180, 270])("roundtrips actual source dimensions and rotated plan %s", rotation => {
    const { viewport } = fixture(rotation);
    const point = trackingPageAtPoint(viewport, { upload: "asset" }, 210, 170)!;
    expect(point.documentId).toBe("upload"); expect(point.pageIndex).toBe(2);
    expect(point.width).toBe(800); expect(point.height).toBe(400);
    const marker = trackingMarkerInViewport(viewport, { upload: "asset" }, point)!;
    expect(marker.left).toBeCloseTo(200); expect(marker.top).toBeCloseTo(150);
    expect(point).not.toHaveProperty("physicalFloorId");
  });
  it("uses unrotated React-PDF dimensions and rejects stale DOM revisions/annotation-image substitutes", () => {
    // React-PDF makePageCallback uses getViewport(scale:1), which includes intrinsic rotate.
    expect(canonicalPdfPageSize({ width: 400, height: 800 }, 90)).toEqual({ width: 800, height: 400 });
    expect(canonicalPdfPageSize({ width: 400, height: 800 }, 270)).toEqual({ width: 800, height: 400 });
    const { viewport, page } = fixture();
    page.dataset.pdfAssetId = "old-asset";
    expect(trackingPageAtPoint(viewport, { upload: "asset" }, 210, 170)).toBeNull();
    page.dataset.pdfAssetId = "asset";
    delete page.dataset.pageSourceWidth; delete page.dataset.pageSourceHeight;
    const annotation = document.createElement("img");
    Object.defineProperty(annotation, "naturalWidth", { value: 1000 });
    Object.defineProperty(annotation, "naturalHeight", { value: 500 });
    page.append(annotation);
    expect(trackingPageAtPoint(viewport, { upload: "asset" }, 210, 170)).toBeNull();
  });
  it("ignores gaps, unrendered/unknown source dimensions and stale assets", () => {
    const { viewport, page } = fixture();
    expect(trackingPageAtPoint(viewport, { upload: "asset" }, 20, 30)).toBeNull();
    const point = trackingPageAtPoint(viewport, { upload: "asset" }, 210, 170)!;
    expect(trackingMarkerInViewport(viewport, { upload: "replacement" }, point)).toBeNull();
    expect(trackingMarkerInViewport(viewport, { upload: "asset" }, { ...point, xPct: 2 })).toBeNull();
    delete page.dataset.pageSourceWidth;
    expect(trackingPageAtPoint(viewport, { upload: "asset" }, 210, 170)).toBeNull();
  });
});

describe("movement vector in the rendered PDF", () => {
  it.each([[0, 30, -40], [90, 40, 30], [180, -30, 40], [270, -40, -30]])(
    "rotates the registered derivative with page %s", (rotation, x, y) => {
      const f = movementEstimateFixture(), { viewport, page } = fixture(rotation);
      if (rotation === 90 || rotation === 270) page.getBoundingClientRect = () => new DOMRect(110, 120, 200, 400);
      const movement = trackingMovementInViewport(viewport, { upload: "asset" }, f.snapshot(), f.direction())!;
      expect(movement.angleDeg).toBeCloseTo(Math.atan2(y, x)*180/Math.PI);
      expect({left: movement.left, top: movement.top}).toEqual(trackingMarkerInViewport(viewport, {upload: "asset"}, f.snapshot().pageEstimate!));
    });
  it("keeps direction stable during same-page scrolling and hides when another page/revision is displayed", () => {
    const f = movementEstimateFixture(), { viewport, page } = fixture();
    const before = trackingMovementInViewport(viewport, { upload: "asset" }, f.snapshot(), f.direction())!;
    page.getBoundingClientRect = () => new DOMRect(110, 80, 400, 200);
    const after = trackingMovementInViewport(viewport, { upload: "asset" }, f.snapshot(), f.direction())!;
    expect(after.angleDeg).toBe(before.angleDeg); expect(after.top).toBe(before.top-40);
    page.dataset.pageKey = "upload:3";
    expect(trackingMovementInViewport(viewport, { upload: "asset" }, f.snapshot(), f.direction())).toBeNull();
    page.dataset.pageKey = "upload:2"; page.dataset.pdfAssetId = "old";
    expect(trackingMovementInViewport(viewport, { upload: "asset" }, f.snapshot(), f.direction())).toBeNull();
    expect(trackingMovementInViewport(viewport, { upload: "revision" }, f.snapshot(), f.direction())).toBeNull();
  });
});
