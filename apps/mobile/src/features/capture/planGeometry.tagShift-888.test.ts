import { describe, expect, it } from "vitest";
import { tagShift } from "./planGeometry";

// #888: at 360 wide a Node at the page's left side drew "oby door", its
// name's first letters cut off past the page edge beside the rail.
describe("tagShift keeps a Node's name on the page", () => {
  it("leaves a name in the middle of the page where it is", () => {
    expect(tagShift(150, 60, 300)).toBe(0);
  });

  it("slides a name right when the Node sits at the left side", () => {
    // "Lobby door" about 56 points wide, Node 4 points in from the edge.
    expect(tagShift(4, 56, 300)).toBe(24);
    expect(4 + tagShift(4, 56, 300) - 28).toBe(0);
  });

  it("slides a name left when the Node sits at the right side", () => {
    expect(tagShift(296, 56, 300)).toBe(-24);
    expect(296 + tagShift(296, 56, 300) + 28).toBe(300);
  });

  it("keeps a name on the page while it is dragged past the edge", () => {
    expect(tagShift(-20, 40, 300)).toBe(40);
  });

  it("centres a name wider than the page on the page", () => {
    expect(tagShift(10, 120, 100)).toBe(40);
  });

  it("does nothing before the name or the page has a size", () => {
    expect(tagShift(4, 0, 300)).toBe(0);
    expect(tagShift(4, 56, 0)).toBe(0);
  });
});
