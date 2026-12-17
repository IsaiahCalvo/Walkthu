"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { SIGN_IN_TIMEOUT_MESSAGE } from "@/lib/auth-errors";
import {
  AUTH_ERROR,
  AUTH_NOTE,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_PRIMARY,
  AUTH_SUB,
  AUTH_TITLE,
} from "./auth-look";

// Slightly longer than the server action's 15s Supabase deadline so the
// server's own error redirect wins whenever the server can reply, while a
// stalled network connection between browser and server still surfaces an
// error instead of leaving the user on an unresponsive form.
export const CLIENT_SIGN_IN_TIMEOUT_MS = 20_000;

type SignInFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  next: string;
  typedEmail: string;
  serverError?: string;
  /** A note that is not an error ("check your email"); shown neutral. */
  serverNotice?: string;
  /** Just signed up: greet as Survey does, never "Welcome back" (#928). */
  justSignedUp?: boolean;
  timeoutMs?: number;
  /** Where "Forgot password?" goes; it sits on the Password label's row, as Survey's. */
  forgotHref?: string;
};

function SignInFormFields({
  next,
  typedEmail,
  serverError,
  serverNotice,
  justSignedUp,
  timeoutMs,
  timedOut,
  onTimedOutChange,
  forgotHref,
}: {
  forgotHref?: string;
  next: string;
  typedEmail: string;
  serverError?: string;
  serverNotice?: string;
  justSignedUp?: boolean;
  timeoutMs: number;
  timedOut: boolean;
  onTimedOutChange: (value: boolean) => void;
}) {
  const { pending } = useFormStatus();

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      onTimedOutChange(true);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [onTimedOutChange, pending, timeoutMs]);

  const isBusy = pending && !timedOut;
  const visibleError = timedOut ? SIGN_IN_TIMEOUT_MESSAGE : serverError;

  return (
    <>
      {next === "/" ? null : <input type="hidden" name="next" value={next} />}
      {justSignedUp ? (
        <>
          <h1 className={AUTH_TITLE}>Check your email</h1>
          <p className={AUTH_SUB}>Verify your account to finish signing up</p>
        </>
      ) : (
        <>
          <h1 className={AUTH_TITLE}>Welcome back</h1>
          <p className={AUTH_SUB}>Sign in to your {SUITE_ACCOUNT_NAME}</p>
        </>
      )}
      {visibleError ? (
        <p role="alert" className={AUTH_ERROR}>
          {visibleError}
        </p>
      ) : serverNotice ? (
        <p role="status" className={AUTH_NOTE}>
          {serverNotice}
        </p>
      ) : null}
      <label className={AUTH_LABEL} htmlFor="signin-email">
        Email
      </label>
      <input
        id="signin-email"
        name="email"
        type="email"
        required
        autoComplete="email"
        defaultValue={typedEmail}
        placeholder="you@example.com"
        className={AUTH_INPUT}
      />
      {forgotHref ? (
        // Survey's AuthModal: Forgot password? on the Password label's row.
        <div className="mt-3.5 flex items-baseline justify-between gap-3">
          <label className={`${AUTH_LABEL} !mt-0`} htmlFor="signin-password">
            Password
          </label>
          <Link href={forgotHref} className={`${AUTH_LINK} text-[12px] font-normal no-underline hover:underline`}>
            Forgot password?
          </Link>
        </div>
      ) : (
        <label className={AUTH_LABEL} htmlFor="signin-password">
          Password
        </label>
      )}
      <input
        id="signin-password"
        name="password"
        type="password"
        required
        autoComplete="current-password"
        className={AUTH_INPUT}
      />
      <button
        type="submit"
        disabled={isBusy}
        aria-busy={isBusy || undefined}
        className={`${AUTH_PRIMARY} disabled:cursor-not-allowed disabled:opacity-70`}
      >
        {isBusy ? "Signing in…" : "Sign in"}
      </button>
    </>
  );
}

export function SignInForm({
  action,
  next,
  typedEmail,
  serverError,
  serverNotice,
  justSignedUp,
  timeoutMs = CLIENT_SIGN_IN_TIMEOUT_MS,
  forgotHref,
}: SignInFormProps) {
  const [timedOut, setTimedOut] = useState(false);

  return (
    <form action={action} onSubmit={() => setTimedOut(false)}>
      <SignInFormFields
        next={next}
        typedEmail={typedEmail}
        serverError={serverError}
        serverNotice={serverNotice}
        justSignedUp={justSignedUp}
        timeoutMs={timeoutMs}
        timedOut={timedOut}
        onTimedOutChange={setTimedOut}
        forgotHref={forgotHref}
      />
    </form>
  );
}
