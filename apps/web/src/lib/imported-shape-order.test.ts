import { describe, expect, it } from "vitest";
import { movedImportedOrder, sortedImportedMarks, zOrderDirectionForKey } from "./imported-shape-order";

const mark = (left: number, rotation = 0) => ({ left, top: 0, rotation, width: 20, height: 100 });

describe("Arrange on imported shapes", () => {
  it("steps past the next overlapping mark and ignores hidden marks", () => {
    const stack = sortedImportedMarks([mark(0), mark(80), { ...mark(3), hidden: true }, mark(12), mark(120)]);
    expect(movedImportedOrder(stack, 0, "forward")).toBe((3072 + 4096) / 2);
    expect(movedImportedOrder(stack, 1, "forward")).toBeNull();
    expect(movedImportedOrder(stack, 0, "back")).toBeNull();
    expect(movedImportedOrder(stack, 1, "front")).toBe(5120);
  });

  it("uses the turned bounds to find the next overlap", () => {
    expect(movedImportedOrder(sortedImportedMarks([mark(0), mark(40)]), 0, "forward")).toBeNull();
    expect(movedImportedOrder(sortedImportedMarks([mark(0, 90), mark(40)]), 0, "forward")).toBe(2048);
  });

  it("uses Survey's modified bracket keys without taking plain rotation or nudge keys", () => {
    const key = { code: "BracketLeft", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false };
    expect(zOrderDirectionForKey(key)).toBe("backward");
    expect(zOrderDirectionForKey({ ...key, shiftKey: true })).toBe("back");
    expect(zOrderDirectionForKey({ ...key, code: "BracketRight", ctrlKey: false, metaKey: true })).toBe("forward");
    expect(zOrderDirectionForKey({ ...key, code: "BracketRight", shiftKey: true })).toBe("front");
    expect(zOrderDirectionForKey({ ...key, ctrlKey: false })).toBeNull();
    expect(zOrderDirectionForKey({ ...key, code: "ArrowUp" })).toBeNull();
  });
});
