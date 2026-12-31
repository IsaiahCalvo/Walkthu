"use client";

import { orUnreachable, refusalWords } from "@/lib/server-reach";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  cancelOrganizationInviteAction,
  inviteOrganizationMemberAction,
  removeOrganizationMemberAction,
  updateOrganizationMemberRoleAction,
} from "@/app/actions/account-actions";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import { companyInviteIsLive } from "@/lib/company-invite-state";
import { shortDate } from "@/lib/walkthrough-invites";
import { Spinner } from "@/components/spinner";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { NoteFold } from "@/components/ui/note-fold";
import { ValueSelect } from "@/components/ui/value-select";
import { FIELD } from "./home-control-classes";
import { SettingsBlock } from "./settings-controls";
import { SETTINGS_BUTTON_PRIMARY, SETTINGS_BUTTON_SM } from "./settings-row-primitives";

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
  onWorkspaceChanged,
}: {
  workspace: OrganizationWorkspace;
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
  const { confirm, dialog } = useConfirmDialog();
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
    const result = await orUnreachable(inviteOrganizationMemberAction({
      organizationId: workspace.id,
      email: target?.email ?? inviteEmail,
      role: (target?.role ?? inviteRole) === "admin" ? "admin" : "member",
    }));
    if (!result.ok) {
      setMessage(refusalWords("Couldn’t send that invite", result));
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
      const result = await orUnreachable(updateOrganizationMemberRoleAction({
        organizationId: workspace.id,
        memberId,
        role,
      }));
      setMessage(result.ok ? "Role updated." : refusalWords("Couldn’t change that role", result));
      if (result.ok) {
        await onWorkspaceChanged?.();
        router.refresh();
      }
    });
  }

  function cancelInvite(inviteId: string, email: string) {
    startTeamTransition(async () => {
      const result = await orUnreachable(cancelOrganizationInviteAction({
        organizationId: workspace.id,
        inviteId,
      }));
      setMessage(result.ok ? `Invite to ${email} cancelled. Its link no longer works.` : refusalWords(`Couldn’t cancel the invite to ${email}`, result));
      if (result.ok) {
        setInviteLink(null);
        await onWorkspaceChanged?.();
        router.refresh();
      }
    });
  }

  async function removeMember(memberId: string, email: string) {
    if (!(await confirm({
      title: `Remove ${email}?`,
      message: `They lose access to ${workspace.name}. They keep their own account and projects.`,
      confirmLabel: "Remove",
      danger: true,
    }))) return;
    startTeamTransition(async () => {
      const result = await orUnreachable(removeOrganizationMemberAction({
        organizationId: workspace.id,
        memberId,
      }));
      setMessage(result.ok ? "Member removed." : refusalWords(`Couldn’t remove ${email}`, result));
      if (result.ok) {
        await onWorkspaceChanged?.();
        router.refresh();
      }
    });
  }

  const waiting = workspace.pendingInvites;
  return (
    <SettingsBlock
      title={workspace.name}
      sub={`${workspace.activeMembers} ${workspace.activeMembers === 1 ? "person" : "people"}${waiting ? `, ${waiting} invited` : ""}. Seats left: ${openSeats} of ${workspace.seatCount}.`}
    >
      {canManageTeam ? (
        <form
          className="mb-3 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (inviteEmail.trim() && canInvite) inviteMember();
          }}
        >
          <label className="min-w-0 flex-[1_1_220px]">
            <span className="mb-1 block text-[11px] font-medium text-[var(--text-3)]">Invite by email</span>
            <input
              ref={emailFieldRef}
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              className={`h-[34px] w-full rounded-[6px] bg-[var(--surface-2)] px-2.5 text-[13px] text-[var(--ink)] pointer-coarse:h-11 phone:h-11 ${FIELD}`}
              placeholder="person@company.com"
            />
          </label>
          <ValueSelect
            label="Role for new people"
            className="!w-[110px]"
            value={inviteRole}
            options={ROLE_OPTIONS}
            onChange={setInviteRole}
            disabled={teamPending}
          />
          <button
            type="submit"
            disabled={!inviteEmail.trim() || !canInvite}
            aria-disabled={teamPending || undefined}
            aria-busy={sendingKey === "typed" || undefined}
            className={`${SETTINGS_BUTTON_PRIMARY} h-[34px] ${BUSY_BUTTON}`}
          >
            <BusyWords busy={sendingKey === "typed"}>Invite</BusyWords>
          </button>
        </form>
      ) : (
        <p className={NOTE}>Only owners and admins can invite people.</p>
      )}
      {canManageTeam && openSeats <= 0 ? (
        <p className={NOTE}>{purchaseUiHidden() ? "All seats are taken. Remove someone to invite another person." : "All seats are taken. Remove someone, or add seats from Manage billing."}</p>
      ) : null}
      <NoteFold note={message}>{(words) => <p role="status" className={NOTE}>{words}</p>}</NoteFold>
      <NoteFold note={inviteLink}>
        {(link) => (
          <input
            readOnly
            value={link}
            aria-label="Invite link"
            onFocus={(event) => event.currentTarget.select()}
            className={`mb-3 h-[34px] w-full rounded-[6px] bg-[var(--surface-2)] px-2.5 text-[12px] text-[var(--text-3)] ${FIELD}`}
          />
        )}
      </NoteFold>

      <ul className="flex flex-col gap-1.5" aria-label="People in the company">
        {workspace.members.map((member) => {
          const email = member.email ?? member.userId;
          const canEdit = canManageTeam && member.role !== "owner";
          return (
            <li key={member.id} className={PERSON_ROW}>
              <Face letter={email.slice(0, 1).toUpperCase()} />
              <span className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--text-1)] [overflow-wrap:anywhere]">{email}</span>
              {canEdit ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  <ValueSelect
                    label={`Role for ${email}`}
                    size="sm"
                    className="!w-[110px]"
                    value={member.role === "admin" ? "admin" : "member"}
                    options={ROLE_OPTIONS}
                    onChange={(role) => updateRole(member.id, role)}
                    disabled={teamPending}
                  />
                  <button type="button" onClick={() => void removeMember(member.id, email)} disabled={teamPending} className={SETTINGS_BUTTON_SM}>
                    Remove
                  </button>
                </span>
              ) : (
                <span className="px-1.5 text-[12px] text-[var(--text-2)]">{roleLabel(member.role)}</span>
              )}
            </li>
          );
        })}
        {workspace.invites.map((invite) => (
          <li key={invite.id} data-testid="company-invite-pending" className={`${PERSON_ROW} border-dashed`}>
            <Face letter="@" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[var(--text-1)] [overflow-wrap:anywhere]">
                {invite.email}
                <span className="ml-2 inline-block rounded-full bg-[var(--surface-3)] px-[7px] py-px text-[11px] text-[var(--text-2)]">Invited</span>
              </span>
              <span className="mt-0.5 block text-[12px] text-[var(--text-3)]">
                {roleLabel(invite.role)}
                {companyInviteEndWords(invite.expiresAt)}
              </span>
            </span>
            {canManageTeam ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => inviteMember({ email: invite.email, role: invite.role, id: invite.id })}
                  // An ended invite needs an open seat for its new link.
                  disabled={!companyInviteIsLive(invite) && openSeats <= 0}
                  aria-disabled={teamPending || undefined}
                  aria-busy={sendingKey === invite.id || undefined}
                  className={`${SETTINGS_BUTTON_SM} ${BUSY_BUTTON}`}
                >
                  <BusyWords busy={sendingKey === invite.id}>Resend invite</BusyWords>
                </button>
                <button type="button" onClick={() => cancelInvite(invite.id, invite.email)} disabled={teamPending} className={SETTINGS_BUTTON_SM}>
                  Cancel invite
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {dialog}
    </SettingsBlock>
  );
}

const ROLE_OPTIONS: ReadonlyArray<{ value: OrganizationRole; label: string }> = [
  { value: "member", label: "Member" },
  { value: "admin", label: "Admin" },
];
/** Survey's .company-note and .company-row (Settings > Company). */
const NOTE = "mb-3 text-[12.5px] leading-[1.5] text-[var(--text-3)]";
const PERSON_ROW = "flex items-center gap-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-[9px]";

function Face({ letter }: { letter: string }) {
  return (
    <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-3)] text-[12px] font-bold text-[var(--text-2)]">
      {letter}
    </span>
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
