import { describe, expect, it } from "vitest";
import { BUTTON_HEIGHT, TOUCH_TARGET, buttonHitPad } from "./phoneLayout";

// #823: New Walkthrough, Record, Notes and Back were 40 points tall with no
// hit pad, under the 44-point touch target the rail tools already meet.
describe("the shared phone Button reaches the touch target", () => {
  it("pads the regular 40px button out to 44 points", () => {
    expect(BUTTON_HEIGHT.regular).toBe(40);
    expect(BUTTON_HEIGHT.regular + buttonHitPad("regular") * 2).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });

  it("still pads the compact 28px header button out to 44 points", () => {
    expect(BUTTON_HEIGHT.compact + buttonHitPad("compact") * 2).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(buttonHitPad("compact")).toBe(8);
  });

  it("does not pad more than it needs to", () => {
    expect(buttonHitPad("regular")).toBe(2);
  });
});
