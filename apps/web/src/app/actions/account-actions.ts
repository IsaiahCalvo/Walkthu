"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { canUseCloudTranscription } from "@/lib/account-plan";
import {
  canManageWorkspace,
  canRemoveMember,
  createInviteToken,
  isValidInviteEmail,
  normalizeInviteEmail,
  normalizeOrganizationRole,
  resolveAcceptedOrganizationRole,
  seatAvailability,
  type OrganizationRole,
} from "@/lib/organizations";
import { sendCompanyInviteEmail } from "@/lib/company-invite-mail";
import {
  deletePreparedSupabaseAccount,
  type AccountDeletionResult,
} from "@/lib/account-deletion";

// ---------------------------------------------------------------------------
// Settings — display name + account preferences persist to Supabase Auth
// `user_metadata`. Cheaper than adding a profile table, and the fields are
// already shown on shares; reads come back via `getCurrentUserProfile`.
// ---------------------------------------------------------------------------

export type UpdateDisplayNameResult =
  | { ok: true; displayName: string }
  | { ok: false; reason: string };

export async function updateDisplayNameAction(
  rawDisplayName: string,
): Promise<UpdateDisplayNameResult> {
  await requireUser();
  const supabase = await createClient();
  const trimmed = (rawDisplayName ?? "").trim().slice(0, 80);
  const { data, error } = await supabase.auth.updateUser({
    data: { display_name: trimmed },
  });
  if (error) return { ok: false, reason: error.message };
  const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const value =
    typeof meta.display_name === "string" ? meta.display_name : trimmed;
  return { ok: true, displayName: value };
}

export type UpdateAccountSettingsInput = {
  /** Left out, the saved name stays. */
  displayName?: string;
  /**
   * Only the settings the form edits. The rest stay as saved, so a settings
   * page opened before a change in another tab cannot undo it (#565).
   */
  preferences: Partial<import("@/lib/user-preferences").UserPreferences>;
};

export type UpdateAccountSettingsResult =
  | {
      ok: true;
      displayName: string;
      preferences: import("@/lib/user-preferences").UserPreferences;
    }
  | { ok: false; reason: string };

export async function updateAccountSettingsAction(
  input: UpdateAccountSettingsInput,
): Promise<UpdateAccountSettingsResult> {
  const user = await requireUser();
  const { parseUserPreferences } = await import("@/lib/user-preferences");
  const supabase = await createClient();
  const trimmedName =
    typeof input.displayName === "string" ? input.displayName.trim().slice(0, 80) : null;
  const current = await supabase.auth.getUser();
  const savedPrefs = parseUserPreferences(
    (current.data.user?.user_metadata as Record<string, unknown> | undefined)?.preferences,
  );
  // Re-parse prefs server-side so a tampered client can't write garbage into
  // user_metadata (defensive — RLS doesn't apply to auth.user_metadata).
  const cleanPrefs = parseUserPreferences({ ...savedPrefs, ...(input.preferences ?? {}) });
  if (
    cleanPrefs.transcriptionMode === "cloud" &&
    !canUseCloudTranscription(user.accountPlan)
  ) {
    cleanPrefs.transcriptionMode = "auto";
  }
  // Stamp words are edited from the stamp picker, not this form: keep the
  // saved list so a settings page opened earlier cannot wipe new words.
  cleanPrefs.customStamps = savedPrefs.customStamps;
  const { data, error } = await supabase.auth.updateUser({
    data:
      trimmedName === null
        ? { preferences: cleanPrefs }
        : { display_name: trimmedName, preferences: cleanPrefs },
  });
  if (error) return { ok: false, reason: error.message };
  const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const savedName =
    typeof meta.display_name === "string" ? meta.display_name : (trimmedName ?? "");
  return { ok: true, displayName: savedName, preferences: parseUserPreferences(meta.preferences) };
}

export type SaveCustomStampsResult =
  | { ok: true; preferences: import("@/lib/user-preferences").UserPreferences }
  | { ok: false; reason: string };

