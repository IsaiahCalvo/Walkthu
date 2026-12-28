"use server";

// Share > Invite by email (#645). Only someone who manages the walk (the
// personal owner, or a Company owner or admin) sees or changes its invites.
// Removing an invite marks it removed; the row stays, so nothing is lost.
// An invite nobody has opened ends 7 days after it was last sent.

import { mapPeopleRows, type CommentPerson } from "@/lib/annotation-comments";
import { requireUser } from "@/lib/auth";
import { sendSuiteMail } from "@/lib/suite-mail";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  INVITE_ROW_COLUMNS,
  inviteExpiryFrom,
  inviteFromRow,
  cleanInviteMessage,
  inviteRoleLabel,
  isInviteRole,
  isValidInviteEmail,
  normalizeInviteEmail,
  resendWaitMs,
  type WalkthroughInvite,
  type WalkthroughInviteRole,
  type WalkthroughInviteRow,
  type WalkthroughOwner,
} from "@/lib/walkthrough-invites";
import { createClient } from "@/utils/supabase/server";
import { publicAppUrl } from "@/lib/public-app-url";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Fail = { ok: false; reason: string };

export type ListWalkthroughInvitesResult =
  { ok: true; invites: WalkthroughInvite[]; owner: WalkthroughOwner } | Fail;

export type InviteToWalkthroughResult =
  | { ok: true; invite: WalkthroughInvite; emailSent: boolean; emailNote: string | null }
  | Fail;

export type ResendWalkthroughInviteResult =
  { ok: true; invite: WalkthroughInvite } | Fail;

export type WalkthroughInviteChangeResult =
  { ok: true; invite: WalkthroughInvite } | Fail;

export type RemoveWalkthroughInviteResult = { ok: true } | Fail;

const NOT_FOUND: Fail = { ok: false, reason: "Walkthrough not found." };
const INVITE_GONE: Fail = { ok: false, reason: "That invite was removed." };

async function managed(supabase: Supabase, userId: string, walkthroughId: string) {
  if (!walkthroughId) return null;
  return authorizeWalkthroughAction({
    supabase,
    userId,
    walkthroughId,
    permission: "manage",
  });
}

/** When the owner (key "") and each person who joined (key = invite id) last
 * opened the walk, or null when the database can't say. */
async function lastOpens(supabase: Supabase, walkthroughId: string): Promise<Map<string, string> | null> {
  try {
    const { data, error } = await supabase.rpc("walkthrough_member_activity", { p_walkthrough_id: walkthroughId });
    if (error || !Array.isArray(data)) return null;
    return new Map(
      (data as { share_id: string | null; last_opened_at: string }[]).map((row) => [row.share_id ?? "", row.last_opened_at]),
    );
  } catch {
    return null;
  }
}

/** Names of the people on the walk, by account. Empty when they can't be read. */
async function namesOnWalk(supabase: Supabase, walkthroughId: string): Promise<Map<string, CommentPerson>> {
  try {
    const { data } = await supabase.rpc("annotation_comment_people", { p_walkthrough_id: walkthroughId });
    return new Map(mapPeopleRows(data).map((person) => [person.id, person]));
  } catch {
    return new Map();
  }
}

/** Joining is itself an open, and older ones were not kept. */
function withLastOpened(invite: WalkthroughInvite, opens: Map<string, string> | null): WalkthroughInvite {
  if (!opens || invite.state !== "joined") return invite;
  return { ...invite, lastOpenedAt: opens.get(invite.id) ?? invite.joinedAt };
}

export async function listWalkthroughInvitesAction(input: {
  walkthroughId: string;
}): Promise<ListWalkthroughInvitesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await managed(supabase, user.id, input.walkthroughId);
  if (!access) return NOT_FOUND;

  const [{ data, error }, opens, people] = await Promise.all([
    supabase
      .from("walkthrough_shares")
      .select(INVITE_ROW_COLUMNS)
      .eq("walkthrough_id", access.walkthroughId)
      .is("revoked_at", null)
      .order("created_at", { ascending: true }),
    lastOpens(supabase, access.walkthroughId),
    namesOnWalk(supabase, access.walkthroughId),
  ]);
  if (error) {
    console.warn("[invites:list] failed", error.message);
    return { ok: false, reason: "Couldn't load invites. Try again." };
  }
  return {
    ok: true,
    invites: ((data as WalkthroughInviteRow[] | null) ?? []).map((row) => {
      const invite = withLastOpened(inviteFromRow(row), opens);
      return invite.userId ? { ...invite, name: people.get(invite.userId)?.name ?? null } : invite;
    }),
    owner: {
      ...(access.ownerId === user.id
        ? { id: user.id, name: user.displayName, email: user.email, you: true }
        : {
            id: access.ownerId,
            name: people.get(access.ownerId)?.name ?? null,
            email: people.get(access.ownerId)?.email ?? null,
            you: false,
          }),
      ...(opens ? { lastOpenedAt: opens.get("") ?? null } : {}),
    },
  };
}

