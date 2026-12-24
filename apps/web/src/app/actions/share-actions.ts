"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ExpiryPolicy, expiryPolicyToTimestamp } from "@/lib/share-links";
import {
  generateShareToken,
  hashShareToken,
  shareTokenPrefix,
} from "@/lib/share-links-server";
import { linksWithPassword, lockNewLink } from "@/lib/link-password-server";
import { requireUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { publicAppUrl } from "@/lib/public-app-url";

export type GenerateReadOnlyShareLinkResult =
  { ok: true; url: string } | { ok: false; reason: string };

type ShareActionSupabase = Awaited<ReturnType<typeof createClient>>;

async function assertCanManageWalkthroughSharing(input: {
  supabase: ShareActionSupabase;
  userId: string;
  walkthroughId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!input.walkthroughId) {
    return { ok: false, reason: "Missing walkthrough reference." };
  }

  const access = await authorizeWalkthroughAction({
    supabase: input.supabase,
    userId: input.userId,
    walkthroughId: input.walkthroughId,
    permission: "manage",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  return { ok: true };
}

export async function generateReadOnlyShareLinkAction(input: {
  walkthroughId: string;
}): Promise<GenerateReadOnlyShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "manage",
  });
  if (!access) {
    return { ok: false, reason: "Walkthrough not found." };
  }

  const base = publicAppUrl();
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

  const access = await assertCanManageWalkthroughSharing({
    supabase,
    userId: user.id,
    walkthroughId,
  });
  if (!access.ok) {
    redirect(
      `/walkthroughs/${walkthroughId}?error=${encodeURIComponent(access.reason)}`,
    );
  }

  const { data: existing, error: lookupError } = await supabase
    .from("walkthrough_shares")
    .select("id")
    .eq("walkthrough_id", walkthroughId)
    .eq("invitee_email", inviteeEmail)
    .maybeSingle();
  const { error } = lookupError
    ? { error: lookupError }
    : existing
      ? await supabase
          .from("walkthrough_shares")
          .update({ role: "viewer", revoked_at: null })
          .eq("id", existing.id)
      : await supabase.from("walkthrough_shares").insert({
          walkthrough_id: walkthroughId,
          owner_id: user.id,
          invitee_email: inviteeEmail,
          role: "viewer",
          revoked_at: null,
        });

  if (error) {
    redirect(
      `/walkthroughs/${walkthroughId}?error=Could%20not%20invite%20viewer`,
    );
  }

  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

// Share-link management is restricted to a personal owner or active
// organization owner/admin. Only a hash and short prefix are persisted.

export type ShareLinkRecord = {
  id: string;
  walkthroughId: string;
  token: string | null;
  tokenPrefix: string | null;
  url: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
  hasPassword?: boolean;
};

export type CreateShareLinkInput = {
  walkthroughId: string;
  /** Optional: a viewer types it before the walk opens. */
  password?: string | null;
  expiryPolicy: ExpiryPolicy;
};
export type CreateShareLinkResult =
  { ok: true; link: ShareLinkRecord } | { ok: false; reason: string };

function shareLinkUrl(token: string): string {
  return `${publicAppUrl()}/shared/${token}`;
}

export async function createShareLinkAction(
  input: CreateShareLinkInput,
): Promise<CreateShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const access = await assertCanManageWalkthroughSharing({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
  });
  if (!access.ok) return access;

  if (input.expiryPolicy === "never") {
    return { ok: false, reason: "Share links must expire within 30 days." };
  }

  const expiresAt = expiryPolicyToTimestamp(input.expiryPolicy);
  if (expiresAt === null) {
    return {
      ok: false,
      reason: "Expiry must be a future date within 30 days.",
    };
  }

  const token = generateShareToken();
  const tokenPrefix = shareTokenPrefix(token);

  const { data, error } = await supabase
    .from("share_links")
    .insert({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      token_hash: hashShareToken(token),
      token_prefix: tokenPrefix,
      expires_at: expiresAt,
    })
    .select(
      "id, walkthrough_id, token_prefix, expires_at, revoked_at, view_count, last_viewed_at, created_at",
    )
    .single();

  if (error || !data) {
    return { ok: false, reason: "Could not create link." };
  }
  if (input.password) {
    const locked = await lockNewLink(supabase, data.id, input.password, () =>
      supabase.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", data.id));
    if (!locked.ok) return locked;
  }

  console.log("[share:link-created]", {
    walkthroughId: input.walkthroughId,
    shareLinkId: data.id,
    tokenPrefix: tokenPrefix + "...",
    expiresAt,
  });

  return {
    ok: true,
    link: {
      id: data.id,
      walkthroughId: data.walkthrough_id,
      token,
      tokenPrefix,
      url: shareLinkUrl(token),
      expiresAt: data.expires_at,
      revokedAt: data.revoked_at,
      viewCount: data.view_count,
      lastViewedAt: data.last_viewed_at,
      createdAt: data.created_at,
      hasPassword: Boolean(input.password),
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

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "manage",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const { data, error } = await supabase
    .from("share_links")
    .select(
      "id, walkthrough_id, token_prefix, expires_at, revoked_at, view_count, last_viewed_at, created_at",
    )
    .eq("walkthrough_id", access.walkthroughId)
    .order("created_at", { ascending: false });

  if (error) {
    return { ok: false, reason: "Could not list share links." };
  }

  const now = Date.now();
  const locked = await linksWithPassword(supabase, access.walkthroughId);
  type Row = {
    id: string;
    walkthrough_id: string;
    token_prefix: string | null;
    expires_at: string | null;
    revoked_at: string | null;
    view_count: number;
    last_viewed_at: string | null;
    created_at: string;
  };
  const map = (row: Row): ShareLinkRecord => ({
    id: row.id,
    walkthroughId: row.walkthrough_id,
    token: null,
    tokenPrefix: row.token_prefix,
    url: null,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    viewCount: row.view_count,
    lastViewedAt: row.last_viewed_at,
    createdAt: row.created_at,
    hasPassword: locked.has(row.id),
  });

  const active: ShareLinkRecord[] = [];
  const revoked: ShareLinkRecord[] = [];
  for (const r of (data as Row[] | null) ?? []) {
    const isExpired = r.expires_at !== null && Date.parse(r.expires_at) <= now;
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
  { ok: true } | { ok: false; reason: string };

export async function revokeShareLinkAction(
  input: RevokeShareLinkInput,
): Promise<RevokeShareLinkResult> {
  const user = await requireUser();

  if (!input.shareLinkId) {
    return { ok: false, reason: "Missing share link reference." };
  }

  const supabase = await createClient();
  const { data: link, error: lookupError } = await supabase
    .from("share_links")
    .select("walkthrough_id")
    .eq("id", input.shareLinkId)
    .maybeSingle();
  if (lookupError || !link) {
    return { ok: false, reason: "Share link not found or already revoked." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: link.walkthrough_id,
    permission: "manage",
  });
  if (!access) {
    return { ok: false, reason: "Share link not found or already revoked." };
  }

  const { data, error } = await supabase
    .from("share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", input.shareLinkId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, reason: "Could not revoke share link." };
  }
  if (!data) {
    return { ok: false, reason: "Share link not found or already revoked." };
  }

  console.log("[share:link-revoked]", { shareLinkId: data.id });
  return { ok: true };
}
