"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  cancelOrganizationInviteAction,
  inviteOrganizationMemberAction,
  removeOrganizationMemberAction,
  updateOrganizationMemberRoleAction,
} from "@/app/actions/account-actions";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { companyInviteIsLive } from "@/lib/company-invite-state";
import { shortDate } from "@/lib/walkthrough-invites";
import { Spinner } from "@/components/spinner";
import { FIELD, SELECT_FIELD, buttonClass } from "./home-control-classes";
import { FieldDesc, FieldRow, SettingsBlock } from "./settings-controls";

type OrganizationRole = "admin" | "member";

// Suite rules, Busy: while a send runs, the button keeps its size, shows the
// spinner and the progress cursor. The words stay in place (hidden) so the
// width never changes and the button keeps its name; the spinner sits over them.
const BUSY_BUTTON = "relative aria-disabled:cursor-progress";
function BusyWords({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <>
      <span className={busy ? "opacity-0" : undefined}>{children}</span>
      {busy ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </span>
      ) : null}
    </>
  );
}

// The role words Survey's Company panel shows: Owner, Admin, Member.
function roleLabel(role: string): string {
  return role === "owner" ? "Owner" : role === "admin" ? "Admin" : "Member";
}

export function EnterpriseWorkspaceSection({
  workspace,
  pending,
  onOpenBilling,
  onWorkspaceChanged,
}: {
  workspace: OrganizationWorkspace;
  pending: boolean;
  onOpenBilling: () => void;
  onWorkspaceChanged?: () => Promise<void> | void;
}) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationRole>("member");
  const [message, setMessage] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [teamPending, startTeamTransition] = useTransition();
  // Which invite button is sending: "typed" for Invite, else the invite's id.
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const router = useRouter();
  const canManageTeam = workspace.role === "owner" || workspace.role === "admin";
  const canManageWorkspaceBilling = workspace.role === "owner";
  const openSeats = Math.max(
    0,
    workspace.seatCount - workspace.activeMembers - workspace.pendingInvites,
  );

  // Sending a live pending invite again takes no new seat, so it works on a
  // full team too (invites retest Dec 8).
  const typedEmail = inviteEmail.trim().toLowerCase();
  const typedIsLiveInvite = workspace.invites.some(
    (invite) => invite.email.toLowerCase() === typedEmail && companyInviteIsLive(invite),
  );
  const canInvite = openSeats > 0 || typedIsLiveInvite;
  const emailFieldRef = useRef<HTMLInputElement>(null);

  function inviteMember(target?: { email: string; role: OrganizationRole; id: string }) {
    // The buttons stay enabled (aria-disabled) while sending, so keyboard
    // focus stays on them instead of dropping to the page.
    if (teamPending) return;
    setSendingKey(target?.id ?? "typed");
    startTeamTransition(async () => {
      try {
        await sendInvite(target);
      } finally {
        setSendingKey(null);
      }
    });
  }

  async function sendInvite(target?: { email: string; role: OrganizationRole }) {
    setMessage(null);
    setInviteLink(null);
    const result = await inviteOrganizationMemberAction({
      organizationId: workspace.id,
      email: target?.email ?? inviteEmail,
      role: (target?.role ?? inviteRole) === "admin" ? "admin" : "member",
    });
    if (!result.ok) {
      setMessage(result.reason);
      return;
    }
    if (!target) {
      setInviteEmail("");
      // Invite turns off once the field is empty: keep focus on the field.
      emailFieldRef.current?.focus();
    }
    const absoluteInviteUrl = result.inviteUrl.startsWith("http")
      ? result.inviteUrl
      : `${window.location.origin}${result.inviteUrl}`;
    setInviteLink(absoluteInviteUrl);
    setMessage(
      result.emailSent
        ? result.resent
          ? `Invite emailed to ${result.email} again. The link they already have still works.`
          : `Invite emailed to ${result.email}.`
        : `No email was sent: ${result.emailReason ?? "email isn't set up yet."} Copy the link below and send it to ${result.email} yourself.`,
    );
    await onWorkspaceChanged?.();
    router.refresh();
  }

  function updateRole(memberId: string, role: OrganizationRole) {
    startTeamTransition(async () => {
      const result = await updateOrganizationMemberRoleAction({
        organizationId: workspace.id,
        memberId,
        role,
      });
      setMessage(result.ok ? "Role updated." : result.reason);
      if (result.ok) {
        await onWorkspaceChanged?.();
        router.refresh();
      }
    });
  }

  function cancelInvite(inviteId: string, email: string) {
    startTeamTransition(async () => {
      const result = await cancelOrganizationInviteAction({
        organizationId: workspace.id,
        inviteId,
      });
      setMessage(result.ok ? `Invite to ${email} cancelled. Its link no longer works.` : result.reason);
      if (result.ok) {
        setInviteLink(null);
        await onWorkspaceChanged?.();
        router.refresh();
      }
    });
  }

  function removeMember(memberId: string) {
    startTeamTransition(async () => {
      const result = await removeOrganizationMemberAction({
        organizationId: workspace.id,
        memberId,
      });
      setMessage(result.ok ? "Member removed." : result.reason);
      if (result.ok) {
        await onWorkspaceChanged?.();
        router.refresh();
      }
    });
  }

  return (
    <SettingsBlock
      title="Workspace"
      sub="Enterprise team, seats, invites, and billing."
    >
      <FieldRow label="Company" hint="Workspace">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[14px] font-medium">{workspace.name}</span>
          <span
            className="px-2 py-1 text-[11px] font-semibold"
            style={{
              border: "1px solid var(--rule)",
              borderRadius: 8,
              color: "var(--ink-muted)",
            }}
          >
            {workspace.role}
          </span>
        </div>
      </FieldRow>
      <FieldRow label="Seats" hint="Billing">
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span>{workspace.activeMembers} active</span>
          <span>{workspace.pendingInvites} pending</span>
          <span>{workspace.seatCount} paid</span>
          <span>{openSeats} open</span>
        </div>
      </FieldRow>
      <FieldRow label="Billing" hint={workspace.billingStatus}>
        {canManageWorkspaceBilling ? (
          <button
            type="button"
            onClick={onOpenBilling}
            disabled={pending}
            className={buttonClass("ghost", "md")}
          >
            {pending ? "Opening..." : "Manage billing"}
          </button>
        ) : (
          <FieldDesc>Only the workspace owner can manage billing.</FieldDesc>
        )}
      </FieldRow>
      <FieldRow label="Members" hint="Team">
        <div className="flex w-full max-w-[620px] flex-col gap-2">
          {workspace.members.map((member) => (
            <div
              key={member.id}
              className="grid items-center gap-3 px-3 py-2"
              style={{
                gridTemplateColumns: "1fr auto auto",
                border: "1px solid var(--rule)",
                borderRadius: 8,
                background: "var(--paper-deep)",
              }}
            >
              <div className="min-w-0">
                <div className="truncate text-[13px]">
                  {member.email ?? member.userId}
                </div>
                {/* Shown as Survey's Company panel shows it (Member, Admin);
                    capitalize leaves the stored word in the text. */}
                <div
                  className="text-[11px] font-semibold capitalize"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  {member.role}
                </div>
              </div>
              {canManageTeam && member.role !== "owner" ? (
                <select
                  value={member.role}
                  onChange={(event) =>
                    updateRole(member.id, event.target.value as OrganizationRole)
                  }
                  disabled={teamPending}
                  className={`px-2 py-1 text-[12px] ${SELECT_FIELD}`}
                  style={{
                    backgroundColor: "var(--paper)",
                    color: "var(--ink)",
                  }}
                >
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                </select>
              ) : (
                <span />
              )}
              {canManageTeam && member.role !== "owner" ? (
                <button
                  type="button"
                  onClick={() => removeMember(member.id)}
                  disabled={teamPending}
                  className={buttonClass("ghost", "md")}
                >
                  Remove
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      </FieldRow>
      <FieldRow label="Invite" hint="Email">
        {canManageTeam ? (
          <div className="flex w-full max-w-[620px] flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <input
                ref={emailFieldRef}
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                className={`min-w-[240px] flex-1 px-3 py-2 text-[14px] ${FIELD}`}
                style={{
                  background: "var(--paper-deep)",
                  color: "var(--ink)",
                }}
                placeholder="person@company.com"
              />
              <select
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(
                    event.target.value === "admin" ? "admin" : "member",
                  )
                }
                className={`px-3 py-2 text-[13px] ${SELECT_FIELD}`}
                style={{
                  backgroundColor: "var(--paper-deep)",
                  color: "var(--ink)",
                }}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="button"
                onClick={() => inviteMember()}
                disabled={!inviteEmail.trim() || !canInvite}
                aria-disabled={teamPending || undefined}
                aria-busy={sendingKey === "typed" || undefined}
                data-tone="accent"
                className={`${buttonClass("primary", "md")} ${BUSY_BUTTON}`}
              >
                <BusyWords busy={sendingKey === "typed"}>Invite</BusyWords>
              </button>
            </div>
            {workspace.invites.length > 0 ? (
              <div className="flex flex-col gap-1">
                {workspace.invites.map((invite) => (
                  <div
                    key={invite.id}
                    data-testid="company-invite-pending"
                    className="flex items-center gap-2 text-[12px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      Pending: {invite.email} · {roleLabel(invite.role)}
                      {companyInviteEndWords(invite.expiresAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        inviteMember({ email: invite.email, role: invite.role, id: invite.id })
                      }
                      // An ended invite needs an open seat for its new link.
                      disabled={!companyInviteIsLive(invite) && openSeats <= 0}
                      aria-disabled={teamPending || undefined}
                      aria-busy={sendingKey === invite.id || undefined}
                      className={`${buttonClass("ghost", "md")} ${BUSY_BUTTON}`}
                    >
                      <BusyWords busy={sendingKey === invite.id}>Resend invite</BusyWords>
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelInvite(invite.id, invite.email)}
                      disabled={teamPending}
                      className={buttonClass("ghost", "md")}
                    >
                      Cancel invite
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            {message ? <FieldDesc>{message}</FieldDesc> : null}
            {inviteLink ? (
              <input
                readOnly
                value={inviteLink}
                aria-label="Invite link"
                onFocus={(event) => event.currentTarget.select()}
                className={`w-full px-3 py-2 text-[12px] ${FIELD}`}
                style={{
                  background: "var(--paper)",
                  color: "var(--ink-muted)",
                }}
              />
            ) : null}
          </div>
        ) : (
          <FieldDesc>Only owners and admins can invite users.</FieldDesc>
        )}
      </FieldRow>
    </SettingsBlock>
  );
}

// The end date on a pending Company invite, as Walkthru's walk invites show
// it ("Expires Dec 15", Survey's shortDate).
export function companyInviteEndWords(expiresAt: string | null | undefined, now = Date.now()): string {
  if (!expiresAt) return "";
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return "";
  if (end <= now) return " · Expired. Press Resend invite for a new link.";
  return ` · Expires ${shortDate(expiresAt, now)}`;
}