export async function inviteToWalkthroughAction(input: {
  walkthroughId: string;
  email: string;
  role: WalkthroughInviteRole;
  /** The inviter's own note, shown in the email (Survey's Message box). */
  message?: string;
}): Promise<InviteToWalkthroughResult> {
  const user = await requireUser();
  const email = normalizeInviteEmail(String(input.email ?? ""));
  if (!isValidInviteEmail(email)) {
    return { ok: false, reason: "Enter a full email address, like name@example.com." };
  }
  if (!isInviteRole(input.role)) return { ok: false, reason: "Pick Viewer or Editor." };
  if (user.email && normalizeInviteEmail(user.email) === email) {
    return { ok: false, reason: "That's your own email. You already have this walk." };
  }

  const supabase = await createClient();
  const access = await managed(supabase, user.id, input.walkthroughId);
  if (!access) return NOT_FOUND;

  const { data: rows, error: lookupError } = await supabase
    .from("walkthrough_shares")
    .select(`${INVITE_ROW_COLUMNS}, revoked_at`)
    .eq("walkthrough_id", access.walkthroughId);
  if (lookupError) {
    console.warn("[invites:create] lookup failed", lookupError.message);
    return { ok: false, reason: "Couldn't send the invite. Try again." };
  }
  type Row = WalkthroughInviteRow & { revoked_at: string | null };
  const existing = ((rows as Row[] | null) ?? []).find(
    (row) => normalizeInviteEmail(row.invitee_email) === email,
  );
  if (existing && !existing.revoked_at) {
    return { ok: false, reason: `${email} is already invited. Press Resend invite to email them again.` };
  }

  const write = existing
    ? supabase
        .from("walkthrough_shares")
        .update({
          role: input.role,
          revoked_at: null,
          // A new invite to the same person: unopened again, with 7 days.
          accepted_at: null,
          invitee_user_id: null,
          expires_at: inviteExpiryFrom(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select(INVITE_ROW_COLUMNS)
        .single()
    : supabase
        .from("walkthrough_shares")
        .insert({
          walkthrough_id: access.walkthroughId,
          owner_id: user.id,
          invitee_email: email,
          role: input.role,
          expires_at: inviteExpiryFrom(),
        })
        .select(INVITE_ROW_COLUMNS)
        .single();
  const { data: saved, error: writeError } = await write;
  if (writeError || !saved) {
    console.warn("[invites:create] write failed", writeError?.message);
    return { ok: false, reason: "Couldn't send the invite. Try again." };
  }

  const row = saved as WalkthroughInviteRow;
  const sent = await emailInvite(supabase, user, access.walkthroughId, row, cleanInviteMessage(input.message));
  return {
    ok: true,
    invite: inviteFromRow(sent.row),
    emailSent: sent.sent,
    emailNote: sent.sent
      ? null
      : `${email} can open the walk once they sign in with this email, but ${lowerFirst(sent.reason)}`,
  };
}

export async function resendWalkthroughInviteAction(input: {
  inviteId: string;
  /** The note typed with an invite whose first email didn't send. */
  message?: string;
}): Promise<ResendWalkthroughInviteResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const loaded = await loadManagedInvite(supabase, user.id, input.inviteId);
  if (!loaded.ok) return loaded;

  const wait = resendWaitMs(loaded.row.last_sent_at);
  if (wait > 0) {
    return {
      ok: false,
      reason: `Sent a moment ago. You can resend in ${Math.ceil(wait / 1000)} seconds.`,
    };
  }
  const sent = await emailInvite(
    supabase, user, loaded.walkthroughId, loaded.row, cleanInviteMessage(input.message),
  );
  if (!sent.sent) return { ok: false, reason: sent.reason };
  return { ok: true, invite: inviteFromRow(sent.row) };
}

export async function changeWalkthroughInviteRoleAction(input: {
  inviteId: string;
  role: WalkthroughInviteRole;
}): Promise<WalkthroughInviteChangeResult> {
  const user = await requireUser();
  if (!isInviteRole(input.role)) return { ok: false, reason: "Pick Viewer or Editor." };
  const supabase = await createClient();
  const loaded = await loadManagedInvite(supabase, user.id, input.inviteId);
  if (!loaded.ok) return loaded;

  const { data, error } = await supabase
    .from("walkthrough_shares")
    .update({ role: input.role, updated_at: new Date().toISOString() })
    .eq("id", loaded.row.id)
    .is("revoked_at", null)
    .select(INVITE_ROW_COLUMNS)
    .maybeSingle();
  if (error) return { ok: false, reason: "Couldn't change the access. Try again." };
  if (!data) return INVITE_GONE;
  return { ok: true, invite: inviteFromRow(data as WalkthroughInviteRow) };
}

export async function removeWalkthroughInviteAction(input: {
  inviteId: string;
}): Promise<RemoveWalkthroughInviteResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const loaded = await loadManagedInvite(supabase, user.id, input.inviteId);
  if (!loaded.ok) return loaded;

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("walkthrough_shares")
    .update({ revoked_at: now, updated_at: now })
    .eq("id", loaded.row.id);
  if (error) return { ok: false, reason: "Couldn't remove the invite. Try again." };
  return { ok: true };
}

async function loadManagedInvite(
  supabase: Supabase,
  userId: string,
  inviteId: string,
): Promise<{ ok: true; row: WalkthroughInviteRow; walkthroughId: string } | Fail> {
  if (!inviteId) return INVITE_GONE;
  const { data, error } = await supabase
    .from("walkthrough_shares")
    .select(`${INVITE_ROW_COLUMNS}, walkthrough_id, revoked_at`)
    .eq("id", inviteId)
    .maybeSingle();
  const row = data as (WalkthroughInviteRow & { walkthrough_id: string; revoked_at: string | null }) | null;
  if (error || !row || row.revoked_at) return INVITE_GONE;
  const access = await managed(supabase, userId, row.walkthrough_id);
  if (!access) return INVITE_GONE;
  return { ok: true, row, walkthroughId: access.walkthroughId };
}

async function emailInvite(
  supabase: Supabase,
  user: { email: string | null; displayName: string | null },
  walkthroughId: string,
  row: WalkthroughInviteRow,
  message = "",
): Promise<{ sent: true; row: WalkthroughInviteRow } | { sent: false; reason: string; row: WalkthroughInviteRow }> {
  const base = publicAppUrl();
  if (!base) return { sent: false, reason: "The app address isn't set up.", row };

  const { data: walk } = await supabase
    .from("walkthroughs")
    .select("name")
    .eq("id", walkthroughId)
    .maybeSingle();
  const walkthroughName = (walk as { name?: string | null } | null)?.name?.trim() || "a walk";
  const inviterName = user.displayName?.trim() || user.email || "Someone";
  const role = inviteRoleLabel(row.role === "editor" ? "editor" : "viewer");

  const result = await sendSuiteMail(supabase, {
    to: row.invitee_email,
    subject: `${inviterName} shared ${walkthroughName} with you on Walkthru`,
    template: "walkthru-invite",
    // Survey rebuilds the walk's name, access and link from this invite, and
    // only sends for someone who manages the walk.
    data: {
      inviteId: row.id,
      inviterName,
      walkthroughName,
      role,
      inviteUrl: `${base}/walkthroughs/${walkthroughId}`,
      ...(message ? { message } : {}),
    },
  });
  if (!result.sent) return { sent: false, reason: result.reason, row };

  const { data: updated } = await supabase
    .from("walkthrough_shares")
    .update({
      last_sent_at: new Date().toISOString(),
      send_count: (row.send_count ?? 0) + 1,
      // Each send gives an unopened invite 7 more days.
      ...(row.accepted_at ? {} : { expires_at: inviteExpiryFrom() }),
    })
    .eq("id", row.id)
    .select(INVITE_ROW_COLUMNS)
    .maybeSingle();
  return { sent: true, row: (updated as WalkthroughInviteRow | null) ?? row };
}

function lowerFirst(text: string): string {
  return text ? text[0].toLowerCase() + text.slice(1) : text;
}
