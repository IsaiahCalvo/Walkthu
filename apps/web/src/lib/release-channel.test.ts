import { afterEach, describe, expect, it, vi } from "vitest";
import { isBlockedFromNightly, nightlyTitle, webReleaseChannel } from "./release-channel";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("webReleaseChannel", () => {
  it("reads NEXT_PUBLIC_RELEASE_CHANNEL", () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    expect(webReleaseChannel()).toBe("nightly");
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "");
    expect(webReleaseChannel()).toBe("stable");
  });
});

describe("nightlyTitle", () => {
  it("names the nightly copy once", () => {
    expect(nightlyTitle("Walkthrough")).toBe("Walkthrough Nightly");
    expect(nightlyTitle("Walkthrough Nightly")).toBe("Walkthrough Nightly");
    expect(nightlyTitle("Plans")).toBe("Plans · Walkthrough Nightly");
  });
});

describe("isBlockedFromNightly", () => {
  const env = { WALKTHROUGH_NIGHTLY_TESTER_EMAILS: "tester@example.com" };

  it("gates signed-in people off the tester list on Nightly only", () => {
    expect(isBlockedFromNightly({ email: "other@example.com" }, env, "nightly")).toBe(true);
    expect(isBlockedFromNightly({ email: "tester@example.com" }, env, "nightly")).toBe(false);
    expect(isBlockedFromNightly({ email: "other@example.com" }, env, "stable")).toBe(false);
    expect(isBlockedFromNightly(null, env, "nightly")).toBe(false);
  });

  it("lets a guest-link session through", () => {
    expect(isBlockedFromNightly({ email: null, isGuest: true }, env, "nightly")).toBe(false);
    expect(isBlockedFromNightly({ email: null }, env, "nightly")).toBe(true);
  });
});
