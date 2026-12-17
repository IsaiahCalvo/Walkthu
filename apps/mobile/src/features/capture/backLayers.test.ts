import { describe, expect, it, vi } from "vitest";
import { runBack, topBackLayer } from "./backLayers";

describe("plan screen Back", () => {
  it("closes the topmost open layer only", () => {
    const menu = vi.fn(), sheet = vi.fn(), drawer = vi.fn(), leave = vi.fn();
    const layers = [
      { name: "menu", open: false, close: menu },
      { name: "sheet", open: true, close: sheet },
      { name: "drawer", open: true, close: drawer },
    ];
    expect(runBack(layers, leave)).toBe("sheet");
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(drawer).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it("leaves the document when nothing is open", () => {
    const leave = vi.fn();
    expect(runBack([{ name: "drawer", open: false, close: vi.fn() }], leave)).toBe("leave");
    expect(leave).toHaveBeenCalledTimes(1);
    expect(topBackLayer([])).toBeNull();
  });
});