/** Saves the user's own stamp words, keeping every other preference. */
export async function saveCustomStampsAction(words: unknown): Promise<SaveCustomStampsResult> {
  await requireUser();
  const { normalizeCustomStamps, parseUserPreferences } = await import("@/lib/user-preferences");
  const supabase = await createClient();
  const current = await supabase.auth.getUser();
  if (current.error || !current.data.user) return { ok: false, reason: "Sign in again to save stamps." };
  const meta = (current.data.user.user_metadata ?? {}) as Record<string, unknown>;
  const preferences = {
    ...parseUserPreferences(meta.preferences),
    customStamps: normalizeCustomStamps(words),
  };
  const { data, error } = await supabase.auth.updateUser({ data: { preferences } });
  if (error) return { ok: false, reason: error.message };
  const saved = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  return { ok: true, preferences: parseUserPreferences(saved.preferences) };
}

export async function deleteAccountAction(input: {
  confirmation: string;
}): Promise<AccountDeletionResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const verifiedEmail = data.user?.email?.trim().toLowerCase() ?? "";
  const confirmation =
    typeof input?.confirmation === "string"
      ? input.confirmation.trim().toLowerCase()
      : "";
  if (
    error ||
    data.user?.id !== user.id ||
    !verifiedEmail ||
    confirmation !== verifiedEmail
  ) {
    return {
      ok: false,
      reason: "Confirm account deletion with your full email address.",
    };
  }
  const admin = createSupabaseAdminClient();
  const result = await deletePreparedSupabaseAccount({
    admin,
    userId: user.id,
  });
  if (result.ok) {
    const { error: signOutError } = await supabase.auth.signOut({
      scope: "local",
    });
    if (signOutError) {
      console.error(
        "[account-deletion] local session cleanup failed after deletion",
        { userId: user.id },
      );
    }
  }
  return result;
}

export type InviteOrganizationMemberResult =
  | {
      ok: true;
      inviteUrl: string;
      email: string;
      emailSent: boolean;
      emailReason?: string;
    }
  | { ok: false; reason: string };

async function requireOrganizationRole(input: {
  organizationId: string;
  userId: string;
}): Promise<
  | { ok: true; role: OrganizationRole }
  | { ok: false; reason: string; status?: number }
> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role,status")
    .eq("organization_id", input.organizationId)
    .eq("user_id", input.userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) return { ok: false, reason: error.message, status: 500 };
  if (!data) return { ok: false, reason: "Workspace not found.", status: 404 };
  return { ok: true, role: normalizeOrganizationRole(data.role) };
}

