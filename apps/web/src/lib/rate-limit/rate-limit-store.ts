// Store seam for rate limiting. The default enforceable floor is a per-instance
// in-memory fixed-window counter (see in-memory-rate-limit-store.ts). Swapping in
// a shared backend (Upstash/Redis) later means implementing this one interface
// and passing it to `configureRateLimitStore` — no call site changes.

export type RateLimitDecision = {
  // Whether this hit is permitted under the window's cap.
  allowed: boolean;
  // Requests still available in the current window after counting this hit.
  remaining: number;
  // Cap for the window (echoed back so callers can build RateLimit headers).
  limit: number;
  // Unix epoch milliseconds when the current window resets and the counter
  // drops back to zero.
  resetAtMs: number;
  // Seconds a rejected caller should wait before retrying. `0` when allowed.
  retryAfterSeconds: number;
};

export interface RateLimitStore {
  // Atomically records one hit against `key` within a `windowMs` window capped
  // at `limit`, returning the resulting decision. Implementations must treat
  // each unique `key` independently and must not leak counts across windows.
  hit(input: {
    key: string;
    limit: number;
    windowMs: number;
    nowMs: number;
  }): Promise<RateLimitDecision> | RateLimitDecision;
}
