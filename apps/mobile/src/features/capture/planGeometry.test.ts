import { describe, expect, it } from "vitest";
import { fitPage } from "./planGeometry";

describe("fitPage", () => {
  it("fits a wide plan to the width of a tall phone", () => {
    expect(fitPage({ width: 340, height: 600 }, 1.5, 10)).toEqual({ width: 320, height: 213 });
  });
  it("fits a tall page to the height of a wide box", () => {
    expect(fitPage({ width: 800, height: 400 }, 0.75)).toEqual({ width: 300, height: 400 });
  });
});
