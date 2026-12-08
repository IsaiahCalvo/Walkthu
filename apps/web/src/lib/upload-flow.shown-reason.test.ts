import { describe, expect, it } from "vitest";
import { isStorageLimitReason } from "./storage-quota";
import { shownReason } from "./upload-flow";

// Walkthu #929: a failed upload always says something.
describe("shownReason", () => {
  it("swaps an empty or blank reason for a plain message", () => {
    for (const reason of ["", "   ", null, undefined]) {
      expect(shownReason(reason)).toBe("Couldn’t save this plan. Try again.");
    }
  });

  it("keeps a reason that says something", () => {
    expect(shownReason("File too large — 100 MB max.")).toBe("File too large — 100 MB max.");
  });
});

describe("isStorageLimitReason", () => {
  it("knows the plan-limit words and nothing else", () => {
    expect(isStorageLimitReason("This upload would exceed the 2 GB storage limit for your plan.")).toBe(true);
    expect(isStorageLimitReason("This upload would exceed the 250 GB storage limit for your plan.")).toBe(true);
    expect(isStorageLimitReason("usage unavailable")).toBe(false);
    expect(isStorageLimitReason("")).toBe(false);
  });
});
