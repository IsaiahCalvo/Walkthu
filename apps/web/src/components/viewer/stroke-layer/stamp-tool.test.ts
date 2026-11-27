// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { stampLayout, stampTextWidth } from "@/lib/stamp-layout";
import {
  REVIEW_STAMP_PRESETS,
  STAMP_MAX_TEXT_LEN,
  STAMP_PRESETS,
  getStampChoice,
  resetStampChoice,
  setStampChoice,
  stampStroke,
} from "./stamp-tool";

afterEach(() => {
  window.localStorage.clear();
  resetStampChoice();
});

describe("stampStroke", () => {
  it("centres the box on the click with room for the words, and passes the save check", () => {
    const stroke = stampStroke({
      text: "VERIFY ON SITE",
      color: "#e5484d",
      center: { xPct: 0.5, yPct: 0.5 },
      pageWidth: 1000,
      pageHeight: 500,
    })!;
    const xs = stroke.points.map((point) => point.xPct);
    const ys = stroke.points.map((point) => point.yPct);
    const widthPx = (Math.max(...xs) - Math.min(...xs)) * 1000;
    const heightPx = (Math.max(...ys) - Math.min(...ys)) * 500;
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0.5, 6);
    expect(heightPx).toBeCloseTo(40, 6);
    // The words fit at full size, so the box fixes the look.
    const layout = stampLayout("VERIFY ON SITE", widthPx, heightPx);
    expect(layout.fontSize).toBeCloseTo(40 * 0.38, 3);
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
        color: "#ff4f68",
        center: { xPct: 0.5, yPct: 0.5 },
        pageWidth: 1000,
        pageHeight: 800,
      })!;
      expect(stroke).not.toBeNull();
      const xs = stroke.points.map((point) => point.xPct);
      const ys = stroke.points.map((point) => point.yPct);
      const widthPx = (Math.max(...xs) - Math.min(...xs)) * 1000;
      const heightPx = (Math.max(...ys) - Math.min(...ys)) * 800;
      const layout = stampLayout(label, widthPx, heightPx);
      expect(stampTextWidth(label, layout.fontSize)).toBeLessThan(widthPx);
      expect(normalizeAnnotationStroke(stroke).ok).toBe(true);
    }
  });

  it("keeps a stamp dropped at the edge on the page", () => {
    const stroke = stampStroke({
      text: "NEW",
      color: "#e5484d",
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
    const wide = stampLayout("NOT IN SCOPE", 400, 40);
    const narrow = stampLayout("NOT IN SCOPE", 80, 40);
    expect(narrow.fontSize).toBeLessThan(wide.fontSize);
    expect(stampTextWidth("NOT IN SCOPE", narrow.fontSize)).toBeLessThanOrEqual(80);
  });

  it("refuses empty or overlong words", () => {
    expect(
      stampStroke({ text: "  ", color: "#000000", center: { xPct: 0.5, yPct: 0.5 }, pageWidth: 100, pageHeight: 100 }),
    ).toBeNull();
    expect(
      stampStroke({
        text: "X".repeat(STAMP_MAX_TEXT_LEN + 1),
        color: "#000000",
        center: { xPct: 0.5, yPct: 0.5 },
        pageWidth: 1000,
        pageHeight: 1000,
      }),
    ).toBeNull();
  });
});

describe("stamp choice", () => {
  it("remembers the picked stamp and colour", () => {
    expect(getStampChoice()).toEqual({ text: STAMP_PRESETS[0], color: "#e5484d" });
    setStampChoice({ text: "REMOVE", color: "#2e7de9" });
    resetStampChoice();
    expect(getStampChoice()).toEqual({ text: "REMOVE", color: "#2e7de9" });
  });

  it("keeps a stored own word but not a bad colour or an overlong word", () => {
    window.localStorage.setItem("walkthru.stamp-tool.v1", JSON.stringify({ text: "Card reader", color: "red" }));
    expect(getStampChoice()).toEqual({ text: "Card reader", color: "#e5484d" });
    resetStampChoice();
    window.localStorage.setItem("walkthru.stamp-tool.v1", JSON.stringify({ text: "X".repeat(41) }));
    expect(getStampChoice()).toEqual({ text: STAMP_PRESETS[0], color: "#e5484d" });
  });
});
