"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { companyDomainFrom, companySignInPage, companySignInRequiredMessage, sessionNeedsCompanySignIn } from "@/lib/company-sign-in";
import { enterRecoveryCode, proveSecondStep, secondStepErrorMessage } from "@/lib/second-step-sign-in";
import { waitingSignIn } from "@/lib/supabase/second-step";
import { createClient } from "@/utils/supabase/client";
import { provenFactors } from "@/vendor/survey-home/secondStep.js";
import { AUTH_CARD, AUTH_ERROR, AUTH_FOOT, AUTH_INPUT, AUTH_LABEL, AUTH_LINK, AUTH_SUB, AUTH_TITLE } from "./auth-look";
import { AuthSubmitButton } from "./auth-submit-button";

/**
 * The sign-in here that still waits for the code from the authenticator app
 * (KAL-1086): undefined until it is read, null for none. Read again when
 * `round` changes.
 */
export function useWaitingSignIn(round: string): Session | null | undefined {
  const [waiting, setWaiting] = useState<Session | null>();
  useEffect(() => {
    let gone = false;
    void (async () => {
      const found = await waitingSignIn(createClient().auth).catch(() => null);
      if (!gone) setWaiting(found);
    })().catch(() => {
      // No sign-in service set up here.
      if (!gone) setWaiting(null);
    });
    return () => {
      gone = true;
    };
  }, [round]);
  return waiting;
}

/** Whether the signed-in account asks for a code after its password. */
export function useTwoStepOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let gone = false;
    void (async () => {
      const { data } = await createClient().auth.getSession();
      if (!gone) setOn(provenFactors(data.session?.user).length > 0);
    })().catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  return on;
}

/**
 * Where a sign-in finished in the browser goes: `next`, or company sign-in when
 * the person's company asks for its own. The server can't say so before the code.
 */
export async function pageAfterSignIn(next: string): Promise<string> {
  const client = createClient();
  if (!(await sessionNeedsCompanySignIn(client))) return next;
  const { data } = await client.auth.getSession();
  await client.auth.signOut({ scope: "local" });
  const domain = companyDomainFrom(data.session?.user.email ?? "");
  return companySignInPage(domain, companySignInRequiredMessage(domain), next);
}

/** Survey's SecondStepForm: the code, or the one recovery code for a lost phone. */
export function SecondStepCard({
  waiting,
  lead,
  next,
  onLeave,
  titleId,
  dialog = false,
}: {
  waiting: Session;
  lead?: string;
  /** Opened afresh once the code is right. */
  next: string;
  onLeave: () => void;
  titleId?: string;
  /** Inside a dialog's card, which draws the box itself. */
  dialog?: boolean;
}) {
  const [lost, setLost] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const Title = dialog ? "h2" : "h1";

  const send = async (value: string) => {
    if (busy) return;
    if (!lost && value.length !== 6) {
      setError("Enter the 6 numbers from your authenticator app.");
      return;
    }
    if (lost && !value.trim()) {
      setError("Enter your recovery code.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await (lost ? enterRecoveryCode : proveSecondStep)(createClient(), value);
      // The button keeps its spinner until the next page takes over.
      window.location.assign(await pageAfterSignIn(next));
    } catch (caught) {
      setError(secondStepErrorMessage(caught));
      setCode("");
      setBusy(false);
      // The field was off while it sent, which drops the keyboard's place.
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    }
  };

  const leave = async () => {
    setBusy(true);
    const { error: refused } = await createClient().auth.signOut({ scope: "local" }).catch((caught: unknown) => ({ error: caught }));
    setBusy(false);
    if (refused) setError(secondStepErrorMessage(refused));
    else onLeave();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(code);
  };

  return (
    <form className={dialog ? undefined : AUTH_CARD} data-second-step="" onSubmit={submit}>
      <Title id={titleId} className={AUTH_TITLE}>Enter your code</Title>
      <p className={AUTH_SUB}>{lead ?? `Two-step sign-in is on for ${waiting.user.email}`}</p>
      {error ? <p role="alert" className={AUTH_ERROR}>{error}</p> : null}
      <label className={AUTH_LABEL} htmlFor={fieldId}>
        {lost ? "Recovery code" : "Code from your authenticator app"}
      </label>
      <input
        key={lost ? "recovery" : "code"}
        ref={input}
        id={fieldId}
        type="text"
        inputMode={lost ? "text" : "numeric"}
        autoComplete={lost ? "off" : "one-time-code"}
        autoCapitalize={lost ? "characters" : "none"}
        autoCorrect="off"
        spellCheck={false}
        placeholder={lost ? "XXXXX-XXXXX-XXXXX-XXXXX" : "123456"}
        value={code}
        onChange={(event) => {
          if (lost) return setCode(event.target.value);
          const digits = event.target.value.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          if (digits.length === 6) void send(digits);
        }}
        disabled={busy}
        autoFocus
        className={AUTH_INPUT}
      />
      {lost ? (
        <p className={AUTH_SUB}>This turns two-step sign-in off. You can turn it on again with your new phone.</p>
      ) : null}
      <AuthSubmitButton busy={busy} busyLabel="Checking…">Continue</AuthSubmitButton>
      <div className={`${AUTH_FOOT} !flex-row flex-wrap !justify-between !gap-x-4`}>
        <button
          type="button"
          className={AUTH_LINK}
          disabled={busy}
          onClick={() => {
            setLost(!lost);
            setCode("");
            setError("");
          }}
        >
          {lost ? "Use my authenticator app" : "Lost your phone?"}
        </button>
        <button type="button" className={AUTH_LINK} disabled={busy} onClick={() => void leave()}>
          Use another account
        </button>
      </div>
    </form>
  );
}
