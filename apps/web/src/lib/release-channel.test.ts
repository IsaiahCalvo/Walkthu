import { afterEach, describe, expect, it, vi } from "vitest";
import { nightlyTitle, webReleaseChannel } from "./release-channel";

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
