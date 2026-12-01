import { describe, expect, it } from "vitest";
import {
  VIEW_CARD_CALM_WIDTH,
  VIEW_CARD_WIDTH,
  VIEW_TOOL_COLUMNS,
  viewCardHeight,
  viewCardWidth,
  viewToolWord,
} from "./view-card-layout";

describe("calm View card layout (Nightly suite-match)", () => {
  it("one short word a tool when calm, the full name otherwise", () => {
    expect(viewToolWord("Page grid", true)).toBe("Grid");
    expect(viewToolWord("Dark pages", true)).toBe("Dark");
    expect(viewToolWord("Thin lines", true)).toBe("Lines");
    expect(viewToolWord("Hide marks", true)).toBe("Hide");
    expect(viewToolWord("Paper", true)).toBe("Paper");
    expect(viewToolWord("Page grid")).toBe("Page grid");
    expect(viewToolWord("Something new", true)).toBe("Something new");
  });

  it("five equal columns on the foot", () => {
    expect(VIEW_TOOL_COLUMNS).toBe(5);
  });

  it("320px calm, 248px as before", () => {
    expect(viewCardWidth(true)).toBe(VIEW_CARD_CALM_WIDTH);
    expect(VIEW_CARD_CALM_WIDTH).toBe(320);
    expect(viewCardWidth()).toBe(VIEW_CARD_WIDTH);
    expect(VIEW_CARD_WIDTH).toBe(248);
  });

  it("keeps the old heights with the flag off and adds a calm row's 44px", () => {
    expect(viewCardHeight()).toBe(128);
    expect(viewCardHeight({ spreads: true })).toBe(164);
    expect(viewCardHeight({ calm: true, spreads: true }) - viewCardHeight({ calm: true })).toBe(3 * 44);
  });
});
