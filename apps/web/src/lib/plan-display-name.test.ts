import { describe, expect, it } from "vitest";
import { planDisplayName } from "./plan-display-name";

describe("planDisplayName (#376)", () => {
  it("names a walk's only plan after the walk, after a rename", () => {
    expect(planDisplayName("Chain-1216B Alpine", [{ id: "a" }], { name: "Chain-1216B-Alpine-plan" })).toBe("Chain-1216B Alpine");
  });
  it("keeps each plan's own name when the walk has several", () => {
    const floors = [{ id: "a" }, { id: "b" }];
    expect(planDisplayName("Alpine", floors, { name: "Level 2" })).toBe("Level 2");
  });
  it("falls back to whichever name there is", () => {
    expect(planDisplayName("  ", [{ id: "a" }], { name: "Plan" })).toBe("Plan");
    expect(planDisplayName("Alpine", [{ id: "a" }, { id: "b" }], { name: " " })).toBe("Alpine");
  });
});
