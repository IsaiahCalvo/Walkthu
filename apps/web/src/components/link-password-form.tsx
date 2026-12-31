"use client";

import { useState } from "react";
import { buttonClass, FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { LINK_PASSWORD_MAX, linkPasswordMessage, type LinkPasswordStatus } from "@/lib/link-password";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

// Survey's guest card (guestLinks.css), so a link looks the same in both apps:
// 400px wide, its field 36px (44px under a finger), a caption over it, and the
// plain button first with the main one last.
export const LINK_CARD = "grid w-full max-w-[400px] gap-3.5 rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-[22px]";
export const LINK_TITLE = "text-[20px] font-bold leading-6";
export const LINK_TEXT = "text-[13px] leading-5 text-[var(--text-secondary)]";
export const LINK_LABEL = "grid gap-1 text-[13px] text-[var(--text-secondary)]";
export const LINK_FIELD = `h-9 w-full rounded-md border border-[var(--edge)] bg-[var(--bg-elev-2)] px-2.5 text-[13px] text-[var(--text-primary)] outline-none phone:h-11 phone:text-[16px] ${FIELD_FOCUS}`;
export const LINK_ERROR = "text-[13px] leading-5 text-[var(--danger-text)]";
export const LINK_BUTTONS = "flex items-center justify-between gap-2";
export const linkButton = (kind: "ghost" | "primary") => `${buttonClass(kind, "md")} px-3.5! text-[13px]!`;

/** Survey's "This link has a password" (GuestLinkGate.jsx), for both kinds of guest link. */
export function LinkPasswordForm({
  send,
  startError = null,
}: {
  /** Tries the password. On "ok" the caller moves on; throws with words to show. */
  send: (password: string) => Promise<LinkPasswordStatus>;
  startError?: string | null;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(startError);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!password) {
      setError("Type the password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const status = await send(password);
      if (status === "ok") return;
      setError(linkPasswordMessage(status));
      setPassword("");
    } catch (err) {
      setError(failureWords("Could not open the guest link. Try again.", err));
    }
    setBusy(false);
  }

  return (
    <form data-keyboard-room="" onSubmit={submit} data-testid="link-password" className={LINK_CARD}>
      <h1 className={LINK_TITLE}>This link has a password</h1>
      <p className={LINK_TEXT}>
        Type the password the person who shared it gave you.
      </p>
      <label className={LINK_LABEL}>
        Password
        <input
          type="password"
          value={password}
          maxLength={LINK_PASSWORD_MAX}
          autoComplete="off"
          autoFocus
          onChange={(event) => setPassword(event.target.value)}
          className={LINK_FIELD}
        />
      </label>
      {error ? <p role="alert" className={LINK_ERROR}>{error}</p> : null}
      <div className="flex justify-end">
        <button type="submit" disabled={busy} data-tone="accent" className={linkButton("primary")}>
          <BusyLabel busy={busy} doing="Opening…">Open</BusyLabel>
        </button>
      </div>
    </form>
  );
}
