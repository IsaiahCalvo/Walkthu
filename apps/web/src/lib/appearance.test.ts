import { describe, expect, it } from "vitest";
import { appearanceBootScript, parseAppearance, resolveTheme } from "./appearance";

describe("appearance", () => {
  it("opens dark until the user picks", () => {
    expect(parseAppearance(null)).toBe("dark");
    expect(parseAppearance("nonsense")).toBe("dark");
    expect(parseAppearance("light")).toBe("light");
    expect(parseAppearance("system")).toBe("system");
  });

  it("follows the system only for Match system", () => {
    expect(resolveTheme("system", true)).toBe("light");
    expect(resolveTheme("system", false)).toBe("dark");
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("light", false)).toBe("light");
  });

  it("writes no script into the stable build", () => {
    expect(appearanceBootScript("stable", false)).toBe("");
  });

  function runBootScript(script: string, stored: Record<string, string>, systemLight: boolean) {
    const attrs: Record<string, string> = {};
    const fakeWindow = {
      localStorage: { getItem: (key: string) => stored[key] ?? null },
      matchMedia: () => ({ matches: systemLight }),
    };
    const fakeDocument = {
      documentElement: { setAttribute: (name: string, value: string) => (attrs[name] = value) },
    };
    new Function("window", "document", script)(fakeWindow, fakeDocument);
    return attrs["data-theme"];
  }

  it("sets the saved mode in Nightly, dark by default", () => {
    const script = appearanceBootScript("nightly", false);
    expect(runBootScript(script, {}, true)).toBe("dark");
    expect(runBootScript(script, { "walkthrough.appearance": "light" }, false)).toBe("light");
    expect(runBootScript(script, { "walkthrough.appearance": "system" }, true)).toBe("light");
    expect(runBootScript(script, { "walkthrough.appearance": "system" }, false)).toBe("dark");
  });

  it("stays out of the way when the flag is switched off on the device", () => {
    const script = appearanceBootScript("nightly", false);
    expect(
      runBootScript(script, { "walkthrough.flag.appearance": "0", "walkthrough.appearance": "light" }, true),
    ).toBeUndefined();
  });

  it("a test build follows the per-device flag", () => {
    const script = appearanceBootScript("stable", true);
    expect(runBootScript(script, { "walkthrough.appearance": "light" }, false)).toBeUndefined();
    expect(
      runBootScript(script, { "walkthrough.flag.appearance": "1", "walkthrough.appearance": "light" }, false),
    ).toBe("light");
  });
});
