import { describe, expect, it } from "vitest";
import {
  TEXT_FONTS,
  TEXT_FONT_SIZE_PRESETS,
  normalizeTextFormat,
  patchTextFormat,
  textBoxFrame,
  textFont,
  textFormatStyle,
  textVerticalStyle,
} from "./text-format";

describe("text format", () => {
  // Walkthu #1158: the database hands a format back with its keys in another
  // order. Read as another format, a saved text box looked unsaved.
  it("reads the same format the same way whatever the order of its keys", () => {
    const sent = normalizeTextFormat({ textAlign: "center", bold: true, borderWidth: 2 });
    const stored = normalizeTextFormat({ bold: true, borderWidth: 2, textAlign: "center" });
    expect(JSON.stringify(stored)).toBe(JSON.stringify(sent));
  });

  it("accepts the keys the database accepts and refuses others", () => {
    expect(normalizeTextFormat({ bold: true, textAlign: "center" })).toEqual({ bold: true, textAlign: "center" });
    expect(normalizeTextFormat({ fillColor: "transparent", borderWidth: 2 })).toEqual({
      fillColor: "transparent",
      borderWidth: 2,
    });
    expect(normalizeTextFormat({ arrowheadStyle: "rOpenArrow" })).toEqual({ arrowheadStyle: "rOpenArrow" });
    expect(normalizeTextFormat({ arrowheadStyle: "rClosedArrow" })).toEqual({ arrowheadStyle: "rClosedArrow" });
    expect(normalizeTextFormat({ lineStyle: "cloud", cloudIntensity: 4 })).toEqual({
      lineStyle: "cloud",
      cloudIntensity: 4,
    });
    expect(normalizeTextFormat({ lineStyle: "longDash" })).toEqual({ lineStyle: "longDash" });
    expect(normalizeTextFormat({ lineStyle: "dashDot" })).toEqual({ lineStyle: "dashDot" });
    expect(normalizeTextFormat({ lineStyle: "zigzag" })).toBeNull();
    expect(normalizeTextFormat({ cloudIntensity: 0 })).toBeNull();
    expect(normalizeTextFormat({ cloudIntensity: 21 })).toBeNull();
    expect(normalizeTextFormat({ bold: "yes" })).toBeNull();
    expect(normalizeTextFormat({ textAlign: "middle" })).toBeNull();
    expect(normalizeTextFormat({ color: "#000" })).toBeNull();
    expect(normalizeTextFormat({ fontFamily: "Comic; drop" })).toBeNull();
    expect(normalizeTextFormat([])).toBeNull();
  });

  it("toggles flags and drops the defaults", () => {
    const bold = patchTextFormat(undefined, { bold: true });
    expect(bold).toEqual({ bold: true });
    expect(patchTextFormat(bold, { textAlign: "right", italic: true })).toEqual({
      bold: true,
      italic: true,
      textAlign: "right",
    });
    expect(patchTextFormat(bold, { bold: false })).toBeUndefined();
    expect(patchTextFormat({ textAlign: "center" }, { textAlign: "left" })).toBeUndefined();
    // Keys Walkthru does not edit ride along untouched.
    expect(patchTextFormat({ fillColor: "#ffffff" }, { strike: true })).toEqual({ fillColor: "#ffffff", strike: true });
  });

  it("turns the format into CSS", () => {
    expect(textFormatStyle({ bold: true, italic: true, underline: true, strike: true, textAlign: "center" })).toEqual({
      fontWeight: 700,
      fontStyle: "italic",
      textDecoration: "underline line-through",
      textAlign: "center",
    });
    expect(textFormatStyle(undefined)).toEqual({});
  });

  it("offers Survey's 6 fonts with legacy Times/Courier aliases and font size presets", () => {
    expect(TEXT_FONTS.map((f) => f.value)).toEqual([
      "Arial",
      "Helvetica",
      "Times New Roman",
      "Courier New",
      "Georgia",
      "Verdana",
    ]);
    expect(TEXT_FONT_SIZE_PRESETS).toEqual([8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72]);
    expect(textFont(undefined).value).toBe("Helvetica");
    expect(textFont({ fontFamily: "Unknown Font" }).value).toBe("Helvetica");
    expect(textFont({ fontFamily: "Times" }).value).toBe("Times New Roman");
    expect(textFont({ fontFamily: "Times" }).pdf).toBe("TiRo");
    expect(textFont({ fontFamily: "Courier" }).value).toBe("Courier New");
    expect(textFont({ fontFamily: "Courier" }).pdf).toBe("Cour");
    expect(textFont({ fontFamily: "Georgia" }).pdf).toBe("TiRo");
    expect(textFont({ fontFamily: "Verdana" }).pdf).toBe("Helv");
    expect(textFont({ fontFamily: "Arial" }).pdf).toBe("Helv");
  });

  it("sets the font, fill, border, arrowhead, and line style, and drops their defaults", () => {
    expect(patchTextFormat(undefined, { fontFamily: "Times New Roman" })).toEqual({ fontFamily: "Times New Roman" });
    expect(patchTextFormat(undefined, { fontFamily: "Times" })).toEqual({ fontFamily: "Times New Roman" });
    expect(patchTextFormat({ fontFamily: "Times New Roman" }, { fontFamily: "Helvetica" })).toBeUndefined();
    expect(patchTextFormat(undefined, { fontFamily: "Georgia" })).toEqual({ fontFamily: "Georgia" });
    expect(patchTextFormat(undefined, { fontFamily: "Comic Sans" })).toBeUndefined();
    expect(patchTextFormat(undefined, { fillColor: "transparent" })).toEqual({ fillColor: "transparent" });
    expect(patchTextFormat({ fillColor: "#ff0000", fillOpacity: 0.5 }, { fillColor: null })).toBeUndefined();
    expect(patchTextFormat(undefined, { borderColor: "none" })).toEqual({ borderOpacity: 0 });
    expect(patchTextFormat({ borderOpacity: 0 }, { borderColor: "#00ff00" })).toEqual({ borderColor: "#00ff00" });
    expect(patchTextFormat({ borderColor: "#00ff00", borderWidth: 4 }, { borderColor: null })).toEqual({ borderWidth: 4 });
    expect(patchTextFormat({ borderWidth: 4 }, { borderWidth: 1 })).toBeUndefined();
    expect(patchTextFormat(undefined, { arrowheadStyle: "rClosedArrow" })).toEqual({ arrowheadStyle: "rClosedArrow" });
    expect(patchTextFormat(undefined, { arrowheadStyle: "none" })).toEqual({ arrowheadStyle: "none" });
    expect(patchTextFormat({ arrowheadStyle: "solidTriangle" }, { arrowheadStyle: null })).toBeUndefined();
    expect(patchTextFormat(undefined, { lineStyle: "cloud", cloudIntensity: 3 })).toEqual({
      lineStyle: "cloud",
      cloudIntensity: 3,
    });
    expect(patchTextFormat({ lineStyle: "cloud", cloudIntensity: 3 }, { lineStyle: "dashed" })).toEqual({
      lineStyle: "dashed",
    });
    expect(patchTextFormat({ lineStyle: "cloud", cloudIntensity: 3 }, { lineStyle: "solid" })).toBeUndefined();
    // Every result is one the database takes.
    const full = patchTextFormat(undefined, {
      fontFamily: "Courier New",
      fillColor: "#ffff00",
      borderColor: "none",
      borderWidth: 2,
      arrowheadStyle: "rOpenArrow",
      lineStyle: "cloud",
      cloudIntensity: 5,
    });
    expect(normalizeTextFormat(full)).toEqual(full);
    expect(textFormatStyle({ fontFamily: "Courier" }).fontFamily).toContain("Courier New");
  });

  it("works out the box behind the words", () => {
    expect(textBoxFrame("text", "#ff0000", undefined)).toEqual({ fill: null, border: null, linePx: 1 });
    expect(textBoxFrame("callout", "#ff0000", undefined)).toEqual({
      fill: { color: "#ffffff", opacity: 0.92 },
      border: { color: "#ff0000", opacity: 1, widthPx: 1 },
      linePx: 1,
    });
    expect(
      textBoxFrame("callout", "#ff0000", { fillColor: "transparent", borderOpacity: 0 }),
    ).toEqual({ fill: null, border: null, linePx: 1 });
    expect(
      textBoxFrame("text", "#ff0000", { fillColor: "#ffff00", borderColor: "#0000ff", borderWidth: 2 }),
    ).toEqual({
      fill: { color: "#ffff00", opacity: 1 },
      border: { color: "#0000ff", opacity: 1, widthPx: 2 },
      linePx: 2,
    });
    // A width alone gives a plain box no border; a callout's border
    // thickens, at 0.7 of its leader as Survey draws it.
    expect(textBoxFrame("text", "#ff0000", { borderWidth: 4 }).border).toBeNull();
    expect(textBoxFrame("callout", "#ff0000", { borderWidth: 4 }).border?.widthPx).toBeCloseTo(2.8);
  });

  it("places the words top, middle or bottom", () => {
    expect(patchTextFormat(undefined, { verticalAlign: "middle" })).toEqual({ verticalAlign: "middle" });
    expect(patchTextFormat({ verticalAlign: "bottom" }, { verticalAlign: "top" })).toEqual({ verticalAlign: "top" });
    expect(normalizeTextFormat({ verticalAlign: "bottom" })).toEqual({ verticalAlign: "bottom" });
    expect(textVerticalStyle(undefined)).toEqual({});
    expect(textVerticalStyle({ verticalAlign: "middle" }).justifyContent).toBe("center");
    expect(textVerticalStyle({ verticalAlign: "bottom" }).justifyContent).toBe("flex-end");
  });
});
