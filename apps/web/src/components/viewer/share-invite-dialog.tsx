"use client";

// Document access > Invite: Survey's Share document window (ShareModal.jsx).
// One Permission for both ways in: a link to copy, or an invite by email
// (#645) with an optional note that shows in the email.

import { useState, type KeyboardEvent } from "react";
import { inviteToWalkthroughAction, resendWalkthroughInviteAction } from "@/app/actions/walkthrough-invite-actions";
import { DialogScrim } from "@/components/dialog-presence";
import { Spinner } from "@/components/spinner";
import { ValueSelect } from "@/components/ui/value-select";
import { useGuestNeedsAccount } from "@/lib/guest-sign-in";
import { ownEmail } from "@/lib/own-account";
import { orUnreachable, refusalWords } from "@/lib/server-reach";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { badInviteEmailsText, ownInviteEmailText, splitInviteEmails } from "@/vendor/survey-home/home/inviteSendSummary.js";
import { INVITE_MESSAGE_MAX, type WalkthroughInviteRole } from "@/lib/walkthrough-invites";
import { DialogCloseButton } from "../dialog-close-button";
import { DIALOG_CARD, DIALOG_FOOT, DIALOG_INPUT, buttonClass } from "../dialog-look";
import { summarizeInviteSend, type InviteSend } from "./invite-send-summary";
import { makeShareLink } from "./make-share-link";
import { clampLinkExpiry } from "./share-link-kinds";
import { SHARE_HEAD, SHARE_KICKER, SHARE_NAME } from "./share-modal-styles";
import { useDefaultLinkExpiry } from "./use-default-link-expiry";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

const ROLES: readonly { value: WalkthroughInviteRole; label: string }[] = [
  { value: "viewer", label: "Viewer" },
  { value: "editor", label: "Editor" },
];
const LABEL = "block cursor-default select-none text-[11px] font-semibold text-[var(--ink-muted)]";
const HINT = "mt-2 text-[11px] leading-[1.4] text-[var(--ink-muted)]";
const AREA = `${DIALOG_INPUT} mt-2 h-auto resize-y px-[11px] py-[9px] leading-[1.45]`;
const NOTE = "rounded-[8px] border px-2.5 py-2 text-[12px] leading-[1.45] text-[var(--ink)]";
const NOTE_TONE = {
  danger: "border-[var(--danger-border)] bg-[var(--danger-soft)]",
  warning: "border-[color-mix(in_srgb,var(--warn)_45%,transparent)] bg-[color-mix(in_srgb,var(--warn)_16%,transparent)]",
};

/** A touch keyboard has no Shift+Enter, so the hint stays off touch screens. */
function hasKeyboard() {
  return !window.matchMedia?.("(pointer: coarse), (hover: none)")?.matches;
}

