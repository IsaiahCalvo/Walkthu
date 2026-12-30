"use client";

import { TryAgainButton } from "@/components/try-again-button";
import { matchesSearch } from "@/lib/search-match";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DIALOG_FOOT, buttonClass } from "@/components/dialog-look";
import { ValueSelect } from "@/components/ui/value-select";
import type { AccountPlan } from "@/lib/account-plan";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { visibleOpenInvites } from "@/vendor/survey-home/home/accessRows.js";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { teamCsv, teamCsvFileName } from "@/vendor/survey-home/teamPlus/teamCsv.js";
import { saveBlob } from "@/components/viewer/export-download";
import { FIELD, ICON_BUTTON } from "./home-control-classes";
import { HomeIcon } from "./home-icons";
import { ClearSearch } from "@/components/clear-search";
import { HomeRowMenu, RowMoreButton, menuAtButton, useRowMenu, type RowMenuItem } from "./home-row-menu";
import {
  emailTeamChange, inviteUrl, listProjectInvites, removeMember, resendProjectInvite, revokeProjectInvite, setMemberRole,
  type InviteContext, type ProjectInvite, type TeamRole,
} from "./project-invites";
import { paysInAnotherApp } from "./project-data";
import { ProjectInviteDialog } from "./project-invite-dialog";
import { readProjectTeams, teamMemberName, type TeamMember } from "./project-people";
import { MemberFace, roleWord } from "./project-team";
import { SelectCheckbox } from "./select-mode-bar";
import { TeamDialogCard } from "./team-dialog-card";

export type HomeAccount = { id: string; name: string | null; email: string | null };

const ROLES: readonly TeamRole[] = ["owner", "editor", "viewer"];
const RANK: Record<string, number> = { owner: 0, editor: 1, commenter: 2, viewer: 3 };
const rank = (role: string) => RANK[role] ?? 4;
const roleItems = (now?: string): RowMenuItem[] => ROLES.map((role) => ({ key: role, label: roleWord(role), checked: now === undefined ? undefined : role === now }));
const GRID =
  "grid grid-cols-[30px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_24px] items-center gap-[14px] phone:grid-cols-[30px_minmax(0,1fr)_auto_44px] phone:gap-x-3 phone:gap-y-0.5";
const ROW = `${GRID} min-h-[50px] shrink-0 rounded-[6px] px-2.5 py-2`;
const NAME = "block truncate text-[13px] font-semibold leading-[1.4]";
const SUB = "mt-0.5 block truncate text-[11px] leading-[1.4] text-[var(--ink-muted)]";
const day = (iso: string | null) => iso
  ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";

type SortKey = "name" | "role" | "added";
type MenuRow = { member: TeamMember; roles?: boolean } | { invite: ProjectInvite } | { bulk: true };

/**
 * Survey's Manage team box (ManageTeamModal) over the page: who is on the
 * project and who was asked, with roles, removing and inviting for an owner.
 * Everyone else reads the same list.
 */
