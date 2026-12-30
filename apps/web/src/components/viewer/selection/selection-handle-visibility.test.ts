import { describe, expect, it } from "vitest";
import { getAdaptiveSelectionHandleSpec } from "./selection-handle-visibility";

const box = (width: number, height: number, more = {}) =>
  getAdaptiveSelectionHandleSpec({ bboxWidth: width, bboxHeight: height, screenToLocalScale: 1, ...more });

describe("which grabbers a picked box shows", () => {
  it("shows all eight with room, then the corners, then one", () => {
    expect(box(120, 120).resizeHandles).toHaveLength(8);
    expect(box(30, 30).corners).toEqual(["tl", "tr", "bl", "br"]);
    expect(box(30, 30).edges).toBe(false);
    expect(box(4, 4).corners).toEqual(["br"]);
  });

  it("counts zoom in", () => {
    expect(box(20, 20, { screenToLocalScale: 2 }).corners).toEqual(["br"]);
  });

  it("counts the phone's larger grabbers, so four never cover a small mark (KAL-1065)", () => {
    // A one-line Text box on a phone: room for four small grabbers, not for four phone ones.
    expect(box(34, 18).corners).toHaveLength(4);
    expect(box(34, 18, { phone: true }).corners).toEqual(["br"]);
    expect(box(34, 24, { phone: true }).corners).toHaveLength(4);
  });
});
