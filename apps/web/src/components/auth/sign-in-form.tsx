"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { SIGN_IN_TIMEOUT_MESSAGE } from "@/lib/auth-errors";
import {
  AUTH_ERROR,
  AUTH_NOTE,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_QUIET_LINK,
  AUTH_SUB,
  AUTH_TITLE,
} from "./auth-look";
import { AuthSubmitButton } from "./auth-submit-button";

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

/**
 * Survey's AuthModal (.auth-form-group.has-forgot): "Forgot password?" sits
 * on the Password label's row, by the field it is about. It comes after the
 * field in the page, so Tab reaches the password first; on touch it keeps a
 * 44px tap area (#689).
 */
export function SignInPasswordField({ forgotHref, onForgot }: {
  forgotHref?: string;
  /** In the sign-in dialog the reset card shows in place. */
  onForgot?: (event: MouseEvent) => void;
}) {
  return (
    <div
      className={
        forgotHref
          ? "mt-3.5 grid grid-cols-[1fr_auto] items-baseline gap-x-2 [&>label]:!mt-0"
          : undefined
      }
    >
      <label
        className={forgotHref ? `${AUTH_LABEL} col-start-1 row-start-1` : `${AUTH_LABEL} !mt-3.5`}
        htmlFor="signin-password"
      >
        Password
      </label>
      <input
        id="signin-password"
        name="password"
        type="password"
        required
        autoComplete="current-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={forgotHref ? `${AUTH_INPUT} col-span-2 row-start-2` : AUTH_INPUT}
      />
      {forgotHref ? (
        <Link
          href={forgotHref}
          onClick={onForgot}
          data-forgot-password=""
          className={`${AUTH_QUIET_LINK} relative col-start-2 row-start-1 justify-self-end text-[12px] font-medium pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3.5 pointer-coarse:after:content-['']`}
        >
          Forgot password?
        </Link>
      ) : null}
    </div>
  );
}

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
      <SignInPasswordField forgotHref={forgotHref} />
      <AuthSubmitButton busy={isBusy} busyLabel="Signing in…">
        Sign in
      </AuthSubmitButton>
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
