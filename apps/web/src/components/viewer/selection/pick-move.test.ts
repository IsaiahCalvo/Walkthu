import { describe, expect, it } from "vitest";
import { clampPickMove, unionPickBox } from "./pick-move";

describe("moving a pick as one (KAL-987)", () => {
  it("takes one box round everything picked", () => {
    expect(unionPickBox([
      { left: 0.2, top: 0.3, right: 0.4, bottom: 0.5 },
      null,
      { left: 0.1, top: 0.4, right: 0.3, bottom: 0.9 },
    ])).toEqual({ left: 0.1, top: 0.3, right: 0.4, bottom: 0.9 });
    expect(unionPickBox([null, undefined])).toBeNull();
  });

  it("stops at the page edge, and never jumps a box that already hangs over it", () => {
    const box = { left: 0.25, top: 0.25, right: 0.5, bottom: 0.5 };
    expect(clampPickMove(box, 0.75, -0.75)).toEqual({ dx: 0.5, dy: -0.25 });
    expect(clampPickMove({ ...box, right: 1.25 }, 0.1, 0)).toEqual({ dx: 0, dy: 0 });
  });
});
