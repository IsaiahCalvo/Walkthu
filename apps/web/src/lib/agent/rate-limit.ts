import "server-only";

const WINDOW_MS = 60_000;
const MAX_KEYS = 10_000;

/** Keeps an exact rolling window within one Pages isolate. */
export function createMcpRateLimiter(now = () => Date.now()) {
  const buckets = new Map<string, number[]>();
  let sweepAt = 0;

  return (key: string, limit: number, consume = true) => {
    const current = now();
    const cutoff = current - WINDOW_MS;
    if (current >= sweepAt) {
      for (const [id, timestamps] of buckets) {
        if (timestamps[timestamps.length - 1] <= cutoff) buckets.delete(id);
      }
      sweepAt = current + WINDOW_MS;
    }

    const timestamps = (buckets.get(key) ?? []).filter((time) => time > cutoff);
    if (timestamps.length >= limit) {
      return Math.max(1, Math.ceil((timestamps[0] + WINDOW_MS - current) / 1000));
    }
    if (!consume) return 0;
    if (!buckets.has(key) && buckets.size >= MAX_KEYS) return Math.max(1, Math.ceil((sweepAt - current) / 1000));
    timestamps.push(current);
    buckets.set(key, timestamps);
    return 0;
  };
}

export const limitMcpRequest = createMcpRateLimiter();

export function mcpIpKey(request: Request) {
  // Pages supplies this header. Do not trust client-supplied forwarding chains.
  return `ip:${request.headers.get("CF-Connecting-IP") ?? "unknown"}`;
}
