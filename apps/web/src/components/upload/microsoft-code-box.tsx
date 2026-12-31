"use client";

import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { useState, type FormEvent } from "react";
import { buttonClass } from "@/components/dialog-look";
import { createClient } from "@/utils/supabase/client";
import { claimMicrosoftCode } from "@/lib/microsoft-drive";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

/**
 * Sits under every Connect Microsoft button. A sign-in finished in another
 * browser or on another device ends on a page that shows a code; this is the
 * one place that code is typed.
 */
export function MicrosoftCodeBox({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const ready = code.replace(/[^A-Za-z0-9]/g, "").length === 8;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError("");
    const result = await claimMicrosoftCode(createClient(), code);
    setSending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCode("");
    setOpen(false);
    onDone();
  }

  if (!open) {
    return (
      <p className="mt-3 text-[12px] text-[var(--ink-muted)]" data-claim-code="closed">
        Signed in to Microsoft in another browser or on another device?{" "}
        <button type="button" className="cursor-pointer underline underline-offset-2 hover:text-[var(--ink)]" onClick={() => setOpen(true)}>
          Enter its code
        </button>
      </p>
    );
  }
  return (
    <form onSubmit={send} className="mt-3 text-left text-[12px]" data-claim-code="open">
      <label htmlFor="microsoft-claim-code" className="block text-[var(--ink-muted)]">
        Type the code from the last page of the Microsoft sign-in.
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="microsoft-claim-code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 9))}
          placeholder="ABCD-EFGH"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus
          className={`h-8 min-w-0 flex-1 rounded-[6px] border border-[var(--edge)] bg-[var(--paper-deep)] px-2.5 font-mono text-[13px] tracking-wider text-[var(--ink)] outline-none ${FIELD_FOCUS}`}
        />
        <button
          type="submit"
          disabled={!ready || sending}
          className={buttonClass("primary", "md")}
        >
          <BusyLabel busy={sending} doing="Checking…">Finish</BusyLabel>
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1.5">
          {error}
        </p>
      ) : null}
    </form>
  );
}
