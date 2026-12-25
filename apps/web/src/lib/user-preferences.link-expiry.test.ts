import { describe, expect, it } from "vitest";
import { preferencesFromMetadata } from "./user-preferences";

describe("the time a new guest link starts from (KAL-1001)", () => {
  it("is Survey's own field on the account, so one choice holds in both apps", () => {
    expect(preferencesFromMetadata({ guest_link_expiry: "2 months" }).shareExpiry).toBe("2 months");
  });

  it("starts at 1 week with nothing picked, an old pick, or an unknown one", () => {
    for (const meta of [undefined, null, {}, { preferences: { shareExpiry: "never" } }, { guest_link_expiry: "forever" }]) {
      expect(preferencesFromMetadata(meta).shareExpiry).toBe("1 week");
    }
  });
});
