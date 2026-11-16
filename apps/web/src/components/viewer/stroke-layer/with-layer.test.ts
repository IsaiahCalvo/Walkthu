import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/annotation-actions", () => ({}));

import { withLayer } from "./use-stroke-annotation-actions";

const stroke = { points: [], color: "#000000", opacity: 1, widthPx: 2 };

describe("new marks and layers", () => {
  it("puts a new mark on the active layer", () => {
    expect(withLayer(stroke, "layer-1")).toEqual({ ...stroke, layerId: "layer-1" });
    // A pasted mark moves to the active layer too.
    expect(withLayer({ ...stroke, layerId: "old" }, "layer-1").layerId).toBe("layer-1");
    expect("layerId" in withLayer({ ...stroke, layerId: "old" }, "default")).toBe(false);
  });

  it("leaves marks alone with layers off", () => {
    expect(withLayer({ ...stroke, layerId: "old" }, null)).toEqual({ ...stroke, layerId: "old" });
  });
});
