"use server";

import { accountNameFromMetadata, accountNameMetadata } from "@/lib/account-name";
import { revalidatePath } from "next/cache";
import { getMonthlyCloudTranscriptionQuota } from "@/lib/cloud-transcription-quota";
import { getDailyCloudTranscriptionQuota, type PaidAiGuardSupabase } from "@/lib/paid-ai-guard";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { canUseCloudTranscription, planConfigFor, storageGbFor } from "@/lib/account-plan";
import { parseUsageBytes } from "@/lib/storage-quota";
import type { AccountUsage } from "@/lib/account-usage";
import {
  canManageWorkspace,
  canRemoveMember,
  createInviteToken,
  isValidInviteEmail,
  normalizeInviteEmail,
  normalizeOrganizationRole,
  seatAvailability,
  type OrganizationRole,
} from "@/lib/organizations";
import { sendCompanyInviteEmail } from "@/lib/company-invite-mail";
import {
  deleteSuiteAccount,
  type AccountDeletionResult,
} from "@/lib/account-deletion";
import { ACCOUNT_DELETION_NOT_TYPED, isAccountDeletionConfirmed } from "@/lib/account-deletion-words";
import { publicAppUrl } from "@/lib/public-app-url";
import { dbErrorReason } from "@/lib/db-error-reason";

// ---------------------------------------------------------------------------
// Settings — display name + account preferences persist to Supabase Auth
// `user_metadata`. Cheaper than adding a profile table, and the fields are
// already shown on shares; reads come back via `getCurrentUserProfile`.
// ---------------------------------------------------------------------------

/** The cloud minutes left, by whichever limit runs out first: the plan's month
 * or the last 24 hours. Free has 60 minutes a month, so "180 of 180 minutes
 * left" was more than the plan gives. */
export async function getCloudTranscriptionQuotaAction() {
  const user = await requireUser();
  if (!canUseCloudTranscription(user.accountPlan)) return null;
  const supabase = await createClient();
  const [day, month] = await Promise.all([
    getDailyCloudTranscriptionQuota({ supabase: supabase as unknown as PaidAiGuardSupabase, ownerId: user.id }),
    getMonthlyCloudTranscriptionQuota({ supabase, userId: user.id, billingPlanId: user.billingPlanId ?? "free" }),
  ]);
  if (!day.ok || (month && !month.ok)) return null;
  const byMonth = month !== null && month.availableSeconds <= day.availableSeconds;
  const quota = byMonth ? month : day;
  return {
    per: byMonth ? ("month" as const) : ("day" as const),
    remainingSeconds: Math.max(0, quota.availableSeconds),
    limitSeconds: quota.limitSeconds,
  };
}

/** What the account has used of its plan, counted the way the upload, template
 * and storage checks count it, so Usage never says other than they do. */
export async function getAccountUsageAction(): Promise<AccountUsage | null> {
  const user = await requireUser();
  const plan = user.accountPlan ?? "free";
  const limits = planConfigFor(plan);
  const storageGb = storageGbFor(plan, user.billingPlanId);
  const supabase = await createClient();
  const [documents, templates, storage] = await Promise.all([
    supabase
      .from("walkthroughs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .is("archived_at", null),
    supabase
      .from("templates")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .is("deleted_at", null),
    supabase.rpc("get_walkthrough_storage_usage_bytes"),
  ]);
  const error = documents.error ?? templates.error ?? storage.error;
  if (error) {
    console.error("[usage] count failed", { message: error.message });
    return null;
  }
  return {
    plan,
    documents: { used: documents.count ?? 0, limit: limits.activeWalkthroughLimit },
    templates: { used: templates.count ?? 0, limit: limits.templateLimit },
    storageBytes: {
      used: parseUsageBytes(storage.data),
      limit: storageGb === null ? null : storageGb * 1024 ** 3,
    },
  };
}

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
    data: accountNameMetadata(trimmed),
  });
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not save your name. Try again.") };
  const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const value = accountNameFromMetadata(meta) ?? trimmed;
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
  const { parseUserPreferences, preferencesFromMetadata } = await import("@/lib/user-preferences");
  const supabase = await createClient();
  const trimmedName =
    typeof input.displayName === "string" ? input.displayName.trim().slice(0, 80) : null;
  const current = await supabase.auth.getUser();
  const savedPrefs = preferencesFromMetadata(current.data.user?.user_metadata);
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
    data: {
      ...(trimmedName === null ? {} : accountNameMetadata(trimmedName)),
      preferences: cleanPrefs,
      // Survey reads this one too, so it has its own place on the account.
      ...(input.preferences?.shareExpiry ? { guest_link_expiry: cleanPrefs.shareExpiry } : {}),
    },
  });
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not save your settings. Try again.") };
  const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const savedName = accountNameFromMetadata(meta) ?? trimmedName ?? "";
  return { ok: true, displayName: savedName, preferences: preferencesFromMetadata(meta) };
}

