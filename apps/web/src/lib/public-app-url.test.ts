import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAppUrl } from "./public-app-url";

describe("publicAppUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["https://walkthru.tools", "https://walkthru.kalvoe.com"],
    ["https://www.walkthru.tools/", "https://walkthru.kalvoe.com"],
    ["https://walkthru-nightly.kalvoe.com/", "https://walkthru-nightly.kalvoe.com"],
    ["http://localhost:3000", "http://localhost:3000"],
    ["", ""],
  ])("turns %s into %s", (setting, expected) => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", setting);
    expect(publicAppUrl()).toBe(expected);
  });
});
