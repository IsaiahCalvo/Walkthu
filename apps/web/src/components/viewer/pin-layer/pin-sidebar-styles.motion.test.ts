import { describe, expect, it } from "vitest";
import { SIDEBAR_OUTER_CLASS } from "./pin-sidebar-styles";

// #617: the Node side panel slid in 250 ms; SUITE-RULES gives a side panel
// --motion-panel, 200 ms ease out.
describe("Node side panel motion", () => {
  it("takes the suite's panel time and curve", () => {
    expect(SIDEBAR_OUTER_CLASS).toContain("duration-[var(--motion-panel)]");
    expect(SIDEBAR_OUTER_CLASS).toContain("ease-[var(--ease-out)]");
    expect(SIDEBAR_OUTER_CLASS).not.toContain("250ms");
  });
});
