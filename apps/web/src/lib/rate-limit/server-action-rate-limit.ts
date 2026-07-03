import "server-only";
import { headers } from "next/headers";
import { clientIpFromHeaders, limit } from "./index";
import type { RateLimitKind, RateLimitResult } from "./index";

// Per-IP rate limit for a server action. Reads the request headers via
// `next/headers` and derives the IP with the forwarded-header rules in
// request-identity.ts. Returns the decision so the caller can redirect / return
// a friendly message on rejection.
export async function limitActionByIp(
  kind: RateLimitKind,
): Promise<RateLimitResult> {
  const requestHeaders = await headers();
  const ip = clientIpFromHeaders(requestHeaders);
  return limit(kind, ip, "ip");
}
