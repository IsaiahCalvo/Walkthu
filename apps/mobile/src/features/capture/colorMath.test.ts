import { describe, expect, it } from "vitest";
import { checkInk, colorGrid, COLOR_PRESETS, hexToHsv, hexToSend, hsvToHex, needsHairline, normalizeHex, rememberColour, RECENT_MAX, sameColour } from "./colorMath";

describe("phone colour sheet maths", () => {
  it("offers Survey's eight presets", () => {
    expect(COLOR_PRESETS).toEqual(["#ff0000", "#0000ff", "#000000", "#ffffff", "#f97316", "#22c55e", "#0ea5e9", "#a855f7"]);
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
  it("builds Survey's twelve by six grid with a grey column from white to near-black", () => {
    const grid = colorGrid();
    expect(grid).toHaveLength(6);
    for (const row of grid) expect(row).toHaveLength(12);
    expect(grid[0]![11]).toBe("#ffffff");
    expect(grid[5]![11]).toBe("#141414");
    expect(new Set(grid.flat()).size).toBe(72);
  });
  it("marks a chosen swatch with an ink that reads on it", () => {
    expect(checkInk("#ffffff")).toBe("#131315");
    expect(checkInk("#ffff00")).toBe("#131315");
    expect(checkInk("#0000ff")).toBe("#ffffff");
    expect(needsHairline("#ffffff")).toBe(true);
    expect(needsHairline("#ff0000")).toBe(false);
    expect(sameColour("#FFF", "#ffffff")).toBe(true);
  });
  it("keeps the last eight picks, newest first, without repeats", () => {
    let recent: string[] = [];
    for (const hex of ["#111111", "#222222", "#111111"]) recent = rememberColour(recent, hex);
    expect(recent).toEqual(["#111111", "#222222"]);
    for (let i = 0; i < 12; i++) recent = rememberColour(recent, "#0000" + String(i).padStart(2, "0"));
    expect(recent).toHaveLength(RECENT_MAX);
    expect(rememberColour(recent, "nope")).toEqual(recent);
  });
});

describe("hexToSend", () => {
  it("sends a valid colour only when it differs from the one last sent", () => {
    expect(hexToSend("00FF00", "#ff0000")).toBe("#00ff00");
    expect(hexToSend("#00ff00", "#00FF00")).toBeNull();
    expect(hexToSend("abc", "#00ff00")).toBe("#aabbcc");
    expect(hexToSend("abcd", null)).toBeNull();
    expect(hexToSend("123456", null)).toBe("#123456");
  });
});
