import { expect, it } from "vitest";
import { detailCanvas } from "./mobile-plan-detail";

const region = { left: 0.25, top: 0.375, width: 0.5, height: 0.5, pixels: 4200 };
it("keeps PDF lines and imported edits at the same offset in the detail image", () => {
  const crop = detailCanvas(region, 1200, 800);
  expect(crop).toEqual({ ratio: 3.5, width: 2100, height: 1400, x: 1050, y: 1050, aspect: 1.5 });
  expect(600 * crop.ratio - crop.x).toBe(crop.width / 2);
  expect(500 * crop.ratio - crop.y).toBe(crop.height / 2);
});

it("bounds pixel allocations for large sheets and rejects invalid regions", () => {
  const sheet = detailCanvas({ ...region, pixels: 18000 }, 4200, 3000);
  expect(sheet.width * sheet.height).toBeLessThan(5_006_145);
  expect(Math.max(sheet.width, sheet.height)).toBeLessThanOrEqual(3072);
  for (const invalid of [{ left: -1 }, { height: 1 }, { width: 0 }, { pixels: NaN }]) {
    expect(() => detailCanvas({ ...region, ...invalid }, 600, 900)).toThrow();
  }
});
