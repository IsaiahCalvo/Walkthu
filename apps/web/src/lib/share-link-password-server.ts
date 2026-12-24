// The password on a view link. A viewer has no account, so Walkthru's server
// asks the database, and keeps the proof of the right password in the viewer's
// own cookie: each read of the walk and its files hands it back.

import { hashShareToken } from "@/lib/share-links-server";
import { isLinkPasswordStatus, isMissingFunction, type LinkPasswordStatus } from "@/lib/link-password";
import { MAX_SHARE_LINK_EXPIRY_MS } from "@/lib/share-links";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export function sharePassCookieName(token: string): string {
  return `wt_share_${hashShareToken(token).slice(0, 16)}`;
}

function sharePass(token: string, cookieHeader: string | null | undefined): string | null {
  const name = `${sharePassCookieName(token)}=`;
  const found = (cookieHeader ?? "").split(/;\s*/).find((part) => part.startsWith(name));
  const pass = found?.slice(name.length) ?? "";
  return /^[0-9a-f]{64}$/.test(pass) ? pass : null;
}

/** Whether this viewer may read the link's walk. "unknown" when the database can't say: then no. */
export async function openShareLink(
  token: string,
  input: { cookieHeader?: string | null; password?: string; visitor?: string },
): Promise<{ status: LinkPasswordStatus | "unknown"; pass?: string }> {
  const { data, error } = await createSupabaseAdminClient().rpc("open_share_link", {
    p_token: token,
    p_password: input.password ?? null,
    p_pass: sharePass(token, input.cookieHeader),
    p_visitor: input.visitor ?? null,
  });
  if (error) return { status: isMissingFunction(error) ? "ok" : "unknown" };
  const answer = data as { status?: unknown; pass?: unknown } | null;
  if (!isLinkPasswordStatus(answer?.status)) return { status: "unknown" };
  return { status: answer.status, pass: typeof answer.pass === "string" ? answer.pass : undefined };
}

export function sharePassCookie(token: string, pass: string, secure: boolean): string {
  const seconds = Math.floor(MAX_SHARE_LINK_EXPIRY_MS / 1000);
  return `${sharePassCookieName(token)}=${pass}; Path=/api; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
