// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { STAMP_FONT_PX, stampLayout, stampTextWidth } from "@/lib/stamp-layout";
import {
  REVIEW_STAMP_PRESETS,
  STAMP_MAX_TEXT_LEN,
  STAMP_PRESETS,
  STAMP_COLOR,
  getPickedStamp,
  closeStampPick,
  setPickedStamp,
  useStampPageTool,
  stampStroke,
} from "./stamp-tool";

afterEach(() => {
  setPickedStamp(null);
});

describe("stampStroke", () => {
  it("drops Survey's 120 by 60 point box centred on the click, with room for the words", () => {
    const stroke = stampStroke({
      text: "VERIFY ON SITE",
      center: { xPct: 0.5, yPct: 0.5 },
      pageWidth: 1000,
      pageHeight: 500,
    })!;
    const xs = stroke.points.map((point) => point.xPct);
    const ys = stroke.points.map((point) => point.yPct);
    const widthPx = (Math.max(...xs) - Math.min(...xs)) * 1000;
    const heightPx = (Math.max(...ys) - Math.min(...ys)) * 500;
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0.5, 6);
    expect(widthPx).toBeCloseTo(160, 6);
    expect(heightPx).toBeCloseTo(80, 6);
    expect(stroke.color).toBe(STAMP_COLOR);
    const layout = stampLayout("VERIFY ON SITE", widthPx, heightPx, STAMP_FONT_PX);
    expect(stampTextWidth("VERIFY ON SITE", layout.fontSize)).toBeLessThan(widthPx);
    expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
  });

  it("keeps Walkthru's 11 site presets intact and adds Survey's 12 review presets", () => {
    expect(STAMP_PRESETS).toHaveLength(11);
    expect(STAMP_MAX_TEXT_LEN).toBeGreaterThanOrEqual(40);
    expect(REVIEW_STAMP_PRESETS).toEqual([
      "DRAFT ISSUE",
      "FOR REVIEW",
      "CHECK PRINT",
      "PRELIMINARY ISSUE",
      "APPROVED",
      "FOR INFORMATION ONLY",
      "REVISE AND RESUBMIT",
      "REVISED",
      "REJECTED",
      "NOT FOR CONSTRUCTION",
      "FOR CONSTRUCTION",
      "AS-BUILT",
    ]);
    for (const label of REVIEW_STAMP_PRESETS) {
      expect(label.length).toBeLessThanOrEqual(STAMP_MAX_TEXT_LEN);
      const stroke = stampStroke({
        text: label,
        center: { xPct: 0.5, yPct: 0.5 },
        pageWidth: 1000,
        pageHeight: 800,
      })!;
      expect(stroke).not.toBeNull();
      const xs = stroke.points.map((point) => point.xPct);
      const ys = stroke.points.map((point) => point.yPct);
      const widthPx = (Math.max(...xs) - Math.min(...xs)) * 1000;
      const heightPx = (Math.max(...ys) - Math.min(...ys)) * 800;
      const layout = stampLayout(label, widthPx, heightPx, STAMP_FONT_PX);
      for (const line of layout.lines) expect(stampTextWidth(line, layout.fontSize)).toBeLessThan(widthPx);
      expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
    }
  });

  it("keeps a stamp dropped at the edge on the page", () => {
    const stroke = stampStroke({
      text: "NEW",
      center: { xPct: 0.99, yPct: 0.01 },
      pageWidth: 1000,
      pageHeight: 500,
    })!;
    for (const point of stroke.points) {
      expect(point.xPct).toBeGreaterThanOrEqual(0);
      expect(point.xPct).toBeLessThanOrEqual(1);
      expect(point.yPct).toBeGreaterThanOrEqual(0);
      expect(point.yPct).toBeLessThanOrEqual(1);
    }
  });

  it("shrinks the words to fit a narrow box", () => {
    const wide = stampLayout("NOT IN SCOPE", 400, 80, STAMP_FONT_PX);
    const narrow = stampLayout("NOT IN SCOPE", 40, 80, STAMP_FONT_PX);
    expect(narrow.fontSize).toBeLessThan(wide.fontSize);
    for (const line of narrow.lines) expect(stampTextWidth(line, narrow.fontSize)).toBeLessThanOrEqual(40);
  });

  it("keeps the look of a stamp saved before Survey's: bold words on one line", () => {
    const layout = stampLayout("NOT FOR CONSTRUCTION", 260, 40, 15);
    expect(layout.lines).toEqual(["NOT FOR CONSTRUCTION"]);
    expect(layout.bold).toBe(true);
  });

  it("refuses empty or overlong words", () => {
    expect(
      stampStroke({ text: "  ", center: { xPct: 0.5, yPct: 0.5 }, pageWidth: 100, pageHeight: 100 }),
    ).toBeNull();
    expect(
      stampStroke({
        text: "X".repeat(STAMP_MAX_TEXT_LEN + 1),
        center: { xPct: 0.5, yPct: 0.5 },
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBeNull();
  });
});

describe("the picked stamp", () => {
  it("puts the page on Select once a tile is picked, until the card closes", () => {
    const { result } = renderHook(() => useStampPageTool("stamp"));
    expect(result.current).toBe("pan");
    act(() => setPickedStamp("REMOVE"));
    act(() => setPickedStamp(null));
    expect(result.current).toBe("select");
    act(() => closeStampPick());
    expect(result.current).toBe("pan");
  });

  it("starts with nothing picked and lets go again", () => {
    expect(getPickedStamp()).toBeNull();
    setPickedStamp("REMOVE");
    expect(getPickedStamp()).toBe("REMOVE");
    setPickedStamp(null);
    expect(getPickedStamp()).toBeNull();
  });
});