export function ShareInviteDialog({
  walkthroughId,
  name,
  onClose,
}: {
  walkthroughId: string;
  name: string;
  onClose: () => void;
}) {
  const editLinksOn = useWebFeatureOn("guest-edit-links");
  const needsAccount = useGuestNeedsAccount(editLinksOn);
  const [role, setRole] = useState<WalkthroughInviteRole>("viewer");
  const [emails, setEmails] = useState("");
  const [message, setMessage] = useState("");
  const [link, setLink] = useState<{ url: string; role: WalkthroughInviteRole } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<"link" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sends, setSends] = useState<InviteSend[] | null>(null);
  const summary = sends ? summarizeInviteSend(sends, role) : null;

  // A link made for the other permission is not this one's.
  const shownLink = link?.role === role ? link : null;
  // As every new guest link, it lasts the time picked in Settings.
  const expiresIn = clampLinkExpiry(role, useDefaultLinkExpiry());
  const linkBlocked = role === "editor" && !editLinksOn;
  const linkWords = linkBlocked
    ? "An editor needs an invite by email."
    : role === "editor"
      ? `Anyone with this link can change the document for ${expiresIn}${needsAccount ? ", once they sign in" : ""}.`
      : `Anyone with this link can view the document for ${expiresIn}. No account needed.`;

  function clear() {
    setError(null);
    setSuccess(null);
  }

  async function copyLink() {
    clear();
    setBusy("link");
    const made = await makeShareLink({ walkthroughId, role, expiresIn });
    setBusy(null);
    if (!made.ok) {
      setError(refusalWords("Could not make the link", made));
      return;
    }
    setLink({ url: made.url, role });
    if (!made.copied) {
      setError("The link is made, but Walkthru could not copy it. Select the link and copy it yourself.");
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    setSuccess(`Link copied. ${linkWords}`);
  }

  function settle(next: InviteSend[]) {
    const outcome = summarizeInviteSend(next, role);
    if (outcome.tone !== "success") {
      setSends(next);
      return;
    }
    setSends(null);
    setSuccess(outcome.message);
    setEmails("");
    setMessage("");
  }

  async function send() {
    clear();
    const { emails: list, bad } = splitInviteEmails(emails);
    const wrong = badInviteEmailsText(bad) || (list.length ? "" : "Enter at least one valid email.");
    if (wrong) {
      setError(wrong);
      return;
    }
    setSends(null);
    setBusy("send");
    const own = ownInviteEmailText(list, await ownEmail());
    if (own) {
      setBusy(null);
      setError(own);
      return;
    }
    const results = await Promise.all(
      list.map((email) => orUnreachable(inviteToWalkthroughAction({ walkthroughId, email, role, message }))),
    );
    setBusy(null);
    settle(list.map((email, i) => ({ email, result: results[i] })));
  }

  async function retry() {
    if (!sends) return;
    clear();
    setBusy("send");
    const next = await Promise.all(
      sends.map(async (entry): Promise<InviteSend> => {
        if (!entry.result.ok || entry.result.emailSent) return entry;
        const again = await orUnreachable(
          resendWalkthroughInviteAction({ inviteId: entry.result.invite.id, message }),
        );
        return again.ok
          ? { email: entry.email, result: { ok: true, invite: again.invite, emailSent: true, emailNote: null } }
          : entry;
      }),
    );
    setBusy(null);
    settle(next);
  }

  // Enter starts a line; Shift+Enter sends, as in Survey.
  function sendOnShiftEnter(event: KeyboardEvent) {
    if (event.key !== "Enter" || !event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!busy && emails.trim()) void send();
  }

  return (
    <DialogScrim
      onClose={onClose}
      className="z-[121]"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-invite-title"
        data-testid="share-invite-dialog"
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-16px)] max-w-[440px] flex-col leading-[normal]`}
      >
        <div className={SHARE_HEAD}>
          <div className="min-w-0 flex-1">
            <p className={SHARE_KICKER}>Share document</p>
            <h2 id="share-invite-title" className={SHARE_NAME}>{name}</h2>
          </div>
          <DialogCloseButton onClick={onClose} touchTarget />
        </div>

        <div className="flex shrink-0 items-center gap-3 px-[18px] pb-2 pt-3.5">
          <span className={LABEL}>Permission</span>
          <span className="w-[104px]">
            <ValueSelect size="sm" label="Permission" value={role} options={ROLES} onChange={setRole} />
          </span>
        </div>

        <div className="flex min-h-0 flex-col gap-[18px] overflow-y-auto px-[18px] pb-4 pt-1">
          <div>
            <span className={LABEL}>Invite link</span>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_82px] items-center gap-1.5">
              <div
                data-testid="invite-link"
                className={`h-[30px] truncate rounded-[6px] border border-[var(--rule)] bg-[var(--paper-deep)] px-[11px] text-[12px] leading-7 ${shownLink ? "select-all font-mono text-[var(--ink-soft)]" : "text-[var(--ink-muted)]"}`}
              >
                {shownLink?.url ?? "No link yet"}
              </div>
              <button type="button" onClick={() => void copyLink()} disabled={busy !== null || linkBlocked} className={buttonClass("ghost")}>
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <p className={HINT}>{linkWords}</p>
          </div>

          <div>
            <label htmlFor="share-invite-emails" className={LABEL}>Invite by email</label>
            <textarea
              id="share-invite-emails"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              rows={3}
              placeholder="name@example.com, name@example.com"
              value={emails}
              onChange={(event) => setEmails(event.target.value)}
              onKeyDown={sendOnShiftEnter}
              className={`${AREA} min-h-[72px]`}
            />
            <p className={HINT}>
              Separate addresses with commas. They sign in or make a free account with that email to open the document as {role}.
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label htmlFor="share-invite-message" className={LABEL}>Message (optional)</label>
              <span className="text-[11px] text-[var(--ink-muted)]">{message.length}/{INVITE_MESSAGE_MAX}</span>
            </div>
            <textarea
              id="share-invite-message"
              aria-label="Message"
              rows={2}
              maxLength={INVITE_MESSAGE_MAX}
              placeholder="Add a note to the invite email"
              value={message}
              onChange={(event) => setMessage(event.target.value.slice(0, INVITE_MESSAGE_MAX))}
              onKeyDown={sendOnShiftEnter}
              className={`${AREA} min-h-[52px]`}
            />
            <p className={HINT}>Shows in the email as a note from you.{hasKeyboard() ? " Shift+Enter sends." : ""}</p>
          </div>

          {error ? <p role="alert" className={`${NOTE} ${NOTE_TONE.danger}`}>{error}</p> : null}
          {summary && summary.tone !== "success" ? (
            <div role="status" className={`${NOTE} ${NOTE_TONE[summary.tone]} flex flex-col gap-2`}>
              <p>{summary.message}</p>
              {summary.total > 1 ? summary.items.map((item) => (
                <p key={item.email} className="text-[var(--ink-soft)]">{item.text}</p>
              )) : null}
              {summary.items.some((item) => item.inviteId) ? (
                <button type="button" onClick={() => void retry()} disabled={busy !== null} className={`${buttonClass("ghost")} self-end`}>
                  <BusyLabel busy={busy === "send"} doing="Trying again…">Try again</BusyLabel>
                </button>
              ) : null}
            </div>
          ) : null}
          {success ? (
            <p role="status" className="rounded-[6px] border border-[var(--rule)] bg-[var(--bg-elev-2)] px-2.5 py-2 text-[12px] leading-[1.45] text-[var(--ok)]">
              {success}
            </p>
          ) : null}
        </div>

        <div className={`${DIALOG_FOOT} shrink-0`}>
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>Cancel</button>
          <button
            type="button"
            onClick={() => void send()}
            disabled={busy !== null || !emails.trim()}
            data-tone="accent"
            className={buttonClass("primary")}
          >
            <BusyLabel busy={busy === "send"} doing="Sending invite…">{`Send ${role} invite`}</BusyLabel>
          </button>
        </div>
      </div>
    </DialogScrim>
  );
}
