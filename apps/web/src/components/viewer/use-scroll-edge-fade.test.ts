import { describe, expect, it } from "vitest";
import { readScrollEdges, scrollEdgeMask } from "./use-scroll-edge-fade";

describe("scroll edge fade", () => {
  it("fades nothing when the row fits", () => {
    expect(readScrollEdges({ scrollLeft: 0, scrollWidth: 200, clientWidth: 200 })).toEqual({ left: false, right: false });
    expect(scrollEdgeMask({ left: false, right: false })).toBeUndefined();
  });

  it("fades only the side that still hides tools", () => {
    expect(readScrollEdges({ scrollLeft: 0, scrollWidth: 324, clientWidth: 213 })).toEqual({ left: false, right: true });
    expect(readScrollEdges({ scrollLeft: 50, scrollWidth: 324, clientWidth: 213 })).toEqual({ left: true, right: true });
    expect(readScrollEdges({ scrollLeft: 111, scrollWidth: 324, clientWidth: 213 })).toEqual({ left: true, right: false });
  });

  it("builds a mask with a clear end on the hidden side", () => {
    const style = scrollEdgeMask({ left: false, right: true });
    expect(style?.maskImage).toBe("linear-gradient(to right, black, black, black calc(100% - 36px), transparent)");
    expect(style?.WebkitMaskImage).toBe(style?.maskImage);
  });

  it("fades the rail's tool column at its top and bottom (KAL-948)", () => {
    const column = { scrollLeft: 0, scrollWidth: 44, clientWidth: 44, scrollTop: 0, scrollHeight: 600, clientHeight: 400 };
    expect(readScrollEdges(column, "y")).toEqual({ left: false, right: true });
    expect(readScrollEdges({ ...column, scrollTop: 100 }, "y")).toEqual({ left: true, right: true });
    expect(readScrollEdges({ ...column, scrollTop: 200 }, "y")).toEqual({ left: true, right: false });
    expect(readScrollEdges({ ...column, scrollHeight: 400 }, "y")).toEqual({ left: false, right: false });
    // The sideways reading ignores the column's height.
    expect(readScrollEdges(column)).toEqual({ left: false, right: false });
    expect(scrollEdgeMask({ left: true, right: false }, "y")?.maskImage)
      .toBe("linear-gradient(to bottom, transparent, black 36px, black, black)");
  });
});
