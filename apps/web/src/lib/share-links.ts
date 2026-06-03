// SHARE-01 / SHARE-02 — Public share link pure helpers (browser-safe).
//
// Server-only helpers (token generation, RPC resolution) live in
// `share-links-server.ts` so this file can be imported from client
// components without dragging `next/headers` into the browser bundle.

export type ExpiryPolicy =
  | "7d"
  | "30d"
  | "never"
  | { customExpiresAt: string };

export const MAX_SHARE_LINK_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

export function expiryPolicyToTimestamp(policy: ExpiryPolicy): string | null {
  if (policy === "never") return null;
  if (policy === "7d") {
    return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (policy === "30d") {
    return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  // Custom — caller passes a parseable ISO string. Validate cheaply.
  const t = Date.parse(policy.customExpiresAt);
  if (!Number.isFinite(t)) return null;
  if (t <= Date.now()) return null;
  if (t > Date.now() + MAX_SHARE_LINK_EXPIRY_MS) return null;
  return new Date(t).toISOString();
}

/**
 * Returns one of:
 *   - "Never expires"
 *   - "Expired"
 *   - "Expires in N days" / "Expires in N hours" / "Expires in N minutes"
 *
 * Pure function — input ISO string or null, output label. Asserted by
 * share-links.test.ts.
 */
export function formatExpiryLabel(
  expiresAt: string | Date | null,
  now: Date = new Date(),
): string {
  if (expiresAt === null) return "Never expires";
  const expiresMs =
    typeof expiresAt === "string" ? Date.parse(expiresAt) : expiresAt.getTime();
  if (!Number.isFinite(expiresMs)) return "Never expires";
  const deltaMs = expiresMs - now.getTime();
  if (deltaMs <= 0) return "Expired";
  const minutes = Math.floor(deltaMs / 60000);
  if (minutes < 60) {
    return `Expires in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Expires in ${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const days = Math.floor(hours / 24);
  return `Expires in ${days} day${days === 1 ? "" : "s"}`;
}
