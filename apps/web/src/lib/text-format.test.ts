import { describe, expect, it } from "vitest";
import { normalizeTextFormat, patchTextFormat, textFormatStyle } from "./text-format";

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
});
