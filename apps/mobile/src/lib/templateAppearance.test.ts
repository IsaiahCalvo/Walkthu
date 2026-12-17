import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILL,
  PRESET_COLORS,
  buildLookPatch,
  chosenMark,
  colorGrid,
  colorName,
  glyphFor,
  hexFromDraft,
  isLookDirty,
  lookStateFrom,
  pickUniqueRingColor,
  pinPaint,
  removeIconPatch,
} from "./templateAppearance";

describe("the Node look, as the web draws it", () => {
  it("uses the web's eleven named presets", () => {
    expect(PRESET_COLORS).toHaveLength(11);
    expect(colorName("#CA8A04")).toBe("Yellow");
    expect(colorName("#123456")).toBe("#123456");
  });

  it("paints a pin by the web's rules", () => {
    const base = { name: "Camera", glyph: null, iconUrl: null };
    // null is explicit transparent; undefined falls back to coral and white.
    expect(pinPaint({ ...base, color: undefined, fill: undefined, textColor: null }, 28)).toMatchObject({ ring: "#e07a5e", fill: "#ffffff", text: "#e07a5e" });
    expect(pinPaint({ ...base, color: null, fill: null, textColor: null }, 28)).toMatchObject({ ring: null, fill: null, text: "#ffffff", outline: true, ringWidth: 0 });
    expect(pinPaint({ ...base, color: "#ffffff", fill: null, textColor: null }, 28).text).toBe("#000000");
    expect(pinPaint({ ...base, color: "#2563eb", fill: "#ffffff", textColor: "#dc2626" }, 40)).toMatchObject({ text: "#dc2626", ringWidth: 4.4, fontSize: 16.8 });
    expect(pinPaint({ ...base, color: "#2563eb", fill: "#ffffff", textColor: null }, 10).ringWidth).toBe(2);
  });

  it("draws the picked glyph, else the name's first letter, else the icon", () => {
    expect(pinPaint({ name: "camera", glyph: " DCX ", color: null, fill: null, textColor: null }, 28).glyph).toEqual({ kind: "glyph", text: "DC" });
    expect(pinPaint({ name: "camera", glyph: "", color: null, fill: null, textColor: null }, 28).glyph).toEqual({ kind: "glyph", text: "c" });
    expect(pinPaint({ name: "", glyph: null, color: null, fill: null, textColor: null }, 28).glyph).toEqual({ kind: "glyph", text: "·" });
    const icon = pinPaint({ name: "x", glyph: "X", color: "#000000", fill: null, textColor: null, iconUrl: "https://i", iconMode: "fullbleed" }, 28);
    expect(icon).toMatchObject({ glyph: { kind: "icon", url: "https://i" }, fullbleed: true });
    expect(glyphFor("Éclairage")).toBe("É");
  });

  it("gives a new Category a ring no sibling wears, never white", () => {
    const ring = pickUniqueRingColor([{ color: "#000000" }, { color: "#DC2626" }], () => 0);
    expect(ring).toBe("#d97706");
    for (let i = 0; i < 20; i += 1) expect(pickUniqueRingColor([], () => i / 20)).not.toBe(DEFAULT_FILL);
    const all = PRESET_COLORS.map((color) => ({ color }));
    expect(PRESET_COLORS).toContain(pickUniqueRingColor(all, () => 0.5));
  });

  it("opens the sheet on the saved look with the automatic letter, and knows when it changed", () => {
    const category = { name: "Door", color: "#2563eb", fill_color: "#ffffff", text_color: null, glyph: null };
    const state = lookStateFrom(category);
    expect(state).toMatchObject({ ringColor: "#2563eb", fillColor: "#ffffff", textColor: "", glyph: "D", iconMode: "inset", iconScale: 1 });
    expect(isLookDirty(category, state)).toBe(false);
    expect(isLookDirty(category, { ...state, fillColor: "" })).toBe(true);
  });

  it("builds the saved columns with the server's checks", () => {
    const state = lookStateFrom({ name: "Door", color: "#2563EB", fill_color: null, text_color: null, glyph: "🚪" });
    expect(buildLookPatch({ ...state, ringColor: "#2563EB", textColor: " ", iconScale: 9, iconOffsetX: -3 }, false)).toEqual({
      ok: true,
      patch: { color: "#2563eb", fill_color: null, text_color: null, glyph: "🚪", icon_mode: "inset", icon_offset_x: -1, icon_offset_y: 0, icon_scale: 4 },
    });
    expect(buildLookPatch({ ...state, fillColor: "white" }, false)).toEqual({ ok: false, reason: "Use a hex color like #2563eb." });
    // An icon that is the whole Node drops ring, fill and text colour.
    expect(buildLookPatch({ ...state, ringColor: "#000000", iconMode: "fullbleed" }, true)).toMatchObject({
      ok: true, patch: { color: null, fill_color: null, text_color: null, icon_mode: "fullbleed" },
    });
    expect(buildLookPatch({ ...state, glyph: "  " }, false)).toMatchObject({ ok: true, patch: { glyph: null } });
  });

  it("keeps the colours of a No ring Category whose icon was removed (KAL-945)", () => {
    const state = lookStateFrom({ name: "Door", color: null, fill_color: null, text_color: null, icon_mode: "fullbleed" });
    expect(state.iconMode).toBe("fullbleed");
    // No icon: the ring, fill and text picked in the sheet are saved, as an inset pin.
    expect(buildLookPatch({ ...state, ringColor: "#2563eb", fillColor: "#ffffff", textColor: "#dc2626" }, false)).toMatchObject({
      ok: true, patch: { color: "#2563eb", fill_color: "#ffffff", text_color: "#dc2626", icon_mode: "inset" },
    });
  });

  it("removes an icon back to an inset pin, with an unused ring and white fill when it had none", () => {
    expect(removeIconPatch({ icon_mode: "fullbleed", color: null, fill_color: null }, [{ color: "#000000" }], () => 0)).toEqual({
      icon_storage_path: null, icon_mode: "inset", color: "#dc2626", fill_color: "#ffffff", text_color: null,
    });
    expect(removeIconPatch({ icon_mode: "inset", color: "#111111", fill_color: "#eeeeee" }, [])).toEqual({ icon_storage_path: null, icon_mode: "inset" });
  });

  it("draws an icon-only Category with no icon to show in the default ring, never a bare white letter", () => {
    const paint = pinPaint({ name: "Door", color: null, fill: null, textColor: null, glyph: null, iconUrl: null, iconMode: "fullbleed" }, 28);
    expect(paint).toMatchObject({ ring: "#e07a5e", fill: "#ffffff", fullbleed: false, outline: false });
    expect(paint.text).toBe("#e07a5e");
  });

  it("applies a typed hex only once it is a whole colour", () => {
    expect(hexFromDraft("#2")).toBeNull();
    expect(hexFromDraft("#2563E")).toBeNull();
    expect(hexFromDraft("#2563EB")).toBe("#2563eb");
    expect(hexFromDraft("2563eb")).toBe("#2563eb");
    expect(hexFromDraft("  ")).toBe("");
    expect(hexFromDraft("blue")).toBeNull();
  });

  it("builds Survey's phone colour grid and chosen mark", () => {
    const grid = colorGrid(12);
    expect(grid).toHaveLength(6);
    expect(grid.every((row) => row.length === 12)).toBe(true);
    expect(grid[0]![11]).toBe("#ffffff");
    expect(grid.flat().every((hex) => /^#[0-9a-f]{6}$/.test(hex))).toBe(true);
    expect(chosenMark("#000000")).toEqual({ ring: "#d7dce5", check: "#ffffff" });
    expect(chosenMark("#ffffff")).toEqual({ ring: "#ffffff", check: "#0b0d12" });
    expect(chosenMark("#dc2626").ring).toBe("#dc2626");
  });
});
