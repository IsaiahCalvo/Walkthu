"use client";

import { createClient } from "@/utils/supabase/client";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import type { InviteResult } from "@/vendor/survey-home/home/inviteSendSummary.js";

// Project invites, team roles and the emails about them, over Survey's own
// tables and functions (projectInviteService.js, shareEmailService.js). The
// database decides who may: a refused change answers no row.

export type ProjectInvite = {
  id: string; token: string; role: string | null; intended_role: string | null; target_email: string | null;
  expires_at: string; created_at?: string; revoked_at: string | null; accepted_at: string | null;
};
export type TeamRole = "owner" | "editor" | "viewer";
export type InviteContext = { projectId: string; projectName: string; userId: string; inviterName: string };

const INVITE_DAYS = 7;
const INVITE_TIMEOUT_MS = 10_000;
const EMAIL_TIMEOUT_MS = 15_000;
const APP_ORIGIN = "https://survey.kalvoe.com";
const NOT_ALLOWED = "Only a project owner can change or remove people.";

const db = () => createClient().schema("public");

export const inviteUrl = (invite: { token: string }) => `${APP_ORIGIN}/invite/${encodeURIComponent(invite.token)}`;

/** The addresses in a typed list, each once. */
export function parseInviteEmails(text: string): string[] {
  const found = text.split(/[\s,;]+/).map((word) => word.trim().toLowerCase()).filter((word) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(word));
  return [...new Set(found)];
}

function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function listProjectInvites(projectId: string, signal: AbortSignal): Promise<ProjectInvite[]> {
  const { data, error } = await db().from("project_invites").select("*")
    .eq("project_id", projectId).order("created_at", { ascending: false }).abortSignal(signal);
  if (error) throw error;
  return (data ?? []) as ProjectInvite[];
}

function withDeadline<T>(work: Promise<T>, ms: number, abort: AbortController): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      abort.abort();
      reject(new Error("Timed out"));
    }, ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

type EmailResult = { sent: boolean; retryable: boolean; uncertain: boolean };

/** Sends the invite's email. Survey's function reads the address, the role
 * and the link from the invite itself. A lost answer counts as "not sure". */
async function emailInvite(token: string, context: InviteContext, message = ""): Promise<EmailResult> {
  const abort = new AbortController();
  try {
    const { data, error } = await withDeadline(createClient().functions.invoke("send-invite-email", {
      body: {
        token,
        displayName: context.projectName ? `the project "${context.projectName}"` : "a project",
        inviterName: context.inviterName || "A Survey user",
        ...(message ? { message } : {}),
      },
      signal: abort.signal,
    }), EMAIL_TIMEOUT_MS, abort);
    let answer = data as { sent?: boolean; retryable?: boolean; error?: string } | null;
    if (!error && answer?.sent === true) return { sent: true, retryable: false, uncertain: false };
    const response = (error as { context?: Response } | null)?.context;
    if (error && !answer && response?.clone) answer = await response.clone().json().catch(() => null);
    const status = Number(response?.status) || 0;
    const told = typeof answer?.retryable === "boolean";
    const uncertain = answer?.retryable === false || answer?.error === "Delivery outcome unknown"
      || Boolean(error && !told && (status === 0 || status >= 500));
    return { sent: false, retryable: !uncertain, uncertain };
  } catch {
    return { sent: false, retryable: false, uncertain: true };
  }
}

function emailFailure(action: string, email: EmailResult): string {
  return email.uncertain
    ? `${action}, but we couldn't confirm the email was sent.`
    : `${action}, but the email didn't send. Retry it from Manage team.`;
}

/** Makes one invite: for an address, with its email and a note in it, or a
 * link when `email` is null. */
