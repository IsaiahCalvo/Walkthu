import { describe, expect, it } from "vitest";
import { PHONE_CONTROLS_TOP_PX, clampTransform, phoneTopInset } from "./viewer-transform";
import { fitTransformForPage } from "./viewer-fit";

// #570: on a phone, the floating Pages and notes buttons (top 8 px, 44 px
// tall) covered the sheet title at the opening fit. Survey keeps its phone
// controls off the page; Walkthru now leaves room above the first page.
describe("room above the first page on a phone", () => {
  it("is kept only below the phone width", () => {
    expect(phoneTopInset(390)).toBe(PHONE_CONTROLS_TOP_PX);
    expect(PHONE_CONTROLS_TOP_PX).toBeGreaterThanOrEqual(8 + 44);
    expect(phoneTopInset(640)).toBe(0);
    expect(phoneTopInset(1280)).toBe(0);
  });

  it("lets the first page sit below the buttons, and no lower", () => {
    const inset = phoneTopInset(390);
    // Two landscape pages, taller than the viewer once fitted.
    expect(clampTransform({ tx: 0, ty: 0, scale: 0.4 }, 390, 480, 900, 1500, 0, inset).ty).toBe(0);
    expect(clampTransform({ tx: 0, ty: 200, scale: 0.4 }, 390, 480, 900, 1500, 0, inset).ty).toBe(inset);
  });

  it("opens with the fitted page's top clear of the buttons", () => {
    const layer = { w: 900, h: 1500 };
    const page = { x: 0, y: 0, w: 900, h: 700 };
    const view = fitTransformForPage("fit-page", { w: 390, h: 480 }, layer, page, 16, phoneTopInset(390))!;
    const pageTop = view.ty + page.y * view.scale;
    expect(pageTop).toBeGreaterThanOrEqual(PHONE_CONTROLS_TOP_PX);
    // The page still fits the width, with the usual side margin.
    expect(Math.round(page.w * view.scale)).toBe(390 - 32);
  });
});
