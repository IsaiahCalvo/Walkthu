import { describe, expect, it } from "vitest";
import {
  normalizeTextFormat,
  patchTextFormat,
  textBoxFrame,
  textFormatStyle,
  textVerticalStyle,
} from "./text-format";

describe("text format", () => {
  it("accepts the keys the database accepts and refuses others", () => {
    expect(normalizeTextFormat({ bold: true, textAlign: "center" })).toEqual({ bold: true, textAlign: "center" });
    expect(normalizeTextFormat({ fillColor: "transparent", borderWidth: 2 })).toEqual({
      fillColor: "transparent",
      borderWidth: 2,
    });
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

  it("sets the font, fill and border, and drops their defaults", () => {
    expect(patchTextFormat(undefined, { fontFamily: "Times" })).toEqual({ fontFamily: "Times" });
    expect(patchTextFormat({ fontFamily: "Times" }, { fontFamily: "Helvetica" })).toBeUndefined();
    expect(patchTextFormat(undefined, { fontFamily: "Comic Sans" })).toBeUndefined();
    expect(patchTextFormat(undefined, { fillColor: "transparent" })).toEqual({ fillColor: "transparent" });
    expect(patchTextFormat({ fillColor: "#ff0000", fillOpacity: 0.5 }, { fillColor: null })).toBeUndefined();
    expect(patchTextFormat(undefined, { borderColor: "none" })).toEqual({ borderOpacity: 0 });
    expect(patchTextFormat({ borderOpacity: 0 }, { borderColor: "#00ff00" })).toEqual({ borderColor: "#00ff00" });
    expect(patchTextFormat({ borderColor: "#00ff00", borderWidth: 4 }, { borderColor: null })).toEqual({ borderWidth: 4 });
    expect(patchTextFormat({ borderWidth: 4 }, { borderWidth: 1 })).toBeUndefined();
    // Every result is one the database takes.
    const full = patchTextFormat(undefined, {
      fontFamily: "Courier",
      fillColor: "#ffff00",
      borderColor: "none",
      borderWidth: 2,
    });
    expect(normalizeTextFormat(full)).toEqual(full);
    expect(textFormatStyle({ fontFamily: "Courier" }).fontFamily).toContain("Courier New");
  });

  it("works out the box behind the words", () => {
    expect(textBoxFrame("text", "#ff0000", undefined)).toEqual({ fill: null, border: null });
    expect(textBoxFrame("callout", "#ff0000", undefined)).toEqual({
      fill: { color: "#ffffff", opacity: 0.92 },
      border: { color: "#ff0000", opacity: 1, widthPx: 1 },
    });
    expect(
      textBoxFrame("callout", "#ff0000", { fillColor: "transparent", borderOpacity: 0 }),
    ).toEqual({ fill: null, border: null });
    expect(
      textBoxFrame("text", "#ff0000", { fillColor: "#ffff00", borderColor: "#0000ff", borderWidth: 2 }),
    ).toEqual({
      fill: { color: "#ffff00", opacity: 1 },
      border: { color: "#0000ff", opacity: 1, widthPx: 2 },
    });
    // A width alone gives a plain box no border; a callout's border thickens.
    expect(textBoxFrame("text", "#ff0000", { borderWidth: 4 }).border).toBeNull();
    expect(textBoxFrame("callout", "#ff0000", { borderWidth: 4 }).border?.widthPx).toBe(4);
  });

  it("places the words top, middle or bottom", () => {
    expect(patchTextFormat(undefined, { verticalAlign: "middle" })).toEqual({ verticalAlign: "middle" });
    expect(patchTextFormat({ verticalAlign: "bottom" }, { verticalAlign: "top" })).toBeUndefined();
    expect(normalizeTextFormat({ verticalAlign: "bottom" })).toEqual({ verticalAlign: "bottom" });
    expect(textVerticalStyle(undefined)).toEqual({});
    expect(textVerticalStyle({ verticalAlign: "middle" }).justifyContent).toBe("center");
    expect(textVerticalStyle({ verticalAlign: "bottom" }).justifyContent).toBe("flex-end");
  });
});
