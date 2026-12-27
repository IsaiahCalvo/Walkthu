import { textLineHeight } from "@/lib/text-format";
import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { selectionBBox } from "../selection/stroke-selection-model";
import { strokeHitPaths } from "../selection/stroke-hit-paths";
import { calloutTip, withCalloutLeader } from "./callout-leader";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";
import {
  boxRing,
  countWrappedLines,
  defaultTextBoxWidthPct,
  huggedTextBoxSizePx,
  measureTextBoxHeightPx,
  typedTextPadding,
  newTextBoxSizePx,
  textBoxRingFrame,
  textBoxSizeForContent,
  textCanMoveUpDown,
  withFittedTextBoxHeight,
  withHuggedTextBox,
  withRefittedTextBox,
} from "./text-box-layout";

describe("text-box-layout (#507)", () => {
  const phrase = "Pass342 made up phrase hello pencil eraser";

  it("grows committed text box height to fit all 3 soft-wrapped lines on a landscape sheet", () => {
    const pageWidth = 1056; // 792pt * 96/72
    const pageHeight = 816; // 612pt * 96/72
    const fontSizePx = 21.333; // 16pt

    const { widthPct, heightPct } = textBoxSizeForContent({
      pageWidth,
      pageHeight,
      fontSizePx,
      value: phrase,
      kind: "text",
    });

    const boxWidthPx = widthPct * pageWidth;
    const boxHeightPx = heightPct * pageHeight;
    const threeLinesCssPx = 3 * fontSizePx * textLineHeight("text");

    expect(widthPct).toBeCloseTo(defaultTextBoxWidthPct(pageWidth), 6);
    expect(countWrappedLines(phrase, boxWidthPx - 6, fontSizePx)).toBe(3);
    // Previously heightPct stayed at 0.07 (57.12px), clipping the 3rd line ("eraser").
    expect(boxHeightPx).toBeGreaterThan(threeLinesCssPx);
    expect(heightPct).toBeGreaterThan(0.1);
  });

  it("accounts for callout padding (6px) when wrapping and sizing callout boxes", () => {
    const pageWidth = 1056;
    const pageHeight = 816;
    const fontSizePx = 21.333;

    const textBox = textBoxSizeForContent({
      pageWidth,
      pageHeight,
      fontSizePx,
      value: phrase,
      kind: "text",
    });
    const calloutBox = textBoxSizeForContent({
      pageWidth,
      pageHeight,
      fontSizePx,
      value: phrase,
      kind: "callout",
    });

    // Callout padding (6px each side vs 2px) requires at least as much height.
    expect(calloutBox.heightPct).toBeGreaterThan(textBox.heightPct);
    expect(calloutBox.heightPct * pageHeight).toBeGreaterThan(
      3 * fontSizePx * textLineHeight("callout") + 12,
    );
  });

  it("wraps overlong unbroken tokens and multi-paragraph text past the old 0.28 cap", () => {
    const pageWidth = 1056;
    const pageHeight = 816;
    const fontSizePx = 21.333;

    const unbroken = "Supercalifragilisticexpialidocious1234567890";
    expect(countWrappedLines(unbroken, 180, fontSizePx)).toBeGreaterThanOrEqual(3);

    const longNote = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}: field verification note`).join("\n");
    const sized = textBoxSizeForContent({
      pageWidth,
      pageHeight,
      fontSizePx,
      value: longNote,
      kind: "text",
    });
    expect(sized.heightPct).toBeGreaterThan(0.35);
    expect(sized.heightPct).toBeLessThanOrEqual(0.95);
  });

  it("accounts for bold and monospace Courier fonts when measuring wrapped height", () => {
    const plainH = measureTextBoxHeightPx({
      value: phrase,
      boxWidthPx: 232,
      fontSizePx: 21.333,
      kind: "text",
    });
    const courierH = measureTextBoxHeightPx({
      value: phrase,
      boxWidthPx: 232,
      fontSizePx: 21.333,
      kind: "text",
      format: { fontFamily: "Courier New" },
    });
    expect(courierH).toBeGreaterThanOrEqual(plainH);
  });
});

describe("withFittedTextBoxHeight (#511)", () => {
  const phrase = "Pass342 made up phrase hello pencil eraser";
  const pageWidth = 1056;
  const pageHeight = 816;
  const fontSizePx = 21.333;

  function rectRing(x: number, y: number, w: number, h: number) {
    return [
      { xPct: x, yPct: y },
      { xPct: x + w, yPct: y },
      { xPct: x + w, yPct: y + h },
      { xPct: x, yPct: y + h },
      { xPct: x, yPct: y },
    ];
  }

  it("grows a pre-#507 short-height 3-line plain text box and aligns selectionBBox and hit regions", () => {
    const ring = rectRing(0.14, 0.18, 0.22, 0.07);
    const legacy: CanonicalAnnotationStroke = {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#dc2626",
      opacity: 1,
      widthPx: 1,
      text: { kind: "text", value: phrase, fontSizePx },
    };

    const fitted = withFittedTextBoxHeight(legacy, pageWidth, pageHeight);
    expect(fitted).not.toBe(legacy);
    expect(normalizeAnnotationStroke(fitted).ok).toBe(true);

    const frame = textBoxRingFrame(fitted.points, pageWidth, pageHeight)!;
    const threeLinesCssPx = 3 * fontSizePx * textLineHeight("text");
    expect(frame.h).toBeGreaterThan(threeLinesCssPx);
    expect(frame.w).toBeCloseTo(0.22 * pageWidth, 2);

    const bbox = selectionBBox(legacy, pageWidth, pageHeight, 1)!;
    expect(bbox.height).toBeCloseTo(frame.h + 1, 1);

    const hit = strokeHitPaths(legacy, pageWidth, pageHeight, 1)[0]!;
    expect(hit.bounds.bottom - hit.bounds.top).toBeCloseTo(frame.h, 1);
  });

  it("grows a pre-#507 short-height 3-line callout and keeps its leader valid and attached", () => {
    const ring = rectRing(0.56, 0.22, 0.22, 0.07);
    const base: CanonicalAnnotationStroke = {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#1d4ed8",
      opacity: 1,
      widthPx: 1,
      text: { kind: "callout", value: phrase, fontSizePx },
    };
    const legacyCallout = withCalloutLeader(base, { xPct: 0.47, yPct: 0.38 }, pageWidth, pageHeight);

    const fitted = withFittedTextBoxHeight(legacyCallout, pageWidth, pageHeight);
    expect(fitted).not.toBe(legacyCallout);
    expect(normalizeAnnotationStroke(fitted).ok).toBe(true);
    expect(calloutTip(fitted)).toEqual({ xPct: 0.47, yPct: 0.38 });

    const frame = textBoxRingFrame(fitted.points, pageWidth, pageHeight)!;
    expect(frame.h).toBeGreaterThan(3 * fontSizePx * textLineHeight("callout") + 12);
    expect(selectionBBox(legacyCallout, pageWidth, pageHeight, 1)!.height).toBeCloseTo(frame.h + 1, 1);
  });

  function phoneCallout(ring: ReturnType<typeof rectRing>, x: number, y: number, value = "Door"): CanonicalAnnotationStroke {
    const tip = { xPct: x, yPct: y };
    const anchor = { xPct: ring[1]!.xPct, yPct: (ring[0]!.yPct + ring[3]!.yPct) / 2 };
    const knee = { xPct: (x + anchor.xPct) / 2, yPct: anchor.yPct };
    return {
      points: ring,
      geometry: { type: "centerline", segments: [ring, [tip, knee, anchor]] },
      color: "#ba4f2c", opacity: 1, widthPx: 3,
      text: { kind: "callout", value, fontSizePx: 16 },
    };
  }

  it.each([
    { w: 768, h: 480, left: 0.625, top: 0.43, x: 0.8, y: 0.5, value: "Door" },
    { w: 390, h: 240, left: 0.625, top: 0.43, x: 0.8, y: 0.5, value: "Door" },
    { w: 390, h: 240, left: 0, top: 0.91, x: 0.18, y: 0.89, value: "Clean up this wall, make it a closed wall" },
    { w: 390, h: 240, left: 0.625, top: 0.1, x: 0.8, y: 0.5, value: "Inspection notes ".repeat(12) },
  ])("keeps a visible phone leader clear after fitting at $w × $h, top $top", ({ w, h, left, top, x, y, value }) => {
    const stroke = phoneCallout(rectRing(left, top, 0.375, 0.06), x, y, value);
    const before = JSON.stringify(stroke);
    const fitted = withFittedTextBoxHeight(stroke, w, h);
    const frame = textBoxRingFrame(fitted.points, w, h)!;
    const outside = (p: { xPct: number; yPct: number }) =>
      Math.max(frame.x - p.xPct * w, p.xPct * w - frame.x - frame.w,
        frame.y - p.yPct * h, p.yPct * h - frame.y - frame.h);
    if (fitted.geometry?.type !== "centerline") throw new Error("missing callout geometry");
    const [tip, knee, anchor] = fitted.geometry.segments[1]!;
    expect(tip).toEqual({ xPct: x, yPct: y });
    expect(outside(tip!)).toBeGreaterThan(0);
    expect(outside(knee!)).toBeGreaterThan(0);
    expect(outside(anchor!)).toBeCloseTo(0, 2);
    expect(frame.w).toBeCloseTo(w * 0.375, 2);
    const needed = measureTextBoxHeightPx({ value, boxWidthPx: frame.w, fontSizePx: 16, kind: "callout" });
    expect(frame.h).toBeCloseTo(Math.min(needed, 0.95 * h), 2);
    expect(normalizeAnnotationStroke(fitted).ok).toBe(true);
    expect(withFittedTextBoxHeight(fitted, w, h)).toBe(fitted);
    expect(JSON.stringify(stroke)).toBe(before);
    const hit = strokeHitPaths(stroke, w, h, 1)[0]!;
    expect(hit.bounds.left).toBeCloseTo(frame.x, 2);
    expect(hit.bounds.top).toBeCloseTo(frame.y, 2);
  });

  /** One 16 px line of a callout in a box with no format. */
  const oneLine = 16 * (1.13 + 0.35) + 12;

  it.each([0.46, 0.8])("preserves the position if the tip at y=%f was already inside or remains outside", (y) => {
    const stroke = phoneCallout(rectRing(0.625, 0.43, 0.375, 0.06), 0.8, y);
    const fitted = withFittedTextBoxHeight(stroke, 768, 480);
    expect(fitted.points[0]).toEqual(stroke.points[0]);
    expect(fitted.points[2]!.yPct).toBeCloseTo(0.43 + oneLine / 480, 5);
    expect(calloutTip(fitted)).toEqual({ xPct: 0.8, yPct: y });
  });

  it("clears a newly covered tip along a rotated box's local vertical axis", () => {
    const ring = rectRing(0.2, 0.3, 0.3, 0.02).map((p) => ({ xPct: 1 - p.yPct, yPct: p.xPct }));
    const stroke = { ...phoneCallout(ring, 0.665, 0.35), rotationDeg: 90 };
    const fitted = withFittedTextBoxHeight(stroke, 768, 480);
    expect(Math.min(...fitted.points.map((p) => p.xPct))).toBeGreaterThan(0.665);
    expect(textBoxRingFrame(fitted.points, 768, 480)!.h).toBeCloseTo(oneLine, 2);
    expect(fitted.rotationDeg).toBe(90);
    expect(normalizeAnnotationStroke(fitted).ok).toBe(true);
  });

  it("preserves manually resized taller boxes unchanged", () => {
    const ring = rectRing(0.14, 0.18, 0.22, 0.3);
    const tall: CanonicalAnnotationStroke = {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#000000",
      opacity: 1,
      widthPx: 1,
      text: { kind: "text", value: phrase, fontSizePx },
    };

    const fitted = withFittedTextBoxHeight(tall, pageWidth, pageHeight);
    expect(fitted).toBe(tall);
  });

  it("grows rotated short text boxes along their local vertical axis without distorting width or angle", () => {
    const angleDeg = 30;
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const x0 = 300;
    const y0 = 200;
    const w = 220;
    const h = 57;
    const toPct = (x: number, y: number) => ({ xPct: x / pageWidth, yPct: y / pageHeight });
    const tl = toPct(x0, y0);
    const tr = toPct(x0 + w * cos, y0 + w * sin);
    const br = toPct(x0 + w * cos - h * sin, y0 + w * sin + h * cos);
    const bl = toPct(x0 - h * sin, y0 + h * cos);
    const ring = [tl, tr, br, bl, tl];

    const rotated: CanonicalAnnotationStroke = {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      rotationDeg: angleDeg,
      color: "#000000",
      opacity: 1,
      widthPx: 1,
      text: { kind: "text", value: phrase, fontSizePx },
    };

    const fitted = withFittedTextBoxHeight(rotated, pageWidth, pageHeight);
    expect(fitted).not.toBe(rotated);
    expect(fitted.rotationDeg).toBe(angleDeg);
    expect(normalizeAnnotationStroke(fitted).ok).toBe(true);

    const frame = textBoxRingFrame(fitted.points, pageWidth, pageHeight)!;
    expect(frame.w).toBeCloseTo(w, 1);
    expect(frame.h).toBeGreaterThan(3 * fontSizePx * textLineHeight("text"));

    // Direction of the left edge stays at +90 deg from the top edge (angleDeg + 90).
    const dx = (fitted.points[3]!.xPct - fitted.points[0]!.xPct) * pageWidth;
    const dy = (fitted.points[3]!.yPct - fitted.points[0]!.yPct) * pageHeight;
    const edgeAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    expect(edgeAngleDeg).toBeCloseTo(angleDeg + 90, 1);
  });

  it("leaves stamp annotations untouched", () => {
    const ring = rectRing(0.1, 0.1, 0.15, 0.04);
    const stamp: CanonicalAnnotationStroke = {
      points: ring,
      geometry: { type: "centerline", segments: [ring] },
      color: "#dc2626",
      opacity: 1,
      widthPx: 1,
      text: { kind: "stamp", value: "APPROVED BY FIELD TEAM", fontSizePx: 15 },
    };
    expect(withFittedTextBoxHeight(stamp, pageWidth, pageHeight)).toBe(stamp);
  });
});

describe("new text boxes, as Survey's", () => {
  const page = { pageWidth: 1000, pageHeight: 800, fontSizePx: 21.333, kind: "text" as const };
  const format = { borderColor: "#000000", borderWidth: 1.333 };

  it("draws in around one line, and keeps a wrapped box as wide as it was typed", () => {
    const one = huggedTextBoxSizePx({ ...page, format, value: "Hi" });
    expect(one.width).toBeLessThan(60);
    expect(one.height).toBeLessThan(60);
    const wrapped = huggedTextBoxSizePx({ ...page, format, value: "a long line of words that wraps in the box" });
    expect(wrapped.width).toBe(newTextBoxSizePx({ ...page, format, value: "" }).width);
    expect(wrapped.height).toBeGreaterThan(one.height * 1.5);
  });

  it("follows an edit only while the box still hugs its words", () => {
    const text = { kind: "text" as const, value: "Hi", fontSizePx: 21.333, format };
    const { width, height } = huggedTextBoxSizePx({ ...page, format, value: "Hi" });
    const points = boxRing(100, 100, width, height, 1000, 800);
    const stroke = { points, geometry: { type: "centerline" as const, segments: [points] }, color: "#000000", opacity: 1, widthPx: 1, text };
    const grown = withHuggedTextBox(stroke, "Hello there", 1000, 800)!;
    expect(grown.points[1]!.xPct).toBeGreaterThan(points[1]!.xPct);
    expect(grown.points[0]).toEqual(points[0]);

    const pulled = boxRing(100, 100, width + 80, height, 1000, 800);
    expect(withHuggedTextBox({ ...stroke, points: pulled, geometry: { type: "centerline", segments: [pulled] } }, "Hello", 1000, 800)).toBeNull();
  });
});

describe("Survey's line steps", () => {
  const callout = { kind: "callout" as const, fontSizePx: 20, format: { borderColor: "#ff0000", verticalAlign: "middle" as const } };

  it("keeps a callout's lines close and its box snug", () => {
    const height = (value: string) => measureTextBoxHeightPx({ ...callout, value, boxWidthPx: 200 });
    expect(height("A\nB")).toBeCloseTo(20 * (2 * 1.13 + 0.35));
    expect(height("A\nB\nC") - height("A\nB")).toBeCloseTo(20 * 1.13);
  });

  it("sets a text box's lines 1.31 letters apart", () => {
    const height = (value: string) => measureTextBoxHeightPx({ kind: "text", fontSizePx: 20, value, boxWidthPx: 200 });
    expect(height("A\nB") - height("A")).toBeCloseTo(20 * 1.3108);
  });

  it("types words where they are drawn: in the middle, at the top or at the foot", () => {
    const typed = (options: object) => typedTextPadding({ ...callout, value: "A", boxWidthPx: 200, boxHeightPx: 60, ...options });
    expect(typed({})).toMatch(/^18\.7\d*px 8px 0px$/);
    expect(typed({ format: { borderColor: "#ff0000" } })).toBe("8px 8px 8px");
    expect(parseFloat(typed({ format: { borderColor: "#ff0000", verticalAlign: "bottom" } }))).toBeCloseTo(60 - 8 - 22.6);
  });
});

describe("where the words sit in their box", () => {
  const boxed = (kind: "text" | "callout", height: number, options: { value?: string; fontSizePx?: number; verticalAlign?: "top" | "middle" | "bottom" } = {}) => {
    const { value = "A\nB\nC", fontSizePx = 20, verticalAlign } = options;
    const points = boxRing(100, 100, 200, height, 1000, 800);
    return {
      points, geometry: { type: "centerline" as const, segments: [points] }, color: "#000000", opacity: 1, widthPx: 1,
      text: { kind, value, fontSizePx, format: verticalAlign && { verticalAlign } },
    } satisfies CanonicalAnnotationStroke;
  };
  const snug = (kind: "text" | "callout", options: Parameters<typeof boxed>[2] = {}) => {
    const { value, fontSizePx, format } = boxed(kind, 1, options).text;
    return measureTextBoxHeightPx({ kind, value, fontSizePx, format, boxWidthPx: 200 });
  };
  const heightOf = (stroke: CanonicalAnnotationStroke) => {
    if (stroke.geometry?.type !== "centerline") throw new Error("not a box");
    return textBoxRingFrame(stroke.geometry.segments[0]!, 1000, 800)!.h;
  };

  it.each([["text", "top"], ["text", "middle"], ["text", "bottom"], ["callout", "middle"], ["callout", "top"]] as const)(
    "a %s box snug at the %s has no room, a taller one has",
    (kind, verticalAlign) => {
      const height = snug(kind, { verticalAlign });
      expect(textCanMoveUpDown(boxed(kind, height, { verticalAlign }), 1000, 800)).toBe(false);
      expect(textCanMoveUpDown(boxed(kind, height + 60, { verticalAlign }), 1000, 800)).toBe(true);
    },
  );

  it("a new font size keeps a snug box snug and never draws in a taller one", () => {
    const [small, large] = [snug("text"), snug("text", { fontSizePx: 30 })];
    const sized = (height: number, from: number, to: number) =>
      heightOf(withRefittedTextBox(boxed("text", height, { fontSizePx: from }), boxed("text", height, { fontSizePx: to }), 1000, 800));
    expect(sized(small, 20, 30)).toBeCloseTo(large);
    expect(sized(large, 30, 20)).toBeCloseTo(small);
    expect(sized(large + 50, 30, 20)).toBeCloseTo(large + 50);
    expect(sized(small + 5, 20, 30)).toBeCloseTo(large);
  });
});
