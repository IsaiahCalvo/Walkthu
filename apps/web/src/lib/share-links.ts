// SHARE-01 / SHARE-02 — Public share link helpers.
//
// Token generation: 32-char URL-safe random (24 bytes base64url ⇒ 32 chars).
// Tokens are unguessable but NOT auth-bound — anyone with the link is in.
//
// Expiry policy: '7d' | '30d' | { customExpiresAt } | 'never'. Translated to
// an absolute timestamptz here so the DB sees a single column.
//
// Resolution: thin wrapper around the SECURITY DEFINER `resolve_share_link`
// RPC defined in supabase/migrations/20260430210000_share_links.sql.

import { randomBytes } from "node:crypto";
import { createClient } from "@/utils/supabase/server";

export const SHARE_TOKEN_BYTES = 24;
export const SHARE_TOKEN_LENGTH = 32;

export function generateShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url");
}

export type ExpiryPolicy =
  | "7d"
  | "30d"
  | "never"
  | { customExpiresAt: string };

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

/**
 * Resolves a public share link token to its walkthrough_id via the
 * SECURITY DEFINER `resolve_share_link` RPC. Returns null on miss / expired
 * / revoked. Increments view_count + stamps last_viewed_at as a side effect.
 */
export async function resolveShareLink(
  token: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resolve_share_link", {
    p_token: token,
  });
  if (error) {
    console.warn("[share:public-resolve-error]", {
      tokenPrefix: token.slice(0, 8),
      message: error.message,
    });
    return null;
  }
  // RPC returns a uuid scalar OR null.
  if (typeof data === "string" && data.length > 0) return data;
  return null;
}
