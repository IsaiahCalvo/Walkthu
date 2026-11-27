import { describe, expect, it } from "vitest";
import { textMarkupIdAtPercent } from "./text-markup-hover";

const highlight = {
  id: "hl-1",
  stroke: {
    textMarkup: {
      quads: [
        [
          { xPct: 0.1, yPct: 0.2 },
          { xPct: 0.4, yPct: 0.2 },
          { xPct: 0.4, yPct: 0.3 },
          { xPct: 0.1, yPct: 0.3 },
        ],
      ],
    },
  },
};

describe("textMarkupIdAtPercent", () => {
  it("finds a text annotation under the pointer", () => {
    expect(textMarkupIdAtPercent([highlight], { xPct: 0.2, yPct: 0.25 })).toBe("hl-1");
  });

  it("returns null when the pointer is off every text annotation", () => {
    expect(textMarkupIdAtPercent([highlight], { xPct: 0.9, yPct: 0.9 })).toBeNull();
  });

  it("prefers the later (top) annotation when quads overlap", () => {
    const under = { ...highlight, id: "under" };
    const over = {
      id: "over",
      stroke: {
        textMarkup: {
          quads: [
            [
              { xPct: 0.15, yPct: 0.22 },
              { xPct: 0.35, yPct: 0.22 },
              { xPct: 0.35, yPct: 0.28 },
              { xPct: 0.15, yPct: 0.28 },
            ],
          ],
        },
      },
    };
    expect(textMarkupIdAtPercent([under, over], { xPct: 0.2, yPct: 0.25 })).toBe("over");
  });
});
