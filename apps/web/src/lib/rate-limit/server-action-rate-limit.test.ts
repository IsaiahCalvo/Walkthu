import { describe, expect, it, vi, beforeEach } from "vitest";
import { resetRateLimitStore } from "./rate-limit";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-real-ip": "203.0.113.17" })),
}));

import { limitActionByIp } from "./server-action-rate-limit";

describe("limitActionByIp", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("allows the first hit and derives the IP from the forwarded headers", async () => {
    const decision = await limitActionByIp("auth-entry");
    expect(decision.allowed).toBe(true);
    expect(decision.kind).toBe("auth-entry");
    expect(decision.limit).toBe(5);
  });

  it("flips allowed=false once the active store's cap for the kind is exceeded", async () => {
    let last = await limitActionByIp("auth-entry");
    // auth-entry cap is 5/hr; the 6th hit from the same (mocked) IP is rejected.
    for (let i = 0; i < 5; i += 1) {
      last = await limitActionByIp("auth-entry");
    }
    expect(last.allowed).toBe(false);
    expect(last.retryAfterSeconds).toBeGreaterThan(0);
  });
});
