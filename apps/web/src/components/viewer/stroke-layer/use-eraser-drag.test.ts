import { describe, expect, it } from "vitest";
import { advancePartialEraserDrag, beginPartialEraserDrag } from "./use-eraser-drag";

describe("partial eraser drag", () => {
  it("preserves rapid samples without waiting for a render", () => {
    let drag = beginPartialEraserDrag({ xPct: 0.1, yPct: 0.1 });
    drag = advancePartialEraserDrag(drag, { xPct: 0.2, yPct: 0.2 });
    drag = advancePartialEraserDrag(drag, { xPct: 0.3, yPct: 0.3 });

    expect(drag).toEqual({
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.3, yPct: 0.3 },
      ],
    });
  });
});
