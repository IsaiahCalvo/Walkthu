"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ExpiryPolicy, expiryPolicyToTimestamp } from "@/lib/share-links";
import { generateShareToken } from "@/lib/share-links-server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

export type GenerateReadOnlyShareLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export async function generateReadOnlyShareLinkAction(input: {
  walkthroughId: string;
}): Promise<GenerateReadOnlyShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, reason: "Walkthrough not found." };
  }

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!base) {
    return { ok: false, reason: "App URL not configured." };
  }

  const url = `${base}/walkthroughs/${input.walkthroughId}`;
  return { ok: true, url };
}

export async function inviteViewerAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const inviteeEmail = String(formData.get("inviteeEmail") ?? "").trim();

  if (!inviteeEmail) {
    redirect(`/walkthroughs/${walkthroughId}?error=Email%20is%20required`);
  }

  const { error } = await supabase.from("walkthrough_shares").upsert(
    {
      walkthrough_id: walkthroughId,
      owner_id: user.id,
      invitee_email: inviteeEmail,
      role: "viewer",
      revoked_at: null,
    },
    { onConflict: "walkthrough_id,invitee_email" },
  );

  if (error) {
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

// ---------------------------------------------------------------------------
// SHARE-01 / SHARE-02 — Public share links with expiry.
//
// These three actions manage the `share_links` table created in
// supabase/migrations/20260430210000_share_links.sql. Owner-only via
// requireUser() + ownership check on the walkthrough. Tokens are minted
// server-side (24 random bytes → 32-char base64url) so they never leave the
// server logic without being persisted.
//
// Diagnostic seams `[share:link-created]` / `[share:link-revoked]` per
// memory/feedback_debug_when_asking_test.md. Token logged is masked
// (first 8 chars + "...") so a transcript paste doesn't leak the secret.
// Stripped at next phase close.
// ---------------------------------------------------------------------------

export type ShareLinkRecord = {
  id: string;
  walkthroughId: string;
  token: string;
  url: string;
  expiresAt: string | null;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
};

export type CreateShareLinkInput = {
  walkthroughId: string;
  expiryPolicy: ExpiryPolicy;
};
export type CreateShareLinkResult =
  | { ok: true; link: ShareLinkRecord }
  | { ok: false; reason: string };

function shareLinkUrl(token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  // Trim trailing slash so we don't produce double-slash links.
  const trimmed = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${trimmed}/shared/${token}`;
}

export async function createShareLinkAction(
  input: CreateShareLinkInput,
): Promise<CreateShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Ownership check.
  const { data: wt, error: wtErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (wtErr || !wt) {
    return { ok: false, reason: "Walkthrough not found." };
  }

  const expiresAt = expiryPolicyToTimestamp(input.expiryPolicy);
  // 'never' → null. Custom policies that fail to parse also return null —
  // distinguish with a typeof check on the input itself.
  if (
    typeof input.expiryPolicy === "object" &&
    input.expiryPolicy !== null &&
    "customExpiresAt" in input.expiryPolicy &&
    expiresAt === null
  ) {
    return { ok: false, reason: "Custom expiry must be a future date." };
  }

  const token = generateShareToken();

  const { data, error } = await supabase
    .from("share_links")
    .insert({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      token,
      expires_at: expiresAt,
    })
    .select("id, walkthrough_id, token, expires_at, revoked_at, view_count, last_viewed_at, created_at")
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Could not create link." };
  }

  console.log("[share:link-created]", {
    walkthroughId: input.walkthroughId,
    shareLinkId: data.id,
    tokenPrefix: token.slice(0, 8) + "...",
    expiresAt,
  });

  return {
    ok: true,
    link: {
      id: data.id,
      walkthroughId: data.walkthrough_id,
      token: data.token,
      url: shareLinkUrl(data.token),
      expiresAt: data.expires_at,
      revokedAt: data.revoked_at,
      viewCount: data.view_count,
      lastViewedAt: data.last_viewed_at,
      createdAt: data.created_at,
    },
  };
}

export type ListShareLinksInput = { walkthroughId: string };
export type ListShareLinksResult =
  | { ok: true; active: ShareLinkRecord[]; revoked: ShareLinkRecord[] }
  | { ok: false; reason: string };

export async function listShareLinksAction(
  input: ListShareLinksInput,
): Promise<ListShareLinksResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("share_links")
    .select(
      "id, walkthrough_id, token, expires_at, revoked_at, view_count, last_viewed_at, created_at",
    )
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return { ok: false, reason: error.message };
  }

  const now = Date.now();
  type Row = {
    id: string;
    walkthrough_id: string;
    token: string;
    expires_at: string | null;
    revoked_at: string | null;
    view_count: number;
    last_viewed_at: string | null;
    created_at: string;
  };
  const map = (row: Row): ShareLinkRecord => ({
    id: row.id,
    walkthroughId: row.walkthrough_id,
    token: row.token,
    url: shareLinkUrl(row.token),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    viewCount: row.view_count,
    lastViewedAt: row.last_viewed_at,
    createdAt: row.created_at,
  });

  const active: ShareLinkRecord[] = [];
  const revoked: ShareLinkRecord[] = [];
  for (const r of (data as Row[] | null) ?? []) {
    const isExpired =
      r.expires_at !== null && Date.parse(r.expires_at) <= now;
    if (r.revoked_at !== null || isExpired) {
      revoked.push(map(r));
    } else {
      active.push(map(r));
    }
  }
  return { ok: true, active, revoked };
}

export type RevokeShareLinkInput = { shareLinkId: string };
export type RevokeShareLinkResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function revokeShareLinkAction(
  input: RevokeShareLinkInput,
): Promise<RevokeShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.shareLinkId) {
    return { ok: false, reason: "Missing share link reference." };
  }

  // Ownership-scoped update — the WHERE clause enforces the owner check
  // (RLS policy `share_links_owner_all` already does the same, but a clean
  // 0-row update gives us a clear "not yours / doesn't exist" message).
  const { data, error } = await supabase
    .from("share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", input.shareLinkId)
    .eq("owner_id", user.id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, reason: error.message };
  }
  if (!data) {
    return { ok: false, reason: "Share link not found or already revoked." };
  }

  console.log("[share:link-revoked]", { shareLinkId: data.id });
  return { ok: true };
}
