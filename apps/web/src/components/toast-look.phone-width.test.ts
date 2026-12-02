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

  it("sits above the phone's 48px pinned tools bar", () => {
    expect(TOAST_SPOT).toContain("max-sm:bottom-[72px]");
  });
});
