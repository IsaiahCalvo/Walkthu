import { describe, expect, it } from "vitest";
import {
  TEXT_BOX_LINE_HEIGHT,
  countWrappedLines,
  defaultTextBoxWidthPct,
  measureTextBoxHeightPx,
  textBoxSizeForContent,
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
    const threeLinesCssPx = 3 * fontSizePx * TEXT_BOX_LINE_HEIGHT + 4;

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
      3 * fontSizePx * TEXT_BOX_LINE_HEIGHT + 12,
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
