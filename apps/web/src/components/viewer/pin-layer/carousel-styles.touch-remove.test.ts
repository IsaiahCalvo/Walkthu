import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";
import { CAROUSEL_STEP_BUTTON_CLASS, CAROUSEL_THUMB_DELETE_X_CLASS } from "./carousel-styles";

// Tailwind 4 applies group-hover only on screens that can hover, so a
// hover-only Remove never shows on a phone (#584). Build the real class list
// and check what a touch screen gets.
async function cssFor(classes: string): Promise<string> {
  const compiler = await compile("@tailwind utilities;");
  return compiler.build(classes.split(/\s+/).filter(Boolean));
}

describe("saved photo and video Remove on touch (#584)", () => {
  it("shows on a screen that can't hover", async () => {
    const css = await cssFor(CAROUSEL_THUMB_DELETE_X_CLASS);
    expect(css).toMatch(/@media \(hover:\s*none\)\s*\{\s*display:\s*flex;/);
  });

  it("shows once the last press was a finger, even on a touch laptop", async () => {
    const css = await cssFor(CAROUSEL_THUMB_DELETE_X_CLASS);
    expect(css).toMatch(/:root\[data-input-kind=touch\] & \{\s*display:\s*flex;/);
  });

  it("still hides on a mouse screen until hover", async () => {
    const css = await cssFor(CAROUSEL_THUMB_DELETE_X_CLASS);
    expect(css).toMatch(/\.hidden \{\s*display:\s*none;/);
    expect(css).toMatch(/:hover \*\)\s*\{\s*@media \(hover: hover\)\s*\{\s*display:\s*flex;/);
  });
});

describe("controls on and under a photo", () => {
  // A theme colour turned the x near-white on its white disc in dark mode.
  it("draws the x in fixed colours, never the theme's", () => {
    expect(CAROUSEL_THUMB_DELETE_X_CLASS).not.toMatch(/var\(--text/);
    expect(CAROUSEL_THUMB_DELETE_X_CLASS).toContain("bg-black/65");
    expect(CAROUSEL_THUMB_DELETE_X_CLASS).toContain("text-white");
  });

  it("gives a finger 44px on the arrows", async () => {
    const css = await cssFor(CAROUSEL_STEP_BUTTON_CLASS);
    expect(css).toMatch(/@media \(pointer:\s*coarse\)/);
  });
});
