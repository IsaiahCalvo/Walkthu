import { describe, expect, it } from "vitest";
import { COLOR_PRESETS, hexToHsv, hsvToHex, normalizeHex } from "./colorMath";

describe("phone colour sheet maths", () => {
  it("offers twelve presets", () => {
    expect(COLOR_PRESETS).toHaveLength(12);
    expect(new Set(COLOR_PRESETS).size).toBe(12);
  });
  it("reads short and long hex and rejects the rest", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex(" 0ea5e9 ")).toBe("#0ea5e9");
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
  });
  it("round-trips through hue, saturation and brightness", () => {
    for (const hex of [...COLOR_PRESETS, "#123456", "#7f7f7f"]) expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
    expect(hsvToHex({ h: 240, s: 1, v: 1 })).toBe("#0000ff");
  });
});
