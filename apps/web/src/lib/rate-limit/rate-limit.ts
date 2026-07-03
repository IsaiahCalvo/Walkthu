import { InMemoryRateLimitStore } from "./in-memory-rate-limit-store";
import {
  RATE_LIMIT_POLICIES,
  type RateLimitKind,
  type RateLimitScope,
} from "./rate-limit-policies";
import type { RateLimitDecision, RateLimitStore } from "./rate-limit-store";

// The active store. Defaults to the per-instance in-memory floor; call
// `configureRateLimitStore` once at startup to swap in a shared backend
// (Upstash/Redis) without touching any call site.
let activeStore: RateLimitStore = new InMemoryRateLimitStore();

export function configureRateLimitStore(store: RateLimitStore): void {
  activeStore = store;
}

// Test/ops hook: restore the default in-memory floor.
export function resetRateLimitStore(): void {
  activeStore = new InMemoryRateLimitStore();
}

export type RateLimitResult = RateLimitDecision & {
  kind: RateLimitKind;
};

// Records one hit for `kind` against `key` and returns the decision. `key` is
// the already-derived identity (an IP, a user id, a share token, ...). `scope`
// only namespaces the stored key so the same identity string used for two
// different scopes never shares a counter.
export async function limit(
  kind: RateLimitKind,
  key: string,
  scope: RateLimitScope,
  options: { nowMs?: number; store?: RateLimitStore } = {},
): Promise<RateLimitResult> {
  const policy = RATE_LIMIT_POLICIES[kind];
  const store = options.store ?? activeStore;
  const nowMs = options.nowMs ?? Date.now();

  const decision = await store.hit({
    key: `${kind}:${scope}:${key}`,
    limit: policy.limit,
    windowMs: policy.windowMs,
    nowMs,
  });

  return { ...decision, kind };
}
