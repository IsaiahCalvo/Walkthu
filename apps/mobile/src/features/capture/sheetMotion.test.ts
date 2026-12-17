import { describe, expect, it } from "vitest";
import { closeDuration, dockHeight, drawerHeights, drawerRelease, drawerTakesDrag } from "./sheetMotion";

const heights = { standard: 448, full: 700 };

describe("Survey's sheet physics on the Pages drawer", () => {
  it("stands on a 36pt dock plus the larger of 10pt or the home bar", () => {
    expect(dockHeight(0)).toBe(46);
    expect(dockHeight(34)).toBe(70);
    const small = drawerHeights(667, 20, 0);
    expect(small.standard).toBe(448);
    expect(small.full).toBe(667 - 20 - 18 - 46);
    expect(drawerHeights(400, 20, 0).standard).toBe(drawerHeights(400, 20, 0).full);
  });

  it("closes from Standard past 82pt or on a firm flick, and springs back short of it", () => {
    expect(drawerRelease({ from: "standard", height: 448 - 83, travel: 83, velocity: 0, ...heights })).toBe("closed");
    expect(drawerRelease({ from: "standard", height: 448 - 30, travel: 30, velocity: 700, ...heights })).toBe("closed");
    expect(drawerRelease({ from: "standard", height: 448 - 50, travel: 50, velocity: 100, ...heights })).toBe("standard");
  });

  it("needs a second swipe to close from Full and goes the way a firm flick throws it", () => {
    expect(drawerRelease({ from: "full", height: 500, travel: 200, velocity: 900, ...heights })).toBe("standard");
    expect(drawerRelease({ from: "full", height: 300, travel: 400, velocity: 0, ...heights })).toBe("standard");
    expect(drawerRelease({ from: "standard", height: 470, travel: -22, velocity: -700, ...heights })).toBe("full");
    expect(drawerRelease({ from: "standard", height: 600, travel: -152, velocity: 0, ...heights })).toBe("full");
  });

  it("closes as fast as the finger, held to 150 to 320ms", () => {
    expect(closeDuration(300, 3000)).toBe(300);
    expect(closeDuration(300, 30000)).toBe(150);
    expect(closeDuration(300, 100)).toBe(320);
    expect(closeDuration(300, 0)).toBe(320);
  });
});

describe("one sheet physics for the Sheet and the Pages drawer", () => {
  it("reads every number from lib/sheetGesture.ts, in the drawer's units", async () => {
    const gesture = await import("@/lib/sheetGesture");
    const { SHEET_DRAG } = await import("./sheetMotion");
    expect(SHEET_DRAG.slop).toBe(gesture.SHEET_SLOP);
    expect(SHEET_DRAG.dismissDy).toBe(gesture.SHEET_DISMISS_DY);
    expect(SHEET_DRAG.dismissVy).toBe(gesture.SHEET_DISMISS_VY * 1000);
    expect(SHEET_DRAG.stiffness).toBe(gesture.sheetSpringConfig(0).stiffness);
    expect(SHEET_DRAG.damping).toBe(gesture.sheetSpringConfig(0).damping);
    expect(SHEET_DRAG.closeCurve).toEqual(gesture.SHEET_FLING_CURVE);
    // The drawer's thrown close and the Sheet's are the same rule.
    expect(closeDuration(300, 3000)).toBe(gesture.sheetFlingMs(300, 3));
  });
});

describe("drawerTakesDrag", () => {
  it("lets the list scroll at both stops and moves the panel from its grip and tabs", () => {
    expect(drawerTakesDrag(10, 80, 0, -20)).toBe(true);
    expect(drawerTakesDrag(200, 80, 0, -20)).toBe(false);
    expect(drawerTakesDrag(200, 80, 0, 20)).toBe(true);
    expect(drawerTakesDrag(200, 80, 140, 20)).toBe(false);
  });
});
