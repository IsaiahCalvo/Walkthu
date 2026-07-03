import type { RateLimitResult } from "./rate-limit";

// Standard headers so clients (and CDNs) get a sane retry hint. `Retry-After`
// is seconds per RFC 9110; the `RateLimit-*` headers follow the IETF draft.
export function rateLimitHeaders(result: RateLimitResult): Headers {
  const headers = new Headers();
  headers.set("Retry-After", String(result.retryAfterSeconds));
  headers.set("RateLimit-Limit", String(result.limit));
  headers.set("RateLimit-Remaining", String(result.remaining));
  headers.set(
    "RateLimit-Reset",
    String(Math.max(0, Math.ceil((result.resetAtMs - Date.now()) / 1000))),
  );
  return headers;
}

// A plain 429 for fetch/proxy routes. Callers that already build their own
// Response can instead merge `rateLimitHeaders(result)`.
export function tooManyRequestsResponse(
  result: RateLimitResult,
  body: string = "Too many requests. Please slow down and try again shortly.",
): Response {
  const headers = rateLimitHeaders(result);
  headers.set("Content-Type", "text/plain; charset=utf-8");
  return new Response(body, { status: 429, headers });
}
