"use client";

import { useState } from "react";
import { buttonClass, FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { LINK_PASSWORD_MAX, linkPasswordMessage, type LinkPasswordStatus } from "@/lib/link-password";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

export const LINK_CARD = "w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-6";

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
    <form onSubmit={submit} data-testid="link-password" className={LINK_CARD}>
      <h1 className="text-xl font-semibold">This link has a password</h1>
      <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
        Type the password the person who shared it gave you.
      </p>
      <label className="mt-5 block text-[13px] font-medium">
        Password
        <input
          type="password"
          value={password}
          maxLength={LINK_PASSWORD_MAX}
          autoComplete="off"
          autoFocus
          onChange={(event) => setPassword(event.target.value)}
          className={`mt-1 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-2 text-[13px] phone:text-[16px] outline-none ${FIELD_FOCUS}`}
        />
      </label>
      {error ? <p role="alert" className="mt-3 text-[13px] text-[var(--danger-text)]">{error}</p> : null}
      <div className="mt-5">
        <button type="submit" disabled={busy} data-tone="accent" className={buttonClass("primary", "md")}>
          <BusyLabel busy={busy} doing="Opening…">Open</BusyLabel>
        </button>
      </div>
    </form>
  );
}