export function ManageTeamDialog({ project, user, plan, openInvite = false, onChanged, onClose }: {
  project: ProjectEntry;
  user: HomeAccount;
  plan: AccountPlan | undefined;
  /** Opens the invite box at once (Get link). */
  openInvite?: boolean;
  /** The team is not what it was. */
  onChanged?: () => void;
  onClose: () => void;
}) {
  const [team, setTeam] = useState<{ members: TeamMember[]; invites: ProjectInvite[] } | null>(null);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ error?: string; status?: string } | null>(null);
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState(false);
  const [picks, setPicks] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<{ key: SortKey; up: boolean } | null>(null);
  const [inviting, setInviting] = useState(openInvite);
  const [paysElsewhere, setPaysElsewhere] = useState(false);
  useEffect(() => {
    if (plan !== "free") return undefined;
    let live = true;
    void paysInAnotherApp(user.id).then((pays) => { if (live) setPaysElsewhere(pays); }, () => undefined);
    return () => { live = false; };
  }, [plan, user.id]);
  const { menu, open: openMenu, close: closeMenu } = useRowMenu<MenuRow>();
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const [teams, invites] = await Promise.all([
          readProjectTeams([project.id], abort.signal),
          // Only an owner may read the invites: anyone else just has none.
          listProjectInvites(project.id, abort.signal).catch(() => []),
        ]);
        if (abort.signal.aborted) return;
        setTeam({ members: teams.get(project.id)?.members ?? [], invites });
        setLoadFailed(null);
      } catch (error) {
        if (!abort.signal.aborted) setLoadFailed(failureWords("Could not load the team list.", error));
      }
    })();
    return () => abort.abort();
  }, [project.id, attempt]);

  const members = useMemo(() => team?.members ?? [], [team]);
  const pending = useMemo(() => visibleOpenInvites(team?.invites ?? [], members), [team, members]);
  const owners = members.filter((member) => member.role === "owner").length;
  const canManage = team ? members.some((member) => member.userId === user.id && member.role === "owner") : project.role === "owner";
  const context: InviteContext = {
    projectId: project.id, projectName: project.name, userId: user.id, inviterName: user.name || user.email || "An owner",
  };

  const words = search.trim().toLowerCase();
  const added = (member: TeamMember) => Date.parse(member.addedAt ?? "") || 0;
  const shown = members
    .filter((member) => matchesSearch(`${teamMemberName(member)} ${member.email ?? ""}`, words))
    .sort((a, b) => {
      const sign = !sort || sort.up ? 1 : -1;
      if (sort?.key === "name") return sign * teamMemberName(a).localeCompare(teamMemberName(b));
      if (sort?.key === "added") return sign * (added(a) - added(b));
      return sign * (rank(a.role) - rank(b.role)) || added(a) - added(b);
    });
  const inviteName = (invite: ProjectInvite) => invite.target_email || "Link invite";
  const shownInvites = pending.filter((invite) => matchesSearch(inviteName(invite), words));
  const pickable = canManage ? shown.filter((member) => !member.creator) : [];
  const picked = pickable.filter((member) => picks.has(member.userId));
  const allPicked = pickable.length > 0 && picked.length === pickable.length;

  /** Why this change can't be made, or null. */
  function refusal(member: TeamMember, role: TeamRole | null, ownersLeft: number): string | null {
    if (!canManage) return "Only a project owner can change the team.";
    if (member.creator) return "The project creator is always an owner and cannot be changed here.";
    if (member.role === "owner" && role !== "owner" && ownersLeft <= 1) {
      return `You cannot ${role ? "demote" : "remove"} the last owner. Promote another collaborator first.`;
    }
    return null;
  }

  /** Changes people one at a time and stops at the first refusal, so what
   * is left can be tried again without repeating the rest. */
  async function change(people: readonly TeamMember[], role: TeamRole | null) {
    if (busy || !people.length) return;
    setSaid(null);
    setBusy(true);
    let changed = 0;
    let left = owners;
    let error: string | undefined;
    for (const member of people) {
      error = refusal(member, role, left) ?? undefined;
      if (error) break;
      if (member.role !== role) {
        try {
          if (role) await setMemberRole(project.id, member.userId, role);
          else await removeMember(project.id, member.userId);
        } catch (failure) {
          error = failureWords(role ? "Could not update role." : "Could not remove collaborator.", failure);
          break;
        }
        changed += 1;
        if (member.role === "owner") left -= 1;
        if (role === "owner") left += 1;
        if (member.email) emailTeamChange(member.email, context, roleWord(member.role), role && roleWord(role));
      }
      setPicks((was) => new Set([...was].filter((id) => id !== member.userId)));
    }
    const who = people[0].email || teamMemberName(people[0]);
    const summary = people.length > 1
      ? `${role ? "Updated" : "Removed"} ${changed} ${changed === 1 ? "person" : "people"}.`
      : role ? `Updated ${who} to ${roleWord(role)}.` : `Removed ${who}.`;
    if (!error) setSaid(changed ? { status: summary } : null);
    else setSaid({ error: changed ? `${summary} Stopped before finishing. ${error}` : error });
    if (changed) {
      reload();
      onChanged?.();
    }
    setBusy(false);
  }

  async function revoke(invite: ProjectInvite) {
    setSaid(null);
    setBusy(true);
    try {
      await revokeProjectInvite(invite.id);
      setSaid({ status: "Invite revoked." });
      reload();
    } catch (error) {
      setSaid({ error: failureWords("Could not revoke the invite", error) });
    }
    setBusy(false);
  }

  async function resend(invite: ProjectInvite) {
    setSaid(null);
    setBusy(true);
    const sent = await resendProjectInvite(invite.id, context, true);
    setBusy(false);
    setSaid(sent.success ? { status: `Invite to ${inviteName(invite)} resent.` } : { error: sent.error || "Could not resend invite." });
    if (sent.success) reload();
  }

  function copy(text: string, done: string, failed: string) {
    void navigator.clipboard.writeText(text).then(() => setSaid({ status: done }), () => setSaid({ error: failed }));
  }

  function downloadList() {
    const rows = [
      ...members.map((member) => ({
        name: teamMemberName(member), email: member.email ?? "", role: roleWord(member.role), status: "Active",
        access: member.creator ? "Owner" : "Invited", added: day(member.addedAt),
      })),
      ...pending.flatMap((invite) => invite.target_email ? [{
        name: "", email: invite.target_email, role: roleWord(invite.intended_role || invite.role || "viewer"), status: "Invited",
        access: "Invited", added: day(invite.created_at ?? null),
      }] : []),
    ];
    // As Survey: the byte-order mark makes Excel read accents right.
    saveBlob(new Blob([`\uFEFF${teamCsv(rows)}`], { type: "text/csv" }), teamCsvFileName(project.name));
  }

  function menuItems(row: MenuRow | undefined): RowMenuItem[] {
    if (!row) return [];
    if ("bulk" in row) return roleItems();
    if ("invite" in row) {
      const email = Boolean(row.invite.target_email);
      return [
        { key: "copy", label: "Copy invite link", icon: <HomeIcon name="copy" /> },
        ...(email ? [{ key: "resend", label: "Resend invite", icon: <HomeIcon name="mail" /> }] : []),
        { key: "revoke", label: "Revoke invite", icon: <HomeIcon name="trash" />, danger: true },
      ];
    }
    const { member } = row;
    if (row.roles) return roleItems(member.role);
    const change = canManage && !member.creator;
    return [
      ...(canManage ? [{ key: "invite", label: "Invite user", icon: <HomeIcon name="users" /> }] : []),
      ...(change ? [{ key: "role", label: "Change role", icon: <HomeIcon name="userRole" /> }] : []),
      { key: "email", label: "Copy email", icon: <HomeIcon name="mail" />, reason: member.email ? null : "This person’s email isn’t shown to you" },
      ...(change ? [{ key: "remove", label: "Remove from team", icon: <HomeIcon name="trash" />, danger: true }] : []),
    ];
  }

  function pickItem(key: string) {
    const row = menu?.row;
    const at = menu?.at;
    closeMenu();
    if (!row) return;
    if ("bulk" in row) return void change(picked, key as TeamRole);
    if ("invite" in row) {
      if (key === "copy") copy(inviteUrl(row.invite), "Link copied.", "Walkthru could not copy the invite link.");
      else if (key === "resend") void resend(row.invite);
      else void revoke(row.invite);
      return;
    }
    if (row.roles) return void change([row.member], key as TeamRole);
    if (key === "invite") setInviting(true);
    else if (key === "role" && at) setTimeout(() => openMenu({ member: row.member, roles: true }, { ...at, trigger: null }), 0);
    else if (key === "email") copy(row.member.email ?? "", "Email copied.", "Walkthru could not copy this email.");
    else if (key === "remove") void change([row.member], null);
  }

  const head = (key: SortKey, label: string) => (
    <button
      type="button"
      aria-label={`Sort by ${label}`}
      className={`-mx-1 flex h-6 cursor-pointer items-center justify-self-start whitespace-nowrap rounded-[4px] px-1 ${sort?.key === key ? "text-[var(--ink)]" : ""}`}
      onClick={() => setSort((was) => was?.key === key ? { key, up: !was.up } : { key, up: key !== "added" })}
    >{label}{sort?.key === key ? (sort.up ? " ↑" : " ↓") : ""}</button>
  );
  const phoneCell = "phone:col-start-2 phone:row-start-2";

  return (
    <>
      <TeamDialogCard
        label="Manage team" name={project.name} width={560} layer="z-[120]" busy={busy} onClose={onClose} testId="manage-team-dialog"
        aside={<>
          <button type="button" className={ICON_BUTTON} aria-label="Download team list" data-tip="Download team list (CSV)" data-tip-side="below" disabled={!team} onClick={downloadList}><HomeIcon name="download" size={13} /></button>
          {canManage ? (
          <button type="button" className={buttonClass("primary")} onClick={() => setInviting(true)}><HomeIcon name="plus" size={11} />Invite</button>
        ) : <span className="whitespace-nowrap text-[12px] text-[var(--ink-muted)]">Only the owner can invite</span>}
        </>}
      >
        <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--rule)] px-[18px] py-2.5">
          <label className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-[9px] top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"><HomeIcon name="search" size={13} /></span>
            <input
              type="search"
              value={search}
              aria-label="Find a teammate"
              placeholder="Find a teammate…"
              onChange={(event) => setSearch(event.target.value)}
              className={`h-7 w-full min-w-0 rounded-[6px] bg-[var(--paper-deep)] pl-[30px] pr-2 text-[12px] pointer-coarse:h-11 phone:text-[16px] ${FIELD}`}
            />
          </label>
          {picking ? (
            <>
              <button type="button" className={buttonClass("ghost")} onClick={() => setPicks(new Set(allPicked ? [] : pickable.map(({ userId }) => userId)))}>{allPicked ? "None" : "All"}</button>
              <button type="button" className={ICON_BUTTON} aria-label="Change role" aria-haspopup="menu" data-tip="Change role" disabled={busy || !picked.length}
                onClick={(event) => openMenu({ bulk: true }, menuAtButton(event.currentTarget, false))}><HomeIcon name="userRole" size={13} /></button>
              <button type="button" className={ICON_BUTTON} aria-label="Copy emails" data-tip="Copy emails" disabled={!picked.length}
                onClick={() => copy(picked.flatMap(({ email }) => email ?? []).join(", "), "Emails copied.", "Walkthru could not copy the selected emails.")}><HomeIcon name="mail" size={13} /></button>
              <button type="button" className={`${ICON_BUTTON} text-[var(--danger-text)]!`} aria-label="Remove from team" data-tip="Remove from team" disabled={busy || !picked.length}
                onClick={() => void change(picked, null)}><HomeIcon name="trash" size={13} /></button>
            </>
          ) : null}
          {pickable.length || picking ? (
            <button type="button" className={buttonClass("word")} onClick={() => { setPicking(!picking); setPicks(new Set()); }}>{picking ? "Done" : "Select"}</button>
          ) : null}
        </div>
        <div className={`${GRID} shrink-0 border-b border-[var(--rule)] px-[18px] pb-1 pt-1.5 text-[11px] font-semibold leading-[1.4] text-[var(--ink-muted)] phone:[&>:nth-child(n+3)]:hidden`}>
          <span />{head("name", "Users")}{head("role", "Role")}{head("added", "Added")}<span />
        </div>
        {/* The note under the list takes the list's empty room, so the window stays put. */}
        <div className="flex min-h-[min(172px,calc(50vh-104px))] flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3 pt-1.5" role="list" aria-label="Project members" aria-busy={!team && !loadFailed}>
          {loadFailed && !team ? (
            <div role="alert" className="flex flex-col items-start gap-2 px-2.5 py-[18px] text-[12px] text-[var(--ink-muted)]">
              <p>{loadFailed}</p>
              <TryAgainButton className={buttonClass("ghost")} onAgain={reload} />
            </div>
          ) : !team ? <p role="status" className="px-2.5 py-[18px] text-[12px] text-[var(--ink-muted)]">Loading team…</p> : null}
          {shown.map((member) => {
            const name = teamMemberName(member);
            return (
              <div key={member.userId} role="listitem" className={ROW}>
                <MemberFace member={member} size={30} />
                <span className="min-w-0 phone:col-start-2 phone:col-end-4">
                  <span className={NAME}>{name}{member.creator ? " · creator" : ""}</span>
                  {member.email && member.email !== name ? <span className={SUB}>{member.email}</span> : null}
                </span>
                {picking && !member.creator ? (
                  <ValueSelect label={`Role for ${name}`} value={member.role as TeamRole} options={ROLES.map((role) => ({ value: role, label: roleWord(role) }))}
                    size="sm" className={phoneCell} disabled={busy} onChange={(role) => void change([member], role)} />
                ) : <span className={`truncate text-[12px] text-[var(--ink-soft)] ${phoneCell}`}>{roleWord(member.role)}</span>}
                <span className="truncate text-[12px] tabular-nums text-[var(--ink-muted)] phone:col-start-3 phone:row-start-2">{day(member.addedAt)}</span>
                <span className="grid place-items-center phone:col-start-4 phone:row-start-1 phone:row-span-2">
                  {!picking ? (
                    <RowMoreButton name={name} open={menu?.row !== undefined && "member" in menu.row && menu.row.member.userId === member.userId}
                      onOpen={(at) => openMenu({ member }, at)} />
                  ) : member.creator ? null : (
                    <button type="button" role="checkbox" aria-checked={picks.has(member.userId)} aria-label={`Select ${name}`}
                      className="group grid h-6 w-6 cursor-pointer place-items-center rounded-[6px] pointer-coarse:h-11 pointer-coarse:w-11"
                      onClick={() => setPicks((was) => was.has(member.userId) ? new Set([...was].filter((id) => id !== member.userId)) : new Set([...was, member.userId]))}
                    ><SelectCheckbox checked={picks.has(member.userId)} /></button>
                  )}
                </span>
              </div>
            );
          })}
          {shownInvites.map((invite) => (
            <div key={invite.id} role="listitem" className={ROW}>
              <span aria-hidden="true" className="grid h-[30px] w-[30px] place-items-center rounded-full bg-[var(--bg-elev-3)] text-[11px] font-semibold text-[var(--ink)]">
                {invite.target_email ? invite.target_email[0].toUpperCase() : "L"}
              </span>
              <span className="min-w-0 phone:col-start-2 phone:col-end-4">
                <span className={NAME}>{inviteName(invite)}</span>
                <span className={SUB}>{invite.target_email ? `expires ${day(invite.expires_at)}` : inviteUrl(invite)}</span>
              </span>
              <span className={`truncate text-[12px] text-[var(--ink-soft)] ${phoneCell}`}>{roleWord(invite.intended_role || invite.role || "viewer")}</span>
              <span className="text-[12px] font-semibold text-[var(--accent)] phone:col-start-3 phone:row-start-2">Pending</span>
              <span className="grid place-items-center phone:col-start-4 phone:row-start-1 phone:row-span-2">
                {canManage && !picking ? <RowMoreButton name={inviteName(invite)} onOpen={(at) => openMenu({ invite }, at)} /> : null}
              </span>
            </div>
          ))}
          {team && !shown.length && !shownInvites.length ? (
            <div className="px-2.5 py-[18px] text-[12px] text-[var(--ink-muted)]">{words ? <ClearSearch query={search} onClear={() => setSearch("")} /> : "No members listed."}</div>
          ) : null}
        </div>
        {said ? (
          <p role={said.error ? "alert" : "status"} className={`shrink-0 border-t border-[var(--rule)] px-[18px] py-2 text-[12px] leading-[1.45] ${said.error ? "text-[var(--danger-text)]" : "text-[var(--ok)]"}`}>{said.error ?? said.status}</p>
        ) : null}
        </div>
        <div className={`${DIALOG_FOOT} shrink-0 justify-between!`}>
          <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
            {team ? `${members.length} member${members.length === 1 ? "" : "s"} · ${pending.length} pending` : ""}
          </span>
          <button type="button" className={buttonClass("ghost")} onClick={onClose}>Done</button>
        </div>
      </TeamDialogCard>
      <HomeRowMenu
        at={menu?.at ?? null}
        label={!menu || "bulk" in menu.row ? "Change role" : "invite" in menu.row ? inviteName(menu.row.invite) : teamMemberName(menu.row.member)}
        items={menuItems(menu?.row)}
        onPick={pickItem}
        onClose={closeMenu}
        onExplain={(reason) => setSaid({ error: reason })}
      />
      {inviting ? <ProjectInviteDialog context={context} canInvite={plan !== "free" || paysElsewhere} onChanged={reload} onClose={() => setInviting(false)} /> : null}
    </>
  );
}
