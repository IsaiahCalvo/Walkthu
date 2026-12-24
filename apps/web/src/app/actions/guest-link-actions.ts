"use server";

// Guest edit links (Nightly, flag "guest-edit-links"). The database
// functions check who may make, see and turn off links; these actions only
// shape the answers for the Share dialog.

import { requireUser } from "@/lib/auth";
import {
  DEFAULT_GUEST_LINK_EXPIRY,
  isGuestLinkExpiry,
  type GuestEditLinkRecord,
  type GuestLinkExpiry,
} from "@/lib/guest-links";
import { linksWithPassword, lockNewLink } from "@/lib/link-password-server";
import { isWebFeatureOn } from "@/lib/release-channel";
import { createClient } from "@/utils/supabase/server";

type Fail = { ok: false; reason: string };

const OFF: Fail = { ok: false, reason: "Guest edit links are not on in this version." };

type LinkRow = {
  id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  use_count: number;
};

type GuestRow = { link_id: string; display_name: string };

export async function listGuestEditLinksAction(input: {
  walkthroughId: string;
}): Promise<{ ok: true; links: GuestEditLinkRecord[] } | Fail> {
  if (!isWebFeatureOn("guest-edit-links")) return OFF;
  const user = await requireUser();
  if (user.isGuest) return { ok: false, reason: "Guests cannot share." };
  const supabase = await createClient();
  const [{ data: links, error }, { data: guests, error: guestsError }, locked] = await Promise.all([
    supabase
      .from("walkthrough_guest_links")
      .select("id,created_at,expires_at,revoked_at,last_used_at,use_count")
      .eq("walkthrough_id", input.walkthroughId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("walkthrough_guests")
      .select("link_id,display_name")
      .eq("walkthrough_id", input.walkthroughId)
      .order("joined_at", { ascending: true }),
    linksWithPassword(supabase, input.walkthroughId),
  ]);
  if (error || guestsError) return { ok: false, reason: "Could not load guest links." };
  const namesByLink = new Map<string, string[]>();
  for (const guest of (guests ?? []) as GuestRow[]) {
    const names = namesByLink.get(guest.link_id) ?? [];
    names.push(guest.display_name);
    namesByLink.set(guest.link_id, names);
  }
  return {
    ok: true,
    links: ((links ?? []) as LinkRow[]).map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      lastUsedAt: row.last_used_at,
      useCount: row.use_count,
      guests: namesByLink.get(row.id) ?? [],
      hasPassword: locked.has(row.id),
    })),
  };
}

export async function createGuestEditLinkAction(input: {
  walkthroughId: string;
  expiresIn?: GuestLinkExpiry;
  /** Optional: a guest types it before they are let in. */
  password?: string | null;
}): Promise<{ ok: true; link: GuestEditLinkRecord; token: string } | Fail> {
  if (!isWebFeatureOn("guest-edit-links")) return OFF;
  const expiresIn = input.expiresIn === undefined ? DEFAULT_GUEST_LINK_EXPIRY : input.expiresIn;
  if (!isGuestLinkExpiry(expiresIn)) return { ok: false, reason: "Pick how long the link works." };
  const user = await requireUser();
  if (user.isGuest) return { ok: false, reason: "Guests cannot share." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_walkthrough_guest_link", {
    p_walkthrough_id: input.walkthroughId,
    p_expires_in: expiresIn,
  });
  const row = (Array.isArray(data) ? data[0] : data) as
    | { id: string; token: string; expires_at: string }
    | null
    | undefined;
  if (error || !row) {
    if (error?.code === "22023") return { ok: false, reason: error.message };
    if (error?.code === "42501") return { ok: false, reason: "Only someone who can share this walkthrough can make a guest link." };
    return { ok: false, reason: "Could not make a guest link." };
  }
  if (input.password) {
    const locked = await lockNewLink(supabase, row.id, input.password, () =>
      supabase.rpc("revoke_walkthrough_guest_link", { p_link_id: row.id }));
    if (!locked.ok) return locked;
  }
  return {
    ok: true,
    token: row.token,
    link: {
      id: row.id,
      createdAt: new Date().toISOString(),
      expiresAt: row.expires_at,
      revokedAt: null,
      lastUsedAt: null,
      useCount: 0,
      guests: [],
      hasPassword: Boolean(input.password),
    },
  };
}

export async function revokeGuestEditLinkAction(input: {
  linkId: string;
}): Promise<{ ok: true } | Fail> {
  if (!isWebFeatureOn("guest-edit-links")) return OFF;
  const user = await requireUser();
  if (user.isGuest) return { ok: false, reason: "Guests cannot share." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_walkthrough_guest_link", { p_link_id: input.linkId });
  if (error) return { ok: false, reason: "Could not turn the link off." };
  return { ok: true };
}
