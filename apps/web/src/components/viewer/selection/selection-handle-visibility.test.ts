import { describe, expect, it } from "vitest";
import { visibleResizeCorners } from "./selection-handle-visibility";

describe("visibleResizeCorners", () => {
  it("keeps all corners when their hit targets have room", () => {
    expect(
      visibleResizeCorners({
        bbox: { left: 0, top: 0, width: 30, height: 30 },
        screenToLocalScale: 1,
      }),
    ).toEqual(["tl", "tr", "bl", "br"]);
  });

  it("uses one unambiguous handle when corner targets would overlap", () => {
    expect(
      visibleResizeCorners({
        bbox: { left: 0, top: 0, width: 4, height: 4 },
        screenToLocalScale: 1,
      }),
    ).toEqual(["br"]);
  });

  it("accounts for inverse zoom when deciding whether targets fit", () => {
    expect(
      visibleResizeCorners({
        bbox: { left: 0, top: 0, width: 20, height: 20 },
        screenToLocalScale: 2,
      }),
    ).toEqual(["br"]);
  });
});
