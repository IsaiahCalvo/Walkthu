"use client";

import { forgetTeams } from "@/lib/kept-teams";
import { useCallback, useEffect, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  changeWalkthroughInviteRoleAction,
  listWalkthroughInvitesAction,
  removeWalkthroughInviteAction,
  resendWalkthroughInviteAction,
} from "@/app/actions/walkthrough-invite-actions";
import { DialogScrim } from "@/components/dialog-presence";
import { ValueSelect } from "@/components/ui/value-select";
import { HomeRowMenu, RowMoreButton, useRowMenu, type RowMenuAt, type RowMenuItem } from "@/components/upload/home/home-row-menu";
import { HomeIcon } from "@/components/upload/home/home-icons";
import { accountFace } from "@/lib/account-face";
import { orUnreachable, refusalWords } from "@/lib/server-reach";
import { LoadFailed } from "./load-failed";
import {
  inviteRoleLabel,
  inviteStatusDetail,
  inviteStatusWord,
  openedLabel,
  type WalkthroughInvite,
  type WalkthroughOwner,
} from "@/lib/walkthrough-invites";
import { DialogCloseButton } from "../dialog-close-button";
import { DIALOG_CARD, DIALOG_FOOT, buttonClass } from "../dialog-look";
import { GuestLinksSection } from "./guest-links-section";
import { copyText } from "./make-share-link";
import { ACCESS_SORTS, accessCountWords, ownerWords, sortMembers, waitingInvites, type AccessSort } from "./share-access-rows";
import { ShareInviteDialog } from "./share-invite-dialog";
import { SHARE_HEAD, SHARE_KICKER, SHARE_NAME } from "./share-modal-styles";

