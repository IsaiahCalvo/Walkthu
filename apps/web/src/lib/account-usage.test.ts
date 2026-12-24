import { describe, expect, it } from "vitest";
import { freeUsageNote, usageBytesLabel, usagePercent, type AccountUsage } from "./account-usage";

const usage = (documents: number, templates: number, gb: number, plan: AccountUsage["plan"] = "free"): AccountUsage => ({
  plan,
  documents: { used: documents, limit: 2 },
  templates: { used: templates, limit: 1 },
  storageBytes: { used: gb * 1024 ** 3, limit: 2 * 1024 ** 3 },
});

describe("account usage", () => {
  it("writes sizes in the steps the storage limit uses", () => {
    expect([0, 2048, 1.5 * 1024 ** 2, 2 * 1024 ** 3, 100 * 1024 ** 3].map(usageBytesLabel)).toEqual([
      "0 bytes", "2 KB", "1.5 MB", "2 GB", "100 GB",
    ]);
  });

  it("has no percent without a limit and never passes 100", () => {
    expect(usagePercent({ used: 9, limit: null })).toBe(0);
    expect(usagePercent({ used: 3, limit: 2 })).toBe(100);
  });

  it("names the limit that is close, on Free only", () => {
    expect(freeUsageNote(usage(1, 0, 0.1))).toBeNull();
    expect(freeUsageNote(usage(2, 0, 0.1))).toBe("You’ve used all your free documents");
    expect(freeUsageNote(usage(0, 1, 0.1))).toBe("You’ve used your free template");
    expect(freeUsageNote(usage(1, 0, 1.6))).toBe("Running low on space");
    expect(freeUsageNote(usage(2, 1, 2))).toBe("Your storage is full");
    expect(freeUsageNote(usage(2, 1, 2, "pro"))).toBeNull();
  });
});
