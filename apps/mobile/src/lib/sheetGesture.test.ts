import { describe, expect, it } from "vitest";
import {
  SHEET_DISMISS_DY,
  SHEET_DISMISS_VY,
  isBodySheetDrag,
  isSheetDrag,
  sheetDragOffset,
  sheetFlingCloseMs,
  sheetParkedOffset,
  sheetReleaseAction,
  sheetScrimShare,
  sheetSpringConfig, revealScrollOffset } from "./sheetGesture";

describe("a phone sheet's drag follows Survey's useMobileSheetMotion (SH-02, MV-B1, MT-06)", () => {
  it("uses Survey's thresholds: 82pt of travel or a 0.65pt/ms flick", () => {
    expect(SHEET_DISMISS_DY).toBe(82);
    expect(SHEET_DISMISS_VY).toBe(0.65);
  });

  it("closes past 82pt or on a downward flick, and springs back otherwise", () => {
    expect(sheetReleaseAction(81, 0)).toBe("settle");
    expect(sheetReleaseAction(82, 0)).toBe("close");
    expect(sheetReleaseAction(20, 0.7)).toBe("close");
    expect(sheetReleaseAction(20, 0.6)).toBe("settle");
    // Pulled far, then thrown back up: it goes the way it was thrown.
    expect(sheetReleaseAction(120, -0.8)).toBe("settle");
  });

  it("follows the finger down and resists a pull up", () => {
    expect(sheetDragOffset(40)).toBe(40);
    expect(sheetDragOffset(-50)).toBe(-10);
  });

  it("starts a drag only past the 8pt slop and only when it is more up-and-down than sideways", () => {
    expect(isSheetDrag(0, 8)).toBe(false);
    expect(isSheetDrag(0, 9)).toBe(true);
    expect(isSheetDrag(20, 12)).toBe(false);
    expect(isSheetDrag(0, -12)).toBe(true);
  });

  it("lets the body pull the sheet only downward, with its list at the top and the keyboard down", () => {
    expect(isBodySheetDrag(0, 12, 0, false)).toBe(true);
    expect(isBodySheetDrag(0, 12, 30, false)).toBe(false);
    expect(isBodySheetDrag(0, -12, 0, false)).toBe(false);
    expect(isBodySheetDrag(0, 12, 0, true)).toBe(false);
  });

  it("fades the scrim with the pull and parks the sheet fully off screen before it opens", () => {
    expect(sheetScrimShare(0, 400)).toBe(1);
    expect(sheetScrimShare(200, 400)).toBe(0.5);
    expect(sheetScrimShare(500, 400)).toBe(0);
    expect(sheetScrimShare(-10, 400)).toBe(1);
    expect(sheetParkedOffset(700, 34)).toBe(735);
    expect(sheetParkedOffset(120, 0)).toBe(121);
  });

  it("springs back critically damped at 27 rad/s from the finger's speed", () => {
    const spring = sheetSpringConfig(0.3);
    expect(spring.stiffness).toBe(729);
    expect(spring.damping).toBe(54);
    expect(spring.damping).toBe(2 * Math.sqrt(spring.stiffness * spring.mass));
    expect(spring.velocity).toBe(300);
    expect(spring.toValue).toBe(0);
  });
});

describe("a pull let go on a downward flick leaves at the finger's speed (Survey's fling)", () => {
  it("lasts 3 · height / speed, held to 150-320ms, and only for a downward flick", () => {
    expect(sheetFlingCloseMs(400, 6)).toBe(200);
    expect(sheetFlingCloseMs(400, 40)).toBe(150);
    expect(sheetFlingCloseMs(400, 0.7)).toBe(320);
    // A finger that stopped, or moved up, gets the plain 220ms slide.
    expect(sheetFlingCloseMs(400, 0)).toBeNull();
    expect(sheetFlingCloseMs(400, -2)).toBeNull();
    expect(sheetFlingCloseMs(0, 2)).toBeNull();
  });
});

describe("a focused field in a sheet scrolls above the keyboard (KAL-945)", () => {
  it("scrolls only when the field is out of view", () => {
    // A 300pt body scrolled to 0; the hex field sits at 400 to 444.
    expect(revealScrollOffset(400, 44, 0, 300)).toBe(160);
    expect(revealScrollOffset(100, 44, 0, 300)).toBeNull();
    // Above the view: back up to it.
    expect(revealScrollOffset(20, 44, 200, 300)).toBe(4);
    expect(revealScrollOffset(20, 44, 0, 0)).toBeNull();
  });
});
