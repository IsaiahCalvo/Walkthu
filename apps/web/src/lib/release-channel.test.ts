import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isNightlyPublicPath,
  nightlyTitle,
  webReleaseChannel,
} from "./release-channel";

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

describe("isNightlyPublicPath", () => {
  it("allows share and invite URLs", () => {
    expect(isNightlyPublicPath("/shared/token")).toBe(true);
    expect(isNightlyPublicPath("/invites/token")).toBe(true);
    expect(isNightlyPublicPath("/shared")).toBe(true);
    expect(isNightlyPublicPath("/invites")).toBe(true);
  });

  it("does not treat the app itself as public", () => {
    expect(isNightlyPublicPath("/")).toBe(false);
    expect(isNightlyPublicPath("/auth")).toBe(false);
    expect(isNightlyPublicPath("/walkthroughs/shared-1")).toBe(false);
  });
});
