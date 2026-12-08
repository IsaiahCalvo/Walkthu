"use client";

// Share > Invite by email (#645). Laid out as Survey's Share window: the
// Permission (Viewer or Editor) on top, then the email, an optional message
// that shows in the email, and Send. Walkthru emails the person a link. The
// list below shows each invite and whether the person has opened the walk.
// A Viewer only looks; an Editor changes the walk like a team member.

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import {
  changeWalkthroughInviteRoleAction,
  inviteToWalkthroughAction,
  listWalkthroughInvitesAction,
  removeWalkthroughInviteAction,
  resendWalkthroughInviteAction,
} from "@/app/actions/walkthrough-invite-actions";
import {
  INVITE_MESSAGE_MAX,
  inviteStatusDetail,
  inviteStatusWord,
  type WalkthroughInvite,
  type WalkthroughInviteRole,
} from "@/lib/walkthrough-invites";
import { orUnreachable } from "@/lib/server-reach";
import { MOTION_MS } from "@/lib/motion";
import { fadeIn, glideByAdding } from "@/lib/layout-glide";
import {
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SECTION,
  DIALOG_SELECT,
  buttonClass,
} from "../dialog-look";

export function InviteSection({ walkthroughId, open }: { walkthroughId: string; open: boolean }) {
  const [invites, setInvites] = useState<WalkthroughInvite[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WalkthroughInviteRole>("viewer");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const [sending, setSending] = useState(false);
  const hostRef = useRef<HTMLElement>(null);
  const lastTops = useRef<Map<string, number> | null>(null);
  const lastScroll = useRef<number | null>(null);

  // The dialog's scroll box: when it gets shorter while scrolled down, the
  // browser pulls it back up and everything in it drops at once. Track where
  // it was, so that drop can glide too. Your own scrolling just moves the mark.
  useEffect(() => {
    const box = hostRef.current?.parentElement;
    if (!box) return;
    const onScroll = () => {
      lastScroll.current = box.scrollTop;
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
  }, []);

  // Nothing jumps (SUITE-RULES Motion): when a note shows or a row comes or
  // goes, what sits below glides to its new place and a new row fades in.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const box = host.parentElement;
    if (box) {
      // Pulled back up by the browser in this change: glide the drop.
      if (lastScroll.current !== null) {
        glideByAdding(host, 0, box.scrollTop - lastScroll.current, MOTION_MS.panel);
      }
      lastScroll.current = box.scrollTop;
    }
    const next = new Map<string, number>();
    for (const node of host.querySelectorAll<HTMLElement>("[data-glide-key]")) {
      const key = node.dataset.glideKey ?? "";
      // offsetTop is where layout puts it, so a glide still running doesn't
      // skew it. A row is measured against the list it sits in, so it never
      // glides twice when the whole list moves.
      const holder = node.parentElement?.closest<HTMLElement>("[data-glide-key]");
      const top = layoutTop(node, host) - (holder ? layoutTop(holder, host) : 0);
      const before = lastTops.current?.get(key);
      if (before === undefined) {
        if (lastTops.current) fadeIn(node, MOTION_MS.panel);
      } else if (Math.abs(before - top) >= 0.5) {
        // Added to any glide still running, so it goes on from where the
        // part is drawn now instead of snapping back to its old layout place.
        glideByAdding(node, 0, before - top, MOTION_MS.panel);
      }
      next.set(key, top);
    }
    lastTops.current = next;
  });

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
        inviteToWalkthroughAction({ walkthroughId, email: typed, role, message }),
      );
      setSending(false);
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      replace(result.invite);
      setEmail("");
      setMessage("");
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
    <section ref={hostRef} className="relative mt-4 space-y-5" data-testid="invite-section">
      <form onSubmit={send} className="space-y-4" noValidate>
        <div className="flex items-center gap-3">
          <label htmlFor="invite-permission" className={DIALOG_LABEL}>
            Permission
          </label>
          <select
            id="invite-permission"
            value={role}
            onChange={(e) => setRole(e.target.value as WalkthroughInviteRole)}
            className={`${DIALOG_SELECT} w-[104px]`}
          >
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </select>
        </div>
        <div>
          <label htmlFor="invite-email" className={`${DIALOG_SECTION} block`}>
            Invite by email
          </label>
          <input
            id="invite-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            aria-label="Email address"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${DIALOG_INPUT} mt-2`}
          />
          <p className="mt-2 text-[11px] leading-[1.4] text-[var(--ink-muted)]">
            They get an email with a link to join as {role === "editor" ? "Editor" : "Viewer"}.
            They sign in or make a free account with that email to open the walk.
          </p>
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="invite-message" className={DIALOG_SECTION}>
              Message (optional)
            </label>
            <span className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              {message.length}/{INVITE_MESSAGE_MAX}
            </span>
          </div>
          <textarea
            id="invite-message"
            aria-label="Message"
            rows={2}
            maxLength={INVITE_MESSAGE_MAX}
            placeholder="Add a note to the invite email"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, INVITE_MESSAGE_MAX))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            className={`${DIALOG_INPUT} mt-2 h-auto min-h-[52px] resize-y py-2 leading-[1.45]`}
          />
          <p className="mt-2 text-[11px] leading-[1.4] text-[var(--ink-muted)]">
            Shows in the email as a note from you. Shift+Enter sends.
          </p>
        </div>
        <div data-glide-key="send" className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            data-tone="accent"
            className={buttonClass("primary", "md")}
          >
            {sending ? "Sending invite…" : `Send ${role} invite`}
          </button>
        </div>
        <div aria-live="polite">
          {note ? (
            <p data-glide-key="note" className="text-[12px] text-[var(--ink-muted)]">
              {note}
            </p>
          ) : null}
          {error ? (
            <p data-glide-key="error" role="alert" className="text-[12px] text-[var(--danger-text)]">
              {error}
            </p>
          ) : null}
        </div>
      </form>

      <div data-glide-key="list">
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
                data-glide-key={`row:${invite.id}`}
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

/** A node's top as layout places it inside host, ignoring any translate. */
function layoutTop(node: HTMLElement, host: HTMLElement): number {
  let top = 0;
  let at: HTMLElement | null = node;
  while (at && at !== host) {
    top += at.offsetTop;
    const parent = at.offsetParent as HTMLElement | null;
    if (parent && parent !== host && !host.contains(parent)) {
      return top - host.offsetTop;
    }
    at = parent;
  }
  return top;
}
