import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://walkthru.kalvoe.com" }));
vi.mock("@/lib/releaseChannel", () => ({ mobileReleaseChannel: () => "stable" }));

import { webShellAppUrl } from "./webShellAppUrl";

describe("webShellAppUrl", () => {
  it("shows the live web app on a stable phone", () => {
    expect(webShellAppUrl("https://walkthru.kalvoe.com", "stable")).toBe("https://walkthru.kalvoe.com");
  });

  it("shows Walkthru Nightly on a Nightly phone", () => {
    expect(webShellAppUrl("https://walkthru.kalvoe.com/", "nightly")).toBe(
      "https://walkthru-nightly.kalvoe.com",
    );
  });

  it("keeps a local address a build was pointed at", () => {
    expect(webShellAppUrl("http://192.168.1.5:5288", "nightly")).toBe("http://192.168.1.5:5288");
  });
});
