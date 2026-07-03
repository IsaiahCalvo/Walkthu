import { describe, expect, it } from "vitest";
import { limit } from "./rate-limit";
import { InMemoryRateLimitStore } from "./in-memory-rate-limit-store";
import { RATE_LIMIT_POLICIES } from "./rate-limit-policies";

describe("limit()", () => {
  it("enforces the configured policy for a kind against an injected store", async () => {
    const store = new InMemoryRateLimitStore();
    const cap = RATE_LIMIT_POLICIES["billing-checkout"].limit;

    let last = await limit("billing-checkout", "user-1", "user", {
      nowMs: 0,
      store,
    });
    for (let i = 1; i < cap; i++) {
      last = await limit("billing-checkout", "user-1", "user", {
        nowMs: 0,
        store,
      });
    }
    expect(last.allowed).toBe(true);

    const overflow = await limit("billing-checkout", "user-1", "user", {
      nowMs: 0,
      store,
    });
    expect(overflow.allowed).toBe(false);
    expect(overflow.kind).toBe("billing-checkout");
    expect(overflow.limit).toBe(cap);
  });

  it("namespaces by kind and scope so the same identity never shares a counter", async () => {
    const store = new InMemoryRateLimitStore();
    const cap = RATE_LIMIT_POLICIES["share-asset"].limit;

    // Exhaust the per-IP counter for identity "x".
    for (let i = 0; i < cap; i++) {
      await limit("share-asset", "x", "ip", { nowMs: 0, store });
    }
    expect((await limit("share-asset", "x", "ip", { nowMs: 0, store })).allowed).toBe(
      false,
    );

    // Same string under a different scope is a fresh counter.
    expect(
      (await limit("share-asset", "x", "token", { nowMs: 0, store })).allowed,
    ).toBe(true);
    // Different kind, same identity+scope, also independent.
    expect(
      (await limit("asset-proxy", "x", "ip", { nowMs: 0, store })).allowed,
    ).toBe(true);
  });
});
