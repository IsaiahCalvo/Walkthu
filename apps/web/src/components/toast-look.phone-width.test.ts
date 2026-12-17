import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TOAST_SPOT } from "./toast-look";

// Codex on PR 608: pinned at left 50%, a toast on a 390px phone got 195px and
// wrapped one word a line; it also sat over the pinned tools bar.
describe("TOAST_SPOT", () => {
  it("spans the screen less a gutter and centres the toast, not half the width", () => {
    expect(TOAST_SPOT).toContain("inset-x-3");
    expect(TOAST_SPOT).toContain("items-center");
    expect(TOAST_SPOT).not.toContain("left-1/2");
  });

  it("on a phone hangs under the top bar, as Survey's does (M8)", () => {
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    expect(TOAST_SPOT).not.toContain("max-sm:bottom");
    // A desk lifts it clear of bottom chrome instead (toast-stack.tsx).
    expect(TOAST_SPOT).toContain("bottom-[var(--toast-bottom,24px)]");
    expect(css).toMatch(/\[data-toast-stack\] \{\s*top: calc\(max\(env\(safe-area-inset-top, 0px\), var\(--toast-chrome-bottom/);
  });
});
