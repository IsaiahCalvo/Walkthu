import { describe, expect, it } from "vitest";
import { InMemoryRateLimitStore } from "./in-memory-rate-limit-store";

describe("InMemoryRateLimitStore", () => {
  const base = { key: "k", limit: 3, windowMs: 1000 };

  it("allows hits up to the limit and rejects the overflow", () => {
    const store = new InMemoryRateLimitStore();
    const d1 = store.hit({ ...base, nowMs: 0 });
    const d2 = store.hit({ ...base, nowMs: 10 });
    const d3 = store.hit({ ...base, nowMs: 20 });
    const d4 = store.hit({ ...base, nowMs: 30 });

    expect(d1.allowed).toBe(true);
    expect(d1.remaining).toBe(2);
    expect(d2.allowed).toBe(true);
    expect(d3.allowed).toBe(true);
    expect(d3.remaining).toBe(0);
    expect(d4.allowed).toBe(false);
    expect(d4.remaining).toBe(0);
  });

  it("resets the counter once the window elapses (fake clock)", () => {
    const store = new InMemoryRateLimitStore();
    for (let i = 0; i < 3; i++) store.hit({ ...base, nowMs: 100 });
    expect(store.hit({ ...base, nowMs: 100 }).allowed).toBe(false);

    // Window is [100, 1100); a hit at 1100 starts a fresh window.
    const after = store.hit({ ...base, nowMs: 1100 });
    expect(after.allowed).toBe(true);
    expect(after.remaining).toBe(2);
    expect(after.resetAtMs).toBe(2100);
  });

  it("reports a positive retry-after only when rejected", () => {
    const store = new InMemoryRateLimitStore();
    const allowed = store.hit({ ...base, nowMs: 0 });
    expect(allowed.retryAfterSeconds).toBe(0);

    for (let i = 0; i < 2; i++) store.hit({ ...base, nowMs: 0 });
    const rejected = store.hit({ ...base, nowMs: 500 });
    expect(rejected.allowed).toBe(false);
    // Window ends at 1000; 500ms left rounds up to 1s.
    expect(rejected.retryAfterSeconds).toBe(1);
  });

  it("keeps counters for distinct keys independent", () => {
    const store = new InMemoryRateLimitStore();
    for (let i = 0; i < 3; i++) store.hit({ ...base, key: "a", nowMs: 0 });
    const other = store.hit({ ...base, key: "b", nowMs: 0 });
    expect(other.allowed).toBe(true);
    expect(store.hit({ ...base, key: "a", nowMs: 0 }).allowed).toBe(false);
  });

  it("evicts expired entries when over the key budget", () => {
    const store = new InMemoryRateLimitStore({ maxKeys: 2 });
    store.hit({ ...base, key: "a", nowMs: 0 });
    store.hit({ ...base, key: "b", nowMs: 0 });
    // 'a' and 'b' windows end at 1000; this hit at 1500 triggers eviction of
    // the two expired entries before inserting 'c'.
    store.hit({ ...base, key: "c", nowMs: 1500 });
    expect(store.size()).toBeLessThanOrEqual(2);
  });

  it("caps the map even when no entries have expired", () => {
    const store = new InMemoryRateLimitStore({ maxKeys: 2 });
    store.hit({ ...base, key: "a", windowMs: 100_000, nowMs: 0 });
    store.hit({ ...base, key: "b", windowMs: 100_000, nowMs: 0 });
    store.hit({ ...base, key: "c", windowMs: 100_000, nowMs: 0 });
    expect(store.size()).toBeLessThanOrEqual(2);
  });
});
