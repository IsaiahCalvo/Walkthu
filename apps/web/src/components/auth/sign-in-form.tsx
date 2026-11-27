"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { SIGN_IN_TIMEOUT_MESSAGE } from "@/lib/auth-errors";
import {
  AUTH_ERROR,
  AUTH_INPUT,
  AUTH_LABEL,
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
  timeoutMs?: number;
};

function SignInFormFields({
  next,
  typedEmail,
  serverError,
  timeoutMs,
  timedOut,
  onTimedOutChange,
}: {
  next: string;
  typedEmail: string;
  serverError?: string;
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
      <h1 className={AUTH_TITLE}>Welcome back</h1>
      <p className={AUTH_SUB}>Sign in to your {SUITE_ACCOUNT_NAME}</p>
      {visibleError ? (
        <p role="alert" className={AUTH_ERROR}>
          {visibleError}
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
      <label className={AUTH_LABEL} htmlFor="signin-password">
        Password
      </label>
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
  timeoutMs = CLIENT_SIGN_IN_TIMEOUT_MS,
}: SignInFormProps) {
  const [timedOut, setTimedOut] = useState(false);

  return (
    <form action={action} onSubmit={() => setTimedOut(false)}>
      <SignInFormFields
        next={next}
        typedEmail={typedEmail}
        serverError={serverError}
        timeoutMs={timeoutMs}
        timedOut={timedOut}
        onTimedOutChange={setTimedOut}
      />
    </form>
  );
}
