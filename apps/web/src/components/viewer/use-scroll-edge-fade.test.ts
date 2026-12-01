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
});
