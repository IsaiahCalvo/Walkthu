import { describe, expect, it, vi } from "vitest";
import { APPEARANCE_OPTIONS, APPEARANCE_STORAGE_KEY, parseAppearance, resolveTheme } from "./appearance";
import { darkColors, lightColors } from "@/theme";

vi.mock("react-native", () => ({ StyleSheet: { create: <T,>(styles: T) => styles } }));

describe("appearance (KAL-907)", () => {
  it("is saved under the key all three suite apps read", () => {
    expect(APPEARANCE_STORAGE_KEY).toBe("kalvoe.appearance");
    expect(APPEARANCE_OPTIONS.map((option) => option.label)).toEqual(["Light", "Dark", "Match system"]);
  });

  it("opens dark until the user picks", () => {
    expect(parseAppearance(null)).toBe("dark");
    expect(parseAppearance("")).toBe("dark");
    expect(parseAppearance("blue")).toBe("dark");
    expect(parseAppearance("dark")).toBe("dark");
    expect(parseAppearance("light")).toBe("light");
    expect(parseAppearance("system")).toBe("system");
  });

  it("follows the phone only for Match system", () => {
    expect(resolveTheme("system", "light")).toBe("light");
    expect(resolveTheme("system", "dark")).toBe("dark");
    expect(resolveTheme("system", null)).toBe("dark");
    expect(resolveTheme("light", "dark")).toBe("light");
    expect(resolveTheme("dark", "light")).toBe("dark");
  });

  it("has a light value for every colour, from the suite table", () => {
    expect(Object.keys(lightColors).sort()).toEqual(Object.keys(darkColors).sort());
    expect(lightColors.paperDeep).toBe("#f4f4f6");
    expect(lightColors.paper).toBe("#ffffff");
    expect(lightColors.ink).toBe("#131313");
    expect(lightColors.accent).toBe("#ba4f2c");
    expect(lightColors.onAccent).toBe("#ffffff");
  });
});
