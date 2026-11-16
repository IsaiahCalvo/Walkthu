import { describe, expect, it } from "vitest";
import { parseAppearance, resolveTheme } from "./appearance";

describe("appearance", () => {
  it("opens dark until the user picks", () => {
    expect(parseAppearance(null)).toBe("dark");
    expect(parseAppearance("")).toBe("dark");
    expect(parseAppearance("blue")).toBe("dark");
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
});