export type SaveCustomStampsResult =
  | { ok: true; preferences: import("@/lib/user-preferences").UserPreferences }
  | { ok: false; reason: string };

/** Saves the user's own stamp words, keeping every other preference. */
export async function saveCustomStampsAction(words: unknown): Promise<SaveCustomStampsResult> {
  await requireUser();
  const { normalizeCustomStamps, preferencesFromMetadata } = await import("@/lib/user-preferences");
  const supabase = await createClient();
  const current = await supabase.auth.getUser();
  if (current.error || !current.data.user) return { ok: false, reason: "Sign in again to save stamps." };
  const meta = (current.data.user.user_metadata ?? {}) as Record<string, unknown>;
  const preferences = {
    ...preferencesFromMetadata(meta),
    customStamps: normalizeCustomStamps(words),
  };
  const { data, error } = await supabase.auth.updateUser({ data: { preferences } });
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not save your stamps. Try again.") };
  const saved = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  return { ok: true, preferences: preferencesFromMetadata(saved) };
}

export async function deleteAccountAction(input: {
  confirmation: string;
}): Promise<AccountDeletionResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (!isAccountDeletionConfirmed(input?.confirmation)) {
    return { ok: false, reason: ACCOUNT_DELETION_NOT_TYPED };
  }
  if (error || !data.user || data.user.id !== user.id) {
    return { ok: false, reason: "Sign in again, then delete your account." };
  }
  const { data: signIn } = await supabase.auth.getSession();
  if (!signIn.session) {
    return { ok: false, reason: "Sign in again, then delete your account." };
  }
  const result = await deleteSuiteAccount(signIn.session.access_token);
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
      /** True when a live pending invite was sent again (its link still works). */
      resent?: boolean;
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
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not check your workspace. Try again."), status: 500 };
  if (!data) return { ok: false, reason: "Workspace not found.", status: 404 };
  return { ok: true, role: normalizeOrganizationRole(data.role) };
}

