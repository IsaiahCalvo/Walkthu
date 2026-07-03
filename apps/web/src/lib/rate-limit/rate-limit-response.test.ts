import { describe, expect, it } from "vitest";
import { rateLimitHeaders, tooManyRequestsResponse } from "./rate-limit-response";
import type { RateLimitResult } from "./rate-limit";

function rejected(overrides: Partial<RateLimitResult> = {}): RateLimitResult {
  return {
    kind: "share-asset",
    allowed: false,
    remaining: 0,
    limit: 60,
    resetAtMs: Date.now() + 30_000,
    retryAfterSeconds: 30,
    ...overrides,
  };
}

describe("rateLimitHeaders", () => {
  it("sets Retry-After and the RateLimit-* hint headers", () => {
    const headers = rateLimitHeaders(rejected());
    expect(headers.get("Retry-After")).toBe("30");
    expect(headers.get("RateLimit-Limit")).toBe("60");
    expect(headers.get("RateLimit-Remaining")).toBe("0");

    const reset = Number(headers.get("RateLimit-Reset"));
    expect(Number.isFinite(reset)).toBe(true);
    expect(reset).toBeGreaterThanOrEqual(0);
  });

  it("never emits a negative RateLimit-Reset for an already-passed reset time", () => {
    const headers = rateLimitHeaders(rejected({ resetAtMs: Date.now() - 5_000 }));
    expect(Number(headers.get("RateLimit-Reset"))).toBe(0);
  });
});

describe("tooManyRequestsResponse", () => {
  it("returns a 429 text/plain response carrying the rate-limit headers", async () => {
    const response = tooManyRequestsResponse(rejected());
    expect(response.status).toBe(429);
    expect(response.headers.get("Content-Type")).toContain("text/plain");
    expect(response.headers.get("Retry-After")).toBe("30");
    await expect(response.text()).resolves.toContain("Too many requests");
  });

  it("uses a custom body when provided", async () => {
    const response = tooManyRequestsResponse(rejected(), "Slow down please");
    await expect(response.text()).resolves.toBe("Slow down please");
  });
});
