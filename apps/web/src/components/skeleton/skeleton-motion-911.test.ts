import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readGlobalsCss } from "../../test/globals-css";

// #911: the skeleton and the quiet opening bar and caption fade in on the
// panel time from the Motion table, and at once under Reduce motion.
const css = readFileSync(join(__dirname, "skeleton.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = readGlobalsCss();
const rule = (selector: string) =>
  css.match(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{[^}]*\\}`))?.[0] ?? "";
const PANEL_FADE = "var(--motion-panel, 200ms) var(--ease-out, ease-out) both;";

describe("skeleton fades take the Motion table's panel time (#911)", () => {
  it("the opening bar and caption fade in on the panel time after the same 300ms wait", () => {
    for (const selector of [".quiet-loading-bar", ".quiet-loading-text"]) {
      expect(rule(selector), selector).toContain(`animation: quietLoadingIn ${PANEL_FADE}`);
      expect(rule(selector), selector).toContain("animation-delay: 300ms;");
    }
    expect(rule(".sk")).toContain(`animation: skIn ${PANEL_FADE}`);
    expect(css).not.toMatch(/\b(220|240)ms\b/);
  });

  it("each fade is opacity only", () => {
    for (const name of ["skIn", "quietLoadingIn"]) {
      const frames = css.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
      expect(frames, name).toMatch(/opacity: 0;[\s\S]*opacity: 1;/);
      expect(frames, name).not.toMatch(/\b(width|height|top|left|transform|translate):/);
    }
  });

  it("Reduce motion: the fades land at once and the bar stops moving", () => {
    const reduce = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.quiet-loading-text,[\s\S]*?\n\}/)?.[0] ?? "";
    expect(reduce).toMatch(/\.quiet-loading-text,\s*\.quiet-loading-bar \{\s*animation-duration: 0ms;/);
    expect(reduce).toMatch(/\.quiet-loading-bar::after \{\s*animation: none;/);
  });

  it("the panel time is 200ms with the ease-out curve, and 0 under Reduce motion", () => {
    expect(globals).toMatch(/--motion-panel: 200ms;/);
    expect(globals).toMatch(/--ease-out: cubic-bezier\(0\.33, 1, 0\.68, 1\);/);
    const reduce = globals.match(/@media \(prefers-reduced-motion: reduce\) \{[^@]*?--motion-panel: 0ms;/)?.[0];
    expect(reduce).toBeTruthy();
  });
});
