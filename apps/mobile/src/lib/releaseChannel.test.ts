import { describe, expect, it } from "vitest";
import { mobileReleaseChannel } from "./releaseChannel";

describe("mobileReleaseChannel", () => {
  it("is nightly only for the nightly build", () => {
    expect(mobileReleaseChannel("nightly")).toBe("nightly");
    expect(mobileReleaseChannel(undefined)).toBe("stable");
  });
});
