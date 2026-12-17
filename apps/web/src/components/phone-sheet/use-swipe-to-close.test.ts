// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decideSideRelease, decideSwipeRelease } from "./use-swipe-to-close";

describe("the phone side panel lets go of a finger as Survey's sheets do (M1)", () => {
  it("closes past 82px toward the strip, or on a firm flick that way, else springs back", () => {
    expect(decideSideRelease(-90, 0)).toBe("close");
    expect(decideSideRelease(-30, 0)).toBe("settle");
    expect(decideSideRelease(-20, -0.9)).toBe("close");
    expect(decideSideRelease(-120, 0.9)).toBe("settle");
  });

  it("closes a bottom panel past 82px down or on a firm flick down", () => {
    expect(decideSwipeRelease(90, 0)).toBe("close");
    expect(decideSwipeRelease(20, 0.9)).toBe("close");
    expect(decideSwipeRelease(40, 0)).toBe("settle");
  });
});
