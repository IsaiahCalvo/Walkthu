// Derives the client IP for rate limiting. NEVER trust a raw client-supplied
// header for the identity: an attacker who can set `x-forwarded-for` freely
// would rotate it to dodge every per-IP cap. On Vercel/most proxies the
// platform edge appends the real peer to the RIGHTMOST end of
// `x-forwarded-for` and also exposes it via `x-real-ip`. We therefore prefer
// `x-real-ip` (single, edge-set) and otherwise take the LAST entry of
// `x-forwarded-for` (closest to our infra, hardest to spoof) — not the first,
// which is fully attacker-controlled.
//
// When no trustworthy header is present we fall back to a fixed "unknown"
// bucket. That means all header-less callers share one counter — intentionally
// fail-closed for abuse protection rather than granting each an unlimited lane.

export const UNKNOWN_IP_BUCKET = "ip:unknown";

type HeaderSource = Headers | { get(name: string): string | null };

export function clientIpFromHeaders(headers: HeaderSource): string {
  const realIp = normalize(headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => normalize(part))
      .filter((part): part is string => part !== null);
    // Rightmost = the hop closest to our edge; leftmost is client-controlled.
    const last = parts[parts.length - 1];
    if (last) return last;
  }

  return UNKNOWN_IP_BUCKET;
}

function normalize(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Strip an optional IPv6 zone or port suffix noise but keep the address.
  return trimmed;
}
