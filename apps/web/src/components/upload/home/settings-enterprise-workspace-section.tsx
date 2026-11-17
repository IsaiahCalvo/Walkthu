"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  inviteOrganizationMemberAction,
  removeOrganizationMemberAction,
  updateOrganizationMemberRoleAction,
} from "@/app/actions/account-actions";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { FIELD, SELECT_FIELD } from "./home-control-classes";
import { FieldDesc, FieldRow, SettingsBlock } from "./settings-controls";

type OrganizationRole = "admin" | "member";

export function EnterpriseWorkspaceSection({
  workspace,
  pending,
  onOpenBilling,
}: {
  workspace: OrganizationWorkspace;
  pending: boolean;
  onOpenBilling: () => void;
}) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationRole>("member");
  const [message, setMessage] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [teamPending, startTeamTransition] = useTransition();
  const router = useRouter();
  const canManageTeam = workspace.role === "owner" || workspace.role === "admin";
  const canManageWorkspaceBilling = workspace.role === "owner";
  const openSeats = Math.max(
    0,
    workspace.seatCount - workspace.activeMembers - workspace.pendingInvites,
  );

  function inviteMember() {
    startTeamTransition(async () => {
      setMessage(null);
      setInviteLink(null);
      const result = await inviteOrganizationMemberAction({
        organizationId: workspace.id,
        email: inviteEmail,
        role: inviteRole,
      });
      if (!result.ok) {
        setMessage(result.reason);
        return;
      }
      setInviteEmail("");
      const absoluteInviteUrl = result.inviteUrl.startsWith("http")
        ? result.inviteUrl
        : `${window.location.origin}${result.inviteUrl}`;
      setInviteLink(absoluteInviteUrl);
      setMessage(
        result.emailSent
          ? `Invite emailed to ${result.email}.`
          : `Invite ready for ${result.email}. ${result.emailReason ?? "Email is not configured yet."}`,
      );
      router.refresh();
    });
  }

  function updateRole(memberId: string, role: OrganizationRole) {
    startTeamTransition(async () => {
      const result = await updateOrganizationMemberRoleAction({
        organizationId: workspace.id,
        memberId,
        role,
      });
      setMessage(result.ok ? "Role updated." : result.reason);
      if (result.ok) router.refresh();
    });
  }

  function removeMember(memberId: string) {
    startTeamTransition(async () => {
      const result = await removeOrganizationMemberAction({
        organizationId: workspace.id,
        memberId,
      });
      setMessage(result.ok ? "Member removed." : result.reason);
      if (result.ok) router.refresh();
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
            className="px-2 py-1 font-mono text-[10px] uppercase"
            style={{
              border: "1px solid var(--rule)",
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
            className="px-4 py-2 text-[13px] font-medium"
            style={{
              border: "1px solid var(--rule)",
              background: "var(--paper-deep)",
              color: "var(--ink)",
            }}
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
                background: "var(--paper-deep)",
              }}
            >
              <div className="min-w-0">
                <div className="truncate text-[13px]">
                  {member.email ?? member.userId}
                </div>
                <div
                  className="font-mono text-[10px] uppercase"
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
                  className="px-2 py-1 text-[12px]"
                  style={{
                    border: "1px solid var(--rule)",
                    color: "var(--ink-muted)",
                  }}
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
                onClick={inviteMember}
                disabled={teamPending || !inviteEmail.trim() || openSeats <= 0}
                aria-busy={teamPending}
                className="px-4 py-2 text-[13px] font-medium disabled:opacity-55"
                style={{
                  border: "1px solid var(--ink)",
                  background: "var(--ink)",
                  color: "var(--paper)",
                }}
              >
                Invite
              </button>
            </div>
            {workspace.invites.length > 0 ? (
              <div className="flex flex-col gap-1">
                {workspace.invites.map((invite) => (
                  <span
                    key={invite.id}
                    className="font-mono text-[10.5px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Pending: {invite.email} / {invite.role}
                  </span>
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
                className={`w-full px-3 py-2 font-mono text-[11px] ${FIELD}`}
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
