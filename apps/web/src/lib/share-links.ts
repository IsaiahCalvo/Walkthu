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
  // Custom: the app sends an exact instant (the end of the picked day on the
  // person's device). A bare "YYYY-MM-DD" from an older copy means the end of
  // that day, not its UTC midnight, which is already past for most of it (#646).
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(policy.customExpiresAt);
  const raw = dayOnly ? `${policy.customExpiresAt}T23:59:59.999Z` : policy.customExpiresAt;
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return null;
  const now = Date.now();
  if (t <= now || t > now + MAX_SHARE_LINK_EXPIRY_MS) return null;
  const expiresAt = new Date(t).toISOString();
  return dayOnly && expiresAt !== raw ? null : expiresAt;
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
  // Nearest, not rounded down: a 7-day link made a second ago said "6 days".
  const minutes = Math.max(1, Math.round(deltaMs / 60_000));
  if (minutes < 60) {
    return `Expires in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  const hours = Math.round(deltaMs / 3_600_000);
  if (hours < 24) {
    return `Expires in ${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const days = Math.round(deltaMs / 86_400_000);
  return `Expires in ${days} day${days === 1 ? "" : "s"}`;
}

/** Browser title for a public link: the walk's name, then the app. */
export function shareTitle(name: string | null | undefined, nightly: boolean): string {
  const app = nightly ? "Walkthru Nightly" : "Walkthru";
  const walk = name?.trim();
  return walk ? `${walk} · ${app}` : app;
}
