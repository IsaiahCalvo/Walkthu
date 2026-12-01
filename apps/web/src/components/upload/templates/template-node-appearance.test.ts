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
    expect(glyphFor("🚧📷 Edge1130b")).toBe("🚧");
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
    // Black is used and white is never a new ring, so red comes first.
    expect(pickUniqueRingColor([{ color: PRESET_COLORS[0] }])).toBe(
      PRESET_COLORS[2],
    );
    vi.restoreAllMocks();
  });

  it("never picks a white ring, which vanishes on the white fill", () => {
    for (const r of [0, 0.1, 0.5, 0.99]) {
      vi.spyOn(Math, "random").mockReturnValue(r);
      expect(pickUniqueRingColor([])).not.toBe("#ffffff");
      vi.restoreAllMocks();
    }
  });
});
