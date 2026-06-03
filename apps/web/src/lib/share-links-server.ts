// SHARE-01 / SHARE-02 — Server-only share-link helpers.
//
// Split out from `share-links.ts` so client components (viewer-top-bar,
// share-modal) can import the pure helpers (formatExpiryLabel, expiry
// policy types) without dragging `next/headers` into the browser bundle.
// Anything in this file uses Node-only APIs or the server Supabase client
// and MUST stay server-side.

import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@/utils/supabase/server";

export const SHARE_TOKEN_BYTES = 24;
export const SHARE_TOKEN_LENGTH = 32;

export function generateShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url");
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function shareTokenPrefix(token: string): string {
  return token.slice(0, 8);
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
  if (typeof data === "string" && data.length > 0) return data;
  return null;
}