type Props = {
  walkthroughId: string;
  /** The document's name, over the list. */
  name: string;
  open: boolean;
  onClose: () => void;
  /** Takes focus back on close when what opened it is gone (a menu row). */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/** An older server answers without the owner, for the minutes a release takes. */
const NO_OWNER: WalkthroughOwner = { id: "", name: null, email: null, you: false };

type Access = { invites: WalkthroughInvite[]; owner: WalkthroughOwner };

/** What a row's More menu is for: the owner, or one person. */
type AccessRowTarget = { kind: "owner"; owner: WalkthroughOwner } | { kind: "invite"; invite: WalkthroughInvite };

const GRID =
  "grid grid-cols-[30px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_24px] items-center gap-[14px] max-[599px]:phone:grid-cols-[30px_minmax(0,1fr)_auto_auto] max-[599px]:phone:gap-y-2.5";

/**
 * Survey's Document access window (AccessManagementModal): who has the
 * document, their role and whether they have opened it, with every action in
 * the row's More menu; the guest links under them; Invite at the top.
 */
export function ShareModal(props: Props) {
  return props.open ? createPortal(<DocumentAccess {...props} />, document.body) : null;
}

function DocumentAccess({ walkthroughId, name, onClose, returnFocusRef }: Props) {
  const [access, setAccess] = useState<Access | null>(null);
  const [sort, setSort] = useState<AccessSort>("role");
  const [linkCount, setLinkCount] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [inviting, setInviting] = useState(false);
  // Links made in the Invite window show here when it closes.
  const [linksRound, setLinksRound] = useState(0);
  const { menu, open: openMenu, close: closeMenu } = useRowMenu<AccessRowTarget>();

  // Opened from a menu row, which goes with its menu: focus goes back to the
  // menu's own button, not to nowhere.
  useEffect(() => {
    const back = returnFocusRef;
    return () => {
      queueMicrotask(() => {
        const at = document.activeElement;
        if (!at || at === document.body) back?.current?.focus({ preventScroll: true });
      });
    };
  }, [returnFocusRef]);

  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const load = useCallback(
    () => orUnreachable(listWalkthroughInvitesAction({ walkthroughId })),
    [walkthroughId],
  );
  const [round, setRound] = useState(0);
  useEffect(() => {
    let gone = false;
    forgetTeams();
    void load().then((result) => {
      if (gone) return;
      if (result.ok) setAccess({ invites: result.invites, owner: result.owner ?? NO_OWNER });
      else setLoadFailed(refusalWords("Could not load who has access", result));
    });
    return () => {
      gone = true;
    };
  }, [load, round]);

  function putInvite(next: WalkthroughInvite) {
    setAccess((now) => now && { ...now, invites: now.invites.map((row) => (row.id === next.id ? { ...next, lastOpenedAt: row.lastOpenedAt, name: row.name } : row)) });
  }

  /** One change to a person: the list, then a line that says what happened. */
  async function act(run: () => Promise<{ ok: true; done: string } | { ok: false; reason: string }>, what = "") {
    setBusy(true);
    setStatus(null);
    const result = await run();
    setBusy(false);
    setStatus(result.ok ? { text: result.done, error: false } : { text: refusalWords(what, result), error: true });
  }

  function pick(target: AccessRowTarget, key: string) {
    if (key === "copy") {
      const email = target.kind === "owner" ? target.owner.email : target.invite.email;
      void act(async () => (await copyText(email ?? ""))
        ? { ok: true, done: "Email copied." }
        : { ok: false, reason: "Walkthru could not copy this email." });
      return;
    }
    if (target.kind === "owner") return;
    const { invite } = target;
    if (key === "viewer" || key === "editor") {
      void act(async () => {
        const result = await orUnreachable(changeWalkthroughInviteRoleAction({ inviteId: invite.id, role: key }));
        if (!result.ok) return result;
        putInvite(result.invite);
        return { ok: true, done: `Updated ${invite.email} to ${inviteRoleLabel(key)}.` };
      }, "Could not change the role");
    } else if (key === "resend") {
      void act(async () => {
        const result = await orUnreachable(resendWalkthroughInviteAction({ inviteId: invite.id }));
        if (!result.ok) return result;
        putInvite(result.invite);
        return { ok: true, done: `Invite to ${invite.email} resent.` };
      }, "Could not resend the invite");
    } else if (key === "remove") {
      void act(async () => {
        const result = await orUnreachable(removeWalkthroughInviteAction({ inviteId: invite.id }));
        if (!result.ok) return result;
        setAccess((now) => now && { ...now, invites: now.invites.filter((row) => row.id !== invite.id) });
        return { ok: true, done: invite.state === "joined" ? `Removed ${invite.email}.` : "Invite revoked." };
      }, invite.state === "joined" ? `Could not remove ${invite.email}` : "Could not revoke the invite");
    }
  }

  const members = access ? sortMembers(access.invites, sort) : [];
  const waiting = access ? waitingInvites(access.invites) : [];
  const memberCount = access ? members.length + 1 : 0;
  const title = name.trim() || "Untitled";

  return (
    <>
      <DialogScrim
        // Escape shuts an open row menu first, then the window.
        onClose={() => (menu ? closeMenu() : onClose())}
        className="z-[120]"
        onMouseDown={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Document access: ${title}`}
          data-testid="share-modal"
          className={`${DIALOG_CARD} flex max-h-[88dvh] max-w-[620px] flex-col leading-[normal]`}
        >
          <div className={SHARE_HEAD}>
            <div className="min-w-0 flex-1">
              <p className={SHARE_KICKER}>Document access</p>
              <h2 className={SHARE_NAME}>{title}</h2>
            </div>
            <button type="button" onClick={() => setInviting(true)} data-tone="accent" data-autofocus="" className={buttonClass("primary")}>
              Invite
            </button>
            <DialogCloseButton onClick={onClose} touchTarget />
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-[var(--rule)] px-[18px] py-2 text-[12px]">
            <span className="font-semibold">People{access ? ` (${memberCount})` : ""}</span>
            <span className="flex items-center gap-2 text-[var(--ink-muted)]">
              Sort by
              <span className="w-[104px]">
                <ValueSelect size="sm" label="Sort people by" value={sort} options={ACCESS_SORTS} onChange={setSort} />
              </span>
            </span>
          </div>

          <div className={`${GRID} shrink-0 border-b border-[var(--rule)] px-[18px] pb-1.5 pt-2 text-[11px] font-semibold text-[var(--ink-muted)]`}>
            <span />
            <span>Users</span>
            <span className="max-[599px]:phone:hidden">Role</span>
            <span className="max-[599px]:phone:hidden">Last opened</span>
          </div>

          {/* The note under the list takes the list's empty room, so the window stays put. */}
          <div className="flex min-h-[min(172px,calc(50vh-140px))] flex-1 flex-col">
          <div data-testid="access-list" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-2 pb-3 pt-1.5">
            {access ? (
              <ul className="flex flex-col gap-0.5" aria-label="People with access">
                <AccessRow
                  {...ownerWords(access.owner)}
                  faceOf={access.owner}
                  you={access.owner.you}
                  role="Owner"
                  status={openedLabel(access.owner.lastOpenedAt)}
                  menuOpen={menu?.row.kind === "owner"}
                  onMenu={(at) => openMenu({ kind: "owner", owner: access.owner }, at)}
                />
                {[...members, ...waiting].map((invite) => {
                  const pending = invite.state !== "joined";
                  return (
                    <AccessRow
                      key={invite.id}
                      primary={(!pending && invite.name) || invite.email}
                      secondary={pending ? inviteStatusDetail(invite) : invite.name ? invite.email : ""}
                      faceOf={pending ? null : { id: invite.userId ?? null, name: invite.name, email: invite.email }}
                      pending={pending}
                      role={inviteRoleLabel(invite.role)}
                      status={
                        <span className={pending ? "font-semibold text-[var(--warn)]" : undefined}>
                          {pending ? inviteStatusWord(invite) : openedLabel(invite.lastOpenedAt)}
                        </span>
                      }
                      menuOpen={menu?.row.kind === "invite" && menu.row.invite.id === invite.id}
                      onMenu={(at) => openMenu({ kind: "invite", invite }, at)}
                    />
                  );
                })}
              </ul>
            ) : loadFailed ? (
              <LoadFailed words={loadFailed} onRetry={() => { setLoadFailed(null); setRound((now) => now + 1); }} />
            ) : (
              <p role="status" className="px-3 py-5 text-[12px] text-[var(--ink-muted)]">Loading people…</p>
            )}
            <GuestLinksSection key={linksRound} walkthroughId={walkthroughId} onLiveCount={setLinkCount} />
          </div>

          {status ? (
            <div className="shrink-0 border-t border-[var(--rule)] bg-[var(--paper-deep)] px-[18px] py-2 text-[12px]">
              <p role={status.error ? "alert" : "status"} className={status.error ? "text-[var(--danger-text)]" : "text-[var(--ink-soft)]"}>
                {status.text}
              </p>
            </div>
          ) : null}
          </div>

          <div className={`${DIALOG_FOOT} shrink-0 justify-between!`}>
            <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
              {access ? accessCountWords(memberCount, waiting.length, linkCount) : ""}
            </span>
            <button type="button" onClick={onClose} className={buttonClass("ghost")}>Done</button>
          </div>
        </div>
        <HomeRowMenu
          at={menu?.at ?? null}
          label={menu ? `${rowName(menu.row)} actions` : ""}
          items={menu ? menuItems(menu.row, busy) : []}
          width={180}
          onPick={(key) => {
            if (menu) pick(menu.row, key);
          }}
          onClose={closeMenu}
          onExplain={(text) => setStatus({ text, error: false })}
        />
      </DialogScrim>
      {inviting ? (
        <ShareInviteDialog
          walkthroughId={walkthroughId}
          name={title}
          onClose={() => {
            setInviting(false);
            setRound((n) => n + 1);
            setLinksRound((n) => n + 1);
          }}
        />
      ) : null}
    </>
  );
}

function rowName(target: AccessRowTarget): string {
  return target.kind === "owner" ? ownerWords(target.owner).primary : target.invite.email;
}

const ROW_ICONS = {
  copy: <HomeIcon name="copy" />,
  mail: <HomeIcon name="mail" />,
  trash: <HomeIcon name="trash" />,
  role: <HomeIcon name="userRole" />,
};

function menuItems(target: AccessRowTarget, busy: boolean): RowMenuItem[] {
  const wait = busy ? "Wait for the last change to finish" : null;
  if (target.kind === "owner") {
    return [{ key: "copy", icon: ROW_ICONS.copy, label: "Copy email", reason: target.owner.email ? null : "Walkthru does not know this email" }];
  }
  const { invite } = target;
  if (invite.state !== "joined") {
    return [
      { key: "resend", icon: ROW_ICONS.mail, label: "Resend invite", reason: wait },
      { key: "remove", icon: ROW_ICONS.trash, label: "Revoke invite", danger: true, reason: wait },
    ];
  }
  const other = invite.role === "editor" ? "viewer" : "editor";
  return [
    { key: other, icon: ROW_ICONS.role, label: `Make ${other}`, reason: wait },
    { key: "copy", icon: ROW_ICONS.copy, label: "Copy email" },
    { key: "remove", icon: ROW_ICONS.trash, label: "Remove access", danger: true, reason: wait },
  ];
}

/** Survey's AccessRow: a face, the name over the email, role, status, More. */
function AccessRow({
  primary,
  secondary,
  faceOf,
  you = false,
  pending = false,
  role,
  status,
  menuOpen,
  onMenu,
}: {
  primary: string;
  secondary: string;
  /** Null: nobody is on this invite yet, so its face stays grey. */
  faceOf: { id: string | null; name?: string | null; email: string | null } | null;
  you?: boolean;
  pending?: boolean;
  role: string;
  status: ReactNode;
  menuOpen: boolean;
  onMenu: (at: RowMenuAt) => void;
}) {
  const face = accountFace({ id: faceOf?.id, displayName: faceOf?.name ?? null, email: faceOf?.email ?? primary });
  return (
    <li
      data-testid="access-row"
      className={`${GRID} min-h-[50px] rounded-[6px] px-2.5 py-2 ${pending ? "bg-[var(--bg-elev-2)]" : ""}`}
    >
      <span
        aria-hidden="true"
        className="relative grid h-[30px] w-[30px] place-items-center rounded-full text-[11px] font-semibold"
        style={faceOf ? { background: face.fill, color: face.ink } : { background: "var(--text-3)", color: "var(--on-accent)" }}
      >
        {face.initials}
        {you ? (
          <span data-online-dot="" className="absolute -bottom-px -right-px h-[9px] w-[9px] rounded-full bg-[var(--ok)] shadow-[0_0_0_2px_var(--paper)]" />
        ) : null}
      </span>
      <span className="min-w-0 leading-[1.3] max-[599px]:phone:col-span-3">
        <span className="block truncate text-[13px] font-semibold" data-tip={primary}>
          {primary}
          {you ? <span className="font-normal text-[var(--ink-muted)]"> (you)</span> : null}
        </span>
        {secondary ? <span className="mt-0.5 block truncate text-[12px] text-[var(--ink-muted)]">{secondary}</span> : null}
      </span>
      <span className="truncate text-[12px] leading-[1.3] text-[var(--ink-soft)] max-[599px]:phone:col-start-2">{role}</span>
      <span className="truncate text-[12px] leading-[1.3] text-[var(--ink-soft)]">{status}</span>
      <RowMoreButton name={primary} onOpen={onMenu} open={menuOpen} className="justify-self-end pointer-coarse:-m-2.5" />
    </li>
  );
}
