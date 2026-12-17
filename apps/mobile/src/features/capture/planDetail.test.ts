import { expect, it } from "vitest";
import { turnPoint } from "@/lib/planLayout";
import { coversView, detailRegion, requestedDetail, rasterLayout, restDetail } from "./planDetail";

it("uses the cached image pixels at 3x density without moving the page or hit targets", () => {
  const frame = { width: 320, height: 240 };
  const layout = rasterLayout(frame, { width: 2560, height: 1920 }, 3);
  expect(layout.width * 3).toBeCloseTo(2560);
  expect(layout.height * 3).toBeCloseTo(1920);
  expect(layout.width * layout.scale).toBeCloseTo(320);
  expect(layout.height * layout.scale).toBeCloseTo(240);
  const large = rasterLayout(frame, { width: 12000, height: 9000 }, 3);
  expect(large.width * large.height * 9).toBeLessThanOrEqual(8000001);
  expect(rasterLayout(frame, frame, 3)).toEqual({ ...frame, scale: 1 });
});

it.each([0, 90, 180, 270])("uses unrotated source coordinates when the plan is rotated %i degrees", rotation => {
  const frame = { width: 320, height: 240 }, box = { width: 200, height: 180 };
  const view = { scale: 5, x: -100, y: -200 };
  const detail = detailRegion(view, frame, box, rotation, 3)!;
  expect(detail.pixels).toBe(4800);
  const midpoint = turnPoint(detail.left + detail.width / 2, detail.top + detail.height / 2, rotation);
  const turned = rotation === 90 || rotation === 270;
  expect(midpoint.x * (turned ? frame.height : frame.width) * view.scale + view.x).toBeCloseTo(100);
  expect(midpoint.y * (turned ? frame.width : frame.height) * view.scale + view.y).toBeCloseTo(90);
});

it("keeps the fit view offline and clamps zoomed crops to the source page", () => {
  const frame = { width: 300, height: 400 };
  expect(detailRegion({ scale: 1, x: 0, y: 0 }, frame, frame, 0, 3)).toBeNull();
  expect(detailRegion({ scale: 2, x: 0, y: 0 }, frame, frame, 0, 3)).toEqual({
    left: 0, top: 0, width: 348 / 600, height: 448 / 800, pixels: 1800,
  });
});

it("sharpens a downsized full drawing before its nominal source resolution is exhausted", () => {
  const frame = { width: 320, height: 240 };
  const detail = detailRegion({ scale: 4, x: 0, y: 0 }, frame, frame, 0, 3)!;
  expect(requestedDetail(detail, frame, { width: 8000, height: 6000 }, 3)?.pixels).toBe(3840);
  expect(requestedDetail({ ...detail, pixels: 1200 }, frame, { width: 2560, height: 1920 }, 3)).toBeNull();
  expect(requestedDetail({ ...detail, pixels: 2050 }, frame, { width: 2560, height: 1920 }, 3)?.pixels).toBe(2560);
});

it.each([0, 90, 180, 270])("reuses the padded crop on short pans and repaints after larger shifts at %i°", rotation => {
  const frame = { width: 320, height: 240 };
  const view = { scale: 4, x: -150, y: -150 };
  const region = (dx: number, scale = view.scale) => detailRegion({ ...view, x: view.x + dx, scale }, frame, frame, rotation, 3)!;
  expect(coversView(region(0), region(12), frame, 3)).toBe(true);
  expect(coversView(region(0), region(-80), frame, 3)).toBe(false);
  expect(coversView(region(0), region(0, 5), frame, 3)).toBe(false);
});


it("requires coverage through the page edge even when the crop margin is clipped", () => {
  const frame = { width: 320, height: 240 };
  const nearEdge = detailRegion({ scale: 4, x: -60, y: 0 }, frame, frame, 0, 3)!;
  const atEdge = detailRegion({ scale: 4, x: 0, y: 0 }, frame, frame, 0, 3)!;
  expect(coversView(nearEdge, atEdge, frame, 3)).toBe(false);
});

// KAL-951: Thin PDF lines are drawn by the PDF host in device pixels, so with
// them on every view, the page at rest too, comes from the host at screen density.
it("asks the PDF host at screen density for every view while Thin PDF lines are on", () => {
  const frame = { width: 320, height: 240 };
  const sharp = { width: 2560, height: 1920 };
  const detail = detailRegion({ scale: 1.2, x: 0, y: 0 }, frame, frame, 0, 3)!;
  expect(requestedDetail(detail, frame, sharp, 3)).toBeNull();
  expect(requestedDetail(detail, frame, sharp, 3, true)).toEqual(detail);
  const deep = detailRegion({ scale: 4, x: 0, y: 0 }, frame, frame, 0, 3)!;
  expect(requestedDetail(deep, frame, { width: 8000, height: 6000 }, 3, true)?.pixels).toBe(3840);
  const whole = { left: 0, top: 0, width: 1, height: 1, pixels: 960 };
  expect(restDetail({ scale: 1, x: 0, y: 0 }, frame, sharp, 3)).toBeNull();
  expect(restDetail({ scale: 1, x: 0, y: 0 }, frame, sharp, 3, true)).toEqual(whole);
  expect(restDetail({ scale: 1, x: 0, y: 0 }, frame, frame, 3)).toEqual(whole);
  expect(restDetail({ scale: 1.5, x: 0, y: 0 }, frame, sharp, 3, true)).toBeNull();
  expect(restDetail({ scale: 1, x: 0, y: 0 }, { width: 0, height: 0 }, sharp, 3, true)).toBeNull();
});