export async function createProjectInvite(context: InviteContext, role: TeamRole, email: string | null, message = ""): Promise<InviteResult & { invite?: ProjectInvite }> {
  const abort = new AbortController();
  let invite: ProjectInvite;
  try {
    if (email) {
      const { data, error } = await withDeadline(Promise.resolve(db().from("project_invites").select("id")
        .eq("project_id", context.projectId).eq("target_email", email).is("revoked_at", null).is("accepted_at", null)
        .gt("expires_at", new Date().toISOString()).limit(1).abortSignal(abort.signal)), INVITE_TIMEOUT_MS, abort);
      if (!error && data?.length) {
        return { success: false, alreadyInvited: true, error: "They're already invited. Press Resend invite to email them again" };
      }
    }
    const { data, error } = await withDeadline(Promise.resolve(db().from("project_invites").insert({
      project_id: context.projectId,
      token: newToken(),
      role,
      intended_role: role,
      target_email: email,
      created_by: context.userId,
      expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString(),
    }).select().abortSignal(abort.signal).single()), INVITE_TIMEOUT_MS, abort);
    if (error) return { success: false, error: failureWords("Could not create the invite", error) };
    invite = data as ProjectInvite;
  } catch {
    return { success: false, error: "The invite timed out. Check your connection and try again." };
  }
  if (!email) return { success: true, invite, emailSent: null };
  const mail = await emailInvite(invite.token, context, message);
  if (mail.sent) return { success: true, invite, emailSent: true };
  return {
    success: false, invite, emailSent: false, retryable: mail.retryable, deliveryUncertain: mail.uncertain,
    error: emailFailure("The project invite was created", mail),
  };
}

export async function revokeProjectInvite(id: string): Promise<void> {
  const { data, error } = await db().rpc("kal31_revoke_project_invite", { invite_id: id });
  if (error) throw error;
  if (data === false) throw new Error(NOT_ALLOWED);
}

/** Emails an invite again, with seven new days. `again`: the person asked for
 * another copy, so it goes out even when the first one arrived. */
export async function resendProjectInvite(id: string, context: InviteContext, again = false): Promise<InviteResult> {
  const { error } = again
    ? await db().rpc("rotate_invite_email_delivery", { p_kind: "project", p_invite_id: id })
    : await db().rpc("kal31_resend_project_invite", { invite_id: id });
  if (error) return { success: false, error: failureWords("Could not resend the invite", error) };
  const { data, error: missing } = await db().from("project_invites").select("*").eq("id", id).single();
  if (missing || !data) {
    return { success: false, emailSent: false, retryable: true, error: "The project invite was refreshed, but its email details could not be loaded. Try again." };
  }
  const invite = data as ProjectInvite;
  const mail = await emailInvite(invite.token, context);
  if (mail.sent) return { success: true, invite, emailSent: true };
  return {
    success: false, invite, emailSent: false, retryable: mail.retryable, deliveryUncertain: mail.uncertain,
    error: emailFailure("The project invite was refreshed", mail),
  };
}

export async function setMemberRole(projectId: string, userId: string, role: TeamRole): Promise<void> {
  const { data, error } = await db().from("project_collaborators").update({ role })
    .eq("project_id", projectId).eq("user_id", userId).select("user_id");
  if (error) throw error;
  if (!data?.length) throw new Error(NOT_ALLOWED);
}

export async function removeMember(projectId: string, userId: string): Promise<void> {
  const { data, error } = await db().from("project_collaborators").delete()
    .eq("project_id", projectId).eq("user_id", userId).select("user_id");
  if (error) throw error;
  if (!data?.length) throw new Error(NOT_ALLOWED);
}

/** Tells someone their role changed, or that they were removed (`newRole`
 * null), as Survey does. The change stands whether or not the email goes. */
export function emailTeamChange(email: string, context: InviteContext, oldRole: string, newRole: string | null): void {
  const documentName = `the project "${context.projectName}"`;
  const work = createClient().functions.invoke("send-email", {
    body: newRole
      ? {
          to: email, subject: `Your access to ${documentName} changed`, template: "permission-changed",
          data: { documentName, changedByName: context.inviterName, newRole, oldRole, documentUrl: APP_ORIGIN, appUrl: APP_ORIGIN },
        }
      : {
          to: email, subject: `Your access to ${documentName} was removed`, template: "access-removed",
          data: { documentName, removedByName: context.inviterName },
        },
  });
  void Promise.resolve(work).catch(() => {});
}
