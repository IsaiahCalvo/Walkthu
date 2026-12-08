"use client";

// Share > Invite by email (#645). The owner types an email and picks Viewer
// or Editor; Walkthru emails the person a link. The list below shows each
// invite, whether the person has opened the walk yet, and when it was last
// sent. A Viewer only looks; an Editor changes the walk like a team member.

import { useEffect, useState, useTransition } from "react";
import {
  changeWalkthroughInviteRoleAction,
  inviteToWalkthroughAction,
  listWalkthroughInvitesAction,
  removeWalkthroughInviteAction,
  resendWalkthroughInviteAction,
} from "@/app/actions/walkthrough-invite-actions";
import {
  inviteStatusDetail,
  inviteStatusWord,
  type WalkthroughInvite,
  type WalkthroughInviteRole,
} from "@/lib/walkthrough-invites";
import { orUnreachable } from "@/lib/server-reach";
import {
  DIALOG_INPUT,
  DIALOG_SECTION,
  DIALOG_SELECT,
  buttonClass,
} from "../dialog-look";

export function InviteSection({ walkthroughId, open }: { walkthroughId: string; open: boolean }) {
  const [invites, setInvites] = useState<WalkthroughInvite[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WalkthroughInviteRole>("viewer");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const [sending, setSending] = useState(false);

  // Loading the list never blocks Send: the placeholder rows show instead.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void orUnreachable(listWalkthroughInvitesAction({ walkthroughId })).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.reason);
        setInvites((prev) => prev ?? []);
        return;
      }
      setInvites(result.invites);
    });
    return () => {
      cancelled = true;
    };
  }, [open, walkthroughId]);

  function replace(next: WalkthroughInvite) {
    setInvites((prev) => {
      const list = prev ?? [];
      return list.some((invite) => invite.id === next.id)
        ? list.map((invite) => (invite.id === next.id ? next : invite))
        : [...list, next];
    });
  }

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNote(null);
    const typed = email.trim();
    if (!typed) {
      setError("Enter an email address.");
      return;
    }
    setSending(true);
    startTransition(async () => {
      const result = await orUnreachable(
        inviteToWalkthroughAction({ walkthroughId, email: typed, role }),
      );
      setSending(false);
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      replace(result.invite);
      setEmail("");
      if (result.emailSent) {
        setNote(`Invite sent to ${result.invite.email}.`);
      } else {
        setError(result.emailNote);
      }
    });
  }

  function resend(invite: WalkthroughInvite) {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await orUnreachable(resendWalkthroughInviteAction({ inviteId: invite.id }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      replace(result.invite);
      setNote(`Invite to ${invite.email} resent.`);
    });
  }

  function changeRole(invite: WalkthroughInvite, next: WalkthroughInviteRole) {
    if (next === invite.role) return;
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await orUnreachable(
        changeWalkthroughInviteRoleAction({ inviteId: invite.id, role: next }),
      );
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      replace(result.invite);
      setNote(`Updated ${invite.email} to ${next === "editor" ? "Editor" : "Viewer"}.`);
    });
  }

  function remove(invite: WalkthroughInvite) {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await orUnreachable(removeWalkthroughInviteAction({ inviteId: invite.id }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setInvites((prev) => (prev ?? []).filter((row) => row.id !== invite.id));
      setNote(invite.state === "joined" ? `Removed ${invite.email}.` : "Invite revoked.");
    });
  }

  return (
    <section className="mt-4 space-y-5" data-testid="invite-section">
      <div>
        <h3 className={DIALOG_SECTION}>Invite by email</h3>
        <p className="mt-1 text-[12px] leading-5 text-[var(--ink-muted)]">
          We email them a link. They sign in or make a free account with that email to open
          the walk.
        </p>
        <form onSubmit={send} className="mt-2 flex flex-wrap items-center gap-2" noValidate>
          <input
            type="email"
            inputMode="email"
            autoComplete="off"
            aria-label="Email address"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${DIALOG_INPUT} min-w-[180px] flex-1`}
          />
          <select
            aria-label="Permission"
            value={role}
            onChange={(e) => setRole(e.target.value as WalkthroughInviteRole)}
            className={DIALOG_SELECT}
          >
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            data-tone="accent"
            className={buttonClass("primary", "md")}
          >
            {sending ? "Sending invite…" : `Send ${role} invite`}
          </button>
        </form>
        <div aria-live="polite">
          {note ? <p className="mt-2 text-[12px] text-[var(--ink-muted)]">{note}</p> : null}
          {error ? (
            <p role="alert" className="mt-2 text-[12px] text-[var(--danger-text)]">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      <div>
        <h3 className={DIALOG_SECTION}>
          People invited{invites ? ` (${invites.length})` : ""}
        </h3>
        {invites === null ? (
          <ul className="mt-1" aria-hidden>
            {[0, 1].map((i) => (
              <li
                key={i}
                data-testid="invite-row-placeholder"
                className="flex h-[49px] items-center gap-2 border-b border-[var(--rule)] last:border-b-0"
              >
                <span className="h-3 w-40 rounded bg-[var(--bg-elev-2)]" />
              </li>
            ))}
          </ul>
        ) : invites.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted)]">No one invited yet.</p>
        ) : (
          <ul className="mt-1">
            {invites.map((invite) => (
              <li
                key={invite.id}
                data-testid="invite-row"
                className="flex flex-wrap items-center gap-2 border-b border-[var(--rule)] py-2.5 text-[12px] last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[var(--ink)]">{invite.email}</div>
                  <div className="text-[var(--ink-muted)]">
                    <span
                      className={
                        invite.state === "joined"
                          ? "text-[var(--ink-soft)]"
                          : invite.state === "invited"
                            ? "text-[var(--warn)]"
                            : undefined
                      }
                    >
                      {inviteStatusWord(invite)}
                    </span>
                    {inviteStatusDetail(invite) ? ` · ${inviteStatusDetail(invite)}` : null}
                  </div>
                </div>
                <select
                  aria-label={`Permission for ${invite.email}`}
                  value={invite.role}
                  disabled={busy}
                  onChange={(e) => changeRole(invite, e.target.value as WalkthroughInviteRole)}
                  className={DIALOG_SELECT}
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
                {invite.state !== "joined" ? (
                  <button
                    type="button"
                    onClick={() => resend(invite)}
                    disabled={busy}
                    className={buttonClass("ghost")}
                  >
                    Resend invite
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => remove(invite)}
                  disabled={busy}
                  className={buttonClass("danger-outline")}
                >
                  {invite.state === "joined" ? "Remove access" : "Revoke invite"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
