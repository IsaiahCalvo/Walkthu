import type { RateLimitDecision, RateLimitStore } from "./rate-limit-store";

// Per-instance fixed-window counter. This is the enforceable floor: on a
// multi-instance deploy each instance keeps its own window, so the effective
// global cap is `limit * instanceCount`. That is deliberately conservative
// (never lets more through than a shared store would per instance) and is the
// documented seam to swap in Upstash/Redis via `configureRateLimitStore`.

type WindowEntry = {
  count: number;
  // Unix epoch ms when this window ends; a hit at/after this time starts fresh.
  resetAtMs: number;
};

export type InMemoryRateLimitStoreOptions = {
  // Upper bound on tracked keys. When exceeded, already-expired windows are
  // reaped first; if still over budget the oldest-resetting entries are dropped
  // so an attacker rotating keys can't grow the map without bound.
  maxKeys?: number;
};

const DEFAULT_MAX_KEYS = 50_000;

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, WindowEntry>();
  private readonly maxKeys: number;

  constructor(options: InMemoryRateLimitStoreOptions = {}) {
    this.maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
  }

  hit(input: {
    key: string;
    limit: number;
    windowMs: number;
    nowMs: number;
  }): RateLimitDecision {
    const { key, limit, windowMs, nowMs } = input;
    let entry = this.windows.get(key);

    if (!entry || nowMs >= entry.resetAtMs) {
      entry = { count: 0, resetAtMs: nowMs + windowMs };
      this.windows.set(key, entry);
      this.evictIfNeeded(nowMs);
    }

    entry.count += 1;
    const allowed = entry.count <= limit;
    const remaining = Math.max(0, limit - entry.count);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((entry.resetAtMs - nowMs) / 1000));

    return {
      allowed,
      remaining,
      limit,
      resetAtMs: entry.resetAtMs,
      retryAfterSeconds,
    };
  }

  // Test/ops hook: number of tracked keys.
  size(): number {
    return this.windows.size;
  }

  private evictIfNeeded(nowMs: number): void {
    if (this.windows.size <= this.maxKeys) return;

    for (const [key, entry] of this.windows) {
      if (nowMs >= entry.resetAtMs) this.windows.delete(key);
    }
    if (this.windows.size <= this.maxKeys) return;

    // Still over budget after reaping expired windows: drop the entries whose
    // windows reset soonest (closest to harmless) until back under the cap.
    const byReset = [...this.windows.entries()].sort(
      (a, b) => a[1].resetAtMs - b[1].resetAtMs,
    );
    for (const [key] of byReset) {
      if (this.windows.size <= this.maxKeys) break;
      this.windows.delete(key);
    }
  }
}
