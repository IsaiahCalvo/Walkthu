import { describe, expect, it } from "vitest";
import {
  canUseNightly,
  isFeatureOn,
  parseReleaseChannel,
} from "./feature-flags";

describe("parseReleaseChannel", () => {
  it("is stable unless it says nightly", () => {
    expect(parseReleaseChannel(undefined)).toBe("stable");
    expect(parseReleaseChannel("production")).toBe("stable");
    expect(parseReleaseChannel(" Nightly ")).toBe("nightly");
  });
});

describe("isFeatureOn", () => {
  it("keeps beta features off stable, even with an override", () => {
    expect(isFeatureOn("you-are-here", { channel: "stable" })).toBe(false);
    expect(
      isFeatureOn("you-are-here", { channel: "stable", override: true }),
    ).toBe(false);
  });

  it("turns beta features on in nightly unless overridden off", () => {
    expect(isFeatureOn("you-are-here", { channel: "nightly" })).toBe(true);
    expect(
      isFeatureOn("you-are-here", { channel: "nightly", override: false }),
    ).toBe(false);
  });

  it("lets test builds turn beta features on", () => {
    expect(
      isFeatureOn("you-are-here", {
        channel: "stable",
        testBuild: true,
        override: true,
      }),
    ).toBe(true);
    expect(
      isFeatureOn("you-are-here", { channel: "stable", testBuild: true }),
    ).toBe(false);
  });
});

describe("canUseNightly", () => {
  const env = { WALKTHROUGH_NIGHTLY_TESTER_EMAILS: " a@x.com, B@Y.com " };

  it("lets developers and listed testers in", () => {
    expect(canUseNightly({ email: "z@z.com", accountPlan: "developer" }, env)).toBe(true);
    expect(canUseNightly({ email: "b@y.com", accountPlan: "free" }, env)).toBe(true);
  });

  it("keeps everyone else out", () => {
    expect(canUseNightly(null, env)).toBe(false);
    expect(canUseNightly({ email: "c@z.com", accountPlan: "pro" }, env)).toBe(false);
    expect(canUseNightly({ email: null, accountPlan: "free" }, {})).toBe(false);
  });
});

describe("survey-page-engine (KAL-953, on for everyone since KAL-966)", () => {
  it("is on in Nightly and Stable, and one device can still turn it off", () => {
    expect(isFeatureOn("survey-page-engine", { channel: "nightly" })).toBe(true);
    expect(isFeatureOn("survey-page-engine", { channel: "stable" })).toBe(true);
    expect(isFeatureOn("survey-page-engine", { channel: "stable", override: false })).toBe(false);
    expect(isFeatureOn("survey-page-engine", { channel: "stable", testBuild: true })).toBe(true);
  });
});

describe("phone-plan-engine (KAL-953 step 2)", () => {
  it("is Nightly only, like every beta flag", () => {
    expect(isFeatureOn("phone-plan-engine", { channel: "nightly" })).toBe(true);
    expect(isFeatureOn("phone-plan-engine", { channel: "stable" })).toBe(false);
    expect(isFeatureOn("phone-plan-engine", { channel: "stable", override: true })).toBe(false);
    expect(isFeatureOn("phone-plan-engine", { channel: "nightly", override: false })).toBe(false);
  });
});

describe("suite (KAL-587, on for everyone since KAL-978)", () => {
  it("is on in Nightly and Stable, and one device can still turn it off", () => {
    expect(isFeatureOn("suite", { channel: "nightly" })).toBe(true);
    expect(isFeatureOn("suite", { channel: "stable" })).toBe(true);
    expect(isFeatureOn("suite", { channel: "stable", override: false })).toBe(false);
  });
});
