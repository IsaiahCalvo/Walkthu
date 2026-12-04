import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  [undefined, "https://walkthru.kalvoe.com", "walkthru.kalvoe.com"],
  [" http://localhost:3000/ ", "http://localhost:3000", "localhost:3000"],
  ["not a URL", "https://walkthru.kalvoe.com", "walkthru.kalvoe.com"],
])("derives the legal origin and domain from NEXT_PUBLIC_APP_URL (%s)", async (override, url, domain) => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", override);
  const info = await import("./legal-info");
  expect(info.WALKTHRU_APP_URL).toBe(url);
  expect(info.WALKTHRU_APP_DOMAIN).toBe(domain);
});
