import { describe, expect, it, vi } from "vitest";
import {
  PRESET_COLORS,
  glyphFor,
  pickContrastTextColor,
  pickUniqueRingColor,
  resolveNodeGlyph,
} from "./template-node-appearance";

describe("template node appearance", () => {
  it("picks readable text colors", () => {
    expect(pickContrastTextColor("#ffffff")).toBe("#000000");
    expect(pickContrastTextColor("#000000")).toBe("#ffffff");
    expect(pickContrastTextColor("bad")).toBe("#000000");
  });

  it("derives glyphs from custom glyph, icon, or name", () => {
    expect(glyphFor("Alarm")).toBe("A");
    expect(resolveNodeGlyph({ iconSignedUrl: "/icon.png", name: "Alarm" })).toEqual({
      kind: "icon",
      url: "/icon.png",
    });
    expect(resolveNodeGlyph({ glyph: "ABCD", name: "Alarm" })).toEqual({
      kind: "glyph",
      text: "AB",
    });
    expect(resolveNodeGlyph({ name: "Alarm" })).toEqual({
      kind: "glyph",
      text: "A",
    });
  });

  it("prefers unused preset ring colors", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(pickUniqueRingColor([{ color: PRESET_COLORS[0] }])).toBe(
      PRESET_COLORS[1],
    );
    vi.restoreAllMocks();
  });
});
