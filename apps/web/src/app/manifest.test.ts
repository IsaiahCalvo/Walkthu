import { afterEach, describe, expect, it, vi } from "vitest";
import manifest from "./manifest";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("web manifest", () => {
  it("names the nightly PWA apart from stable", () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    expect(manifest()).toEqual(
      expect.objectContaining({
        name: "Walkthrough Nightly",
        short_name: "Walkthrough Nightly",
      }),
    );

    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "");
    expect(manifest()).toEqual(
      expect.objectContaining({
        name: "Walkthrough",
        short_name: "Walkthrough",
      }),
    );
  });
});