async function assertOrganizationSeatAvailable(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  organizationId: string,
  options?: { excludeInviteId?: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  let pendingInvitesQuery = supabase
    .from("organization_invites")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("status", "pending");
  if (options?.excludeInviteId) {
    pendingInvitesQuery = pendingInvitesQuery.neq(
      "id",
      options.excludeInviteId,
    );
  }
  const [
    { data: organization, error: orgErr },
    { count: activeMembers, error: memberErr },
    { count: pendingInvites, error: inviteErr },
  ] = await Promise.all([
    supabase
      .from("organizations")
      .select("seat_count")
      .eq("id", organizationId)
      .maybeSingle(),
    supabase
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("status", "active"),
    pendingInvitesQuery,
  ]);
  if (orgErr) return { ok: false, reason: orgErr.message };
  if (memberErr) return { ok: false, reason: memberErr.message };
  if (inviteErr) return { ok: false, reason: inviteErr.message };
  const seats = seatAvailability({
    activeMembers: activeMembers ?? 0,
    pendingInvites: pendingInvites ?? 0,
    paidSeats: organization?.seat_count ?? 0,
  });
  if (!seats.hasOpenSeat) {
    return {
      ok: false,
      reason: "No open Enterprise seats. Add seats in billing before inviting another user.",
    };
  }
  return { ok: true };
}

export async function inviteOrganizationMemberAction(input: {
  organizationId: string;
  email: string;
  role: "admin" | "member";
}): Promise<InviteOrganizationMemberResult> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  if (!canManageWorkspace(actor.role)) {
    return { ok: false, reason: "Only workspace owners and admins can invite users." };
  }

  const email = normalizeInviteEmail(input.email);
  if (!isValidInviteEmail(email)) return { ok: false, reason: "Enter a valid email." };

  const supabase = createSupabaseAdminClient();
  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", input.organizationId)
    .maybeSingle();
  if (organizationError) return { ok: false, reason: organizationError.message };
  if (!organization) return { ok: false, reason: "Workspace not found." };

  if (user.email && normalizeInviteEmail(user.email) === email) {
    return {
      ok: false,
      reason: "That email is already a member of this workspace.",
    };
  }
  const { data: activeMembers, error: activeMembersError } = await supabase
    .from("organization_members")
    .select("id,email")
    .eq("organization_id", input.organizationId)
    .eq("status", "active");
  if (activeMembersError) {
    return { ok: false, reason: activeMembersError.message };
  }
  const alreadyMember = (
    (activeMembers as Array<{ id: string; email: string | null }> | null) ?? []
  ).some(
    (member) =>
      typeof member.email === "string" &&
      normalizeInviteEmail(member.email) === email,
  );
  if (alreadyMember) {
    return {
      ok: false,
      reason: "That email is already a member of this workspace.",
    };
  }

  const seatCheck = await assertOrganizationSeatAvailable(supabase, input.organizationId);
  if (!seatCheck.ok) return seatCheck;

  const token = createInviteToken();
  const { data: inviteRow, error } = await supabase.from("organization_invites").upsert(
    {
      organization_id: input.organizationId,
      invited_email: email,
      role: input.role === "admin" ? "admin" : "member",
      token,
      status: "pending",
      invited_by: user.id,
      accepted_by: null,
      accepted_at: null,
      expires_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,invited_email" },
  ).select("id").maybeSingle();
  if (error) return { ok: false, reason: error.message };
  const invitePath = `/invites/${token}`;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const emailResult = await sendCompanyInviteEmail({
    inviteId: typeof inviteRow?.id === "string" ? inviteRow.id : null,
    to: email,
    organizationName: organization.name,
    inviteUrl: `${appUrl}${invitePath}`,
    inviterName: user.displayName?.trim() || user.email || "Someone",
    role: input.role === "admin" ? "an admin" : "a member",
  });
  revalidatePath("/");
  return {
    ok: true,
    email,
    inviteUrl: invitePath,
    emailSent: emailResult.sent,
    emailReason: emailResult.sent ? undefined : emailResult.reason,
  };
}

export async function updateOrganizationMemberRoleAction(input: {
  organizationId: string;
  memberId: string;
  role: "admin" | "member";
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  if (!canManageWorkspace(actor.role)) {
    return { ok: false, reason: "Only workspace owners and admins can change roles." };
  }
  const supabase = createSupabaseAdminClient();
  const { data: target, error: targetErr } = await supabase
    .from("organization_members")
    .select("role")
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  if (targetErr) return { ok: false, reason: targetErr.message };
  if (!target) return { ok: false, reason: "Member not found." };
  if (normalizeOrganizationRole(target.role) === "owner") {
    return { ok: false, reason: "The workspace owner role cannot be changed." };
  }
  const { error } = await supabase
    .from("organization_members")
    .update({ role: input.role, updated_at: new Date().toISOString() })
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId);
  if (error) return { ok: false, reason: error.message };
  revalidatePath("/");
  return { ok: true };
}

export async function removeOrganizationMemberAction(input: {
  organizationId: string;
  memberId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  const supabase = createSupabaseAdminClient();
  const { data: target, error: targetErr } = await supabase
    .from("organization_members")
    .select("role")
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  if (targetErr) return { ok: false, reason: targetErr.message };
  if (!target) return { ok: false, reason: "Member not found." };
  if (!canRemoveMember(actor.role, normalizeOrganizationRole(target.role))) {
    return { ok: false, reason: "This member cannot be removed." };
  }
  const { error } = await supabase
    .from("organization_members")
    .update({
      status: "removed",
      removed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId);
  if (error) return { ok: false, reason: error.message };
  revalidatePath("/");
  return { ok: true };
}

// Cancel a pending Company invite: its link stops working at once. The row
// stays, marked revoked, so nothing is lost and the email can be invited
// again later.
export async function cancelOrganizationInviteAction(input: {
  organizationId: string;
  inviteId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  if (!canManageWorkspace(actor.role)) {
    return { ok: false, reason: "Only workspace owners and admins can cancel invites." };
  }
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("organization_invites")
    .update({ status: "revoked", updated_at: new Date().toISOString() })
    .eq("id", input.inviteId)
    .eq("organization_id", input.organizationId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, reason: error.message };
  if (!data) return { ok: false, reason: "That invite was already used or cancelled." };
  revalidatePath("/");
  return { ok: true };
}

export async function acceptOrganizationInviteAction(
  token: string,
): Promise<{ ok: true; organizationName: string } | { ok: false; reason: string }> {
  const user = await requireUser();
  if (!user.email) return { ok: false, reason: "Your account needs an email address." };
  const supabase = createSupabaseAdminClient();
  const { data: invite, error: inviteErr } = await supabase
    .from("organization_invites")
    .select("id,organization_id,invited_email,role,status,expires_at,organizations(name)")
    .eq("token", token)
    .maybeSingle();
  if (inviteErr) return { ok: false, reason: inviteErr.message };
  if (!invite || invite.status !== "pending") {
    return { ok: false, reason: "This invite is no longer available." };
  }
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    await supabase
      .from("organization_invites")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", invite.id);
    return { ok: false, reason: "This invite has expired." };
  }
  if (normalizeInviteEmail(invite.invited_email) !== normalizeInviteEmail(user.email)) {
    return { ok: false, reason: "This invite was sent to a different email." };
  }

  const { data: existingMember, error: existingMemberErr } = await supabase
    .from("organization_members")
    .select("id,role,status")
    .eq("organization_id", invite.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (existingMemberErr) return { ok: false, reason: existingMemberErr.message };

  const invitedRole: Exclude<OrganizationRole, "owner"> =
    invite.role === "admin" ? "admin" : "member";
  const isActiveMember = existingMember?.status === "active";
  const existingRole = existingMember
    ? normalizeOrganizationRole(existingMember.role)
    : null;
  const nextRole = isActiveMember
    ? resolveAcceptedOrganizationRole(existingRole, invitedRole)
    : existingRole === "owner"
      ? "owner"
      : invitedRole;

  if (!isActiveMember) {
    const seatCheck = await assertOrganizationSeatAvailable(
      supabase,
      invite.organization_id,
      { excludeInviteId: invite.id },
    );
    if (!seatCheck.ok) return seatCheck;
  }

  const now = new Date().toISOString();
  if (isActiveMember) {
    if (nextRole !== existingRole) {
      const { error: memberErr } = await supabase
        .from("organization_members")
        .update({
          role: nextRole,
          email: user.email,
          updated_at: now,
        })
        .eq("id", existingMember.id)
        .eq("organization_id", invite.organization_id);
      if (memberErr) return { ok: false, reason: memberErr.message };
    }
  } else {
    const { error: memberErr } = await supabase.from("organization_members").upsert(
      {
        organization_id: invite.organization_id,
        user_id: user.id,
        email: user.email,
        role: nextRole,
        status: "active",
        joined_at: now,
        removed_at: null,
        updated_at: now,
      },
      { onConflict: "organization_id,user_id" },
    );
    if (memberErr) return { ok: false, reason: memberErr.message };
  }

  const { error: inviteUpdateErr } = await supabase
    .from("organization_invites")
    .update({
      status: "accepted",
      accepted_by: user.id,
      accepted_at: now,
      updated_at: now,
    })
    .eq("id", invite.id);
  if (inviteUpdateErr) return { ok: false, reason: inviteUpdateErr.message };
  revalidatePath("/");
  const organization = Array.isArray(invite.organizations)
    ? invite.organizations[0]
    : invite.organizations;
  return { ok: true, organizationName: organization?.name ?? "workspace" };
}