async function assertOrganizationSeatAvailable(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  organizationId: string,
  options?: { excludeInviteId?: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  // An ended invite can't be accepted, so it holds no seat (invites retest
  // Dec 8): count only pending invites that haven't ended.
  let pendingInvitesQuery = supabase
    .from("organization_invites")
    .select("id,expires_at")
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
    { data: pendingInviteRows, error: inviteErr },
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
  const now = Date.now();
  const pendingInvites = (
    (pendingInviteRows as Array<{ expires_at: string | null }> | null) ?? []
  ).filter((row) => !row.expires_at || Date.parse(row.expires_at) > now).length;
  const seats = seatAvailability({
    activeMembers: activeMembers ?? 0,
    pendingInvites,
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
  if (!isValidInviteEmail(email)) {
    return { ok: false, reason: "Enter a full email address, like name@example.com." };
  }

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

  // Inviting an address that already has a live pending invite sends that
  // invite again: it keeps its token, so the link already emailed still
  // opens (invites retest Dec 8, W3). It doesn't take a second seat.
  const { data: existingInvite, error: existingInviteError } = await supabase
    .from("organization_invites")
    .select("id,token,status,expires_at")
    .eq("organization_id", input.organizationId)
    .eq("invited_email", email)
    .maybeSingle();
  if (existingInviteError) return { ok: false, reason: existingInviteError.message };
  const live = existingInvite as
    | { id: string; token: string | null; status: string; expires_at: string | null }
    | null;
  const stillOpen =
    live?.status === "pending" &&
    typeof live.token === "string" &&
    live.token.length > 0 &&
    (!live.expires_at || Date.parse(live.expires_at) > Date.now());

  const seatCheck = await assertOrganizationSeatAvailable(
    supabase,
    input.organizationId,
    stillOpen && live ? { excludeInviteId: live.id } : undefined,
  );
  if (!seatCheck.ok) return seatCheck;

  const token = stillOpen && live?.token ? live.token : createInviteToken();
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
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not make the invite. Try again.") };
  const invitePath = `/invites/${token}`;
  const appUrl = publicAppUrl() || "http://localhost:3000";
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
    resent: stillOpen,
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
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not change that role. Try again.") };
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
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not remove that person. Try again.") };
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
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not cancel that invite. Try again.") };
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
  const { data: identity, error: identityError } = await supabase.auth.admin.getUserById(user.id);
  // Not being able to look is not the person's email being unconfirmed (#1084).
  if (identityError || !identity?.user) {
    return { ok: false, reason: "Couldn't check your account. Try again in a moment." };
  }
  const confirmedEmail = identity.user.email_confirmed_at ? identity.user.email : null;
  if (!confirmedEmail) {
    return { ok: false, reason: "Confirm your email before accepting this invite." };
  }
  if (normalizeInviteEmail(confirmedEmail) !== normalizeInviteEmail(user.email)) {
    return { ok: false, reason: "Your account's email has changed. Sign out, sign in again, then accept." };
  }
  const { data: invite, error: inviteErr } = await supabase
    .from("organization_invites")
    .select("id,organization_id,invited_email,status,expires_at,organizations(name)")
    .eq("token", token)
    .maybeSingle();
  if (inviteErr) return { ok: false, reason: inviteErr.message };
  if (!invite || invite.status !== "pending") {
    return { ok: false, reason: "This invite is no longer available." };
  }
  const now = new Date().toISOString();
  if (new Date(invite.expires_at).getTime() <= Date.parse(now)) {
    await supabase
      .from("organization_invites")
      .update({ status: "expired", updated_at: now })
      .eq("id", invite.id)
      .eq("status", "pending")
      .lte("expires_at", now);
    return { ok: false, reason: "This invite has expired." };
  }
  if (normalizeInviteEmail(invite.invited_email) !== normalizeInviteEmail(user.email)) {
    return { ok: false, reason: "This invite was sent to a different email." };
  }

  const { data: existingMember, error: existingMemberErr } = await supabase
    .from("organization_members")
    .select("status")
    .eq("organization_id", invite.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (existingMemberErr) return { ok: false, reason: existingMemberErr.message };

  if (existingMember?.status !== "active") {
    const seatCheck = await assertOrganizationSeatAvailable(
      supabase,
      invite.organization_id,
      { excludeInviteId: invite.id },
    );
    if (!seatCheck.ok) return seatCheck;
  }

  const { data: accepted, error: acceptError } = await supabase.rpc("accept_organization_invite", {
    p_token: token,
    p_actor_id: user.id,
  });
  if (acceptError) return { ok: false, reason: acceptError.message };
  if (accepted !== true) return { ok: false, reason: "This invite is no longer available." };
  revalidatePath("/");
  const organization = Array.isArray(invite.organizations)
    ? invite.organizations[0]
    : invite.organizations;
  return { ok: true, organizationName: organization?.name ?? "workspace" };
}
